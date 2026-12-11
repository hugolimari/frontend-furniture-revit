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
import { clampLengthWithNotice } from './helpers';

const LOD_FULL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };
const LOD_NO_COARSE: LodVisibility = { coarse: false, medium: true, fine: true, plan: true };
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };

function makeRectLoop(x1: number, y1: number, x2: number, y2: number): Array<[number, number]> {
  return [
    [x1, y1],
    [x1, y2],
    [x2, y2],
    [x2, y1],
  ];
}

function addXFrontBay(
  primitives: SolidPrimitive[],
  symbolicLines: SymbolicLine2D[],
  prefix: string,
  x1: number,
  x2: number,
  yFace: number,
  zLow: number,
  zHigh: number,
  withDrawer: boolean
): void {
  const w = x2 - x1;
  if (w < 0.08) return;

  const doorTop = withDrawer ? zHigh - 0.16 : zHigh - 0.004;
  if (withDrawer) {
    const dz1 = doorTop + 0.004;
    const dz2 = zHigh - 0.003;
    primitives.push({
      kind: 'box',
      id: `cajon_${prefix}`,
      x1: x1 + 0.003,
      y1: yFace,
      x2: x2 - 0.003,
      y2: yFace + 0.018,
      zIni: dz1,
      zFin: dz2,
      materialId: 'frentes',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Frentes',
    });
    const hw = Math.min(0.14, w * 0.4);
    const cx = (x1 + x2) * 0.5;
    primitives.push({
      kind: 'box',
      id: `tirador_cajon_${prefix}`,
      x1: cx - hw * 0.5,
      y1: yFace + 0.018,
      x2: cx + hw * 0.5,
      y2: yFace + 0.032,
      zIni: (dz1 + dz2) * 0.5 - 0.006,
      zFin: (dz1 + dz2) * 0.5 + 0.006,
      materialId: 'tarja',
      lod: LOD_NO_COARSE,
      partRole: 'hardware',
      subcategory: 'Herrajes',
    });
  }

  const z1 = zLow + 0.003;
  const z2 = doorTop - 0.003;
  const zMid = (z1 + z2) * 0.5;
  const handleHalf = Math.min(0.07, Math.max(0.025, (z2 - z1) * 0.15));

  if (w <= 0.56) {
    const dx1 = x1 + 0.003;
    const dx2 = x2 - 0.003;
    const doorW = dx2 - dx1;
    primitives.push({
      kind: 'box',
      id: `puerta_baja_${prefix}`,
      x1: dx1,
      y1: yFace,
      x2: dx2,
      y2: yFace + 0.018,
      zIni: z1,
      zFin: z2,
      materialId: 'frentes',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Puertas',
    });
    primitives.push({
      kind: 'cylinder',
      id: `tirador_bajo_${prefix}`,
      cx: dx2 - 0.035,
      cy: yFace + 0.026,
      radius: 0.006,
      zIni: zMid - handleHalf,
      zFin: zMid + handleHalf,
      materialId: 'tarja',
      lod: LOD_NO_COARSE,
      partRole: 'hardware',
      subcategory: 'Herrajes',
    });
    symbolicLines.push(
      {
        kind: 'line',
        id: `sym_hoja_${prefix}`,
        x1: dx1,
        y1: yFace,
        x2: dx1,
        y2: yFace + doorW,
        z: 0,
        subcategory: 'Abatimiento_2D',
      },
      {
        kind: 'arc',
        id: `sym_arco_${prefix}`,
        cx: dx1,
        cy: yFace,
        radius: doorW,
        angIni: 0,
        angFin: Math.PI / 2,
        z: 0,
        subcategory: 'Abatimiento_2D',
      }
    );
  } else {
    const xMid = (x1 + x2) * 0.5;
    const lx1 = x1 + 0.003;
    const lx2 = xMid - 0.0015;
    const rx1 = xMid + 0.0015;
    const rx2 = x2 - 0.003;
    const lw = lx2 - lx1;
    const rw = rx2 - rx1;

    primitives.push(
      {
        kind: 'box',
        id: `puerta_baja_${prefix}_izq`,
        x1: lx1,
        y1: yFace,
        x2: lx2,
        y2: yFace + 0.018,
        zIni: z1,
        zFin: z2,
        materialId: 'frentes',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Puertas',
      },
      {
        kind: 'cylinder',
        id: `tirador_bajo_${prefix}_izq`,
        cx: lx2 - 0.03,
        cy: yFace + 0.026,
        radius: 0.006,
        zIni: zMid - handleHalf,
        zFin: zMid + handleHalf,
        materialId: 'tarja',
        lod: LOD_NO_COARSE,
        partRole: 'hardware',
        subcategory: 'Herrajes',
      },
      {
        kind: 'box',
        id: `puerta_baja_${prefix}_der`,
        x1: rx1,
        y1: yFace,
        x2: rx2,
        y2: yFace + 0.018,
        zIni: z1,
        zFin: z2,
        materialId: 'frentes',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Puertas',
      },
      {
        kind: 'cylinder',
        id: `tirador_bajo_${prefix}_der`,
        cx: rx1 + 0.03,
        cy: yFace + 0.026,
        radius: 0.006,
        zIni: zMid - handleHalf,
        zFin: zMid + handleHalf,
        materialId: 'tarja',
        lod: LOD_NO_COARSE,
        partRole: 'hardware',
        subcategory: 'Herrajes',
      }
    );

    symbolicLines.push(
      {
        kind: 'line',
        id: `sym_hoja_${prefix}_izq`,
        x1: lx1,
        y1: yFace,
        x2: lx1,
        y2: yFace + lw,
        z: 0,
        subcategory: 'Abatimiento_2D',
      },
      {
        kind: 'arc',
        id: `sym_arco_${prefix}_izq`,
        cx: lx1,
        cy: yFace,
        radius: lw,
        angIni: 0,
        angFin: Math.PI / 2,
        z: 0,
        subcategory: 'Abatimiento_2D',
      },
      {
        kind: 'line',
        id: `sym_hoja_${prefix}_der`,
        x1: rx2,
        y1: yFace,
        x2: rx2,
        y2: yFace + rw,
        z: 0,
        subcategory: 'Abatimiento_2D',
      },
      {
        kind: 'arc',
        id: `sym_arco_${prefix}_der`,
        cx: rx2,
        cy: yFace,
        radius: rw,
        angIni: Math.PI / 2,
        angFin: Math.PI,
        z: 0,
        subcategory: 'Abatimiento_2D',
      }
    );
  }
}

