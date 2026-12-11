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
import { clampLengthWithNotice } from './helpers';

const LOD_FULL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };

export const boothRestauranteTemplate: TemplateDefinition = {
  id: 'booth_restaurante',
  version: 1,
  label: {
    es: 'Booth Acústico / Cabina Restaurante',
    en: 'Restaurant Booth / Acoustic Pod',
  },
  description: {
    es: 'Cabina tapizada de cara simple o doble enfrentada con mesa central sobre pedestal, panel lateral envolvente y techo acústico opcional.',
    en: 'Single or opposing double-bench upholstered booth with central pedestal table, acoustic side privacy wall, and optional overhead canopy.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.68, -1.0, 0.58],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'configuracion',
      kind: 'enum',
      label: { es: 'Configuración', en: 'Configuration' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 'doble_cara',
      options: [
        { value: 'cara_simple', label: { es: 'Banca simple (1 lado)', en: 'Single bench' } },
        { value: 'doble_cara', label: { es: 'Cabina doble enfrentada', en: 'Opposing double booth' } },
      ],
    },
    {
      id: 'ancho_booth',
      kind: 'number',
      label: { es: 'Ancho asiento X', en: 'Bench width X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Booth',
      defaultValue: 1.35,
      min: 1.0,
      max: 2.2,
      step: 0.05,
    },
    {
      id: 'profundidad_total',
      kind: 'number',
      label: { es: 'Profundidad total Y', en: 'Total depth Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Total',
      defaultValue: 1.85,
      min: 1.55,
      max: 2.3,
      step: 0.05,
      visibleWhen: { configuracion: 'doble_cara' },
    },
    {
      id: 'alto_respaldo',
      kind: 'number',
      label: { es: 'Altura de respaldo', en: 'Backrest height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Respaldo',
      defaultValue: 1.15,
      min: 0.9,
      max: 1.6,
      step: 0.05,
    },
    {
      id: 'altura_asiento',
      kind: 'number',
      label: { es: 'Altura de asiento', en: 'Seat height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'structural',
      defaultValue: 0.46,
      min: 0.42,
      max: 0.5,
      step: 0.01,
    },
    {
      id: 'Mostrar_Mesa',
      kind: 'boolean',
      label: { es: 'Mostrar mesa central', en: 'Show central table' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Mesa',
      defaultValue: true,
      visibleWhen: { configuracion: 'doble_cara' },
    },
    {
      id: 'Mostrar_Panel_Lateral',
      kind: 'boolean',
      label: { es: 'Mostrar panel lateral acústico', en: 'Show acoustic side panel' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Panel_Lateral',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Techo_Acustico',
      kind: 'boolean',
      label: { es: 'Mostrar techo acústico', en: 'Show acoustic canopy' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Techo_Acustico',
      defaultValue: false,
    },
  ],
  derivedParams: [
    {
      id: 'Vis_Sin_Panel_Lateral',
      revitName: 'Vis_Sin_Panel_Lateral',
      label: { es: 'Sin panel lateral acústico', en: 'Without acoustic side panel' },
      op: 'not',
      sourceParamId: 'Mostrar_Panel_Lateral',
    },
    {
      id: 'Vis_Poste_Techo_Acustico',
      revitName: 'Vis_Poste_Techo_Acustico',
      label: { es: 'Visibilidad poste techo acústico', en: 'Acoustic canopy post visibility' },
      op: 'and',
      sourceParamIds: ['Vis_Sin_Panel_Lateral', 'Mostrar_Techo_Acustico'],
    },
  ],
  defaultMaterials: [
    {
      id: 'tapiz',
      revitName: 'Tela Acústica Terracota / Azul - Booth',
      label: { es: 'Tapiz asientos y paneles', en: 'Seat & panel upholstery' },
      rgb: [64, 96, 122],
      shininess: 18,
      smoothness: 24,
    },
    {
      id: 'madera',
      revitName: 'Madera Roble - Cubierta Mesa y Estructura',
      label: { es: 'Cubierta mesa y respaldos', en: 'Tabletop & shell trim' },
      rgb: [192, 152, 108],
      shininess: 48,
      smoothness: 58,
    },
    {
      id: 'metal',
      revitName: 'Acero Negro Mate - Zócalo y Pedestal',
      label: { es: 'Zócalo y pedestal mesa', en: 'Plinth & table pedestal' },
      rgb: [44, 48, 54],
      shininess: 76,
      smoothness: 70,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];
    const cfg: 'cara_simple' | 'doble_cara' =
      raw.configuracion === 'cara_simple' ? 'cara_simple' : 'doble_cara';

    const ancho = clampLengthWithNotice(
      raw.ancho_booth,
      0.8,
      4.0,
      1.35,
      'ancho_booth',
      'CLAMP_WIDTH',
      notices
    );
    const prof = clampLengthWithNotice(
      raw.profundidad_total,
      1.4,
      3.5,
      1.85,
      'profundidad_total',
      'CLAMP_DEPTH',
      notices
    );
    const altAsiento = clampLengthWithNotice(
      raw.altura_asiento,
      0.38,
      0.56,
      0.46,
      'altura_asiento',
      'CLAMP_SEAT_HEIGHT',
      notices
    );
    const minRespaldo = quantizeMeters(altAsiento + 0.35);
    const altRespaldo = clampLengthWithNotice(
      raw.alto_respaldo,
      minRespaldo,
      2.4,
      1.15,
      'alto_respaldo',
      'CLAMP_BACK_HEIGHT',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      configuracion: cfg,
      ancho_booth: ancho,
      profundidad_total: prof,
      alto_respaldo: altRespaldo,
      altura_asiento: altAsiento,
      Mostrar_Mesa: typeof raw.Mostrar_Mesa === 'boolean' ? raw.Mostrar_Mesa : true,
      Mostrar_Panel_Lateral:
        typeof raw.Mostrar_Panel_Lateral === 'boolean' ? raw.Mostrar_Panel_Lateral : true,
      Mostrar_Techo_Acustico:
        typeof raw.Mostrar_Techo_Acustico === 'boolean' ? raw.Mostrar_Techo_Acustico : false,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const cfg = resolved.configuracion as 'cara_simple' | 'doble_cara';
    const ancho = Number(resolved.ancho_booth);
    const profDouble = Number(resolved.profundidad_total);
    const altRespaldo = Number(resolved.alto_respaldo);
    const altAsiento = Number(resolved.altura_asiento);

    const benchDepth = 0.62;
    const totalY = cfg === 'doble_cara' ? profDouble : benchDepth;
    const zocH = 0.1;
    const panelWallT = 0.06;
    const xSeatIni = panelWallT;
    const xSeatFin = ancho;

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    const addBench = (idPrefix: string, y1: number, y2: number, backSide: 'lowY' | 'highY') => {
      const zPiv = quantizeMeters(altAsiento - 0.08);
      const backDepth = 0.08;
      const alpha = Number(Math.min(0.12, 0.18 / Math.max(0.4, altRespaldo - zPiv)).toFixed(4));
      const backH = (altRespaldo - zPiv - backDepth * Math.sin(alpha)) / Math.cos(alpha);
      const backLeanOffset = backH * Math.sin(alpha);
      const backPivotX = quantizeMeters((xSeatIni + xSeatFin) * 0.5);

      const seatY1 = backSide === 'lowY' ? quantizeMeters(y1 + backLeanOffset + backDepth - 0.01) : y1;
      const seatY2 = backSide === 'lowY' ? y2 : quantizeMeters(y2 - backLeanOffset - backDepth + 0.01);
      const backY1 = backSide === 'lowY' ? y1 + backLeanOffset : y2 - backLeanOffset - backDepth;
      const backY2 = backSide === 'lowY' ? y1 + backLeanOffset + backDepth : y2 - backLeanOffset;
      const backPivotY = backSide === 'lowY' ? y1 + backLeanOffset : y2 - backLeanOffset;
      const backRotX = backSide === 'lowY' ? alpha : -alpha;

      primitives.push(
        {
          kind: 'box',
          id: `${idPrefix}_zocalo`,
          x1: xSeatIni + 0.04,
          y1: y1 + 0.04,
          x2: xSeatFin - 0.04,
          y2: y2 - 0.04,
          zIni: 0,
          zFin: zocH,
          materialId: 'metal',
          lod: LOD_NO_PLAN,
          partRole: 'trim',
          subcategory: 'Zocalo',
        },
        {
          kind: 'box',
          id: `${idPrefix}_base`,
          x1: xSeatIni,
          y1,
          x2: xSeatFin,
          y2,
          zIni: zocH,
          zFin: altAsiento - 0.1,
          materialId: 'madera',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Estructura',
        },
        {
          kind: 'box',
          id: `${idPrefix}_cojin`,
          x1: xSeatIni,
          y1: seatY1,
          x2: xSeatFin,
          y2: seatY2,
          zIni: altAsiento - 0.1,
          zFin: altAsiento,
          materialId: 'tapiz',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Tapiz',
        },
        {
          kind: 'box',
          id: `${idPrefix}_respaldo`,
          x1: xSeatIni,
          y1: backY1,
          x2: xSeatFin,
          y2: backY2,
          zIni: zPiv,
          zFin: zPiv + backH,
          rotation: [backRotX, 0, 0],
          pivot: [backPivotX, backPivotY, zPiv],
          materialId: 'tapiz',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Tapiz',
        }
      );
    };

    if (cfg === 'cara_simple') {
      addBench('banca_1', 0, benchDepth, 'highY');
    } else {
      // Opposing benches facing center Y = totalY * 0.5
      addBench('banca_sur', 0, benchDepth, 'lowY');
      addBench('banca_norte', totalY - benchDepth, totalY, 'highY');

      // Central pedestal table (Mostrar_Mesa)
      const tableH = 0.75;
      const tableW = Math.max(0.55, Math.min(0.85, totalY - 2 * benchDepth + 0.14));
      const cy = quantizeMeters(totalY * 0.5);
      const cx = quantizeMeters((xSeatIni + xSeatFin) * 0.5);

      primitives.push(
        {
          kind: 'revolve',
          id: 'mesa_booth_base',
          profile: [
            [0, 0],
            [0.24, 0],
            [0.22, 0.012],
            [0.06, 0.025],
            [0, 0.025],
          ],
          axisOrigin: [cx, cy, 0],
          axisDirection: [0, 0, 1],
          angle: 2 * Math.PI,
          materialId: 'metal',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Mesa',
          partRole: 'hardware',
          subcategory: 'Mesa',
        },
        {
          kind: 'cylinder',
          id: 'mesa_booth_columna',
          cx,
          cy,
          radius: 0.04,
          zIni: 0.025,
          zFin: tableH - 0.03,
          materialId: 'metal',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Mesa',
          partRole: 'hardware',
          subcategory: 'Mesa',
        },
        {
          kind: 'box',
          id: 'mesa_booth_cubierta',
          x1: xSeatIni + 0.04,
          y1: cy - tableW * 0.5,
          x2: xSeatFin - 0.04,
          y2: cy + tableW * 0.5,
          zIni: tableH - 0.03,
          zFin: tableH,
          materialId: 'madera',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Mesa',
          partRole: 'panel',
          subcategory: 'Mesa',
        }
      );

      symbolicLines.push({
        kind: 'line',
        id: 'sym_mesa_eje',
        x1: xSeatIni + 0.06,
        y1: cy,
        x2: xSeatFin - 0.06,
        y2: cy,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Mesa',
      });
    }

    // Acoustic side wall (Mostrar_Panel_Lateral) & optional overhead canopy (Mostrar_Techo_Acustico)
    const canopyZ = quantizeMeters(Math.max(altRespaldo + 0.35, 1.85));
    const showSide = Boolean(resolved.Mostrar_Panel_Lateral);
    const showCanopy = Boolean(resolved.Mostrar_Techo_Acustico);

    primitives.push(
      {
        kind: 'box',
        id: 'panel_lateral_acustico',
        x1: 0,
        y1: 0,
        x2: panelWallT,
        y2: totalY,
        zIni: 0,
        zFin: showCanopy ? canopyZ : altRespaldo,
        materialId: 'tapiz',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Panel_Lateral',
        partRole: 'panel',
        subcategory: 'Panel_Acustico',
      },
      {
        kind: 'box',
        id: 'techo_acustico',
        x1: 0,
        y1: 0,
        x2: ancho,
        y2: totalY,
        zIni: canopyZ,
        zFin: canopyZ + 0.06,
        materialId: 'tapiz',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Techo_Acustico',
        partRole: 'panel',
        subcategory: 'Panel_Acustico',
      }
    );

    primitives.push({
      kind: 'box',
      id: 'poste_techo_acustico',
      x1: 0,
      y1: totalY * 0.5 - 0.03,
      x2: panelWallT,
      y2: totalY * 0.5 + 0.03,
      zIni: altRespaldo,
      zFin: canopyZ,
      materialId: 'metal',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Vis_Poste_Techo_Acustico',
      partRole: 'trim',
      subcategory: 'Panel_Acustico',
    });

    symbolicLines.push({
      kind: 'line',
      id: 'sym_techo_proy',
      x1: ancho,
      y1: 0,
      x2: ancho,
      y2: totalY,
      z: 0,
      subcategory: 'Proyeccion_2D',
      visibilityParamId: 'Mostrar_Techo_Acustico',
    });

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const derivedList = [
      {
        id: 'Vis_Sin_Panel_Lateral',
        revitName: 'Vis_Sin_Panel_Lateral',
        op: 'not' as const,
        sourceRevitName: 'Mostrar_Panel_Lateral',
        resolvedValue: !showSide,
      },
      {
        id: 'Vis_Poste_Techo_Acustico',
        revitName: 'Vis_Poste_Techo_Acustico',
        op: 'and' as const,
        sourceRevitName: 'Vis_Sin_Panel_Lateral',
        sourceRevitNames: ['Vis_Sin_Panel_Lateral', 'Mostrar_Techo_Acustico'],
        resolvedValue: !showSide && showCanopy,
      },
    ];

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Booth ${cfg === 'doble_cara' ? 'Doble' : 'Simple'} ${ancho.toFixed(2)}x${totalY.toFixed(2)}m`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Ancho_Booth', meters: ancho },
        ...(cfg === 'doble_cara'
          ? [{ revitName: 'Info_Profundidad_Total', meters: totalY }]
          : []),
        { revitName: 'Info_Altura_Respaldo', meters: altRespaldo },
      ],
      visibilityParams: [
        ...(cfg === 'doble_cara'
          ? [
              {
                id: 'Mostrar_Mesa',
                revitName: 'Mostrar_Mesa',
                defaultValue: Boolean(resolved.Mostrar_Mesa),
              },
            ]
          : []),
        {
          id: 'Mostrar_Panel_Lateral',
          revitName: 'Mostrar_Panel_Lateral',
          defaultValue: showSide,
        },
        {
          id: 'Mostrar_Techo_Acustico',
          revitName: 'Mostrar_Techo_Acustico',
          defaultValue: showCanopy,
        },
      ],
      derivedParams: derivedList,
      identity: {
        description: `Booth acústico ${cfg === 'doble_cara' ? 'doble cara' : 'simple'} ${ancho.toFixed(2)}x${totalY.toFixed(2)}m`,
        typeComments: 'Generado por MuebleGen para Revit 2024–2027 (dimensiones horneadas)',
      },
      fullBounds: computeBounds(primitives),
      activeBounds: computeBounds(primitives, (p) =>
        evalVisibilityParam(p.visibilityParamId, resolved, derivedList)
      ),
    };

    return validateModelIR(model);
  },
};
