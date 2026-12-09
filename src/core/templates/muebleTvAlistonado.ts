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

export const muebleTvAlistonadoTemplate: TemplateDefinition = {
  id: 'mueble_tv_alistonado',
  version: 1,
  label: {
    es: 'Mueble TV con Panel Alistonado',
    en: 'Slatted Media Wall & TV Credenza',
  },
  description: {
    es: 'Credenza baja modulada para sala o dormitorio con zócalo retranqueado, panel trasero alistonado paramétrico, repisa superior y pantalla TV.',
    en: 'Low media credenza with recessed plinth, parametric vertical slatted backing wall, floating upper shelf, and optional mounted TV display.',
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
      defaultValue: 2.4,
      min: 1.4,
      max: 4.0,
      step: 0.1,
    },
    {
      id: 'alto_total',
      kind: 'number',
      label: { es: 'Alto total panel', en: 'Total wall height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Alto_Total',
      defaultValue: 2.2,
      min: 1.4,
      max: 2.8,
      step: 0.05,
    },
    {
      id: 'profundidad_credenza',
      kind: 'number',
      label: { es: 'Profundidad credenza', en: 'Credenza depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad',
      defaultValue: 0.42,
      min: 0.35,
      max: 0.55,
      step: 0.02,
    },
    {
      id: 'alto_credenza',
      kind: 'number',
      label: { es: 'Altura de credenza', en: 'Credenza height' },
      group: { es: 'Construcción', en: 'Construction' },
      revitBinding: 'structural',
      defaultValue: 0.48,
      min: 0.35,
      max: 0.65,
      step: 0.02,
    },
    {
      id: 'num_modulos',
      kind: 'number',
      label: { es: 'Módulos inferiores', en: 'Lower compartments' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 4,
      min: 2,
      max: 6,
      step: 1,
    },
    {
      id: 'cantidad_listones',
      kind: 'number',
      label: { es: 'Listones verticales', en: 'Vertical slats' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 24,
      min: 8,
      max: 45,
      step: 1,
      visibleWhen: { Mostrar_Panel_Alistonado: true },
    },
    {
      id: 'Mostrar_Panel_Alistonado',
      kind: 'boolean',
      label: { es: 'Mostrar panel alistonado', en: 'Show slatted wall panel' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Panel_Alistonado',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Repisa_Superior',
      kind: 'boolean',
      label: { es: 'Mostrar repisa flotante', en: 'Show floating shelf' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Repisa_Superior',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Pantalla_TV',
      kind: 'boolean',
      label: { es: 'Mostrar pantalla TV', en: 'Show TV display' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Pantalla_TV',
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
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'madera',
      revitName: 'Madera Roble Natural - Listones y Repisa',
      label: { es: 'Listones y repisa', en: 'Slats & upper shelf' },
      rgb: [198, 162, 120],
      shininess: 44,
      smoothness: 55,
    },
    {
      id: 'credenza',
      revitName: 'Laca Gris Grafito - Credenza TV',
      label: { es: 'Cuerpo y frentes credenza', en: 'Credenza body & fronts' },
      rgb: [74, 78, 84],
      shininess: 48,
      smoothness: 65,
    },
    {
      id: 'fondo',
      revitName: 'Fieltro Negro Mate - Fondo Acústico',
      label: { es: 'Fondo oscuro tras listones', en: 'Dark acoustic backing' },
      rgb: [36, 38, 42],
      shininess: 22,
      smoothness: 30,
    },
    {
      id: 'pantalla',
      revitName: 'Cristal Negro - Pantalla TV',
      label: { es: 'Pantalla TV y herrajes', en: 'TV screen & hardware' },
      rgb: [22, 28, 36],
      shininess: 112,
      smoothness: 92,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const ancho = clampLengthWithNotice(
      raw.ancho_total,
      1.0,
      10.0,
      2.4,
      'ancho_total',
      'CLAMP_WIDTH',
      notices
    );
    const altoCredenza = clampLengthWithNotice(
      raw.alto_credenza,
      0.3,
      0.9,
      0.48,
      'alto_credenza',
      'CLAMP_CREDENZA_HEIGHT',
      notices
    );
    const minAlto = quantizeMeters(altoCredenza + 0.85);
    const alto = clampLengthWithNotice(
      raw.alto_total,
      minAlto,
      5.0,
      2.2,
      'alto_total',
      'CLAMP_HEIGHT',
      notices
    );
    const prof = clampLengthWithNotice(
      raw.profundidad_credenza,
      0.3,
      1.0,
      0.42,
      'profundidad_credenza',
      'CLAMP_DEPTH',
      notices
    );

    const maxMods = Math.max(1, Math.floor((ancho - 0.04) / 0.35));
    const mods = clampIntWithNotice(
      raw.num_modulos,
      1,
      maxMods,
      4,
      'num_modulos',
      'CLAMP_MODULES',
      notices
    );

    const maxListones = Math.max(4, Math.floor((ancho - 0.04) / 0.045));
    const listones = clampIntWithNotice(
      raw.cantidad_listones,
      4,
      maxListones,
      24,
      'cantidad_listones',
      'CLAMP_SLATS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      ancho_total: ancho,
      alto_total: alto,
      profundidad_credenza: prof,
      alto_credenza: altoCredenza,
      num_modulos: mods,
      cantidad_listones: listones,
      Mostrar_Panel_Alistonado:
        typeof raw.Mostrar_Panel_Alistonado === 'boolean' ? raw.Mostrar_Panel_Alistonado : true,
      Mostrar_Repisa_Superior:
        typeof raw.Mostrar_Repisa_Superior === 'boolean' ? raw.Mostrar_Repisa_Superior : true,
      Mostrar_Pantalla_TV:
        typeof raw.Mostrar_Pantalla_TV === 'boolean' ? raw.Mostrar_Pantalla_TV : true,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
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
    const prof = Number(resolved.profundidad_credenza);
    const altCred = Number(resolved.alto_credenza);
    const nMods = Number(resolved.num_modulos);
    const nListones = Number(resolved.cantidad_listones);

    const zocH = 0.08;
    const slatZoneDepth = 0.04;
    const credY2 = quantizeMeters(prof - slatZoneDepth);
    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Credenza support feet (always visible) + recessed plinth (Mostrar_Zocalo) + carcass
    for (const fx of [0.06, ancho - 0.06]) {
      for (const fy of [0.06, credY2 - 0.06]) {
        primitives.push({
          kind: 'cylinder',
          id: `pata_credenza_${fx.toFixed(2)}_${fy.toFixed(2)}`,
          cx: fx,
          cy: fy,
          radius: 0.018,
          zIni: 0,
          zFin: zocH,
          materialId: 'fondo',
          lod: LOD_NO_PLAN,
          partRole: 'hardware',
          subcategory: 'Herrajes',
        });
      }
    }

    primitives.push(
      {
        kind: 'box',
        id: 'zocalo_credenza',
        x1: 0.04,
        y1: 0.04,
        x2: ancho - 0.04,
        y2: credY2 - 0.02,
        zIni: 0,
        zFin: zocH,
        materialId: 'fondo',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Zocalo',
        partRole: 'trim',
        subcategory: 'Zocalo',
      },
      {
        kind: 'box',
        id: 'credenza_cuerpo',
        x1: 0,
        y1: 0.02,
        x2: ancho,
        y2: credY2,
        zIni: zocH,
        zFin: altCred - 0.025,
        materialId: 'credenza',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Credenza',
      },
      {
        kind: 'box',
        id: 'credenza_tapa',
        x1: 0,
        y1: 0,
        x2: ancho,
        y2: credY2,
        zIni: altCred - 0.025,
        zFin: altCred,
        materialId: 'madera',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Credenza',
      }
    );

    // 2. Modulated front doors/drawers on credenza
    const modW = (ancho - 0.02) / nMods;
    for (let i = 0; i < nMods; i++) {
      const mx1 = 0.01 + i * modW + 0.003;
      const mx2 = 0.01 + (i + 1) * modW - 0.003;
      const mMid = (mx1 + mx2) * 0.5;
      primitives.push(
        {
          kind: 'box',
          id: `frente_modulo_${i}`,
          x1: mx1,
          y1: 0.002,
          x2: mx2,
          y2: 0.02,
          zIni: zocH + 0.004,
          zFin: altCred - 0.03,
          materialId: 'credenza',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Frentes',
        },
        {
          kind: 'box',
          id: `tirador_modulo_${i}`,
          x1: mMid - 0.06,
          y1: -0.01,
          x2: mMid + 0.06,
          y2: 0.002,
          zIni: altCred - 0.065,
          zFin: altCred - 0.052,
          materialId: 'madera',
          lod: LOD_NO_COARSE,
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );
    }

    // 3. Acoustic backing + vertical parametric slats (Mostrar_Panel_Alistonado)
    const backY = quantizeMeters(prof - 0.014);
    primitives.push({
      kind: 'box',
      id: 'fondo_acustico_tv',
      x1: 0,
      y1: backY,
      x2: ancho,
      y2: prof,
      zIni: 0,
      zFin: alto,
      materialId: 'fondo',
      lod: LOD_FULL,
      visibilityParamId: 'Mostrar_Panel_Alistonado',
      partRole: 'panel',
      subcategory: 'Panel_Alistonado',
    });

    const slatSpan = ancho - 0.04;
    const slatStep = slatSpan / Math.max(1, nListones - 1);
    for (let s = 0; s < nListones; s++) {
      const sx = 0.01 + s * slatStep;
      primitives.push({
        kind: 'box',
        id: `liston_tv_${s}`,
        x1: sx,
        y1: credY2,
        x2: sx + 0.022,
        y2: backY,
        zIni: altCred,
        zFin: alto,
        materialId: 'madera',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Panel_Alistonado',
        partRole: 'trim',
        subcategory: 'Panel_Alistonado',
      });
    }

    // 4. Floating upper shelf (Mostrar_Repisa_Superior)
    const shelfZ = quantizeMeters(alto - 0.28);
    primitives.push({
      kind: 'box',
      id: 'repisa_superior_tv',
      x1: 0.06,
      y1: quantizeMeters(credY2 - 0.24),
      x2: ancho - 0.06,
      y2: credY2,
      zIni: shelfZ,
      zFin: shelfZ + 0.035,
      materialId: 'madera',
      lod: LOD_NO_PLAN,
      visibilityParamId: 'Mostrar_Repisa_Superior',
      partRole: 'panel',
      subcategory: 'Repisa',
    });

    // 5. Mounted TV screen (Mostrar_Pantalla_TV)
    const tvW = Math.min(1.48, Math.max(0.9, ancho * 0.56));
    const tvH = quantizeMeters(tvW * 0.5625);
    const tvZ1 = quantizeMeters(altCred + 0.22);
    const tvZ2 = quantizeMeters(Math.min(shelfZ - 0.06, tvZ1 + tvH));
    const tvCx = quantizeMeters(ancho * 0.5);
    if (tvZ2 - tvZ1 >= 0.25) {
      primitives.push(
        {
          kind: 'box',
          id: 'tv_soporte',
          x1: tvCx - 0.14,
          y1: quantizeMeters(credY2 - 0.035),
          x2: tvCx + 0.14,
          y2: credY2,
          zIni: (tvZ1 + tvZ2) * 0.5 - 0.08,
          zFin: (tvZ1 + tvZ2) * 0.5 + 0.08,
          materialId: 'fondo',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Pantalla_TV',
          partRole: 'hardware',
          subcategory: 'Equipo_TV',
        },
        {
          kind: 'box',
          id: 'tv_pantalla',
          x1: tvCx - tvW * 0.5,
          y1: quantizeMeters(credY2 - 0.06),
          x2: tvCx + tvW * 0.5,
          y2: quantizeMeters(credY2 - 0.035),
          zIni: tvZ1,
          zFin: tvZ2,
          materialId: 'pantalla',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Pantalla_TV',
          partRole: 'fixture',
          subcategory: 'Equipo_TV',
        }
      );
    }

    symbolicLines.push({
      kind: 'line',
      id: 'sym_repisa_proy',
      x1: 0.06,
      y1: quantizeMeters(credY2 - 0.24),
      x2: ancho - 0.06,
      y2: quantizeMeters(credY2 - 0.24),
      z: 0,
      subcategory: 'Proyeccion_2D',
      visibilityParamId: 'Mostrar_Repisa_Superior',
    });

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Mueble TV Alistonado ${ancho.toFixed(2)}x${alto.toFixed(2)}m`,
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
          id: 'Mostrar_Panel_Alistonado',
          revitName: 'Mostrar_Panel_Alistonado',
          defaultValue: Boolean(resolved.Mostrar_Panel_Alistonado),
        },
        {
          id: 'Mostrar_Repisa_Superior',
          revitName: 'Mostrar_Repisa_Superior',
          defaultValue: Boolean(resolved.Mostrar_Repisa_Superior),
        },
        {
          id: 'Mostrar_Pantalla_TV',
          revitName: 'Mostrar_Pantalla_TV',
          defaultValue: Boolean(resolved.Mostrar_Pantalla_TV),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Mueble TV alistonado ${ancho.toFixed(2)}x${prof.toFixed(2)}x${alto.toFixed(2)}m`,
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
