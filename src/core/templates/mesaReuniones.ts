import { computeBounds, quantizeMeters, validateModelIR } from '../geometry/sanitizer';
import {
  ClampNotice,
  evalVisibilityParam,
  LodVisibility,
  MaterialSpec,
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

export const mesaReunionesTemplate: TemplateDefinition = {
  id: 'mesa_reuniones',
  version: 1,
  label: {
    es: 'Mesa de Reuniones / Juntas',
    en: 'Conference / Meeting Table',
  },
  description: {
    es: 'Mesa de juntas rectangular o tipo cápsula con pedestales metálicos acoplados al largo, faldón pasacables central y cajas de conectividad.',
    en: 'Rectangular or stadium-shaped conference table with length-coupled steel pedestals, central cable spine, and surface power grommets.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.65, -1.0, 0.58],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'forma_cubierta',
      kind: 'enum',
      label: { es: 'Forma de cubierta', en: 'Tabletop shape' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 'rectangular',
      options: [
        { value: 'rectangular', label: { es: 'Rectangular', en: 'Rectangular' } },
        { value: 'capsula', label: { es: 'Cápsula (Ovalada)', en: 'Stadium / Capsule' } },
      ],
    },
    {
      id: 'largo_total',
      kind: 'number',
      label: { es: 'Largo total X', en: 'Total length X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Total',
      defaultValue: 2.8,
      min: 1.6,
      max: 6.0,
      step: 0.2,
    },
    {
      id: 'ancho_total',
      kind: 'number',
      label: { es: 'Ancho total Y', en: 'Total width Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Total',
      defaultValue: 1.2,
      min: 0.9,
      max: 1.8,
      step: 0.05,
    },
    {
      id: 'altura_total',
      kind: 'number',
      label: { es: 'Altura total', en: 'Total height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Total',
      defaultValue: 0.75,
      min: 0.7,
      max: 0.85,
      step: 0.01,
    },
    {
      id: 'espesor_cubierta',
      kind: 'number',
      label: { es: 'Espesor de cubierta', en: 'Top thickness' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.035,
      min: 0.02,
      max: 0.06,
      step: 0.005,
    },
    {
      id: 'num_pedestales',
      kind: 'number',
      label: { es: 'Cantidad de pedestales', en: 'Pedestal count' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 2,
      min: 2,
      max: 5,
      step: 1,
    },
    {
      id: 'num_pases_cables',
      kind: 'number',
      label: { es: 'Cajas pasacables', en: 'Power grommets' },
      group: { es: 'Equipamiento', en: 'Fixtures' },
      revitBinding: 'structural',
      defaultValue: 2,
      min: 1,
      max: 5,
      step: 1,
      visibleWhen: { Mostrar_Pase_Cables: true },
    },
    {
      id: 'Mostrar_Faldon',
      kind: 'boolean',
      label: { es: 'Mostrar faldón / viga central', en: 'Show central modesty beam' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Faldon',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Pase_Cables',
      kind: 'boolean',
      label: { es: 'Mostrar cajas pasacables', en: 'Show cable grommets' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Pase_Cables',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'cubierta',
      revitName: 'Madera Nogal Americano - Cubierta Mesa',
      label: { es: 'Cubierta de mesa', en: 'Tabletop' },
      rgb: [132, 92, 62],
      shininess: 52,
      smoothness: 65,
    },
    {
      id: 'estructura',
      revitName: 'Acero Negro Mate - Pedestales',
      label: { es: 'Pedestales y viga estructural', en: 'Pedestals & structural beam' },
      rgb: [46, 50, 56],
      shininess: 75,
      smoothness: 70,
    },
    {
      id: 'herrajes',
      revitName: 'Aluminio Anodizado - Cajas Pasacables',
      label: { es: 'Cajas de conectividad', en: 'Connectivity boxes' },
      rgb: [188, 194, 200],
      shininess: 98,
      smoothness: 78,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];
    const forma: 'rectangular' | 'capsula' =
      raw.forma_cubierta === 'capsula' ? 'capsula' : 'rectangular';

    const ancho = clampLengthWithNotice(
      raw.ancho_total,
      0.7,
      3.5,
      1.2,
      'ancho_total',
      'CLAMP_WIDTH',
      notices
    );
    const minLargo = forma === 'capsula' ? Math.max(1.2, ancho) : 1.2;
    const largo = clampLengthWithNotice(
      raw.largo_total,
      minLargo,
      14.0,
      2.8,
      'largo_total',
      'CLAMP_LENGTH',
      notices
    );
    const altura = clampLengthWithNotice(
      raw.altura_total,
      0.55,
      1.2,
      0.75,
      'altura_total',
      'CLAMP_HEIGHT',
      notices
    );
    const espesor = clampLengthWithNotice(
      raw.espesor_cubierta,
      0.015,
      0.12,
      0.035,
      'espesor_cubierta',
      'CLAMP_BOARD_THICK',
      notices
    );

    const endInset = Math.min(0.45, Math.max(0.22, ancho * 0.25));
    const usableSpan = Math.max(0.5, largo - 2 * endInset);
    const maxPedestales = Math.max(2, Math.floor(usableSpan / 0.65) + 1);
    const pedestales = clampIntWithNotice(
      raw.num_pedestales,
      2,
      maxPedestales,
      2,
      'num_pedestales',
      'CLAMP_PEDESTALS',
      notices
    );

    const maxPases = Math.max(1, Math.min(8, Math.floor(usableSpan / 0.45)));
    const pases = clampIntWithNotice(
      raw.num_pases_cables,
      1,
      maxPases,
      2,
      'num_pases_cables',
      'CLAMP_GROMMETS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      forma_cubierta: forma,
      largo_total: largo,
      ancho_total: ancho,
      altura_total: altura,
      espesor_cubierta: espesor,
      num_pedestales: pedestales,
      num_pases_cables: pases,
      Mostrar_Faldon: typeof raw.Mostrar_Faldon === 'boolean' ? raw.Mostrar_Faldon : true,
      Mostrar_Pase_Cables:
        typeof raw.Mostrar_Pase_Cables === 'boolean' ? raw.Mostrar_Pase_Cables : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const forma: 'rectangular' | 'capsula' =
      resolved.forma_cubierta === 'capsula' ? 'capsula' : 'rectangular';
    const largo = Number(resolved.largo_total);
    const ancho = Number(resolved.ancho_total);
    const altura = Number(resolved.altura_total);
    const t = Number(resolved.espesor_cubierta);
    const nPed = Number(resolved.num_pedestales);
    const nPases = Number(resolved.num_pases_cables);

    const topZIni = quantizeMeters(altura - t);
    const cy = quantizeMeters(ancho * 0.5);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Tabletop (rectangular box or stadium capsule)
    if (forma === 'rectangular') {
      primitives.push({
        kind: 'box',
        id: 'cubierta_mesa',
        x1: 0,
        y1: 0,
        x2: largo,
        y2: ancho,
        zIni: topZIni,
        zFin: altura,
        materialId: 'cubierta',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubierta',
      });
    } else {
      const rMinor = quantizeMeters(ancho * 0.5);
      const halfStraight = quantizeMeters(Math.max(0, (largo - ancho) * 0.5));
      primitives.push({
        kind: 'stadium',
        id: 'cubierta_mesa',
        cx: quantizeMeters(largo * 0.5),
        cy,
        rMinor,
        halfStraight,
        orientation: 'H',
        zIni: topZIni,
        zFin: altura,
        materialId: 'cubierta',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubierta',
      });
    }

    // 2. A-frame tapered pedestals coupled along length (blend + topOffset)
    const endInset = Math.min(0.45, Math.max(0.22, ancho * 0.25));
    const xFirst = endInset;
    const xLast = largo - endInset;
    const footHalfY = Math.max(0.25, ancho * 0.34);
    const legBotOffsetY = quantizeMeters(footHalfY * 0.72);
    const legConvergeY = quantizeMeters(footHalfY * 0.42);

    for (let i = 0; i < nPed; i++) {
      const frac = nPed === 1 ? 0.5 : i / (nPed - 1);
      const px = quantizeMeters(xFirst + frac * (xLast - xFirst));
      const ySouth = quantizeMeters(cy - legBotOffsetY);
      const yNorth = quantizeMeters(cy + legBotOffsetY);
      primitives.push(
        {
          kind: 'box',
          id: `pedestal_zapata_${i + 1}`,
          x1: px - 0.045,
          y1: cy - footHalfY,
          x2: px + 0.045,
          y2: cy + footHalfY,
          zIni: 0,
          zFin: 0.03,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'trim',
          subcategory: 'Estructura',
        },
        {
          kind: 'blend',
          id: `pedestal_pata_${i + 1}_sur`,
          bottomProfile: {
            type: 'points',
            points: [
              [px - 0.028, ySouth - 0.036],
              [px + 0.028, ySouth - 0.036],
              [px + 0.028, ySouth + 0.036],
              [px - 0.028, ySouth + 0.036],
            ],
          },
          topProfile: {
            type: 'points',
            points: [
              [px - 0.038, ySouth - 0.048],
              [px + 0.038, ySouth - 0.048],
              [px + 0.038, ySouth + 0.048],
              [px - 0.038, ySouth + 0.048],
            ],
          },
          topOffset: [0, legConvergeY],
          zIni: 0.03,
          zFin: topZIni - 0.02,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'trim',
          subcategory: 'Estructura',
        },
        {
          kind: 'blend',
          id: `pedestal_pata_${i + 1}_norte`,
          bottomProfile: {
            type: 'points',
            points: [
              [px - 0.028, yNorth - 0.036],
              [px + 0.028, yNorth - 0.036],
              [px + 0.028, yNorth + 0.036],
              [px - 0.028, yNorth + 0.036],
            ],
          },
          topProfile: {
            type: 'points',
            points: [
              [px - 0.038, yNorth - 0.048],
              [px + 0.038, yNorth - 0.048],
              [px + 0.038, yNorth + 0.048],
              [px - 0.038, yNorth + 0.048],
            ],
          },
          topOffset: [0, -legConvergeY],
          zIni: 0.03,
          zFin: topZIni - 0.02,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'trim',
          subcategory: 'Estructura',
        },
        {
          kind: 'box',
          id: `pedestal_placa_${i + 1}`,
          x1: px - 0.06,
          y1: cy - footHalfY * 0.75,
          x2: px + 0.06,
          y2: cy + footHalfY * 0.75,
          zIni: topZIni - 0.02,
          zFin: topZIni,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'hardware',
          subcategory: 'Estructura',
        }
      );

      symbolicLines.push(
        {
          kind: 'line',
          id: `sym_ped_izq_${i + 1}`,
          x1: px - 0.045,
          y1: cy - footHalfY,
          x2: px - 0.045,
          y2: cy + footHalfY,
          z: 0,
          subcategory: 'Proyeccion_2D',
        },
        {
          kind: 'line',
          id: `sym_ped_der_${i + 1}`,
          x1: px + 0.045,
          y1: cy - footHalfY,
          x2: px + 0.045,
          y2: cy + footHalfY,
          z: 0,
          subcategory: 'Proyeccion_2D',
        }
      );
    }

    // Horizontal cylindrical stretcher rail connecting pedestals along X
    primitives.push({
      kind: 'cylinder',
      id: 'travesano_central',
      axis: 'X',
      cx: quantizeMeters((xFirst + xLast) * 0.5),
      cy,
      cz: 0.16,
      xIni: xFirst,
      xFin: xLast,
      radius: 0.018,
      zIni: 0.142,
      zFin: 0.178,
      materialId: 'estructura',
      lod: LOD_NO_PLAN,
      partRole: 'trim',
      subcategory: 'Estructura',
    });

    // 3. Central cable modesty beam (Mostrar_Faldon)
    const beamH = Math.min(0.24, Math.max(0.1, topZIni * 0.35));
    primitives.push({
      kind: 'box',
      id: 'faldon_central',
      x1: xFirst,
      y1: cy - 0.02,
      x2: xLast,
      y2: cy + 0.02,
      zIni: topZIni - beamH,
      zFin: topZIni,
      materialId: 'estructura',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Faldon',
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    symbolicLines.push({
      kind: 'line',
      id: 'sym_faldon_eje',
      x1: xFirst,
      y1: cy,
      x2: xLast,
      y2: cy,
      z: 0,
      subcategory: 'Proyeccion_2D',
      visibilityParamId: 'Mostrar_Faldon',
    });

    // 4. Surface power/cable grommet boxes (Mostrar_Pase_Cables)
    const boxSpan = xLast - xFirst;
    for (let i = 0; i < nPases; i++) {
      const frac = (i + 1) / (nPases + 1);
      const gx = quantizeMeters(xFirst + frac * boxSpan);
      primitives.push(
        {
          kind: 'box',
          id: `pase_cables_marco_${i + 1}`,
          x1: gx - 0.11,
          y1: cy - 0.06,
          x2: gx + 0.11,
          y2: cy + 0.06,
          zIni: altura,
          zFin: altura + 0.006,
          materialId: 'herrajes',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Pase_Cables',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        },
        {
          kind: 'box',
          id: `pase_cables_tapa_${i + 1}`,
          x1: gx - 0.09,
          y1: cy - 0.042,
          x2: gx + 0.09,
          y2: cy + 0.042,
          zIni: altura + 0.006,
          zFin: altura + 0.01,
          materialId: 'estructura',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Pase_Cables',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );
    }

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Mesa Reuniones ${forma === 'capsula' ? 'Cápsula' : 'Rect'} ${largo.toFixed(2)}x${ancho.toFixed(2)}m`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Largo_Total', meters: largo },
        { revitName: 'Info_Ancho_Total', meters: ancho },
        { revitName: 'Info_Altura_Total', meters: altura },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Faldon',
          revitName: 'Mostrar_Faldon',
          defaultValue: Boolean(resolved.Mostrar_Faldon),
        },
        {
          id: 'Mostrar_Pase_Cables',
          revitName: 'Mostrar_Pase_Cables',
          defaultValue: Boolean(resolved.Mostrar_Pase_Cables),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Mesa de juntas ${forma} ${largo.toFixed(2)}x${ancho.toFixed(2)}m con ${nPed} pedestales`,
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
