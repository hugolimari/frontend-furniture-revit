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
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };

export const estanteriaTemplate: TemplateDefinition = {
  id: 'estanteria',
  version: 1,
  label: {
    es: 'Estantería / Librero Modular',
    en: 'Modular Bookshelf / Shelving',
  },
  description: {
    es: 'Módulo paramétrico de almacenamiento con columnas, niveles, panel trasero, zócalo y puertas inferiores opcionales.',
    en: 'Parametric storage unit with columns, vertical bays, back panel, plinth, and optional lower doors.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.65, -1.0, 0.55],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'ancho_total',
      kind: 'number',
      label: { es: 'Ancho total', en: 'Total width' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Total',
      defaultValue: 1.6,
      min: 0.6,
      max: 3.0,
      step: 0.05,
    },
    {
      id: 'alto_total',
      kind: 'number',
      label: { es: 'Alto total', en: 'Total height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Alto_Total',
      defaultValue: 2.0,
      min: 0.8,
      max: 2.6,
      step: 0.05,
    },
    {
      id: 'profundidad',
      kind: 'number',
      label: { es: 'Profundidad', en: 'Depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad',
      defaultValue: 0.35,
      min: 0.25,
      max: 0.6,
      step: 0.02,
    },
    {
      id: 'espesor_tablero',
      kind: 'number',
      label: { es: 'Espesor de tablero', en: 'Board thickness' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.025,
      min: 0.015,
      max: 0.04,
      step: 0.005,
    },
    {
      id: 'alto_zocalo',
      kind: 'number',
      label: { es: 'Alto de zócalo', en: 'Plinth height' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.08,
      min: 0.05,
      max: 0.15,
      step: 0.01,
    },
    {
      id: 'columnas',
      kind: 'number',
      label: { es: 'Columnas', en: 'Columns' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 3,
      min: 1,
      max: 6,
      step: 1,
    },
    {
      id: 'niveles',
      kind: 'number',
      label: { es: 'Niveles (compartimentos)', en: 'Levels (compartments)' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 5,
      min: 2,
      max: 8,
      step: 1,
    },
    {
      id: 'Mostrar_Panel_Trasero',
      kind: 'boolean',
      label: { es: 'Mostrar panel trasero', en: 'Show back panel' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Panel_Trasero',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Zocalo',
      kind: 'boolean',
      label: { es: 'Mostrar zócalo', en: 'Show plinth' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Zocalo',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Puertas_Inferiores',
      kind: 'boolean',
      label: { es: 'Mostrar puertas inferiores', en: 'Show lower doors' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Puertas_Inferiores',
      defaultValue: false,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'estructura',
      revitName: 'Madera Roble Claro - Estructura',
      label: { es: 'Estructura y repisas', en: 'Frame and shelves' },
      rgb: [206, 174, 134],
      shininess: 45,
      smoothness: 55,
    },
    {
      id: 'fondo',
      revitName: 'Melamina Blanco Mate - Fondo',
      label: { es: 'Panel trasero', en: 'Back panel' },
      rgb: [238, 240, 242],
      shininess: 35,
      smoothness: 60,
    },
    {
      id: 'herrajes',
      revitName: 'Acero Gris Antracita - Base y Tiradores',
      label: { es: 'Zócalo y herrajes', en: 'Plinth and hardware' },
      rgb: [58, 62, 68],
      shininess: 85,
      smoothness: 75,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    // Physical structural limits (slider ranges stay standard while manual input spans physical bounds)
    const espesor = clampLengthWithNotice(
      raw.espesor_tablero,
      0.01,
      0.12,
      0.025,
      'espesor_tablero',
      'CLAMP_BOARD_THICK',
      notices
    );
    const altoZocalo = clampLengthWithNotice(
      raw.alto_zocalo,
      0.02,
      0.5,
      0.08,
      'alto_zocalo',
      'CLAMP_PLINTH',
      notices
    );
    const minProf = Math.max(0.15, quantizeMeters(2 * espesor + 0.05));
    const prof = clampLengthWithNotice(
      raw.profundidad,
      minProf,
      3.0,
      0.35,
      'profundidad',
      'CLAMP_DEPTH',
      notices
    );
    const minAncho = quantizeMeters(2 * espesor + 0.25);
    const ancho = clampLengthWithNotice(
      raw.ancho_total,
      minAncho,
      20.0,
      1.6,
      'ancho_total',
      'CLAMP_WIDTH',
      notices
    );
    const minAlto = quantizeMeters(altoZocalo + 2 * (0.22 + espesor) + espesor);
    const alto = clampLengthWithNotice(
      raw.alto_total,
      minAlto,
      10.0,
      2.0,
      'alto_total',
      'CLAMP_HEIGHT',
      notices
    );

    const maxCols = Math.max(1, Math.floor((ancho - espesor) / (0.25 + espesor)));
    const cols = clampIntWithNotice(
      raw.columnas,
      1,
      maxCols,
      3,
      'columnas',
      'CLAMP_COLS',
      notices,
      'clamp.colsMinClear',
      { minClear: '0.25 m' }
    );

    const maxNiveles = Math.max(2, Math.floor((alto - altoZocalo - espesor) / (0.22 + espesor)));
    const niveles = clampIntWithNotice(
      raw.niveles,
      2,
      maxNiveles,
      5,
      'niveles',
      'CLAMP_LEVELS',
      notices,
      'clamp.levelsMinClear',
      { minClear: '0.22 m' }
    );

    const resolved: Record<string, ParamValue> = {
      ancho_total: ancho,
      alto_total: alto,
      profundidad: prof,
      espesor_tablero: espesor,
      alto_zocalo: altoZocalo,
      columnas: cols,
      niveles,
      Mostrar_Panel_Trasero:
        typeof raw.Mostrar_Panel_Trasero === 'boolean' ? raw.Mostrar_Panel_Trasero : true,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
      Mostrar_Puertas_Inferiores:
        typeof raw.Mostrar_Puertas_Inferiores === 'boolean' ? raw.Mostrar_Puertas_Inferiores : false,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const ancho = Number(resolved.ancho_total);
    const alto = Number(resolved.alto_total);
    const prof = Number(resolved.profundidad);
    const t = Number(resolved.espesor_tablero);
    const zocH = Number(resolved.alto_zocalo);
    const cols = Number(resolved.columnas);
    const niveles = Number(resolved.niveles);

    const backThick = 0.006;
    const yBodyMax = quantizeMeters(prof - backThick);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // Side gables extend down to Z = 0 so hiding Mostrar_Zocalo never floats the frame
    primitives.push({
      kind: 'box',
      id: 'costado_izq',
      x1: 0,
      y1: 0,
      x2: t,
      y2: yBodyMax,
      zIni: 0,
      zFin: alto,
      materialId: 'estructura',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'costado_der',
      x1: ancho - t,
      y1: 0,
      x2: ancho,
      y2: yBodyMax,
      zIni: 0,
      zFin: alto,
      materialId: 'estructura',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });

    // Horizontal boards (niveles + 1)
    const usableHeight = alto - zocH - (niveles + 1) * t;
    const altoVano = usableHeight / niveles;

    for (let i = 0; i <= niveles; i++) {
      const zIni = zocH + i * (altoVano + t);
      primitives.push({
        kind: 'box',
        id: `repisa_${i}`,
        x1: t,
        y1: 0,
        x2: ancho - t,
        y2: yBodyMax,
        zIni,
        zFin: zIni + t,
        materialId: 'estructura',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      });
    }

    // Internal vertical dividers
    const bayW = (ancho - (cols + 1) * t) / cols;
    const divZIni = zocH + t;
    const divZFin = alto - t;
    for (let j = 1; j < cols; j++) {
      const xIni = j * (bayW + t);
      primitives.push({
        kind: 'box',
        id: `divisor_${j}`,
        x1: xIni,
        y1: 0,
        x2: xIni + t,
        y2: yBodyMax,
        zIni: divZIni,
        zFin: divZFin,
        materialId: 'estructura',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      });
    }

    // Back panel (Yes/No)
    primitives.push({
      kind: 'box',
      id: 'panel_trasero',
      x1: 0,
      y1: yBodyMax,
      x2: ancho,
      y2: prof,
      zIni: 0,
      zFin: alto,
      materialId: 'fondo',
      lod: LOD_FULL,
      visibilityParamId: 'Mostrar_Panel_Trasero',
      partRole: 'panel',
      subcategory: 'Panel_Trasero',
    });

    // Recessed plinth rails (Yes/No)
    primitives.push({
      kind: 'box',
      id: 'zocalo_frontal',
      x1: t,
      y1: 0.03,
      x2: ancho - t,
      y2: 0.03 + t,
      zIni: 0,
      zFin: zocH,
      materialId: 'herrajes',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Zocalo',
      partRole: 'trim',
      subcategory: 'Zocalo',
    });
    primitives.push({
      kind: 'box',
      id: 'zocalo_trasero',
      x1: t,
      y1: yBodyMax - t,
      x2: ancho - t,
      y2: yBodyMax,
      zIni: 0,
      zFin: zocH,
      materialId: 'herrajes',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Zocalo',
      partRole: 'trim',
      subcategory: 'Zocalo',
    });

    // Lower doors on compartment level 0 (Yes/No)
    const doorZIni = zocH + t + 0.003;
    const doorZFin = zocH + t + altoVano - 0.003;
    const doorCenterZ = (doorZIni + doorZFin) * 0.5;
    const handleHalfH = Math.min(0.06, Math.max(0.02, (doorZFin - doorZIni) * 0.25));

    for (let c = 0; c < cols; c++) {
      const bayX1 = t + c * (bayW + t);
      if (bayW <= 0.55) {
        const x1 = bayX1 + 0.003;
        const x2 = bayX1 + bayW - 0.003;
        const doorW = x2 - x1;
        primitives.push({
          kind: 'box',
          id: `puerta_col_${c}`,
          x1,
          y1: -0.02,
          x2,
          y2: -0.002,
          zIni: doorZIni,
          zFin: doorZFin,
          materialId: 'estructura',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'panel',
          subcategory: 'Puertas',
        });
        primitives.push({
          kind: 'cylinder',
          id: `tirador_col_${c}`,
          cx: x2 - 0.035,
          cy: -0.03,
          radius: 0.007,
          zIni: doorCenterZ - handleHalfH,
          zFin: doorCenterZ + handleHalfH,
          materialId: 'herrajes',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        });
        symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja_col_${c}`,
            x1,
            y1: 0,
            x2: x1,
            y2: -doorW,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          },
          {
            kind: 'arc',
            id: `sym_arco_col_${c}`,
            cx: x1,
            cy: 0,
            radius: doorW,
            angIni: -Math.PI / 2,
            angFin: 0,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          }
        );
      } else {
        const xMid = bayX1 + bayW * 0.5;
        const xLeft1 = bayX1 + 0.003;
        const xLeft2 = xMid - 0.0015;
        const xRight1 = xMid + 0.0015;
        const xRight2 = bayX1 + bayW - 0.003;
        const leftW = xLeft2 - xLeft1;
        const rightW = xRight2 - xRight1;

        primitives.push({
          kind: 'box',
          id: `puerta_col_${c}_izq`,
          x1: xLeft1,
          y1: -0.02,
          x2: xLeft2,
          y2: -0.002,
          zIni: doorZIni,
          zFin: doorZFin,
          materialId: 'estructura',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'panel',
          subcategory: 'Puertas',
        });
        primitives.push({
          kind: 'cylinder',
          id: `tirador_col_${c}_izq`,
          cx: xLeft2 - 0.035,
          cy: -0.03,
          radius: 0.007,
          zIni: doorCenterZ - handleHalfH,
          zFin: doorCenterZ + handleHalfH,
          materialId: 'herrajes',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        });

        primitives.push({
          kind: 'box',
          id: `puerta_col_${c}_der`,
          x1: xRight1,
          y1: -0.02,
          x2: xRight2,
          y2: -0.002,
          zIni: doorZIni,
          zFin: doorZFin,
          materialId: 'estructura',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'panel',
          subcategory: 'Puertas',
        });
        primitives.push({
          kind: 'cylinder',
          id: `tirador_col_${c}_der`,
          cx: xRight1 + 0.035,
          cy: -0.03,
          radius: 0.007,
          zIni: doorCenterZ - handleHalfH,
          zFin: doorCenterZ + handleHalfH,
          materialId: 'herrajes',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Puertas_Inferiores',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        });

        symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja_col_${c}_izq`,
            x1: xLeft1,
            y1: 0,
            x2: xLeft1,
            y2: -leftW,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          },
          {
            kind: 'arc',
            id: `sym_arco_col_${c}_izq`,
            cx: xLeft1,
            cy: 0,
            radius: leftW,
            angIni: -Math.PI / 2,
            angFin: 0,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          },
          {
            kind: 'line',
            id: `sym_hoja_col_${c}_der`,
            x1: xRight2,
            y1: 0,
            x2: xRight2,
            y2: -rightW,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          },
          {
            kind: 'arc',
            id: `sym_arco_col_${c}_der`,
            cx: xRight2,
            cy: 0,
            radius: rightW,
            angIni: -Math.PI,
            angFin: -Math.PI / 2,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas_Inferiores',
          }
        );
      }
    }

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Estantería Modular ${ancho.toFixed(2)}x${prof.toFixed(2)}x${alto.toFixed(2)}m (${cols}x${niveles})`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Ancho_Total', meters: ancho },
        { revitName: 'Info_Alto_Total', meters: alto },
        { revitName: 'Info_Profundidad', meters: prof },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Panel_Trasero',
          revitName: 'Mostrar_Panel_Trasero',
          defaultValue: Boolean(resolved.Mostrar_Panel_Trasero),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
        {
          id: 'Mostrar_Puertas_Inferiores',
          revitName: 'Mostrar_Puertas_Inferiores',
          defaultValue: Boolean(resolved.Mostrar_Puertas_Inferiores),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Estantería modular ${ancho.toFixed(2)}x${prof.toFixed(2)}x${alto.toFixed(2)}m`,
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
