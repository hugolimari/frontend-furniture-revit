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

export const bancaJardineraTemplate: TemplateDefinition = {
  id: 'banca_jardinera',
  version: 1,
  label: {
    es: 'Banca Urbana con Jardinera',
    en: 'Bench with Integrated Planter',
  },
  description: {
    es: 'Banca de madera y acero con listones paramétricos, respaldo opcional y módulo jardinera lateral con cavidad para sustrato.',
    en: 'Wood and steel architectural bench with parametric seat slats, optional backrest, and integrated lateral planter box.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.65, -1.0, 0.55],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'largo_total',
      kind: 'number',
      label: { es: 'Largo total X', en: 'Total length X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Total',
      defaultValue: 2.4,
      min: 1.5,
      max: 4.2,
      step: 0.1,
    },
    {
      id: 'profundidad_total',
      kind: 'number',
      label: { es: 'Profundidad Y', en: 'Depth Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Total',
      defaultValue: 0.65,
      min: 0.5,
      max: 0.95,
      step: 0.05,
    },
    {
      id: 'altura_asiento',
      kind: 'number',
      label: { es: 'Altura de asiento', en: 'Seat height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Asiento',
      defaultValue: 0.45,
      min: 0.4,
      max: 0.5,
      step: 0.01,
    },
    {
      id: 'ancho_jardinera',
      kind: 'number',
      label: { es: 'Ancho módulo jardinera', en: 'Planter width' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 0.7,
      min: 0.45,
      max: 1.2,
      step: 0.05,
      visibleWhen: { Mostrar_Jardinera: true },
    },
    {
      id: 'cantidad_listones',
      kind: 'number',
      label: { es: 'Listones de asiento', en: 'Seat slats' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 6,
      min: 3,
      max: 10,
      step: 1,
    },
    {
      id: 'Mostrar_Respaldo',
      kind: 'boolean',
      label: { es: 'Mostrar respaldo', en: 'Show backrest' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Respaldo',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Jardinera',
      kind: 'boolean',
      label: { es: 'Mostrar módulo jardinera', en: 'Show integrated planter' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Jardinera',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'madera',
      revitName: 'Madera Teca / Cumarú - Listones Banca',
      label: { es: 'Listones de madera', en: 'Timber slats' },
      rgb: [176, 126, 78],
      shininess: 40,
      smoothness: 50,
    },
    {
      id: 'estructura',
      revitName: 'Acero Corten / Grafito - Base y Jardinera',
      label: { es: 'Base y cuerpo jardinera', en: 'Base & planter shell' },
      rgb: [64, 68, 74],
      shininess: 72,
      smoothness: 68,
    },
    {
      id: 'tierra',
      revitName: 'Sustrato Vegetal - Jardinera',
      label: { es: 'Sustrato / Tierra', en: 'Planting soil' },
      rgb: [88, 66, 48],
      shininess: 10,
      smoothness: 15,
    },
    {
      id: 'vegetacion',
      revitName: 'Follaje Verde - Planta Ornamental',
      label: { es: 'Vegetación ornamental', en: 'Ornamental foliage' },
      rgb: [74, 122, 68],
      shininess: 22,
      smoothness: 30,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const largo = clampLengthWithNotice(
      raw.largo_total,
      1.2,
      10.0,
      2.4,
      'largo_total',
      'CLAMP_LENGTH',
      notices
    );
    const prof = clampLengthWithNotice(
      raw.profundidad_total,
      0.45,
      2.0,
      0.65,
      'profundidad_total',
      'CLAMP_DEPTH',
      notices
    );
    const altAsiento = clampLengthWithNotice(
      raw.altura_asiento,
      0.35,
      0.65,
      0.45,
      'altura_asiento',
      'CLAMP_SEAT_HEIGHT',
      notices
    );

    const maxJard = quantizeMeters(Math.max(0.4, largo - 0.7));
    const anchoJard = clampLengthWithNotice(
      raw.ancho_jardinera,
      0.4,
      maxJard,
      0.7,
      'ancho_jardinera',
      'CLAMP_PLANTER_WIDTH',
      notices
    );

    const maxListones = Math.max(2, Math.floor((prof - 0.08) / 0.05));
    const listones = clampIntWithNotice(
      raw.cantidad_listones,
      2,
      maxListones,
      6,
      'cantidad_listones',
      'CLAMP_SLATS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      largo_total: largo,
      profundidad_total: prof,
      altura_asiento: altAsiento,
      ancho_jardinera: anchoJard,
      cantidad_listones: listones,
      Mostrar_Respaldo:
        typeof raw.Mostrar_Respaldo === 'boolean' ? raw.Mostrar_Respaldo : true,
      Mostrar_Jardinera:
        typeof raw.Mostrar_Jardinera === 'boolean' ? raw.Mostrar_Jardinera : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const largo = Number(resolved.largo_total);
    const prof = Number(resolved.profundidad_total);
    const altAsiento = Number(resolved.altura_asiento);
    const anchoJard = Number(resolved.ancho_jardinera);
    const nListones = Number(resolved.cantidad_listones);

    const benchEndX = quantizeMeters(largo - anchoJard);
    const slatThick = 0.035;
    const seatBeamTop = quantizeMeters(altAsiento - slatThick);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Bench support legs & longitudinal rails
    const legInset = 0.14;
    const legPositions =
      benchEndX >= 1.9
        ? [legInset, quantizeMeters(benchEndX * 0.5), benchEndX - legInset]
        : [legInset, benchEndX - legInset];

    legPositions.forEach((lx, idx) => {
      primitives.push({
        kind: 'box',
        id: `soporte_banca_${idx + 1}`,
        x1: lx - 0.03,
        y1: 0.04,
        x2: lx + 0.03,
        y2: prof - 0.04,
        zIni: 0,
        zFin: seatBeamTop,
        materialId: 'estructura',
        lod: LOD_NO_PLAN,
        partRole: 'panel',
        subcategory: 'Estructura',
      });
    });

    primitives.push({
      kind: 'box',
      id: 'bastidor_banca',
      x1: 0.02,
      y1: 0.06,
      x2: benchEndX - 0.02,
      y2: prof - 0.06,
      zIni: seatBeamTop - 0.04,
      zFin: seatBeamTop,
      materialId: 'estructura',
      lod: LOD_NO_PLAN,
      partRole: 'trim',
      subcategory: 'Estructura',
    });

    // 2. Parametric timber seat slats
    const seatMarginY = 0.03;
    const backZone = 0.08;
    const usableSeatY = prof - seatMarginY - backZone;
    const slatPitch = usableSeatY / nListones;
    const slatDepth = Math.max(0.025, slatPitch - 0.014);

    for (let i = 0; i < nListones; i++) {
      const sy1 = seatMarginY + i * slatPitch;
      primitives.push({
        kind: 'box',
        id: `liston_asiento_${i + 1}`,
        x1: 0,
        y1: sy1,
        x2: benchEndX,
        y2: sy1 + slatDepth,
        zIni: seatBeamTop,
        zFin: altAsiento,
        materialId: 'madera',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Asiento',
      });
    }

    // 3. Optional backrest (Mostrar_Respaldo)
    const backY1 = quantizeMeters(prof - 0.075);
    const backY2 = quantizeMeters(prof - 0.035);
    const backTopZ = quantizeMeters(altAsiento + 0.38);

    legPositions.forEach((lx, idx) => {
      primitives.push({
        kind: 'box',
        id: `poste_respaldo_${idx + 1}`,
        x1: lx - 0.02,
        y1: backY1,
        x2: lx + 0.02,
        y2: backY2,
        zIni: seatBeamTop,
        zFin: backTopZ - 0.02,
        materialId: 'estructura',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Respaldo',
        partRole: 'trim',
        subcategory: 'Respaldo',
      });
    });

    for (let r = 0; r < 3; r++) {
      const rz1 = altAsiento + 0.09 + r * 0.095;
      primitives.push({
        kind: 'box',
        id: `liston_respaldo_${r + 1}`,
        x1: 0.02,
        y1: backY1 - 0.022,
        x2: benchEndX - 0.02,
        y2: backY1,
        zIni: rz1,
        zFin: rz1 + 0.072,
        materialId: 'madera',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Respaldo',
        partRole: 'panel',
        subcategory: 'Respaldo',
      });
    }

    // 4. Lateral integrated planter box (Mostrar_Jardinera)
    const jx1 = benchEndX;
    const jx2 = largo;
    const wall = 0.04;
    const jardH = quantizeMeters(altAsiento + 0.22);

    primitives.push(
      {
        kind: 'polygon',
        id: 'cuerpo_jardinera',
        outer: [
          [jx1, 0],
          [jx2, 0],
          [jx2, prof],
          [jx1, prof],
        ],
        holes: [
          {
            type: 'points',
            points: [
              [jx1 + wall, wall],
              [jx1 + wall, prof - wall],
              [jx2 - wall, prof - wall],
              [jx2 - wall, wall],
            ],
          },
        ],
        zIni: 0,
        zFin: jardH,
        materialId: 'estructura',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Jardinera',
        partRole: 'panel',
        subcategory: 'Jardinera',
      },
      {
        kind: 'box',
        id: 'sustrato_jardinera',
        x1: jx1 + wall,
        y1: wall,
        x2: jx2 - wall,
        y2: prof - wall,
        zIni: 0.04,
        zFin: jardH - 0.08,
        materialId: 'tierra',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Jardinera',
        partRole: 'fixture',
        subcategory: 'Jardinera',
      },
      {
        kind: 'cylinder',
        id: 'planta_tronco',
        cx: quantizeMeters((jx1 + jx2) * 0.5),
        cy: quantizeMeters(prof * 0.5),
        radius: 0.035,
        zIni: jardH - 0.08,
        zFin: jardH + 0.36,
        materialId: 'madera',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Jardinera',
        partRole: 'fixture',
        subcategory: 'Vegetacion',
      },
      {
        kind: 'cylinder',
        id: 'planta_copa',
        cx: quantizeMeters((jx1 + jx2) * 0.5),
        cy: quantizeMeters(prof * 0.5),
        radius: Math.min(0.22, Math.min(anchoJard, prof) * 0.34),
        zIni: jardH + 0.28,
        zFin: jardH + 0.56,
        materialId: 'vegetacion',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Jardinera',
        partRole: 'fixture',
        subcategory: 'Vegetacion',
      }
    );

    symbolicLines.push(
      {
        kind: 'line',
        id: 'sym_banca_eje_x',
        x1: 0.1,
        y1: quantizeMeters(prof * 0.5),
        x2: benchEndX - 0.1,
        y2: quantizeMeters(prof * 0.5),
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
      {
        kind: 'line',
        id: 'sym_jardinera_diag_1',
        x1: jx1 + wall,
        y1: wall,
        x2: jx2 - wall,
        y2: prof - wall,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Jardinera',
      },
      {
        kind: 'line',
        id: 'sym_jardinera_diag_2',
        x1: jx1 + wall,
        y1: prof - wall,
        x2: jx2 - wall,
        y2: wall,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Jardinera',
      }
    );

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Banca Jardinera ${largo.toFixed(2)}x${prof.toFixed(2)}m`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Largo_Total', meters: largo },
        { revitName: 'Info_Profundidad_Total', meters: prof },
        { revitName: 'Info_Altura_Asiento', meters: altAsiento },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Respaldo',
          revitName: 'Mostrar_Respaldo',
          defaultValue: Boolean(resolved.Mostrar_Respaldo),
        },
        {
          id: 'Mostrar_Jardinera',
          revitName: 'Mostrar_Jardinera',
          defaultValue: Boolean(resolved.Mostrar_Jardinera),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Banca urbana ${largo.toFixed(2)}x${prof.toFixed(2)}m con ${nListones} listones y jardinera lateral`,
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
