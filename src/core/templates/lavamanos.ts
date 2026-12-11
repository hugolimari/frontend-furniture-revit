import { computeBounds, quantizeMeters, validateModelIR } from '../geometry/sanitizer';
import {
  ClampNotice,
  evalVisibilityParam,
  LodVisibility,
  Loop2D,
  MaterialSpec,
  MepConnectorSpec,
  ModelIR,
  ParamValue,
  RevitCategoryId,
  SolidPrimitive,
  SymbolicLine2D,
  TemplateDefinition,
} from '../types';
import { clampIntWithNotice, clampLengthWithNotice } from './helpers';

const LOD_FULL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };
const LOD_NO_COARSE: LodVisibility = { coarse: false, medium: true, fine: true, plan: true };
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };
const LOD_SIPHON: LodVisibility = { coarse: false, medium: true, fine: true, plan: false };

const BASIN_R_INT = 0.145;
const BASIN_HALF_STRAIGHT = 0.065;
const BASIN_WALL = 0.022;
const BASIN_PITCH = 0.485; // 0.464 m outer oval length + ~0.021 m spacing

interface BasinPlacement {
  bx: number;
  by: number;
  orientation: 'H' | 'V';
  gx: number;
  gy: number;
}

function distributeBasins(
  modo: 'L' | 'straight',
  anchoX: number,
  largoY: number,
  prof: number,
  count: number
): BasinPlacement[] {
  const result: BasinPlacement[] = [];
  // Keep basin inside countertop depth while leaving space behind for faucet
  const basinOffset = Math.max(0.285, Math.min(prof - 0.21, prof * 0.56));
  const faucetOffset = Math.max(0.06, basinOffset - 0.225);

  if (modo === 'straight') {
    const margin = 0.02;
    const usable = anchoX - margin * 2;
    const step = usable / count;
    for (let i = 0; i < count; i++) {
      const bx = margin + (i + 0.5) * step;
      const by = basinOffset;
      result.push({
        bx,
        by,
        orientation: 'H',
        gx: bx,
        gy: faucetOffset,
      });
    }
    return result;
  }

  // L-mode: keep corner [xInt..anchoX] x [0..yInt] free; distribute across lower X arm and right Y arm
  const xInt = anchoX - prof;
  const yInt = prof;
  const freeY = largoY - yInt;

  const capX = Math.max(1, Math.floor((xInt - 0.01) / BASIN_PITCH));
  const capY = Math.max(1, Math.floor((freeY - 0.01) / BASIN_PITCH));
  const totalCap = capX + capY;

  let nX = Math.round((count * capX) / totalCap);
  nX = Math.max(count - capY, Math.min(capX, nX));
  const nY = count - nX;

  if (nX > 0) {
    const marginX = 0.005;
    const stepX = (xInt - marginX * 2) / nX;
    for (let i = 0; i < nX; i++) {
      const bx = marginX + (i + 0.5) * stepX;
      result.push({
        bx,
        by: basinOffset,
        orientation: 'H',
        gx: bx,
        gy: faucetOffset,
      });
    }
  }

  if (nY > 0) {
    const marginY = 0.005;
    const stepY = (freeY - marginY * 2) / nY;
    const bx = anchoX - basinOffset;
    const gx = anchoX - faucetOffset;
    for (let i = 0; i < nY; i++) {
      const by = yInt + marginY + (i + 0.5) * stepY;
      result.push({
        bx,
        by,
        orientation: 'V',
        gx,
        gy: by,
      });
    }
  }

  return result;
}