function addSinkBasin(
  primitives: SolidPrimitive[],
  idx: number,
  sx1: number,
  sy1: number,
  sx2: number,
  sy2: number,
  altura: number
): void {
  const wall = 0.014;
  const zBot = quantizeMeters(altura - 0.2);
  const zFloor = quantizeMeters(zBot + 0.014);
  const zTop = quantizeMeters(altura + 0.005);

  // Outer stainless steel rim (overlap lip on countertop)
  const rimPad = 0.018;
  primitives.push({
    kind: 'polygon',
    id: `tarja_borde_${idx}`,
    outer: [
      [sx1 - rimPad, sy1 - rimPad],
      [sx2 + rimPad, sy1 - rimPad],
      [sx2 + rimPad, sy2 + rimPad],
      [sx1 - rimPad, sy2 + rimPad],
    ],
    holes: [{ type: 'points', points: makeRectLoop(sx1, sy1, sx2, sy2) }],
    zIni: altura,
    zFin: zTop,
    materialId: 'tarja',
    lod: LOD_FULL,
    partRole: 'fixture',
    subcategory: 'Tarja',
  });

  // 4 basin walls + bottom + drain
  primitives.push(
    {
      kind: 'box',
      id: `tarja_pared_izq_${idx}`,
      x1: sx1 - wall,
      y1: sy1 - wall,
      x2: sx1,
      y2: sy2 + wall,
      zIni: zBot,
      zFin: altura,
      materialId: 'tarja',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    },
    {
      kind: 'box',
      id: `tarja_pared_der_${idx}`,
      x1: sx2,
      y1: sy1 - wall,
      x2: sx2 + wall,
      y2: sy2 + wall,
      zIni: zBot,
      zFin: altura,
      materialId: 'tarja',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    },
    {
      kind: 'box',
      id: `tarja_pared_tras_${idx}`,
      x1: sx1,
      y1: sy1 - wall,
      x2: sx2,
      y2: sy1,
      zIni: zBot,
      zFin: altura,
      materialId: 'tarja',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    },
    {
      kind: 'box',
      id: `tarja_pared_frente_${idx}`,
      x1: sx1,
      y1: sy2,
      x2: sx2,
      y2: sy2 + wall,
      zIni: zBot,
      zFin: altura,
      materialId: 'tarja',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    },
    {
      kind: 'box',
      id: `tarja_fondo_${idx}`,
      x1: sx1 - wall,
      y1: sy1 - wall,
      x2: sx2 + wall,
      y2: sy2 + wall,
      zIni: zBot,
      zFin: zFloor,
      materialId: 'tarja',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    },
    {
      kind: 'cylinder',
      id: `tarja_desague_${idx}`,
      cx: (sx1 + sx2) * 0.5,
      cy: (sy1 + sy2) * 0.5,
      radius: 0.032,
      zIni: zFloor,
      zFin: zFloor + 0.006,
      materialId: 'zocalo',
      lod: LOD_FULL,
      partRole: 'fixture',
      subcategory: 'Tarja',
    }
  );
}

