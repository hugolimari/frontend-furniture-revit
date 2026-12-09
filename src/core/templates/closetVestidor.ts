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

export const closetVestidorTemplate: TemplateDefinition = {
  id: 'closet_vestidor',
  version: 1,
  label: {
    es: 'Clóset / Vestidor Modular',
    en: 'Modular Closet / Wardrobe',
  },
  description: {
    es: 'Módulo de vestidor con cuerpos verticales, tubo colgador metálico, repisas regulables, cajonera inferior abierta/cerrada y puertas opcionales.',
    en: 'Modular wardrobe with vertical bays, hanging rod, adjustable shelves, dual-state lower drawers (open/closed), and optional doors with handles.',
  },
  defaultCategory: 'OST_Casework',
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
      defaultValue: 2.1,
      min: 1.0,
      max: 4.2,
      step: 0.1,
    },
    {
      id: 'alto_total',
      kind: 'number',
      label: { es: 'Alto total', en: 'Total height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Alto_Total',
      defaultValue: 2.2,
      min: 1.8,
      max: 2.8,
      step: 0.05,
    },
    {
      id: 'profundidad',
      kind: 'number',
      label: { es: 'Profundidad', en: 'Depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad',
      defaultValue: 0.6,
      min: 0.45,
      max: 0.75,
      step: 0.02,
    },
    {
      id: 'espesor_tablero',
      kind: 'number',
      label: { es: 'Espesor de tablero', en: 'Board thickness' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.02,
      min: 0.015,
      max: 0.035,
      step: 0.005,
    },
    {
      id: 'num_cuerpos',
      kind: 'number',
      label: { es: 'Cuerpos verticales', en: 'Vertical bays' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 3,
      min: 1,
      max: 6,
      step: 1,
    },
    {
      id: 'repisas_por_cuerpo',
      kind: 'number',
      label: { es: 'Repisas regulables', en: 'Adjustable shelves' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 3,
      min: 1,
      max: 6,
      step: 1,
    },
    {
      id: 'num_cajones',
      kind: 'number',
      label: { es: 'Cajones inferiores', en: 'Lower drawers' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 3,
      min: 1,
      max: 5,
      step: 1,
    },
    {
      id: 'Abrir_Cajonera',
      kind: 'boolean',
      label: { es: 'Abrir cajonera inferior', en: 'Open lower drawers' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Abrir_Cajonera',
      defaultValue: false,
    },
    {
      id: 'Mostrar_Puertas',
      kind: 'boolean',
      label: { es: 'Mostrar puertas frontales', en: 'Show front doors' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Puertas',
      defaultValue: false,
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
      id: 'Mostrar_Panel_Trasero',
      kind: 'boolean',
      label: { es: 'Mostrar panel trasero', en: 'Show back panel' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Panel_Trasero',
      defaultValue: true,
    },
  ],
  derivedParams: [
    {
      id: 'Vis_Cajonera_Cerrada',
      revitName: 'Vis_Cajonera_Cerrada',
      label: { es: 'Visibilidad cajonera cerrada', en: 'Closed drawers visibility' },
      op: 'not',
      sourceParamId: 'Abrir_Cajonera',
    },
  ],
  defaultMaterials: [
    {
      id: 'casco',
      revitName: 'Melamina Roble Arena - Estructura Clóset',
      label: { es: 'Estructura y repisas', en: 'Carcass and shelves' },
      rgb: [216, 194, 164],
      shininess: 40,
      smoothness: 55,
    },
    {
      id: 'frentes',
      revitName: 'Melamina Grafito Mate - Puertas y Cajones',
      label: { es: 'Puertas y frentes de cajón', en: 'Doors and drawer fronts' },
      rgb: [82, 84, 88],
      shininess: 45,
      smoothness: 60,
    },
    {
      id: 'fondo',
      revitName: 'Melamina Marfil - Fondo Clóset',
      label: { es: 'Panel trasero', en: 'Back panel' },
      rgb: [238, 236, 230],
      shininess: 35,
      smoothness: 60,
    },
    {
      id: 'herrajes',
      revitName: 'Acero Cromado - Tubo y Tiradores',
      label: { es: 'Tubo colgador y tiradores', en: 'Hanging rod & hardware' },
      rgb: [198, 204, 210],
      shininess: 105,
      smoothness: 80,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const espesor = clampLengthWithNotice(
      raw.espesor_tablero,
      0.012,
      0.08,
      0.02,
      'espesor_tablero',
      'CLAMP_BOARD_THICK',
      notices
    );
    const minProf = Math.max(0.35, quantizeMeters(2 * espesor + 0.25));
    const prof = clampLengthWithNotice(
      raw.profundidad,
      minProf,
      1.5,
      0.6,
      'profundidad',
      'CLAMP_DEPTH',
      notices
    );
    const minAncho = quantizeMeters(2 * espesor + 0.4);
    const ancho = clampLengthWithNotice(
      raw.ancho_total,
      minAncho,
      20.0,
      2.1,
      'ancho_total',
      'CLAMP_WIDTH',
      notices
    );
    const alto = clampLengthWithNotice(
      raw.alto_total,
      1.4,
      10.0,
      2.2,
      'alto_total',
      'CLAMP_HEIGHT',
      notices
    );

    const maxCuerpos = Math.max(1, Math.floor((ancho - espesor) / (0.4 + espesor)));
    const cuerpos = clampIntWithNotice(
      raw.num_cuerpos,
      1,
      maxCuerpos,
      3,
      'num_cuerpos',
      'CLAMP_BAYS',
      notices,
      'clamp.colsMinClear',
      { minClear: '0.40 m' }
    );

    const maxRepisas = Math.max(1, Math.floor((alto - 0.85) / 0.22));
    const repisas = clampIntWithNotice(
      raw.repisas_por_cuerpo,
      1,
      maxRepisas,
      3,
      'repisas_por_cuerpo',
      'CLAMP_SHELVES',
      notices
    );

    const maxCajones = Math.max(1, Math.min(6, Math.floor((alto * 0.42) / 0.14)));
    const cajones = clampIntWithNotice(
      raw.num_cajones,
      1,
      maxCajones,
      3,
      'num_cajones',
      'CLAMP_DRAWERS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      ancho_total: ancho,
      alto_total: alto,
      profundidad: prof,
      espesor_tablero: espesor,
      num_cuerpos: cuerpos,
      repisas_por_cuerpo: repisas,
      num_cajones: cajones,
      Abrir_Cajonera:
        typeof raw.Abrir_Cajonera === 'boolean' ? raw.Abrir_Cajonera : false,
      Mostrar_Puertas:
        typeof raw.Mostrar_Puertas === 'boolean' ? raw.Mostrar_Puertas : false,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
      Mostrar_Panel_Trasero:
        typeof raw.Mostrar_Panel_Trasero === 'boolean' ? raw.Mostrar_Panel_Trasero : true,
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
    const cuerpos = Number(resolved.num_cuerpos);
    const repisas = Number(resolved.repisas_por_cuerpo);
    const cajones = Number(resolved.num_cajones);

    const zocH = 0.08;
    const backThick = 0.008;
    const yBodyMax = quantizeMeters(prof - backThick);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Side gables down to Z = 0 so hiding plinth never floats the frame
    primitives.push(
      {
        kind: 'box',
        id: 'costado_izq',
        x1: 0,
        y1: 0,
        x2: t,
        y2: yBodyMax,
        zIni: 0,
        zFin: alto,
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'box',
        id: 'costado_der',
        x1: ancho - t,
        y1: 0,
        x2: ancho,
        y2: yBodyMax,
        zIni: 0,
        zFin: alto,
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      }
    );

    // 2. Bottom base shelf & top cap
    primitives.push(
      {
        kind: 'box',
        id: 'base_inferior',
        x1: t,
        y1: 0,
        x2: ancho - t,
        y2: yBodyMax,
        zIni: zocH,
        zFin: zocH + t,
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'box',
        id: 'techo_superior',
        x1: t,
        y1: 0,
        x2: ancho - t,
        y2: yBodyMax,
        zIni: alto - t,
        zFin: alto,
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      }
    );

    // 3. Recessed plinth (Mostrar_Zocalo) & Back panel (Mostrar_Panel_Trasero)
    primitives.push(
      {
        kind: 'box',
        id: 'zocalo_frontal',
        x1: t,
        y1: 0.035,
        x2: ancho - t,
        y2: 0.035 + t,
        zIni: 0,
        zFin: zocH,
        materialId: 'frentes',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Zocalo',
        partRole: 'trim',
        subcategory: 'Zocalo',
      },
      {
        kind: 'box',
        id: 'zocalo_trasero',
        x1: t,
        y1: yBodyMax - t,
        x2: ancho - t,
        y2: yBodyMax,
        zIni: 0,
        zFin: zocH,
        materialId: 'frentes',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Zocalo',
        partRole: 'trim',
        subcategory: 'Zocalo',
      },
      {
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
      }
    );

    // 4. Vertical dividers between bays
    const bayW = (ancho - (cuerpos + 1) * t) / cuerpos;
    const divZIni = zocH + t;
    const divZFin = alto - t;
    for (let j = 1; j < cuerpos; j++) {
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
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      });
    }

    // 5. Lower drawer bank + upper hanging/shelving bays + optional outer doors
    const innerSpanZ = divZFin - divZIni;
    const drawerUnitH = Math.min(0.18, (innerSpanZ * 0.34) / cajones);
    const drawerBankTopZ = quantizeMeters(divZIni + cajones * drawerUnitH);
    const upperStartZ = quantizeMeters(drawerBankTopZ + t);
    const upperSpanZ = divZFin - upperStartZ;

    for (let c = 0; c < cuerpos; c++) {
      const bayX1 = t + c * (bayW + t);
      const bayX2 = bayX1 + bayW;

      // Top cover shelf over drawer bank
      primitives.push({
        kind: 'box',
        id: `tapa_cajonera_${c}`,
        x1: bayX1,
        y1: 0.005,
        x2: bayX2,
        y2: yBodyMax,
        zIni: drawerBankTopZ,
        zFin: upperStartZ,
        materialId: 'casco',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      });

      // Drawers inside this bay (recessed at y=0.015 so front doors close cleanly)
      for (let d = 0; d < cajones; d++) {
        const dz1 = divZIni + d * drawerUnitH + 0.004;
        const dz2 = divZIni + (d + 1) * drawerUnitH - 0.004;
        const dzMid = (dz1 + dz2) * 0.5;
        const cxDrawer = (bayX1 + bayX2) * 0.5;
        const handleW = Math.min(0.16, bayW * 0.35);

        // Closed state -> Vis_Cajonera_Cerrada = not(Abrir_Cajonera)
        primitives.push(
          {
            kind: 'box',
            id: `cajon_frente_cerrado_c${c}_${d}`,
            x1: bayX1 + 0.004,
            y1: 0.012,
            x2: bayX2 - 0.004,
            y2: 0.03,
            zIni: dz1,
            zFin: dz2,
            materialId: 'frentes',
            lod: LOD_FULL,
            visibilityParamId: 'Vis_Cajonera_Cerrada',
            partRole: 'panel',
            subcategory: 'Cajonera',
          },
          {
            kind: 'box',
            id: `cajon_tirador_cerrado_c${c}_${d}`,
            x1: cxDrawer - handleW * 0.5,
            y1: 0.003,
            x2: cxDrawer + handleW * 0.5,
            y2: 0.012,
            zIni: dzMid - 0.006,
            zFin: dzMid + 0.006,
            materialId: 'herrajes',
            lod: LOD_NO_COARSE,
            visibilityParamId: 'Vis_Cajonera_Cerrada',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );

        // Open state -> Abrir_Cajonera (stagger top drawer further out)
        const pullOut = d === cajones - 1 ? 0.28 : 0.14;
        primitives.push(
          {
            kind: 'box',
            id: `cajon_bandeja_abierta_c${c}_${d}`,
            x1: bayX1 + 0.012,
            y1: -pullOut + 0.018,
            x2: bayX2 - 0.012,
            y2: 0.05,
            zIni: dz1 + 0.004,
            zFin: dz2 - 0.01,
            materialId: 'casco',
            lod: LOD_NO_COARSE,
            visibilityParamId: 'Abrir_Cajonera',
            partRole: 'panel',
            subcategory: 'Cajonera',
          },
          {
            kind: 'box',
            id: `cajon_frente_abierto_c${c}_${d}`,
            x1: bayX1 + 0.004,
            y1: -pullOut,
            x2: bayX2 - 0.004,
            y2: -pullOut + 0.018,
            zIni: dz1,
            zFin: dz2,
            materialId: 'frentes',
            lod: LOD_NO_COARSE,
            visibilityParamId: 'Abrir_Cajonera',
            partRole: 'panel',
            subcategory: 'Cajonera',
          },
          {
            kind: 'box',
            id: `cajon_tirador_abierto_c${c}_${d}`,
            x1: cxDrawer - handleW * 0.5,
            y1: -pullOut - 0.01,
            x2: cxDrawer + handleW * 0.5,
            y2: -pullOut,
            zIni: dzMid - 0.006,
            zFin: dzMid + 0.006,
            materialId: 'herrajes',
            lod: LOD_NO_COARSE,
            visibilityParamId: 'Abrir_Cajonera',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );
      }

      // 2D projection of top open drawer for this bay
      symbolicLines.push(
        {
          kind: 'line',
          id: `sym_cajon_izq_${c}`,
          x1: bayX1 + 0.004,
          y1: 0,
          x2: bayX1 + 0.004,
          y2: -0.28,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Abrir_Cajonera',
        },
        {
          kind: 'line',
          id: `sym_cajon_frente_${c}`,
          x1: bayX1 + 0.004,
          y1: -0.28,
          x2: bayX2 - 0.004,
          y2: -0.28,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Abrir_Cajonera',
        },
        {
          kind: 'line',
          id: `sym_cajon_der_${c}`,
          x1: bayX2 - 0.004,
          y1: -0.28,
          x2: bayX2 - 0.004,
          y2: 0,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Abrir_Cajonera',
        }
      );

      // Upper section: even bays have hanging rod + upper luggage shelf(s); odd bays have adjustable shelves
      const isHangingBay = c % 2 === 0;
      if (isHangingBay) {
        const maleteroZ = quantizeMeters(divZFin - 0.34);
        primitives.push({
          kind: 'box',
          id: `repisa_maletero_c${c}`,
          x1: bayX1,
          y1: 0,
          x2: bayX2,
          y2: yBodyMax,
          zIni: maleteroZ,
          zFin: maleteroZ + t,
          materialId: 'casco',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Repisas',
        });

        // If single-bay closet, allow extra upper shelf when repisas >= 2 while preserving >= 0.85m hanging drop
        if (cuerpos === 1 && repisas > 1) {
          const extraMax = Math.min(repisas - 1, Math.floor((maleteroZ - upperStartZ - 0.85) / 0.22));
          for (let r = 1; r <= extraMax; r++) {
            const rz = upperStartZ + r * 0.22;
            primitives.push({
              kind: 'box',
              id: `repisa_extra_c${c}_${r}`,
              x1: bayX1,
              y1: 0,
              x2: bayX2,
              y2: yBodyMax,
              zIni: rz,
              zFin: rz + t,
              materialId: 'casco',
              lod: LOD_FULL,
              partRole: 'panel',
              subcategory: 'Repisas',
            });
          }
        }

        // Hanging rod (horizontal X-axis cylinder) + vertical cylindrical support drop-rods
        const rodCy = quantizeMeters(yBodyMax * 0.5);
        const rodRadius = 0.012;
        const rodCz = quantizeMeters(maleteroZ - 0.065);
        const rodTopZ = quantizeMeters(rodCz + rodRadius);
        const supOff = Math.min(0.06, bayW * 0.12);
        primitives.push(
          {
            kind: 'cylinder',
            id: `soporte_tubo_izq_c${c}`,
            cx: bayX1 + supOff,
            cy: rodCy,
            radius: 0.008,
            zIni: rodCz,
            zFin: maleteroZ,
            materialId: 'herrajes',
            lod: LOD_NO_PLAN,
            partRole: 'hardware',
            subcategory: 'Herrajes',
          },
          {
            kind: 'cylinder',
            id: `soporte_tubo_der_c${c}`,
            cx: bayX2 - supOff,
            cy: rodCy,
            radius: 0.008,
            zIni: rodCz,
            zFin: maleteroZ,
            materialId: 'herrajes',
            lod: LOD_NO_PLAN,
            partRole: 'hardware',
            subcategory: 'Herrajes',
          },
          {
            kind: 'cylinder',
            id: `tubo_colgador_c${c}`,
            axis: 'X',
            cx: (bayX1 + bayX2) * 0.5,
            cy: rodCy,
            cz: rodCz,
            xIni: bayX1 + 0.004,
            xFin: bayX2 - 0.004,
            radius: rodRadius,
            zIni: rodCz - rodRadius,
            zFin: rodTopZ,
            materialId: 'herrajes',
            lod: LOD_NO_PLAN,
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );
      } else {
        const shelfStep = upperSpanZ / (repisas + 1);
        for (let r = 1; r <= repisas; r++) {
          const rz = upperStartZ + r * shelfStep;
          primitives.push({
            kind: 'box',
            id: `repisa_c${c}_${r}`,
            x1: bayX1,
            y1: 0,
            x2: bayX2,
            y2: yBodyMax,
            zIni: rz,
            zFin: rz + t,
            materialId: 'casco',
            lod: LOD_FULL,
            partRole: 'panel',
            subcategory: 'Repisas',
          });
        }
      }

      // Optional full-height front doors (Mostrar_Puertas)
      const doorZ1 = zocH + 0.003;
      const doorZ2 = alto - 0.003;
      const doorCenterZ = (doorZ1 + doorZ2) * 0.45;
      const handleHalfH = 0.14;

      if (bayW <= 0.58) {
        const dx1 = bayX1 + 0.003;
        const dx2 = bayX2 - 0.003;
        const doorW = dx2 - dx1;
        primitives.push(
          {
            kind: 'box',
            id: `puerta_c${c}`,
            x1: dx1,
            y1: -0.022,
            x2: dx2,
            y2: -0.004,
            zIni: doorZ1,
            zFin: doorZ2,
            materialId: 'frentes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'panel',
            subcategory: 'Puertas',
          },
          {
            kind: 'cylinder',
            id: `tirador_puerta_c${c}`,
            cx: dx2 - 0.035,
            cy: -0.032,
            radius: 0.007,
            zIni: doorCenterZ - handleHalfH,
            zFin: doorCenterZ + handleHalfH,
            materialId: 'herrajes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );
        symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja_c${c}`,
            x1: dx1,
            y1: 0,
            x2: dx1,
            y2: -doorW,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'arc',
            id: `sym_arco_c${c}`,
            cx: dx1,
            cy: 0,
            radius: doorW,
            angIni: -Math.PI / 2,
            angFin: 0,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          }
        );
      } else {
        const xMid = (bayX1 + bayX2) * 0.5;
        const lx1 = bayX1 + 0.003;
        const lx2 = xMid - 0.0015;
        const rx1 = xMid + 0.0015;
        const rx2 = bayX2 - 0.003;
        const lw = lx2 - lx1;
        const rw = rx2 - rx1;

        primitives.push(
          {
            kind: 'box',
            id: `puerta_c${c}_izq`,
            x1: lx1,
            y1: -0.022,
            x2: lx2,
            y2: -0.004,
            zIni: doorZ1,
            zFin: doorZ2,
            materialId: 'frentes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'panel',
            subcategory: 'Puertas',
          },
          {
            kind: 'cylinder',
            id: `tirador_puerta_c${c}_izq`,
            cx: lx2 - 0.035,
            cy: -0.032,
            radius: 0.007,
            zIni: doorCenterZ - handleHalfH,
            zFin: doorCenterZ + handleHalfH,
            materialId: 'herrajes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          },
          {
            kind: 'box',
            id: `puerta_c${c}_der`,
            x1: rx1,
            y1: -0.022,
            x2: rx2,
            y2: -0.004,
            zIni: doorZ1,
            zFin: doorZ2,
            materialId: 'frentes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'panel',
            subcategory: 'Puertas',
          },
          {
            kind: 'cylinder',
            id: `tirador_puerta_c${c}_der`,
            cx: rx1 + 0.035,
            cy: -0.032,
            radius: 0.007,
            zIni: doorCenterZ - handleHalfH,
            zFin: doorCenterZ + handleHalfH,
            materialId: 'herrajes',
            lod: LOD_FULL,
            visibilityParamId: 'Mostrar_Puertas',
            partRole: 'hardware',
            subcategory: 'Herrajes',
          }
        );

        symbolicLines.push(
          {
            kind: 'line',
            id: `sym_hoja_c${c}_izq`,
            x1: lx1,
            y1: 0,
            x2: lx1,
            y2: -lw,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'arc',
            id: `sym_arco_c${c}_izq`,
            cx: lx1,
            cy: 0,
            radius: lw,
            angIni: -Math.PI / 2,
            angFin: 0,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'line',
            id: `sym_hoja_c${c}_der`,
            x1: rx2,
            y1: 0,
            x2: rx2,
            y2: -rw,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          },
          {
            kind: 'arc',
            id: `sym_arco_c${c}_der`,
            cx: rx2,
            cy: 0,
            radius: rw,
            angIni: -Math.PI,
            angFin: -Math.PI / 2,
            z: 0,
            subcategory: 'Abatimiento_2D',
            visibilityParamId: 'Mostrar_Puertas',
          }
        );
      }
    }

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);
    const abrirCajonera = Boolean(resolved.Abrir_Cajonera);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Clóset Vestidor ${ancho.toFixed(2)}x${prof.toFixed(2)}x${alto.toFixed(2)}m (${cuerpos} cuerpos)`,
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
          id: 'Abrir_Cajonera',
          revitName: 'Abrir_Cajonera',
          defaultValue: abrirCajonera,
        },
        {
          id: 'Mostrar_Puertas',
          revitName: 'Mostrar_Puertas',
          defaultValue: Boolean(resolved.Mostrar_Puertas),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
        {
          id: 'Mostrar_Panel_Trasero',
          revitName: 'Mostrar_Panel_Trasero',
          defaultValue: Boolean(resolved.Mostrar_Panel_Trasero),
        },
      ],
      derivedParams: [
        {
          id: 'Vis_Cajonera_Cerrada',
          revitName: 'Vis_Cajonera_Cerrada',
          op: 'not',
          sourceRevitName: 'Abrir_Cajonera',
          resolvedValue: !abrirCajonera,
        },
      ],
      identity: {
        description: `Clóset vestidor modular ${ancho.toFixed(2)}x${prof.toFixed(2)}x${alto.toFixed(2)}m con ${cuerpos} cuerpo(s)`,
        typeComments: 'Generado por MuebleGen para Revit 2024–2027 (dimensiones horneadas)',
      },
      fullBounds: computeBounds(primitives),
      activeBounds: computeBounds(primitives, (p) =>
        evalVisibilityParam(p.visibilityParamId, resolved, [
          {
            id: 'Vis_Cajonera_Cerrada',
            op: 'not',
            sourceParamId: 'Abrir_Cajonera',
            resolvedValue: !abrirCajonera,
          },
        ])
      ),
    };

    return validateModelIR(model);
  },
};