export const lavamanosTemplate: TemplateDefinition = {
  id: 'lavamanos',
  version: 1,
  label: {
    es: 'Lavamanos Público (Recto / en L)',
    en: 'Public Sink Counter (Straight / L-Shape)',
  },
  description: {
    es: 'Encimera sanitaria en L o recta con bachas ovaladas de porcelana, grifería, zócalo de muro y gabinete inferior.',
    en: 'Sanitary L-shaped or straight countertop with oval porcelain basins, faucets, wall backsplash, and recessed cabinet.',
  },
  defaultCategory: 'OST_PlumbingFixtures',
  viewportHint: {
    usageDirection: [-0.85, 0.85, 0.7],
    frontSideLabel: '+Y',
  },
  params: [
    {
      id: 'modo',
      kind: 'enum',
      label: { es: 'Configuración', en: 'Layout mode' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 'L',
      options: [
        { value: 'L', label: { es: 'En L', en: 'L-Shape' } },
        { value: 'straight', label: { es: 'Recto', en: 'Straight' } },
      ],
    },
    {
      id: 'ancho_total_x',
      kind: 'number',
      label: { es: 'Ancho total X', en: 'Total width X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Total_X',
      defaultValue: 1.4,
      min: 0.65,
      max: 3.0,
      step: 0.05,
    },
    {
      id: 'largo_total_y',
      kind: 'number',
      label: { es: 'Largo total Y', en: 'Total length Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Total_Y',
      defaultValue: 1.58,
      min: 1.15,
      max: 3.0,
      step: 0.05,
      visibleWhen: { modo: 'L' },
    },
    {
      id: 'profundidad_meson',
      kind: 'number',
      label: { es: 'Profundidad mesón', en: 'Counter depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Meson',
      defaultValue: 0.6,
      min: 0.5,
      max: 0.8,
      step: 0.02,
    },
    {
      id: 'altura_total',
      kind: 'number',
      label: { es: 'Altura total', en: 'Total height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Total',
      defaultValue: 0.9,
      min: 0.75,
      max: 1.0,
      step: 0.02,
    },
    {
      id: 'cantidad_bachas',
      kind: 'number',
      label: { es: 'Cantidad de bachas', en: 'Basin count' },
      group: { es: 'Equipamiento', en: 'Fixtures' },
      revitBinding: 'structural',
      defaultValue: 3,
      min: 1,
      max: 6,
      step: 1,
    },
    {
      id: 'Mostrar_Gabinete_Inferior',
      kind: 'boolean',
      label: { es: 'Mostrar gabinete inferior', en: 'Show lower cabinet' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Gabinete_Inferior',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Zocalo_Superior_Muro',
      kind: 'boolean',
      label: { es: 'Mostrar zócalo superior muro', en: 'Show wall backsplash' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Zocalo_Superior_Muro',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'mesada',
      revitName: 'Cuarzo / Piedra Gris Estándar - Encimera',
      label: { es: 'Encimera y zócalo muro', en: 'Countertop & backsplash' },
      rgb: [168, 172, 176],
      shininess: 85,
      smoothness: 80,
    },
    {
      id: 'porcelana',
      revitName: 'Porcelana Sanitaria Blanca - Lavamanos',
      label: { es: 'Bachas de porcelana', en: 'Porcelain basins' },
      rgb: [245, 247, 250],
      shininess: 110,
      smoothness: 90,
    },
    {
      id: 'gabinete',
      revitName: 'Gris Grafito / Melamina - Gabinete',
      label: { es: 'Gabinete inferior', en: 'Lower cabinet' },
      rgb: [82, 86, 92],
      shininess: 45,
      smoothness: 55,
    },
    {
      id: 'cromo',
      revitName: 'Cromo / Acero Inoxidable - Grifería',
      label: { es: 'Grifería y sifones', en: 'Faucets & traps' },
      rgb: [210, 215, 220],
      shininess: 115,
      smoothness: 85,
    },
    {
      id: 'oscuro',
      revitName: 'Gris Oscuro - Desagües y Zócalo',
      label: { es: 'Desagües y zócalo inferior', en: 'Drains & base plinth' },
      rgb: [50, 54, 58],
      shininess: 40,
      smoothness: 40,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];
    const modo: 'L' | 'straight' = raw.modo === 'straight' ? 'straight' : 'L';

    const prof = clampLengthWithNotice(
      raw.profundidad_meson,
      0.48,
      2.0,
      0.6,
      'profundidad_meson',
      'CLAMP_DEPTH',
      notices
    );
    const altura = clampLengthWithNotice(
      raw.altura_total,
      0.5,
      2.0,
      0.9,
      'altura_total',
      'CLAMP_HEIGHT',
      notices
    );

    const minAncho = modo === 'L' ? quantizeMeters(prof + 0.65) : 0.55;
    const ancho = clampLengthWithNotice(
      raw.ancho_total_x,
      minAncho,
      20.0,
      1.4,
      'ancho_total_x',
      'CLAMP_MIN_ARM_X',
      notices
    );

    const minLargo = modo === 'L' ? quantizeMeters(prof + 0.65) : Math.max(0.55, prof);
    const largo = clampLengthWithNotice(
      raw.largo_total_y,
      minLargo,
      20.0,
      1.58,
      'largo_total_y',
      'CLAMP_MIN_ARM_Y',
      notices
    );

    let maxBachas: number;
    if (modo === 'straight') {
      maxBachas = Math.max(1, Math.floor((ancho - 0.04) / BASIN_PITCH));
    } else {
      const capX = Math.max(1, Math.floor((ancho - prof - 0.01) / BASIN_PITCH));
      const capY = Math.max(1, Math.floor((largo - prof - 0.01) / BASIN_PITCH));
      maxBachas = capX + capY;
    }

    const bachas = clampIntWithNotice(
      raw.cantidad_bachas,
      1,
      maxBachas,
      3,
      'cantidad_bachas',
      'CLAMP_BASINS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      modo,
      ancho_total_x: ancho,
      largo_total_y: largo,
      profundidad_meson: prof,
      altura_total: altura,
      cantidad_bachas: bachas,
      Mostrar_Gabinete_Inferior:
        typeof raw.Mostrar_Gabinete_Inferior === 'boolean' ? raw.Mostrar_Gabinete_Inferior : true,
      Mostrar_Zocalo_Superior_Muro:
        typeof raw.Mostrar_Zocalo_Superior_Muro === 'boolean'
          ? raw.Mostrar_Zocalo_Superior_Muro
          : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const modo: 'L' | 'straight' = resolved.modo === 'straight' ? 'straight' : 'L';
    const anchoX = Number(resolved.ancho_total_x);
    const largoY = Number(resolved.largo_total_y);
    const prof = Number(resolved.profundidad_meson);
    const altura = Number(resolved.altura_total);
    const count = Number(resolved.cantidad_bachas);

    const xInt = quantizeMeters(anchoX - prof);
    const yInt = prof;
    const topDeckZIni = quantizeMeters(altura - 0.14);

    const placements = distributeBasins(modo, anchoX, largoY, prof, count);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];
    const connectors: MepConnectorSpec[] = [];

    const outerDeck: Array<[number, number]> =
      modo === 'L'
        ? [
            [0, 0],
            [anchoX, 0],
            [anchoX, largoY],
            [xInt, largoY],
            [xInt, yInt],
            [0, yInt],
          ]
        : [
            [0, 0],
            [anchoX, 0],
            [anchoX, yInt],
            [0, yInt],
          ];

    const holes: Loop2D[] = placements.map((b) => ({
      type: 'stadium',
      cx: b.bx,
      cy: b.by,
      rMinor: BASIN_R_INT,
      halfStraight: BASIN_HALF_STRAIGHT,
      orientation: b.orientation,
    }));

    primitives.push({
      kind: 'polygon',
      id: 'encimera',
      outer: outerDeck,
      holes,
      zIni: topDeckZIni,
      zFin: altura,
      materialId: 'mesada',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Encimera',
    });

    // Sanitary backsplash along walls (Yes/No)
    primitives.push({
      kind: 'box',
      id: 'zocalo_muro_sur',
      x1: 0,
      y1: 0,
      x2: anchoX,
      y2: 0.02,
      zIni: altura,
      zFin: altura + 0.08,
      materialId: 'mesada',
      lod: LOD_NO_COARSE,
      visibilityParamId: 'Mostrar_Zocalo_Superior_Muro',
      partRole: 'trim',
      subcategory: 'Encimera',
    });
    if (modo === 'L') {
      primitives.push({
        kind: 'box',
        id: 'zocalo_muro_der',
        x1: anchoX - 0.02,
        y1: 0.02,
        x2: anchoX,
        y2: largoY,
        zIni: altura,
        zFin: altura + 0.08,
        materialId: 'mesada',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Zocalo_Superior_Muro',
        partRole: 'trim',
        subcategory: 'Encimera',
      });
    }

    // Porcelain basins, drains, siphons, faucets
    placements.forEach((b, idx) => {
      const n = idx + 1;
      primitives.push({
        kind: 'stadium',
        id: `bacha_pared_${n}`,
        cx: b.bx,
        cy: b.by,
        rMinor: BASIN_R_INT + BASIN_WALL,
        halfStraight: BASIN_HALF_STRAIGHT,
        orientation: b.orientation,
        innerHole: { rMinor: BASIN_R_INT, halfStraight: BASIN_HALF_STRAIGHT },
        zIni: altura - 0.22,
        zFin: altura + 0.008,
        materialId: 'porcelana',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Bachas',
      });
      primitives.push({
        kind: 'stadium',
        id: `bacha_fondo_${n}`,
        cx: b.bx,
        cy: b.by,
        rMinor: BASIN_R_INT + BASIN_WALL,
        halfStraight: BASIN_HALF_STRAIGHT,
        orientation: b.orientation,
        zIni: altura - 0.24,
        zFin: altura - 0.22,
        materialId: 'porcelana',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Bachas',
      });
      primitives.push({
        kind: 'cylinder',
        id: `desague_${n}`,
        cx: b.bx,
        cy: b.by,
        radius: 0.032,
        zIni: altura - 0.22,
        zFin: altura - 0.215,
        materialId: 'oscuro',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Bachas',
      });
      primitives.push({
        kind: 'cylinder',
        id: `sifon_${n}`,
        cx: b.bx,
        cy: b.by,
        radius: 0.022,
        zIni: altura - 0.4,
        zFin: altura - 0.24,
        materialId: 'cromo',
        lod: LOD_SIPHON,
        partRole: 'fixture',
        subcategory: 'Griferia',
      });
      primitives.push({
        kind: 'revolve',
        id: `grifo_roseta_${n}`,
        profile: [
          [0, 0],
          [0.028, 0],
          [0.024, 0.008],
          [0.014, 0.014],
          [0, 0.014],
        ],
        axisOrigin: [b.gx, b.gy, altura],
        axisDirection: [0, 0, 1],
        angle: 2 * Math.PI,
        materialId: 'oscuro',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Griferia',
      });

      if (b.orientation === 'H') {
        primitives.push({
          kind: 'sweep',
          id: `grifo_cuello_${n}`,
          profile: { type: 'circle', cx: 0, cy: 0, radius: 0.011 },
          path: [
            { kind: 'line', start: [b.gx, b.gy, altura + 0.012], end: [b.gx, b.gy, altura + 0.145] },
            {
              kind: 'arc',
              start: [b.gx, b.gy, altura + 0.145],
              mid: [b.gx, quantizeMeters(b.gy + 0.065), quantizeMeters(altura + 0.21)],
              end: [b.gx, quantizeMeters(b.gy + 0.13), altura + 0.145],
            },
            {
              kind: 'line',
              start: [b.gx, quantizeMeters(b.gy + 0.13), altura + 0.145],
              end: [b.gx, quantizeMeters(b.gy + 0.13), altura + 0.115],
            },
          ],
          profilePlaneLocation: 'start',
          materialId: 'cromo',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Griferia',
        });
      } else {
        primitives.push({
          kind: 'sweep',
          id: `grifo_cuello_${n}`,
          profile: { type: 'circle', cx: 0, cy: 0, radius: 0.011 },
          path: [
            { kind: 'line', start: [b.gx, b.gy, altura + 0.012], end: [b.gx, b.gy, altura + 0.145] },
            {
              kind: 'arc',
              start: [b.gx, b.gy, altura + 0.145],
              mid: [quantizeMeters(b.gx - 0.065), b.gy, quantizeMeters(altura + 0.21)],
              end: [quantizeMeters(b.gx - 0.13), b.gy, altura + 0.145],
            },
            {
              kind: 'line',
              start: [quantizeMeters(b.gx - 0.13), b.gy, altura + 0.145],
              end: [quantizeMeters(b.gx - 0.13), b.gy, altura + 0.115],
            },
          ],
          profilePlaneLocation: 'start',
          materialId: 'cromo',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Griferia',
        });
      }

      // MEP Connectors per basin: sanitary drain at bottom of siphon + cold/hot water supplies at wall
      const supplyZ = quantizeMeters(Math.max(0.15, altura - 0.35));
      connectors.push({
        id: `mep_sanitary_${n}`,
        kind: 'sanitary',
        label: `Desagüe sanitario #${n}`,
        position: [b.bx, b.by, quantizeMeters(Math.max(0.1, altura - 0.4))],
        normal: [0, 0, -1],
        diameterMeters: 0.04,
      });
      if (b.orientation === 'H') {
        connectors.push(
          {
            id: `mep_cold_water_${n}`,
            kind: 'cold_water',
            label: `Agua fría #${n}`,
            position: [quantizeMeters(b.gx + 0.06), 0.02, supplyZ],
            normal: [0, -1, 0],
            diameterMeters: 0.015,
          },
          {
            id: `mep_hot_water_${n}`,
            kind: 'hot_water',
            label: `Agua caliente #${n}`,
            position: [quantizeMeters(b.gx - 0.06), 0.02, supplyZ],
            normal: [0, -1, 0],
            diameterMeters: 0.015,
          }
        );
      } else {
        connectors.push(
          {
            id: `mep_cold_water_${n}`,
            kind: 'cold_water',
            label: `Agua fría #${n}`,
            position: [quantizeMeters(anchoX - 0.02), quantizeMeters(b.gy + 0.06), supplyZ],
            normal: [1, 0, 0],
            diameterMeters: 0.015,
          },
          {
            id: `mep_hot_water_${n}`,
            kind: 'hot_water',
            label: `Agua caliente #${n}`,
            position: [quantizeMeters(anchoX - 0.02), quantizeMeters(b.gy - 0.06), supplyZ],
            normal: [1, 0, 0],
            diameterMeters: 0.015,
          }
        );
      }
    });

    // Recessed lower cabinet & plinth (Yes/No)
    const ret = 0.06;
    if (modo === 'L') {
      const gabOuter: Array<[number, number]> = [
        [0.02, 0],
        [anchoX, 0],
        [anchoX, largoY - 0.02],
        [xInt + ret, largoY - 0.02],
        [xInt + ret, yInt - ret],
        [0.02, yInt - ret],
      ];
      primitives.push({
        kind: 'polygon',
        id: 'zocalo_gabinete',
        outer: gabOuter,
        zIni: 0,
        zFin: 0.1,
        materialId: 'oscuro',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Gabinete_Inferior',
        partRole: 'trim',
        subcategory: 'Gabinete',
      });
      primitives.push({
        kind: 'polygon',
        id: 'cuerpo_gabinete',
        outer: gabOuter,
        zIni: 0.1,
        zFin: topDeckZIni,
        materialId: 'gabinete',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Gabinete_Inferior',
        partRole: 'panel',
        subcategory: 'Gabinete',
      });
      symbolicLines.push(
        {
          kind: 'line',
          id: 'sym_gabinete_proy_x',
          x1: 0.02,
          y1: yInt - ret,
          x2: xInt + ret,
          y2: yInt - ret,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Mostrar_Gabinete_Inferior',
        },
        {
          kind: 'line',
          id: 'sym_gabinete_proy_y',
          x1: xInt + ret,
          y1: yInt - ret,
          x2: xInt + ret,
          y2: largoY - 0.02,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Mostrar_Gabinete_Inferior',
        }
      );
    } else {
      primitives.push({
        kind: 'box',
        id: 'zocalo_gabinete',
        x1: 0.02,
        y1: 0,
        x2: anchoX - 0.02,
        y2: prof - ret,
        zIni: 0,
        zFin: 0.1,
        materialId: 'oscuro',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Gabinete_Inferior',
        partRole: 'trim',
        subcategory: 'Gabinete',
      });
      primitives.push({
        kind: 'box',
        id: 'cuerpo_gabinete',
        x1: 0.02,
        y1: 0,
        x2: anchoX - 0.02,
        y2: prof - ret,
        zIni: 0.1,
        zFin: topDeckZIni,
        materialId: 'gabinete',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Gabinete_Inferior',
        partRole: 'panel',
        subcategory: 'Gabinete',
      });
      symbolicLines.push({
        kind: 'line',
        id: 'sym_gabinete_proy_frente',
        x1: 0.02,
        y1: prof - ret,
        x2: anchoX - 0.02,
        y2: prof - ret,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Gabinete_Inferior',
      });
    }

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);
    const infoParams = [
      { revitName: 'Info_Ancho_Total_X', meters: anchoX },
      ...(modo === 'L' ? [{ revitName: 'Info_Largo_Total_Y', meters: largoY }] : []),
      { revitName: 'Info_Profundidad_Meson', meters: prof },
      { revitName: 'Info_Altura_Total', meters: altura },
    ];

    const model: ModelIR = {
      templateId: this.id,
      typeName:
        modo === 'L'
          ? `Lavamanos en L ${anchoX.toFixed(2)}x${largoY.toFixed(2)}x${altura.toFixed(2)}m (${count})`
          : `Lavamanos Recto ${anchoX.toFixed(2)}x${prof.toFixed(2)}x${altura.toFixed(2)}m (${count})`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      connectors,
      materials,
      infoParams,
      visibilityParams: [
        {
          id: 'Mostrar_Gabinete_Inferior',
          revitName: 'Mostrar_Gabinete_Inferior',
          defaultValue: Boolean(resolved.Mostrar_Gabinete_Inferior),
        },
        {
          id: 'Mostrar_Zocalo_Superior_Muro',
          revitName: 'Mostrar_Zocalo_Superior_Muro',
          defaultValue: Boolean(resolved.Mostrar_Zocalo_Superior_Muro),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Lavamanos público ${modo === 'L' ? 'en L' : 'recto'} con ${count} bacha(s) ovalada(s)`,
        typeComments: 'Generado por MuebleGen para Revit 2024–2027 (dimensiones horneadas)',
      },
      fullBounds: computeBounds(primitives),
      activeBounds: computeBounds(primitives, (p) =>
        evalVisibilityParam(p.visibilityParamId, resolved, [])
      ),
    };

    return validateModelIR(model);
  },
};