export const cocinaModularTemplate: TemplateDefinition = {
  id: 'cocina_modular',
  version: 1,
  label: {
    es: 'Cocina Integral Modular (Recta / en L)',
    en: 'Modular Kitchen Run (Straight / L-Shape)',
  },
  description: {
    es: 'Módulo bajo con zócalo sanitario retranqueado, tarja simple/doble, grifería, cajoneras y alacena superior opcional.',
    en: 'Base kitchen cabinetry with recessed toe-kick, single/double sink cutout, gooseneck faucet, modulated doors/drawers, and optional wall cabinets.',
  },
  defaultCategory: 'OST_Casework',
  viewportHint: {
    usageDirection: [-0.85, 0.9, 0.72],
    frontSideLabel: '+Y',
  },
  params: [
    {
      id: 'modo',
      kind: 'enum',
      label: { es: 'Configuración', en: 'Layout mode' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 'straight',
      options: [
        { value: 'straight', label: { es: 'Lineal (Recta)', en: 'Straight' } },
        { value: 'L', label: { es: 'En L', en: 'L-Shape' } },
      ],
    },
    {
      id: 'ancho_total_x',
      kind: 'number',
      label: { es: 'Ancho total X', en: 'Total width X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Total_X',
      defaultValue: 2.4,
      min: 1.2,
      max: 4.8,
      step: 0.05,
    },
    {
      id: 'largo_total_y',
      kind: 'number',
      label: { es: 'Largo total Y', en: 'Total length Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Total_Y',
      defaultValue: 1.8,
      min: 1.35,
      max: 4.2,
      step: 0.05,
      visibleWhen: { modo: 'L' },
    },
    {
      id: 'profundidad_bajo',
      kind: 'number',
      label: { es: 'Profundidad módulo bajo', en: 'Base counter depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Bajo',
      defaultValue: 0.62,
      min: 0.55,
      max: 0.8,
      step: 0.02,
    },
    {
      id: 'altura_cubierta',
      kind: 'number',
      label: { es: 'Altura de cubierta', en: 'Countertop height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Cubierta',
      defaultValue: 0.9,
      min: 0.82,
      max: 0.98,
      step: 0.01,
    },
    {
      id: 'altura_alacena',
      kind: 'number',
      label: { es: 'Altura de alacena', en: 'Wall cabinet height' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 0.72,
      min: 0.45,
      max: 1.05,
      step: 0.05,
      visibleWhen: { Mostrar_Alacena_Superior: true },
    },
    {
      id: 'tipo_tarja',
      kind: 'enum',
      label: { es: 'Tipo de tarja', en: 'Sink type' },
      group: { es: 'Equipamiento', en: 'Fixtures' },
      revitBinding: 'structural',
      defaultValue: 'simple',
      options: [
        { value: 'simple', label: { es: 'Simple (1 tina)', en: 'Single basin' } },
        { value: 'doble', label: { es: 'Doble (2 tinas)', en: 'Double basin' } },
      ],
    },
    {
      id: 'Mostrar_Alacena_Superior',
      kind: 'boolean',
      label: { es: 'Mostrar alacena superior', en: 'Show wall cabinets' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Alacena_Superior',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Zocalo',
      kind: 'boolean',
      label: { es: 'Mostrar zócalo sanitario', en: 'Show recessed toe-kick' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Zocalo',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Salpicadero',
      kind: 'boolean',
      label: { es: 'Mostrar salpicadero muro', en: 'Show backsplash' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Salpicadero',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'casco',
      revitName: 'Melamina Blanca Mate - Cascos Cocina',
      label: { es: 'Cascos interiores', en: 'Cabinet carcasses' },
      rgb: [240, 242, 245],
      shininess: 35,
      smoothness: 62,
    },
    {
      id: 'frentes',
      revitName: 'Roble Natural - Frentes y Puertas',
      label: { es: 'Puertas y cajones', en: 'Doors & drawers' },
      rgb: [206, 174, 134],
      shininess: 45,
      smoothness: 55,
    },
    {
      id: 'cubierta',
      revitName: 'Cuarzo Claro - Cubierta Cocina',
      label: { es: 'Cubierta y salpicadero', en: 'Countertop & backsplash' },
      rgb: [232, 229, 222],
      shininess: 90,
      smoothness: 88,
    },
    {
      id: 'tarja',
      revitName: 'Acero Inoxidable Cepillado - Tarja y Grifería',
      label: { es: 'Tarja, grifería y tiradores', en: 'Sink, faucet & hardware' },
      rgb: [196, 202, 208],
      shininess: 105,
      smoothness: 80,
    },
    {
      id: 'zocalo',
      revitName: 'Aluminio Gris Antracita - Zócalo',
      label: { es: 'Zócalo sanitario', en: 'Toe-kick plinth' },
      rgb: [62, 66, 72],
      shininess: 80,
      smoothness: 70,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];
    const modo: 'L' | 'straight' = raw.modo === 'L' ? 'L' : 'straight';
    const tipoTarja: 'simple' | 'doble' = raw.tipo_tarja === 'doble' ? 'doble' : 'simple';

    const prof = clampLengthWithNotice(
      raw.profundidad_bajo,
      0.48,
      1.5,
      0.62,
      'profundidad_bajo',
      'CLAMP_DEPTH',
      notices
    );
    const altura = clampLengthWithNotice(
      raw.altura_cubierta,
      0.7,
      1.5,
      0.9,
      'altura_cubierta',
      'CLAMP_HEIGHT',
      notices
    );
    const alturaAlacena = clampLengthWithNotice(
      raw.altura_alacena,
      0.35,
      2.0,
      0.72,
      'altura_alacena',
      'CLAMP_WALL_CAB_HEIGHT',
      notices
    );

    const minArmX = tipoTarja === 'doble' ? 0.95 : 0.75;
    const minAncho = modo === 'L' ? quantizeMeters(prof + minArmX) : Math.max(0.85, minArmX);
    const ancho = clampLengthWithNotice(
      raw.ancho_total_x,
      minAncho,
      20.0,
      2.4,
      'ancho_total_x',
      'CLAMP_MIN_WIDTH',
      notices
    );

    const minLargo = modo === 'L' ? quantizeMeters(prof + 0.75) : Math.max(0.85, prof);
    const largo = clampLengthWithNotice(
      raw.largo_total_y,
      minLargo,
      20.0,
      1.8,
      'largo_total_y',
      'CLAMP_MIN_LENGTH_Y',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      modo,
      ancho_total_x: ancho,
      largo_total_y: largo,
      profundidad_bajo: prof,
      altura_cubierta: altura,
      altura_alacena: alturaAlacena,
      tipo_tarja: tipoTarja,
      Mostrar_Alacena_Superior:
        typeof raw.Mostrar_Alacena_Superior === 'boolean' ? raw.Mostrar_Alacena_Superior : true,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
      Mostrar_Salpicadero:
        typeof raw.Mostrar_Salpicadero === 'boolean' ? raw.Mostrar_Salpicadero : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const modo: 'L' | 'straight' = resolved.modo === 'L' ? 'L' : 'straight';
    const tipoTarja: 'simple' | 'doble' = resolved.tipo_tarja === 'doble' ? 'doble' : 'simple';
    const anchoX = Number(resolved.ancho_total_x);
    const largoY = Number(resolved.largo_total_y);
    const prof = Number(resolved.profundidad_bajo);
    const altura = Number(resolved.altura_cubierta);
    const altAlacena = Number(resolved.altura_alacena);

    const zocH = 0.1;
    const topThick = 0.04;
    const bodyTopZ = quantizeMeters(altura - topThick);
    const retZoc = 0.06;
    const retBody = 0.02;
    const xInt = quantizeMeters(anchoX - prof);
    const xArmEnd = modo === 'L' ? xInt : anchoX;

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Adjustable cabinet feet (always visible so hiding toe-kick never floats carcass)
    const footCoords: Array<[number, number]> = [
      [0.06, 0.06],
      [0.06, prof - retZoc - 0.04],
      [anchoX - 0.06, 0.06],
      [modo === 'L' ? xInt + retZoc + 0.04 : anchoX - 0.06, prof - retZoc - 0.04],
    ];
    if (modo === 'L') {
      footCoords.push(
        [xInt + retZoc + 0.04, largoY - 0.06],
        [anchoX - 0.06, largoY - 0.06]
      );
    }
    footCoords.forEach(([fx, fy], idx) => {
      primitives.push({
        kind: 'cylinder',
        id: `pata_niveladora_${idx + 1}`,
        cx: fx,
        cy: fy,
        radius: 0.02,
        zIni: 0,
        zFin: zocH,
        materialId: 'zocalo',
        lod: LOD_NO_PLAN,
        partRole: 'hardware',
        subcategory: 'Herrajes',
      });
    });

    // 2. Recessed sanitary toe-kick + base carcass
    if (modo === 'straight') {
      primitives.push(
        {
          kind: 'box',
          id: 'zocalo_bajo',
          x1: 0.02,
          y1: 0,
          x2: anchoX - 0.02,
          y2: prof - retZoc,
          zIni: 0,
          zFin: zocH,
          materialId: 'zocalo',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Zocalo',
          partRole: 'trim',
          subcategory: 'Zocalo',
        },
        {
          kind: 'box',
          id: 'casco_bajo',
          x1: 0,
          y1: 0,
          x2: anchoX,
          y2: prof - retBody,
          zIni: zocH,
          zFin: bodyTopZ,
          materialId: 'casco',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Mueble_Bajo',
        }
      );
    } else {
      const zocOuter: Array<[number, number]> = [
        [0.02, 0],
        [anchoX, 0],
        [anchoX, largoY - 0.02],
        [xInt + retZoc, largoY - 0.02],
        [xInt + retZoc, prof - retZoc],
        [0.02, prof - retZoc],
      ];
      const bodyOuter: Array<[number, number]> = [
        [0, 0],
        [anchoX, 0],
        [anchoX, largoY],
        [xInt + retBody, largoY],
        [xInt + retBody, prof - retBody],
        [0, prof - retBody],
      ];
      primitives.push(
        {
          kind: 'polygon',
          id: 'zocalo_bajo',
          outer: zocOuter,
          zIni: 0,
          zFin: zocH,
          materialId: 'zocalo',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Zocalo',
          partRole: 'trim',
          subcategory: 'Zocalo',
        },
        {
          kind: 'polygon',
          id: 'casco_bajo',
          outer: bodyOuter,
          zIni: zocH,
          zFin: bodyTopZ,
          materialId: 'casco',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Mueble_Bajo',
        }
      );
    }

    // 3. Sink placement & countertop polygon with rectangular cutout hole(s)
    const sinkSpanW = tipoTarja === 'doble' ? 0.71 : 0.48;
    const halfSink = sinkSpanW * 0.5;
    const minSinkCx = 0.08 + halfSink;
    const maxSinkCx = xArmEnd - 0.08 - halfSink;
    const sinkCx = quantizeMeters(
      Math.min(maxSinkCx, Math.max(minSinkCx, xArmEnd * 0.45))
    );
    const sy1 = quantizeMeters(Math.max(0.1, prof * 0.18));
    const sy2 = quantizeMeters(Math.min(prof - 0.07, sy1 + 0.38));

    const holes: Loop2D[] = [];
    if (tipoTarja === 'simple') {
      const sx1 = quantizeMeters(sinkCx - 0.24);
      const sx2 = quantizeMeters(sinkCx + 0.24);
      holes.push({ type: 'points', points: makeRectLoop(sx1, sy1, sx2, sy2) });
      addSinkBasin(primitives, 1, sx1, sy1, sx2, sy2, altura);
    } else {
      const l1 = quantizeMeters(sinkCx - 0.355);
      const l2 = quantizeMeters(sinkCx - 0.025);
      const r1 = quantizeMeters(sinkCx + 0.025);
      const r2 = quantizeMeters(sinkCx + 0.355);
      holes.push(
        { type: 'points', points: makeRectLoop(l1, sy1, l2, sy2) },
        { type: 'points', points: makeRectLoop(r1, sy1, r2, sy2) }
      );
      addSinkBasin(primitives, 1, l1, sy1, l2, sy2, altura);
      addSinkBasin(primitives, 2, r1, sy1, r2, sy2, altura);
    }

    const outerDeck: Array<[number, number]> =
      modo === 'L'
        ? [
            [0, 0],
            [anchoX, 0],
            [anchoX, largoY],
            [xInt, largoY],
            [xInt, prof],
            [0, prof],
          ]
        : [
            [0, 0],
            [anchoX, 0],
            [anchoX, prof],
            [0, prof],
          ];

    primitives.push({
      kind: 'polygon',
      id: 'cubierta_cocina',
      outer: outerDeck,
      holes,
      zIni: bodyTopZ,
      zFin: altura,
      materialId: 'cubierta',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Cubierta',
    });

    // 4. Kitchen curved gooseneck faucet (revolve escutcheon + 3D arc sweep)
    const gx = sinkCx;
    const gy = quantizeMeters(sy1 - 0.05);
    primitives.push(
      {
        kind: 'revolve',
        id: 'grifo_roseta',
        profile: [
          [0, 0],
          [0.026, 0],
          [0.022, 0.009],
          [0.014, 0.016],
          [0, 0.016],
        ],
        axisOrigin: [gx, gy, altura],
        axisDirection: [0, 0, 1],
        angle: 2 * Math.PI,
        materialId: 'tarja',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Tarja',
      },
      {
        kind: 'sweep',
        id: 'grifo_cuello',
        profile: { type: 'circle', cx: 0, cy: 0, radius: 0.012 },
        path: [
          {
            kind: 'line',
            start: [gx, gy, quantizeMeters(altura + 0.015)],
            end: [gx, gy, quantizeMeters(altura + 0.183)],
          },
          {
            kind: 'arc',
            start: [gx, gy, quantizeMeters(altura + 0.183)],
            mid: [gx, quantizeMeters(gy + 0.085), quantizeMeters(altura + 0.268)],
            end: [gx, quantizeMeters(gy + 0.17), quantizeMeters(altura + 0.183)],
          },
          {
            kind: 'line',
            start: [gx, quantizeMeters(gy + 0.17), quantizeMeters(altura + 0.183)],
            end: [gx, quantizeMeters(gy + 0.17), quantizeMeters(altura + 0.145)],
          },
        ],
        profilePlaneLocation: 'start',
        materialId: 'tarja',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Tarja',
      }
    );

    // 5. Wall backsplash (Mostrar_Salpicadero)
    primitives.push({
      kind: 'box',
      id: 'salpicadero_sur',
      x1: 0,
      y1: 0,
      x2: anchoX,
      y2: 0.02,
      zIni: altura,
      zFin: altura + 0.1,
      materialId: 'cubierta',
      lod: LOD_NO_COARSE,
      visibilityParamId: 'Mostrar_Salpicadero',
      partRole: 'trim',
      subcategory: 'Cubierta',
    });
    if (modo === 'L') {
      primitives.push({
        kind: 'box',
        id: 'salpicadero_der',
        x1: anchoX - 0.02,
        y1: 0.02,
        x2: anchoX,
        y2: largoY,
        zIni: altura,
        zFin: altura + 0.1,
        materialId: 'cubierta',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Salpicadero',
        partRole: 'trim',
        subcategory: 'Cubierta',
      });
    }

    // 6. Modulated lower doors and drawers along X-arm
    const yFaceX = quantizeMeters(prof - retBody);
    const sinkBayX1 = quantizeMeters(sinkCx - halfSink - 0.02);
    const sinkBayX2 = quantizeMeters(sinkCx + halfSink + 0.02);

    const leftAvail = sinkBayX1 - 0.01;
    const rightAvail = xArmEnd - 0.01 - sinkBayX2;

    if (leftAvail >= 0.26) {
      const nLeft = Math.max(1, Math.round(leftAvail / 0.52));
      const stepL = leftAvail / nLeft;
      for (let i = 0; i < nLeft; i++) {
        addXFrontBay(
          primitives,
          symbolicLines,
          `izq_${i}`,
          0.01 + i * stepL,
          0.01 + (i + 1) * stepL,
          yFaceX,
          zocH,
          bodyTopZ,
          true
        );
      }
    }

    // Under-sink bay (false top fascia + doors)
    const sinkBayLeft = leftAvail >= 0.26 ? sinkBayX1 : 0.01;
    const sinkBayRight = rightAvail >= 0.26 ? sinkBayX2 : xArmEnd - 0.01;
    primitives.push({
      kind: 'box',
      id: 'frente_falso_tarja',
      x1: sinkBayLeft + 0.003,
      y1: yFaceX,
      x2: sinkBayRight - 0.003,
      y2: yFaceX + 0.018,
      zIni: bodyTopZ - 0.16 + 0.004,
      zFin: bodyTopZ - 0.003,
      materialId: 'frentes',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Frentes',
    });
    addXFrontBay(
      primitives,
      symbolicLines,
      'tarja',
      sinkBayLeft,
      sinkBayRight,
      yFaceX,
      zocH,
      bodyTopZ - 0.16,
      false
    );

    if (rightAvail >= 0.26) {
      const nRight = Math.max(1, Math.round(rightAvail / 0.52));
      const stepR = rightAvail / nRight;
      for (let i = 0; i < nRight; i++) {
        addXFrontBay(
          primitives,
          symbolicLines,
          `der_${i}`,
          sinkBayX2 + i * stepR,
          sinkBayX2 + (i + 1) * stepR,
          yFaceX,
          zocH,
          bodyTopZ,
          true
        );
      }
    }

    // Y-arm modulated doors/drawers in L-mode
    if (modo === 'L') {
      const yStart = prof;
      const yLen = largoY - yStart - 0.01;
      const xFaceY = quantizeMeters(xInt + retBody);
      if (yLen >= 0.3) {
        const nYBays = Math.max(1, Math.round(yLen / 0.55));
        const stepY = yLen / nYBays;
        for (let i = 0; i < nYBays; i++) {
          const by1 = yStart + i * stepY;
          const by2 = yStart + (i + 1) * stepY;
          const doorTop = bodyTopZ - 0.16;
          primitives.push({
            kind: 'box',
            id: `cajon_y_${i}`,
            x1: xFaceY - 0.018,
            y1: by1 + 0.003,
            x2: xFaceY,
            y2: by2 - 0.003,
            zIni: doorTop + 0.004,
            zFin: bodyTopZ - 0.003,
            materialId: 'frentes',
            lod: LOD_FULL,
            partRole: 'panel',
            subcategory: 'Frentes',
          });
          primitives.push({
            kind: 'box',
            id: `puerta_baja_y_${i}`,
            x1: xFaceY - 0.018,
            y1: by1 + 0.003,
            x2: xFaceY,
            y2: by2 - 0.003,
            zIni: zocH + 0.003,
            zFin: doorTop - 0.003,
            materialId: 'frentes',
            lod: LOD_FULL,
            partRole: 'panel',
            subcategory: 'Puertas',
          });
          const hyMid = (by1 + by2) * 0.5;
          primitives.push({
            kind: 'cylinder',
            id: `tirador_y_${i}`,
            cx: xFaceY - 0.026,
            cy: by2 - 0.04,
            radius: 0.006,
            zIni: (zocH + doorTop) * 0.5 - 0.05,
            zFin: (zocH + doorTop) * 0.5 + 0.05,
            materialId: 'tarja',
            lod: LOD_NO_COARSE,
            partRole: 'hardware',
            subcategory: 'Herrajes',
          });
          const leafW = Math.min(0.55, by2 - by1 - 0.006);
          symbolicLines.push(
            {
              kind: 'line',
              id: `sym_hoja_y_${i}`,
              x1: xFaceY,
              y1: by1 + 0.003,
              x2: xFaceY - leafW,
              y2: by1 + 0.003,
              z: 0,
              subcategory: 'Abatimiento_2D',
            },
            {
              kind: 'arc',
              id: `sym_arco_y_${i}`,
              cx: xFaceY,
              cy: by1 + 0.003,
              radius: leafW,
              angIni: Math.PI / 2,
              angFin: Math.PI,
              z: 0,
              subcategory: 'Abatimiento_2D',
            }
          );
          // Avoid unused var warning in strict TS
          void hyMid;
        }
      }
    }

    // 7. Upper wall cabinets (Mostrar_Alacena_Superior)
    const alacZIni = quantizeMeters(altura + 0.55);
    const alacZFin = quantizeMeters(alacZIni + altAlacena);
    const alacProf = 0.34;
    const xAlacEnd = modo === 'L' ? quantizeMeters(anchoX - alacProf) : anchoX;

    primitives.push({
      kind: 'box',
      id: 'alacena_casco_x',
      x1: 0,
      y1: 0,
      x2: anchoX,
      y2: alacProf,
      zIni: alacZIni,
      zFin: alacZFin,
      materialId: 'casco',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Alacena_Superior',
      partRole: 'panel',
      subcategory: 'Alacena',
    });

    const nAlacX = Math.max(2, Math.round(xAlacEnd / 0.52));
    const stepAlacX = xAlacEnd / nAlacX;
    for (let i = 0; i < nAlacX; i++) {
      const ax1 = i * stepAlacX + 0.003;
      const ax2 = (i + 1) * stepAlacX - 0.003;
      primitives.push(
        {
          kind: 'box',
          id: `puerta_alacena_x_${i}`,
          x1: ax1,
          y1: alacProf,
          x2: ax2,
          y2: alacProf + 0.018,
          zIni: alacZIni + 0.003,
          zFin: alacZFin - 0.003,
          materialId: 'frentes',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Alacena_Superior',
          partRole: 'panel',
          subcategory: 'Alacena',
        },
        {
          kind: 'cylinder',
          id: `tirador_alacena_x_${i}`,
          cx: ax2 - 0.03,
          cy: alacProf + 0.026,
          radius: 0.005,
          zIni: alacZIni + 0.04,
          zFin: Math.min(alacZFin - 0.04, alacZIni + 0.16),
          materialId: 'tarja',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Alacena_Superior',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );
    }

    if (modo === 'L') {
      primitives.push({
        kind: 'box',
        id: 'alacena_casco_y',
        x1: anchoX - alacProf,
        y1: alacProf,
        x2: anchoX,
        y2: largoY,
        zIni: alacZIni,
        zFin: alacZFin,
        materialId: 'casco',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Alacena_Superior',
        partRole: 'panel',
        subcategory: 'Alacena',
      });
      const nAlacY = Math.max(1, Math.round((largoY - alacProf) / 0.52));
      const stepAlacY = (largoY - alacProf) / nAlacY;
      for (let i = 0; i < nAlacY; i++) {
        const ay1 = alacProf + i * stepAlacY + 0.003;
        const ay2 = alacProf + (i + 1) * stepAlacY - 0.003;
        primitives.push(
          {
            kind: 'box',
            id: `puerta_alacena_y_${i}`,
            x1: anchoX - alacProf - 0.018,
            y1: ay1,
            x2: anchoX - alacProf,
            y2: ay2,
            zIni: alacZIni + 0.003,
            zFin: alacZFin - 0.003,
            materialId: 'frentes',
            lod: LOD_NO_PLAN,
            visibilityParamId: 'Mostrar_Alacena_Superior',
            partRole: 'panel',
            subcategory: 'Alacena',
          },
          {
            kind: 'cylinder',
            id: `tirador_alacena_y_${i}`,
            cx: anchoX - alacProf - 0.026,
            cy: ay1 + 0.03,
            radius: 0.005,
            zIni: alacZIni + 0.04,
            zFin: Math.min(alacZFin - 0.04, alacZIni + 0.16),
            materialId: 'tarja',
            lod: LOD_NO_PLAN,
            visibilityParamId: 'Mostrar_Alacena_Superior',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );
      }

      symbolicLines.push(
        {
          kind: 'line',
          id: 'sym_alacena_proy_x',
          x1: 0,
          y1: alacProf,
          x2: anchoX - alacProf,
          y2: alacProf,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Mostrar_Alacena_Superior',
        },
        {
          kind: 'line',
          id: 'sym_alacena_proy_y',
          x1: anchoX - alacProf,
          y1: alacProf,
          x2: anchoX - alacProf,
          y2: largoY,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Mostrar_Alacena_Superior',
        }
      );
    } else {
      symbolicLines.push({
        kind: 'line',
        id: 'sym_alacena_proy_x',
        x1: 0,
        y1: alacProf,
        x2: anchoX,
        y2: alacProf,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Alacena_Superior',
      });
    }

    const drainZ = quantizeMeters(Math.max(0.25, altura - 0.45));
    const supplyZ = quantizeMeters(Math.max(0.3, altura - 0.35));
    const elecX = quantizeMeters(
      Math.min(xArmEnd - 0.12, Math.max(0.12, sinkCx + (tipoTarja === 'doble' ? 0.45 : 0.38)))
    );
    const connectors: MepConnectorSpec[] = [
      {
        id: 'mep_sanitary_tarja',
        kind: 'sanitary',
        label: 'Desagüe tarja cocina',
        position: [sinkCx, 0.02, drainZ],
        normal: [0, -1, 0],
        diameterMeters: 0.05,
      },
      {
        id: 'mep_cold_water_tarja',
        kind: 'cold_water',
        label: 'Agua fría tarja',
        position: [quantizeMeters(sinkCx + 0.08), 0.02, supplyZ],
        normal: [0, -1, 0],
        diameterMeters: 0.015,
      },
      {
        id: 'mep_hot_water_tarja',
        kind: 'hot_water',
        label: 'Agua caliente tarja',
        position: [quantizeMeters(sinkCx - 0.08), 0.02, supplyZ],
        normal: [0, -1, 0],
        diameterMeters: 0.015,
      },
      {
        id: 'mep_electrical_cocina',
        kind: 'electrical',
        label: 'Toma GFCI encimera',
        position: [elecX, 0.02, quantizeMeters(altura + 0.2)],
        normal: [0, -1, 0],
        voltage: 120,
        apparentLoadVA: 1800,
      },
    ];

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);
    const infoParams = [
      { revitName: 'Info_Ancho_Total_X', meters: anchoX },
      ...(modo === 'L' ? [{ revitName: 'Info_Largo_Total_Y', meters: largoY }] : []),
      { revitName: 'Info_Profundidad_Bajo', meters: prof },
      { revitName: 'Info_Altura_Cubierta', meters: altura },
    ];

    const model: ModelIR = {
      templateId: this.id,
      typeName:
        modo === 'L'
          ? `Cocina en L ${anchoX.toFixed(2)}x${largoY.toFixed(2)}m (Tarja ${tipoTarja})`
          : `Cocina Recta ${anchoX.toFixed(2)}x${prof.toFixed(2)}m (Tarja ${tipoTarja})`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      connectors,
      materials,
      infoParams,
      visibilityParams: [
        {
          id: 'Mostrar_Alacena_Superior',
          revitName: 'Mostrar_Alacena_Superior',
          defaultValue: Boolean(resolved.Mostrar_Alacena_Superior),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
        {
          id: 'Mostrar_Salpicadero',
          revitName: 'Mostrar_Salpicadero',
          defaultValue: Boolean(resolved.Mostrar_Salpicadero),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Cocina integral modular ${modo === 'L' ? 'en L' : 'lineal'} con tarja ${tipoTarja}`,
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
