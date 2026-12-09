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

export const recepcionCurvaTemplate: TemplateDefinition = {
  id: 'recepcion_curva',
  version: 1,
  label: {
    es: 'Recepción Curva Paramétrica',
    en: 'Parametric Curved Reception Desk',
  },
  description: {
    es: 'Mostrador de recepción curvo con arcos concéntricos, cubierta interna de trabajo, repisa alta de atención, zócalo retranqueado y pases de cables.',
    en: 'Curved reception counter built from concentric arc bands with inner work desk, high visitor ledge, recessed plinth, and cable grommets.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.65, -1.0, 0.58],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'radio_exterior',
      kind: 'number',
      label: { es: 'Radio exterior', en: 'Outer radius' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Radio_Exterior',
      defaultValue: 1.6,
      min: 1.0,
      max: 3.0,
      step: 0.05,
    },
    {
      id: 'profundidad_mostrador',
      kind: 'number',
      label: { es: 'Profundidad mostrador', en: 'Counter depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Mostrador',
      defaultValue: 0.75,
      min: 0.55,
      max: 1.1,
      step: 0.05,
    },
    {
      id: 'angulo_barrido_deg',
      kind: 'number',
      label: { es: 'Ángulo de barrido (°)', en: 'Sweep angle (°)' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 120,
      min: 45,
      max: 240,
      step: 5,
    },
    {
      id: 'altura_atencion',
      kind: 'number',
      label: { es: 'Altura repisa atención', en: 'Visitor ledge height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Atencion',
      defaultValue: 1.12,
      min: 0.95,
      max: 1.25,
      step: 0.02,
    },
    {
      id: 'altura_trabajo',
      kind: 'number',
      label: { es: 'Altura cubierta trabajo', en: 'Work desk height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Trabajo',
      defaultValue: 0.76,
      min: 0.7,
      max: 0.9,
      step: 0.02,
    },
    {
      id: 'altura_zocalo',
      kind: 'number',
      label: { es: 'Altura de zócalo', en: 'Plinth height' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.1,
      min: 0.05,
      max: 0.18,
      step: 0.01,
    },
    {
      id: 'num_pases_cables',
      kind: 'number',
      label: { es: 'Pases de cables', en: 'Cable grommets' },
      group: { es: 'Equipamiento', en: 'Fixtures' },
      revitBinding: 'structural',
      defaultValue: 2,
      min: 1,
      max: 5,
      step: 1,
      visibleWhen: { Mostrar_Pase_Cables: true },
    },
    {
      id: 'Mostrar_Repisa_Atencion',
      kind: 'boolean',
      label: { es: 'Mostrar repisa alta de atención', en: 'Show high reception ledge' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Repisa_Atencion',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Zocalo',
      kind: 'boolean',
      label: { es: 'Mostrar zócalo retranqueado', en: 'Show recessed plinth' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Zocalo',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Pase_Cables',
      kind: 'boolean',
      label: { es: 'Mostrar pases de cables', en: 'Show cable grommets' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Pase_Cables',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'frente',
      revitName: 'Madera Roble - Frente Curvo Recepción',
      label: { es: 'Cuerpo y frente curvo', en: 'Curved body & front' },
      rgb: [192, 156, 114],
      shininess: 48,
      smoothness: 60,
    },
    {
      id: 'cubierta_trabajo',
      revitName: 'Melamina Grafito - Cubierta Trabajo',
      label: { es: 'Cubierta interna de trabajo', en: 'Inner work desk' },
      rgb: [72, 76, 82],
      shininess: 50,
      smoothness: 65,
    },
    {
      id: 'repisa_atencion',
      revitName: 'Mármol Claro - Repisa Atención',
      label: { es: 'Repisa alta de atención', en: 'High visitor ledge' },
      rgb: [236, 233, 226],
      shininess: 92,
      smoothness: 88,
    },
    {
      id: 'acento',
      revitName: 'Latón Cepillado - Zócalo y Perfiles',
      label: { es: 'Zócalo y perfiles metálicos', en: 'Plinth & metal trim' },
      rgb: [196, 164, 98],
      shininess: 108,
      smoothness: 84,
    },
    {
      id: 'oscuro',
      revitName: 'Negro Mate - Pase de Cables',
      label: { es: 'Pases de cables', en: 'Cable grommets' },
      rgb: [38, 40, 44],
      shininess: 45,
      smoothness: 60,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const rExt = clampLengthWithNotice(
      raw.radio_exterior,
      0.8,
      12.0,
      1.6,
      'radio_exterior',
      'CLAMP_OUTER_RADIUS',
      notices
    );
    const maxProf = Math.min(2.5, quantizeMeters(rExt - 0.3));
    const prof = clampLengthWithNotice(
      raw.profundidad_mostrador,
      0.45,
      maxProf,
      0.75,
      'profundidad_mostrador',
      'CLAMP_DEPTH',
      notices
    );
    const sweepDeg = clampIntWithNotice(
      raw.angulo_barrido_deg,
      30,
      300,
      120,
      'angulo_barrido_deg',
      'CLAMP_SWEEP_ANGLE',
      notices
    );
    const altAtencion = clampLengthWithNotice(
      raw.altura_atencion,
      0.85,
      2.5,
      1.12,
      'altura_atencion',
      'CLAMP_BAR_HEIGHT',
      notices
    );
    const maxTrab = quantizeMeters(altAtencion - 0.12);
    const altTrab = clampLengthWithNotice(
      raw.altura_trabajo,
      0.62,
      maxTrab,
      0.76,
      'altura_trabajo',
      'CLAMP_WORK_HEIGHT',
      notices
    );
    const altZocalo = clampLengthWithNotice(
      raw.altura_zocalo,
      0.03,
      0.3,
      0.1,
      'altura_zocalo',
      'CLAMP_PLINTH',
      notices
    );

    const rCable = (rExt - prof + (rExt - 0.16)) * 0.5;
    const sweepRad = (sweepDeg * Math.PI) / 180;
    const maxPases = Math.max(1, Math.min(8, Math.floor((rCable * sweepRad) / 0.22)));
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
      radio_exterior: rExt,
      profundidad_mostrador: prof,
      angulo_barrido_deg: sweepDeg,
      altura_atencion: altAtencion,
      altura_trabajo: altTrab,
      altura_zocalo: altZocalo,
      num_pases_cables: pases,
      Mostrar_Repisa_Atencion:
        typeof raw.Mostrar_Repisa_Atencion === 'boolean' ? raw.Mostrar_Repisa_Atencion : true,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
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
    const rExt = Number(resolved.radio_exterior);
    const prof = Number(resolved.profundidad_mostrador);
    const sweepDeg = Number(resolved.angulo_barrido_deg);
    const altAtencion = Number(resolved.altura_atencion);
    const altTrab = Number(resolved.altura_trabajo);
    const altZoc = Number(resolved.altura_zocalo);
    const nPases = Number(resolved.num_pases_cables);

    const rInt = quantizeMeters(rExt - prof);
    const sweepRad = (sweepDeg * Math.PI) / 180;
    const angCenter = -Math.PI * 0.5;
    const angIni = angCenter - sweepRad * 0.5;
    const angFin = angCenter + sweepRad * 0.5;
    const capAngle = Math.max(0.052, Math.min(0.07, sweepRad * 0.14));
    const innerAngIni = angIni + capAngle;
    const innerAngFin = angFin - capAngle;

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Structural side end-caps down to Z = 0 so hiding plinth never floats the desk
    primitives.push(
      {
        kind: 'arc_band',
        id: 'costado_curvo_izq',
        cx: 0,
        cy: 0,
        rInt,
        rExt: rExt - 0.02,
        angIni,
        angFin: innerAngIni,
        zIni: 0,
        zFin: altTrab,
        materialId: 'frente',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'arc_band',
        id: 'costado_curvo_der',
        cx: 0,
        cy: 0,
        rInt,
        rExt: rExt - 0.02,
        angIni: innerAngFin,
        angFin,
        zIni: 0,
        zFin: altTrab,
        materialId: 'frente',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      }
    );

    // 2. Recessed curved plinth (Mostrar_Zocalo)
    primitives.push({
      kind: 'arc_band',
      id: 'zocalo_curvo',
      cx: 0,
      cy: 0,
      rInt: rInt + 0.05,
      rExt: rExt - 0.05,
      angIni: innerAngIni,
      angFin: innerAngFin,
      zIni: 0,
      zFin: altZoc,
      materialId: 'acento',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Zocalo',
      partRole: 'trim',
      subcategory: 'Zocalo',
    });

    // 3. Curved front modesty wall (lower) & inner worktop desk
    const workTopThick = 0.035;
    const wallRInt = quantizeMeters(rExt - 0.16);
    const wallRExt = quantizeMeters(rExt - 0.02);

    primitives.push(
      {
        kind: 'arc_band',
        id: 'frente_curvo_bajo',
        cx: 0,
        cy: 0,
        rInt: wallRInt,
        rExt: wallRExt,
        angIni: innerAngIni,
        angFin: innerAngFin,
        zIni: altZoc,
        zFin: altTrab,
        materialId: 'frente',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'arc_band',
        id: 'cubierta_trabajo',
        cx: 0,
        cy: 0,
        rInt,
        rExt: wallRInt,
        angIni: innerAngIni,
        angFin: innerAngFin,
        zIni: altTrab - workTopThick,
        zFin: altTrab,
        materialId: 'cubierta_trabajo',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubiertas',
      }
    );

    // 4. High visitor attention riser + trim + ledge (Mostrar_Repisa_Atencion)
    const ledgeThick = 0.04;
    const highZTop = quantizeMeters(altAtencion - ledgeThick);
    primitives.push(
      {
        kind: 'arc_band',
        id: 'costado_alto_izq',
        cx: 0,
        cy: 0,
        rInt: quantizeMeters(rExt - 0.3),
        rExt: wallRExt,
        angIni,
        angFin: innerAngIni,
        zIni: altTrab,
        zFin: highZTop,
        materialId: 'frente',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Repisa_Atencion',
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'arc_band',
        id: 'costado_alto_der',
        cx: 0,
        cy: 0,
        rInt: quantizeMeters(rExt - 0.3),
        rExt: wallRExt,
        angIni: innerAngFin,
        angFin,
        zIni: altTrab,
        zFin: highZTop,
        materialId: 'frente',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Repisa_Atencion',
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'arc_band',
        id: 'pantalla_atencion',
        cx: 0,
        cy: 0,
        rInt: wallRInt,
        rExt: wallRExt,
        angIni: innerAngIni,
        angFin: innerAngFin,
        zIni: altTrab,
        zFin: highZTop,
        materialId: 'frente',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Repisa_Atencion',
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'arc_band',
        id: 'cenefa_acento',
        cx: 0,
        cy: 0,
        rInt: wallRExt,
        rExt: quantizeMeters(rExt - 0.006),
        angIni: innerAngIni,
        angFin: innerAngFin,
        zIni: Math.max(altTrab, highZTop - 0.04),
        zFin: highZTop,
        materialId: 'acento',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Repisa_Atencion',
        partRole: 'trim',
        subcategory: 'Acabados',
      },
      {
        kind: 'arc_band',
        id: 'repisa_atencion',
        cx: 0,
        cy: 0,
        rInt: quantizeMeters(rExt - 0.32),
        rExt: quantizeMeters(rExt + 0.04),
        angIni,
        angFin,
        zIni: highZTop,
        zFin: altAtencion,
        materialId: 'repisa_atencion',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Repisa_Atencion',
        partRole: 'panel',
        subcategory: 'Cubiertas',
      }
    );

    // 5. Cable grommets along worktop arc (Mostrar_Pase_Cables)
    const rCable = quantizeMeters((rInt + wallRInt) * 0.5);
    const cableSpan = innerAngFin - innerAngIni;
    for (let i = 0; i < nPases; i++) {
      const frac = (i + 1) / (nPases + 1);
      const a = innerAngIni + frac * cableSpan;
      const gx = rCable * Math.cos(a);
      const gy = rCable * Math.sin(a);
      primitives.push(
        {
          kind: 'cylinder',
          id: `pase_cables_aro_${i + 1}`,
          cx: gx,
          cy: gy,
          radius: 0.035,
          zIni: altTrab,
          zFin: altTrab + 0.008,
          materialId: 'acento',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Pase_Cables',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        },
        {
          kind: 'cylinder',
          id: `pase_cables_tapa_${i + 1}`,
          cx: gx,
          cy: gy,
          radius: 0.022,
          zIni: altTrab,
          zFin: altTrab + 0.012,
          materialId: 'oscuro',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Pase_Cables',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );
    }

    // 6. 2D symbolic lines for plinth projection & visitor ledge overhang
    symbolicLines.push(
      {
        kind: 'arc',
        id: 'sym_zocalo_arco_int',
        cx: 0,
        cy: 0,
        radius: rInt + 0.05,
        angIni: innerAngIni,
        angFin: innerAngFin,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Zocalo',
      },
      {
        kind: 'arc',
        id: 'sym_zocalo_arco_ext',
        cx: 0,
        cy: 0,
        radius: rExt - 0.05,
        angIni: innerAngIni,
        angFin: innerAngFin,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Zocalo',
      },
      {
        kind: 'arc',
        id: 'sym_repisa_arco_ext',
        cx: 0,
        cy: 0,
        radius: rExt + 0.04,
        angIni,
        angFin,
        z: 0,
        subcategory: 'Proyeccion_2D',
        visibilityParamId: 'Mostrar_Repisa_Atencion',
      }
    );

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Recepción Curva R${rExt.toFixed(2)}m (${sweepDeg}°)`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Radio_Exterior', meters: rExt },
        { revitName: 'Info_Profundidad_Mostrador', meters: prof },
        { revitName: 'Info_Altura_Atencion', meters: altAtencion },
        { revitName: 'Info_Altura_Trabajo', meters: altTrab },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Repisa_Atencion',
          revitName: 'Mostrar_Repisa_Atencion',
          defaultValue: Boolean(resolved.Mostrar_Repisa_Atencion),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
        {
          id: 'Mostrar_Pase_Cables',
          revitName: 'Mostrar_Pase_Cables',
          defaultValue: Boolean(resolved.Mostrar_Pase_Cables),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Mostrador de recepción curvo R=${rExt.toFixed(2)}m, barrido ${sweepDeg}°`,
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
