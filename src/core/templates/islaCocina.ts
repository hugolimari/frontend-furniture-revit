import { computeBounds, quantizeMeters, validateModelIR } from '../geometry/sanitizer';
import {
  ClampNotice,
  evalVisibilityParam,
  LodVisibility,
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

export const islaCocinaTemplate: TemplateDefinition = {
  id: 'isla_cocina',
  version: 1,
  label: {
    es: 'Isla de Cocina con Barra',
    en: 'Kitchen Island with Breakfast Bar',
  },
  description: {
    es: 'Isla central con cubierta de cuarzo, voladizo para barra desayunadora, gavetas moduladas, reposapiés horizontal, taburetes y opción de parrilla o tarja.',
    en: 'Central kitchen island with quartz waterfall top, breakfast bar overhang, modulated cabinetry, horizontal footrest rail, stools, and optional cooktop or sink.',
  },
  defaultCategory: 'OST_Casework',
  viewportHint: {
    usageDirection: [-0.7, -1.0, 0.62],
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
      defaultValue: 2.6,
      min: 1.6,
      max: 4.2,
      step: 0.1,
    },
    {
      id: 'ancho_total',
      kind: 'number',
      label: { es: 'Ancho total Y', en: 'Total width Y' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Total',
      defaultValue: 1.05,
      min: 0.85,
      max: 1.45,
      step: 0.05,
    },
    {
      id: 'altura_cubierta',
      kind: 'number',
      label: { es: 'Altura de cubierta', en: 'Countertop height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Cubierta',
      defaultValue: 0.92,
      min: 0.85,
      max: 1.0,
      step: 0.01,
    },
    {
      id: 'voladizo_barra',
      kind: 'number',
      label: { es: 'Voladizo desayunador', en: 'Bar overhang' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 0.3,
      min: 0.2,
      max: 0.45,
      step: 0.02,
    },
    {
      id: 'equipamiento',
      kind: 'enum',
      label: { es: 'Equipamiento superior', en: 'Countertop equipment' },
      group: { es: 'Equipamiento', en: 'Fixtures' },
      revitBinding: 'structural',
      defaultValue: 'parrilla',
      options: [
        { value: 'lisa', label: { es: 'Cubierta lisa (preparación)', en: 'Clean prep surface' } },
        { value: 'parrilla', label: { es: 'Parrilla de inducción', en: 'Induction cooktop' } },
        { value: 'tarja', label: { es: 'Tarja integrada', en: 'Integrated sink' } },
      ],
    },
    {
      id: 'Mostrar_Taburetes',
      kind: 'boolean',
      label: { es: 'Mostrar taburetes de barra', en: 'Show bar stools' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Taburetes',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Reposapies',
      kind: 'boolean',
      label: { es: 'Mostrar reposapiés metálico', en: 'Show metal footrest' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Reposapies',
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
  ],
  derivedParams: [],
  defaultMaterials: [
    {
      id: 'cubierta',
      revitName: 'Cuarzo Calacatta - Cubierta Isla',
      label: { es: 'Cubierta y costados', en: 'Countertop & waterfall sides' },
      rgb: [236, 234, 228],
      shininess: 92,
      smoothness: 90,
    },
    {
      id: 'cuerpo',
      revitName: 'Madera Roble Humo - Cuerpo Isla',
      label: { es: 'Cuerpo y frentes', en: 'Cabinet body & fronts' },
      rgb: [152, 118, 88],
      shininess: 45,
      smoothness: 58,
    },
    {
      id: 'metal',
      revitName: 'Acero Negro / Latón - Herrajes y Reposapiés',
      label: { es: 'Reposapiés, base y herrajes', en: 'Footrest, base & hardware' },
      rgb: [48, 52, 58],
      shininess: 85,
      smoothness: 75,
    },
    {
      id: 'equipamiento',
      revitName: 'Vitrocerámica / Acero - Parrilla y Tarja',
      label: { es: 'Parrilla / tarja', en: 'Cooktop / sink' },
      rgb: [30, 33, 38],
      shininess: 112,
      smoothness: 90,
    },
    {
      id: 'tapiz',
      revitName: 'Cuero Arena - Asiento Taburetes',
      label: { es: 'Asiento taburetes', en: 'Bar stool upholstery' },
      rgb: [174, 138, 102],
      shininess: 35,
      smoothness: 48,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const largo = clampLengthWithNotice(
      raw.largo_total,
      1.2,
      10.0,
      2.6,
      'largo_total',
      'CLAMP_LENGTH',
      notices
    );
    const ancho = clampLengthWithNotice(
      raw.ancho_total,
      0.8,
      2.5,
      1.05,
      'ancho_total',
      'CLAMP_WIDTH',
      notices
    );
    const altura = clampLengthWithNotice(
      raw.altura_cubierta,
      0.75,
      1.3,
      0.92,
      'altura_cubierta',
      'CLAMP_HEIGHT',
      notices
    );
    const maxVoladizo = Math.min(0.6, quantizeMeters(ancho - 0.55));
    const voladizo = clampLengthWithNotice(
      raw.voladizo_barra,
      0.15,
      maxVoladizo,
      0.3,
      'voladizo_barra',
      'CLAMP_OVERHANG',
      notices
    );

    const equipamiento: 'lisa' | 'parrilla' | 'tarja' =
      raw.equipamiento === 'lisa' || raw.equipamiento === 'tarja' ? raw.equipamiento : 'parrilla';

    const resolved: Record<string, ParamValue> = {
      largo_total: largo,
      ancho_total: ancho,
      altura_cubierta: altura,
      voladizo_barra: voladizo,
      equipamiento,
      Mostrar_Taburetes:
        typeof raw.Mostrar_Taburetes === 'boolean' ? raw.Mostrar_Taburetes : true,
      Mostrar_Reposapies:
        typeof raw.Mostrar_Reposapies === 'boolean' ? raw.Mostrar_Reposapies : true,
      Mostrar_Zocalo: typeof raw.Mostrar_Zocalo === 'boolean' ? raw.Mostrar_Zocalo : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const largo = Number(resolved.largo_total);
    const ancho = Number(resolved.ancho_total);
    const altura = Number(resolved.altura_cubierta);
    const voladizo = Number(resolved.voladizo_barra);
    const equipo = resolved.equipamiento as 'lisa' | 'parrilla' | 'tarja';

    const zocH = 0.1;
    const topThick = 0.045;
    const waterfallT = 0.04;
    const bodyTopZ = quantizeMeters(altura - topThick);
    const bodyY1 = voladizo;
    const bodyY2 = quantizeMeters(ancho - 0.02);

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];

    // 1. Waterfall stone side gables down to Z = 0 + main recessed toe-kick + island carcass
    primitives.push(
      {
        kind: 'box',
        id: 'costado_cascada_izq',
        x1: 0,
        y1: 0,
        x2: waterfallT,
        y2: ancho,
        zIni: 0,
        zFin: bodyTopZ,
        materialId: 'cubierta',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubierta',
      },
      {
        kind: 'box',
        id: 'costado_cascada_der',
        x1: largo - waterfallT,
        y1: 0,
        x2: largo,
        y2: ancho,
        zIni: 0,
        zFin: bodyTopZ,
        materialId: 'cubierta',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubierta',
      },
      {
        kind: 'box',
        id: 'zocalo_isla',
        x1: waterfallT,
        y1: bodyY1 + 0.04,
        x2: largo - waterfallT,
        y2: bodyY2 - 0.04,
        zIni: 0,
        zFin: zocH,
        materialId: 'metal',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Zocalo',
        partRole: 'trim',
        subcategory: 'Zocalo',
      },
      {
        kind: 'box',
        id: 'casco_isla',
        x1: waterfallT,
        y1: bodyY1,
        x2: largo - waterfallT,
        y2: bodyY2,
        zIni: zocH,
        zFin: bodyTopZ,
        materialId: 'cuerpo',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Estructura',
      }
    );

    // 2. Countertop (polygon with hole when equipamiento === 'tarja')
    const cx = quantizeMeters(largo * 0.5);
    const cyWork = quantizeMeters((bodyY1 + bodyY2) * 0.5);
    if (equipo === 'tarja') {
      const sx1 = quantizeMeters(cx - 0.28);
      const sx2 = quantizeMeters(cx + 0.28);
      const sy1 = quantizeMeters(Math.max(bodyY1 + 0.08, cyWork - 0.19));
      const sy2 = quantizeMeters(Math.min(bodyY2 - 0.08, cyWork + 0.19));
      primitives.push(
        {
          kind: 'polygon',
          id: 'cubierta_isla',
          outer: [
            [0, 0],
            [largo, 0],
            [largo, ancho],
            [0, ancho],
          ],
          holes: [
            {
              type: 'points',
              points: [
                [sx1, sy1],
                [sx1, sy2],
                [sx2, sy2],
                [sx2, sy1],
              ],
            },
          ],
          zIni: bodyTopZ,
          zFin: altura,
          materialId: 'cubierta',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Cubierta',
        },
        {
          kind: 'box',
          id: 'tarja_isla_fondo',
          x1: sx1 - 0.015,
          y1: sy1 - 0.015,
          x2: sx2 + 0.015,
          y2: sy2 + 0.015,
          zIni: altura - 0.2,
          zFin: altura - 0.185,
          materialId: 'metal',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Tarja',
        },
        {
          kind: 'cylinder',
          id: 'grifo_isla_cuerpo',
          cx,
          cy: sy1 - 0.04,
          radius: 0.016,
          zIni: altura,
          zFin: altura + 0.26,
          materialId: 'metal',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Tarja',
        },
        {
          kind: 'box',
          id: 'grifo_isla_pico',
          x1: cx - 0.012,
          y1: sy1 - 0.04,
          x2: cx + 0.012,
          y2: sy1 + 0.13,
          zIni: altura + 0.235,
          zFin: altura + 0.26,
          materialId: 'metal',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Tarja',
        }
      );
    } else {
      primitives.push({
        kind: 'box',
        id: 'cubierta_isla',
        x1: 0,
        y1: 0,
        x2: largo,
        y2: ancho,
        zIni: bodyTopZ,
        zFin: altura,
        materialId: 'cubierta',
        lod: LOD_FULL,
        partRole: 'panel',
        subcategory: 'Cubierta',
      });

      if (equipo === 'parrilla') {
        const px1 = quantizeMeters(cx - 0.38);
        const px2 = quantizeMeters(cx + 0.38);
        const py1 = quantizeMeters(Math.max(bodyY1 + 0.07, cyWork - 0.24));
        const py2 = quantizeMeters(Math.min(bodyY2 - 0.07, cyWork + 0.24));
        primitives.push({
          kind: 'box',
          id: 'parrilla_induccion',
          x1: px1,
          y1: py1,
          x2: px2,
          y2: py2,
          zIni: altura,
          zFin: altura + 0.012,
          materialId: 'equipamiento',
          lod: LOD_FULL,
          partRole: 'fixture',
          subcategory: 'Equipamiento',
        });
      }
    }

    // 3. Modulated drawers/doors on +Y chef side
    const innerSpanX = largo - 2 * waterfallT;
    const nBays = Math.max(2, Math.round(innerSpanX / 0.6));
    const bayStep = innerSpanX / nBays;
    const doorTop = bodyTopZ - 0.16;

    for (let i = 0; i < nBays; i++) {
      const bx1 = waterfallT + i * bayStep + 0.003;
      const bx2 = waterfallT + (i + 1) * bayStep - 0.003;
      const bMid = (bx1 + bx2) * 0.5;
      primitives.push(
        {
          kind: 'box',
          id: `cajon_isla_${i}`,
          x1: bx1,
          y1: bodyY2,
          x2: bx2,
          y2: ancho,
          zIni: doorTop + 0.004,
          zFin: bodyTopZ - 0.003,
          materialId: 'cuerpo',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Frentes',
        },
        {
          kind: 'box',
          id: `puerta_isla_${i}`,
          x1: bx1,
          y1: bodyY2,
          x2: bx2,
          y2: ancho,
          zIni: zocH + 0.003,
          zFin: doorTop - 0.003,
          materialId: 'cuerpo',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Puertas',
        },
        {
          kind: 'box',
          id: `tirador_isla_${i}`,
          x1: bMid - 0.07,
          y1: ancho,
          x2: bMid + 0.07,
          y2: ancho + 0.016,
          zIni: doorTop + 0.07,
          zFin: doorTop + 0.084,
          materialId: 'metal',
          lod: LOD_NO_COARSE,
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );

      const leafW = Math.min(0.55, bx2 - bx1);
      symbolicLines.push(
        {
          kind: 'line',
          id: `sym_hoja_isla_${i}`,
          x1: bx1,
          y1: ancho,
          x2: bx1,
          y2: ancho + leafW,
          z: 0,
          subcategory: 'Abatimiento_2D',
        },
        {
          kind: 'arc',
          id: `sym_arco_isla_${i}`,
          cx: bx1,
          cy: ancho,
          radius: leafW,
          angIni: 0,
          angFin: Math.PI / 2,
          z: 0,
          subcategory: 'Abatimiento_2D',
        }
      );
    }

    // 4. Horizontal footrest bar on -Y bar overhang (Mostrar_Reposapies)
    const railY = quantizeMeters(Math.max(0.06, bodyY1 - 0.12));
    primitives.push(
      {
        kind: 'cylinder',
        id: 'reposapies_barra',
        axis: 'X',
        cx,
        cy: railY,
        cz: 0.2,
        xIni: waterfallT,
        xFin: largo - waterfallT,
        radius: 0.016,
        zIni: 0.184,
        zFin: 0.216,
        materialId: 'metal',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Reposapies',
        partRole: 'hardware',
        subcategory: 'Herrajes',
      },
      {
        kind: 'box',
        id: 'reposapies_soporte_izq',
        x1: waterfallT + 0.18,
        y1: railY - 0.012,
        x2: waterfallT + 0.21,
        y2: bodyY1,
        zIni: 0.185,
        zFin: 0.215,
        materialId: 'metal',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Reposapies',
        partRole: 'hardware',
        subcategory: 'Herrajes',
      },
      {
        kind: 'box',
        id: 'reposapies_soporte_der',
        x1: largo - waterfallT - 0.21,
        y1: railY - 0.012,
        x2: largo - waterfallT - 0.18,
        y2: bodyY1,
        zIni: 0.185,
        zFin: 0.215,
        materialId: 'metal',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Reposapies',
        partRole: 'hardware',
        subcategory: 'Herrajes',
      }
    );

    // 5. Bar stools along -Y overhang (Mostrar_Taburetes)
    const nStools = Math.max(2, Math.min(5, Math.floor((largo - 0.3) / 0.65)));
    const stoolStep = (largo - 0.3) / nStools;
    const stoolY = -0.22;
    const seatZ = quantizeMeters(altura - 0.27);

    for (let s = 0; s < nStools; s++) {
      const sx = quantizeMeters(0.15 + (s + 0.5) * stoolStep);
      primitives.push(
        {
          kind: 'cylinder',
          id: `taburete_base_${s + 1}`,
          cx: sx,
          cy: stoolY,
          radius: 0.18,
          zIni: 0,
          zFin: 0.02,
          materialId: 'metal',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Taburetes',
          partRole: 'fixture',
          subcategory: 'Taburetes',
        },
        {
          kind: 'cylinder',
          id: `taburete_piston_${s + 1}`,
          cx: sx,
          cy: stoolY,
          radius: 0.024,
          zIni: 0.02,
          zFin: seatZ - 0.04,
          materialId: 'metal',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Mostrar_Taburetes',
          partRole: 'fixture',
          subcategory: 'Taburetes',
        },
        {
          kind: 'cylinder',
          id: `taburete_asiento_${s + 1}`,
          cx: sx,
          cy: stoolY,
          radius: 0.19,
          zIni: seatZ - 0.04,
          zFin: seatZ,
          materialId: 'tapiz',
          lod: LOD_FULL,
          visibilityParamId: 'Mostrar_Taburetes',
          partRole: 'fixture',
          subcategory: 'Taburetes',
        }
      );
    }

    symbolicLines.push({
      kind: 'line',
      id: 'sym_voladizo_isla',
      x1: waterfallT,
      y1: bodyY1,
      x2: largo - waterfallT,
      y2: bodyY1,
      z: 0,
      subcategory: 'Proyeccion_2D',
    });

    const connectors: MepConnectorSpec[] = [];
    if (equipo === 'tarja') {
      connectors.push(
        {
          id: 'mep_sanitary_isla',
          kind: 'sanitary',
          label: 'Desagüe piso isla',
          position: [cx, cyWork, 0.02],
          normal: [0, 0, -1],
          diameterMeters: 0.05,
        },
        {
          id: 'mep_cold_water_isla',
          kind: 'cold_water',
          label: 'Agua fría isla',
          position: [quantizeMeters(cx + 0.08), quantizeMeters(cyWork - 0.08), 0.02],
          normal: [0, 0, -1],
          diameterMeters: 0.015,
        },
        {
          id: 'mep_hot_water_isla',
          kind: 'hot_water',
          label: 'Agua caliente isla',
          position: [quantizeMeters(cx - 0.08), quantizeMeters(cyWork - 0.08), 0.02],
          normal: [0, 0, -1],
          diameterMeters: 0.015,
        },
        {
          id: 'mep_electrical_isla',
          kind: 'electrical',
          label: 'Alimentación GFCI isla',
          position: [quantizeMeters(cx + 0.24), cyWork, 0.02],
          normal: [0, 0, -1],
          voltage: 120,
          apparentLoadVA: 1800,
        }
      );
    } else if (equipo === 'parrilla') {
      connectors.push({
        id: 'mep_electrical_parrilla',
        kind: 'electrical',
        label: 'Alimentación parrilla inducción',
        position: [cx, cyWork, 0.02],
        normal: [0, 0, -1],
        voltage: 220,
        apparentLoadVA: 7200,
      });
    } else {
      connectors.push({
        id: 'mep_electrical_isla',
        kind: 'electrical',
        label: 'Alimentación auxiliar isla',
        position: [cx, cyWork, 0.02],
        normal: [0, 0, -1],
        voltage: 120,
        apparentLoadVA: 1800,
      });
    }

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Isla Cocina ${largo.toFixed(2)}x${ancho.toFixed(2)}m (${equipo})`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      connectors,
      materials,
      infoParams: [
        { revitName: 'Info_Largo_Total', meters: largo },
        { revitName: 'Info_Ancho_Total', meters: ancho },
        { revitName: 'Info_Altura_Cubierta', meters: altura },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Taburetes',
          revitName: 'Mostrar_Taburetes',
          defaultValue: Boolean(resolved.Mostrar_Taburetes),
        },
        {
          id: 'Mostrar_Reposapies',
          revitName: 'Mostrar_Reposapies',
          defaultValue: Boolean(resolved.Mostrar_Reposapies),
        },
        {
          id: 'Mostrar_Zocalo',
          revitName: 'Mostrar_Zocalo',
          defaultValue: Boolean(resolved.Mostrar_Zocalo),
        },
      ],
      derivedParams: [],
      identity: {
        description: `Isla de cocina ${largo.toFixed(2)}x${ancho.toFixed(2)}m con voladizo ${voladizo.toFixed(2)}m`,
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
