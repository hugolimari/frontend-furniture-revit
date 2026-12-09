import { computeBounds, validateModelIR } from '../geometry/sanitizer';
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
const LOD_NO_COARSE: LodVisibility = { coarse: false, medium: true, fine: true, plan: true };
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };

export const camaCabeceraTemplate: TemplateDefinition = {
  id: 'cama_cabecera',
  version: 1,
  label: {
    es: 'Cama con Cabecera y Burós Integrados',
    en: 'Bed Frame with Headboard & Nightstands',
  },
  description: {
    es: 'Cama paramétrica (Individual a King) con base retranqueada, colchón, cabecera extendida, almohadas y burós laterales opcionales.',
    en: 'Parametric bed frame (Twin to King) with recessed platform base, mattress, extended headboard, pillows, and optional flanking nightstands.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.7, 0.85, 0.65],
    frontSideLabel: '+Y',
  },
  params: [
    {
      id: 'ancho_colchon',
      kind: 'number',
      label: { es: 'Ancho de colchón', en: 'Mattress width' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Colchon',
      defaultValue: 1.6,
      min: 0.9,
      max: 2.2,
      step: 0.1,
    },
    {
      id: 'largo_colchon',
      kind: 'number',
      label: { es: 'Largo de colchón', en: 'Mattress length' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Colchon',
      defaultValue: 2.0,
      min: 1.8,
      max: 2.2,
      step: 0.05,
    },
    {
      id: 'alto_cabecera',
      kind: 'number',
      label: { es: 'Altura de cabecera', en: 'Headboard height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Cabecera',
      defaultValue: 1.2,
      min: 0.9,
      max: 1.6,
      step: 0.05,
    },
    {
      id: 'ancho_buro',
      kind: 'number',
      label: { es: 'Ancho cada buró', en: 'Nightstand width' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 0.5,
      min: 0.35,
      max: 0.75,
      step: 0.05,
      visibleWhen: { Mostrar_Buros: true },
    },
    {
      id: 'Mostrar_Buros',
      kind: 'boolean',
      label: { es: 'Mostrar burós laterales', en: 'Show flanking nightstands' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Buros',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Almohadas',
      kind: 'boolean',
      label: { es: 'Mostrar almohadas y pie de cama', en: 'Show pillows & throw' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Almohadas',
      defaultValue: true,
    },
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'madera',
      revitName: 'Madera Nogal Claro - Base y Cabecera',
      label: { es: 'Cabecera, base y burós', en: 'Headboard, base & nightstands' },
      rgb: [178, 138, 98],
      shininess: 44,
      smoothness: 56,
    },
    {
      id: 'tapiz_cabecera',
      revitName: 'Tela Lino Gris Cálido - Cabecera y Pie',
      label: { es: 'Tapiz cabecera y pie de cama', en: 'Upholstered panels & throw' },
      rgb: [132, 126, 118],
      shininess: 18,
      smoothness: 25,
    },
    {
      id: 'colchon',
      revitName: 'Textil Blanco Marfil - Colchón y Almohadas',
      label: { es: 'Colchón y almohadas', en: 'Mattress & pillows' },
      rgb: [242, 240, 235],
      shininess: 14,
      smoothness: 22,
    },
    {
      id: 'herrajes',
      revitName: 'Latón Cepillado - Tiradores Burós',
      label: { es: 'Tiradores y detalles metálicos', en: 'Nightstand pulls & accents' },
      rgb: [196, 164, 98],
      shininess: 105,
      smoothness: 82,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const ancho = clampLengthWithNotice(
      raw.ancho_colchon,
      0.8,
      3.0,
      1.6,
      'ancho_colchon',
      'CLAMP_WIDTH',
      notices
    );
    const largo = clampLengthWithNotice(
      raw.largo_colchon,
      1.6,
      2.6,
      2.0,
      'largo_colchon',
      'CLAMP_LENGTH',
      notices
    );
    const altCab = clampLengthWithNotice(
      raw.alto_cabecera,
      0.75,
      2.4,
      1.2,
      'alto_cabecera',
      'CLAMP_HEADBOARD_HEIGHT',
      notices
    );
    const anchoBuro = clampLengthWithNotice(
      raw.ancho_buro,
      0.3,
      1.2,
      0.5,
      'ancho_buro',
      'CLAMP_NIGHTSTAND_WIDTH',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      ancho_colchon: ancho,
      largo_colchon: largo,
      alto_cabecera: altCab,
      ancho_buro: anchoBuro,
      Mostrar_Buros: typeof raw.Mostrar_Buros === 'boolean' ? raw.Mostrar_Buros : true,
      Mostrar_Almohadas:
        typeof raw.Mostrar_Almohadas === 'boolean' ? raw.Mostrar_Almohadas : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const ancho = Number(resolved.ancho_colchon);
    const largo = Number(resolved.largo_colchon);
    const altCab = Number(resolved.alto_cabecera);
    const anchoBuro = Number(resolved.ancho_buro);

    const headThick = 0.08;
    const baseThick = 0.14;
    const zocH = 0.12;
    const matZIni = zocH + baseThick;
    const matZFin = matZIni + 0.24;
    const bedX1 = anchoBuro + 0.08;
    const bedX2 = bedX1 + ancho;
    const totalSpanX = bedX2 + anchoBuro + 0.08;
    const totalY = headThick + largo + 0.06;

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Center headboard core (always visible) + extended side wings (Mostrar_Buros)
    primitives.push(
      {
        kind: 'box',
        id: 'cabecera_central',
        x1: bedX1 - 0.04,
        y1: 0,
        x2: bedX2 + 0.04,
        y2: 0.05,
        zIni: 0,
        zFin: altCab,
        materialId: 'madera',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cabecera',
      },
      {
        kind: 'box',
        id: 'cabecera_tapiz_central',
        x1: bedX1,
        y1: 0.05,
        x2: bedX2,
        y2: headThick,
        zIni: matZIni + 0.05,
        zFin: altCab - 0.04,
        materialId: 'tapiz_cabecera',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cabecera',
      },
      {
        kind: 'box',
        id: 'cabecera_ala_izq',
        x1: 0,
        y1: 0,
        x2: bedX1 - 0.04,
        y2: 0.05,
        zIni: 0,
        zFin: altCab - 0.06,
        materialId: 'madera',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Buros',
        partRole: 'panel',
        subcategory: 'Cabecera',
      },
      {
        kind: 'box',
        id: 'cabecera_ala_der',
        x1: bedX2 + 0.04,
        y1: 0,
        x2: totalSpanX,
        y2: 0.05,
        zIni: 0,
        zFin: altCab - 0.06,
        materialId: 'madera',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Buros',
        partRole: 'panel',
        subcategory: 'Cabecera',
      }
    );

    // 2. Recessed platform base + mattress
    primitives.push(
      {
        kind: 'box',
        id: 'zocalo_cama',
        x1: bedX1 + 0.12,
        y1: headThick + 0.04,
        x2: bedX2 - 0.12,
        y2: totalY - 0.16,
        zIni: 0,
        zFin: zocH,
        materialId: 'madera',
        lod: LOD_NO_PLAN,
        partRole: 'trim',
        subcategory: 'Estructura',
      },
      {
        kind: 'box',
        id: 'base_cama',
        x1: bedX1 - 0.04,
        y1: headThick,
        x2: bedX2 + 0.04,
        y2: totalY,
        zIni: zocH,
        zFin: matZIni,
        materialId: 'madera',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'box',
        id: 'colchon',
        x1: bedX1,
        y1: headThick,
        x2: bedX2,
        y2: headThick + largo,
        zIni: matZIni,
        zFin: matZFin,
        materialId: 'colchon',
        lod: LOD_FULL,
        partRole: 'fixture',
        subcategory: 'Colchon',
      }
    );

    // 3. Pillows & throw blanket (Mostrar_Almohadas)
    const numPillows = ancho >= 1.25 ? 2 : 1;
    const pGap = 0.06;
    const pW = (ancho - pGap * (numPillows + 1)) / numPillows;
    for (let i = 0; i < numPillows; i++) {
      const px1 = bedX1 + pGap + i * (pW + pGap);
      primitives.push({
        kind: 'box',
        id: `almohada_${i + 1}`,
        x1: px1,
        y1: headThick + 0.05,
        x2: px1 + pW,
        y2: headThick + 0.43,
        zIni: matZFin,
        zFin: matZFin + 0.11,
        materialId: 'colchon',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Mostrar_Almohadas',
        partRole: 'fixture',
        subcategory: 'Ropa_Cama',
      });
    }
    primitives.push({
      kind: 'box',
      id: 'pie_de_cama',
      x1: bedX1 - 0.015,
      y1: headThick + largo - 0.55,
      x2: bedX2 + 0.015,
      y2: headThick + largo + 0.015,
      zIni: matZFin,
      zFin: matZFin + 0.02,
      materialId: 'tapiz_cabecera',
      lod: LOD_NO_COARSE,
      visibilityParamId: 'Mostrar_Almohadas',
      partRole: 'fixture',
      subcategory: 'Ropa_Cama',
    });

    // 4. Flanking nightstands (Mostrar_Buros)
    const buroY1 = 0.05;
    const buroY2 = 0.45;
    const buroH = 0.46;
    const buroConfigs = [
      { suffix: 'izq', x1: 0.02, x2: 0.02 + anchoBuro },
      { suffix: 'der', x1: bedX2 + 0.06, x2: bedX2 + 0.06 + anchoBuro },
    ];
    for (const b of buroConfigs) {
      const bcx = (b.x1 + b.x2) * 0.5;
      primitives.push(
        {
          kind: 'box',
          id: `buro_zocalo_${b.suffix}`,
          x1: b.x1 + 0.03,
          y1: buroY1 + 0.02,
          x2: b.x2 - 0.03,
          y2: buroY2 - 0.04,
          zIni: 0,
          zFin: 0.06,
          materialId: 'madera',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Buros',
          partRole: 'trim',
          subcategory: 'Buros',
        },
        {
          kind: 'box',
          id: `buro_cuerpo_${b.suffix}`,
          x1: b.x1,
          y1: buroY1,
          x2: b.x2,
          y2: buroY2,
          zIni: 0.06,
          zFin: buroH,
          materialId: 'madera',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Buros',
          partRole: 'panel',
          subcategory: 'Buros',
        },
        {
          kind: 'box',
          id: `buro_tirador_${b.suffix}`,
          x1: bcx - 0.06,
          y1: buroY2,
          x2: bcx + 0.06,
          y2: buroY2 + 0.015,
          zIni: buroH - 0.1,
          zFin: buroH - 0.088,
          materialId: 'herrajes',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Buros',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );
    }

    symbolicLines.push({
      kind: 'line',
      id: 'sym_colchon_pie',
      x1: bedX1,
      y1: headThick + largo - 0.55,
      x2: bedX2,
      y2: headThick + largo - 0.55,
      z: 0,
      subcategory: 'Proyeccion_2D',
      visibilityParamId: 'Mostrar_Almohadas',
    });

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Cama ${ancho.toFixed(2)}x${largo.toFixed(2)}m`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Ancho_Colchon', meters: ancho },
        { revitName: 'Info_Largo_Colchon', meters: largo },
        { revitName: 'Info_Altura_Cabecera', meters: altCab },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Buros',
          revitName: 'Mostrar_Buros',
          defaultValue: Boolean(resolved.Mostrar_Buros),
        },
        {
          id: 'Mostrar_Almohadas',
          revitName: 'Mostrar_Almohadas',
          defaultValue: Boolean(resolved.Mostrar_Almohadas),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Cama paramétrica ${ancho.toFixed(2)}x${largo.toFixed(2)}m con cabecera y burós`,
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
