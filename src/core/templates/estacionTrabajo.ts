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
import { clampIntWithNotice, clampLengthWithNotice } from './helpers';

const LOD_FULL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };
const LOD_NO_COARSE: LodVisibility = { coarse: false, medium: true, fine: true, plan: true };
const LOD_NO_PLAN: LodVisibility = { coarse: true, medium: true, fine: true, plan: false };

export const estacionTrabajoTemplate: TemplateDefinition = {
  id: 'estacion_trabajo',
  version: 1,
  label: {
    es: 'Estación de Trabajo Operativa (Simple / Isla)',
    en: 'Operational Workstation (Single / Back-to-Back)',
  },
  description: {
    es: 'Escritorio operativo modulable por puestos en línea simple o doble isla, con mampara acústica, canaleta pasacables y cajonera con gaveta abierta/cerrada.',
    en: 'Modular single or back-to-back office workstation with acoustic screen, cable tray, and pedestal with open/closed top drawer.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.65, -1.0, 0.58],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'modo',
      kind: 'enum',
      label: { es: 'Configuración', en: 'Layout mode' },
      group: { es: 'Configuración', en: 'Configuration' },
      revitBinding: 'structural',
      defaultValue: 'doble',
      options: [
        { value: 'simple', label: { es: 'Fila simple', en: 'Single row' } },
        { value: 'doble', label: { es: 'Isla doble (espalda con espalda)', en: 'Double back-to-back' } },
      ],
    },
    {
      id: 'num_puestos',
      kind: 'number',
      label: { es: 'Puestos por fila', en: 'Desks per row' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 2,
      min: 1,
      max: 4,
      step: 1,
    },
    {
      id: 'ancho_puesto',
      kind: 'number',
      label: { es: 'Ancho por puesto', en: 'Desk bay width' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Ancho_Puesto',
      defaultValue: 1.4,
      min: 1.0,
      max: 2.0,
      step: 0.05,
    },
    {
      id: 'profundidad_puesto',
      kind: 'number',
      label: { es: 'Profundidad por puesto', en: 'Desk depth per user' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Puesto',
      defaultValue: 0.75,
      min: 0.6,
      max: 0.9,
      step: 0.05,
    },
    {
      id: 'altura_cubierta',
      kind: 'number',
      label: { es: 'Altura de escritorio', en: 'Desk height' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Cubierta',
      defaultValue: 0.75,
      min: 0.7,
      max: 0.85,
      step: 0.01,
    },
    {
      id: 'altura_mampara',
      kind: 'number',
      label: { es: 'Altura mampara sobre cubierta', en: 'Screen height above desk' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 0.4,
      min: 0.25,
      max: 0.65,
      step: 0.05,
      visibleWhen: { Mostrar_Mampara: true },
    },
    {
      id: 'Mostrar_Mampara',
      kind: 'boolean',
      label: { es: 'Mostrar mampara acústica', en: 'Show acoustic screen' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Mampara',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Cajonera',
      kind: 'boolean',
      label: { es: 'Mostrar cajoneras rodantes', en: 'Show under-desk pedestals' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Cajonera',
      defaultValue: true,
    },
    {
      id: 'Abrir_Cajon',
      kind: 'boolean',
      label: { es: 'Abrir cajón superior', en: 'Open top drawer' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Abrir_Cajon',
      defaultValue: false,
      visibleWhen: { Mostrar_Cajonera: true },
    },
  ],
  derivedParams: [
    {
      id: 'Vis_Cajon_Cerrado',
      revitName: 'Vis_Cajon_Cerrado',
      label: { es: 'Visibilidad cajón cerrado', en: 'Closed drawer visibility' },
      op: 'not',
      sourceParamId: 'Abrir_Cajon',
    },
    {
      id: 'Vis_Cajon_Sup_Cerrado',
      revitName: 'Vis_Cajon_Sup_Cerrado',
      label: { es: 'Visibilidad cajón superior cerrado', en: 'Closed top drawer visibility' },
      op: 'and',
      sourceParamIds: ['Mostrar_Cajonera', 'Vis_Cajon_Cerrado'],
    },
    {
      id: 'Vis_Cajon_Sup_Abierto',
      revitName: 'Vis_Cajon_Sup_Abierto',
      label: { es: 'Visibilidad cajón superior abierto', en: 'Open top drawer visibility' },
      op: 'and',
      sourceParamIds: ['Mostrar_Cajonera', 'Abrir_Cajon'],
    },
  ],
  defaultMaterials: [
    {
      id: 'cubierta',
      revitName: 'Melamina Blanco Ártico - Cubierta Operativa',
      label: { es: 'Cubierta y cajonera', en: 'Desktop & pedestal' },
      rgb: [238, 240, 244],
      shininess: 38,
      smoothness: 62,
    },
    {
      id: 'estructura',
      revitName: 'Acero Blanco / Aluminio - Pórticos',
      label: { es: 'Pórticos y canaleta metálica', en: 'Steel frame & cable tray' },
      rgb: [196, 202, 208],
      shininess: 90,
      smoothness: 75,
    },
    {
      id: 'mampara',
      revitName: 'Fieltro Acústico Gris Petróleo - Mampara',
      label: { es: 'Mampara acústica', en: 'Acoustic divider screen' },
      rgb: [76, 98, 114],
      shininess: 18,
      smoothness: 25,
    },
    {
      id: 'herrajes',
      revitName: 'Gris Antracita - Pasacables y Tiradores',
      label: { es: 'Pasacables y tiradores', en: 'Grommets & pulls' },
      rgb: [50, 54, 60],
      shininess: 65,
      smoothness: 68,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];
    const modo: 'simple' | 'doble' = raw.modo === 'simple' ? 'simple' : 'doble';

    const puestos = clampIntWithNotice(
      raw.num_puestos,
      1,
      8,
      2,
      'num_puestos',
      'CLAMP_STATIONS',
      notices
    );
    const anchoPuesto = clampLengthWithNotice(
      raw.ancho_puesto,
      0.9,
      3.0,
      1.4,
      'ancho_puesto',
      'CLAMP_DESK_WIDTH',
      notices
    );
    const profPuesto = clampLengthWithNotice(
      raw.profundidad_puesto,
      0.55,
      1.5,
      0.75,
      'profundidad_puesto',
      'CLAMP_DEPTH',
      notices
    );
    const altura = clampLengthWithNotice(
      raw.altura_cubierta,
      0.58,
      1.15,
      0.75,
      'altura_cubierta',
      'CLAMP_HEIGHT',
      notices
    );
    const altMampara = clampLengthWithNotice(
      raw.altura_mampara,
      0.15,
      1.0,
      0.4,
      'altura_mampara',
      'CLAMP_SCREEN_HEIGHT',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      modo,
      num_puestos: puestos,
      ancho_puesto: anchoPuesto,
      profundidad_puesto: profPuesto,
      altura_cubierta: altura,
      altura_mampara: altMampara,
      Mostrar_Mampara:
        typeof raw.Mostrar_Mampara === 'boolean' ? raw.Mostrar_Mampara : true,
      Mostrar_Cajonera:
        typeof raw.Mostrar_Cajonera === 'boolean' ? raw.Mostrar_Cajonera : true,
      Abrir_Cajon: typeof raw.Abrir_Cajon === 'boolean' ? raw.Abrir_Cajon : false,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const modo: 'simple' | 'doble' = resolved.modo === 'simple' ? 'simple' : 'doble';
    const nPuestos = Number(resolved.num_puestos);
    const anchoPuesto = Number(resolved.ancho_puesto);
    const profPuesto = Number(resolved.profundidad_puesto);
    const altura = Number(resolved.altura_cubierta);
    const altMampara = Number(resolved.altura_mampara);

    const totalX = quantizeMeters(nPuestos * anchoPuesto);
    const totalY = modo === 'doble' ? quantizeMeters(profPuesto * 2) : profPuesto;
    const topThick = 0.025;
    const topZIni = quantizeMeters(altura - topThick);
    const screenY = modo === 'doble' ? profPuesto : quantizeMeters(profPuesto - 0.02);

    const primitives: SolidPrimitive[] = [];
    const symbolicLines: SymbolicLine2D[] = [];
    const connectors: MepConnectorSpec[] = [];

    // 1. Portal steel legs at bay boundaries (x = i * anchoPuesto)
    const legW = 0.04;
    for (let i = 0; i <= nPuestos; i++) {
      const lx = i === 0 ? 0.02 : i === nPuestos ? totalX - 0.02 : i * anchoPuesto;
      primitives.push(
        {
          kind: 'box',
          id: `pata_frente_${i}`,
          x1: lx - legW * 0.5,
          y1: 0.04,
          x2: lx + legW * 0.5,
          y2: 0.08,
          zIni: 0,
          zFin: topZIni,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'panel',
          subcategory: 'Estructura',
        },
        {
          kind: 'box',
          id: `pata_fondo_${i}`,
          x1: lx - legW * 0.5,
          y1: totalY - 0.08,
          x2: lx + legW * 0.5,
          y2: totalY - 0.04,
          zIni: 0,
          zFin: topZIni,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'panel',
          subcategory: 'Estructura',
        },
        {
          kind: 'box',
          id: `travesano_pata_${i}`,
          x1: lx - legW * 0.5,
          y1: 0.04,
          x2: lx + legW * 0.5,
          y2: totalY - 0.04,
          zIni: topZIni - 0.04,
          zFin: topZIni,
          materialId: 'estructura',
          lod: LOD_NO_PLAN,
          partRole: 'trim',
          subcategory: 'Estructura',
        }
      );
    }

    // Horizontal cable tray cylinder along X
    const trayCy = modo === 'doble' ? profPuesto : quantizeMeters(profPuesto - 0.14);
    primitives.push({
      kind: 'cylinder',
      id: 'canaleta_cables',
      axis: 'X',
      cx: quantizeMeters(totalX * 0.5),
      cy: trayCy,
      cz: quantizeMeters(topZIni - 0.08),
      xIni: 0.04,
      xFin: totalX - 0.04,
      radius: 0.025,
      zIni: quantizeMeters(topZIni - 0.105),
      zFin: quantizeMeters(topZIni - 0.055),
      materialId: 'estructura',
      lod: LOD_NO_PLAN,
      partRole: 'hardware',
      subcategory: 'Estructura',
    });

    // 2. Per-station tops, grommets, and under-desk pedestals
    const showCajonera = Boolean(resolved.Mostrar_Cajonera);
    const abrirCajon = Boolean(resolved.Abrir_Cajon);
    const showOpenDrawer = showCajonera && abrirCajon;
    const showClosedDrawer = showCajonera && !abrirCajon;

    for (let s = 0; s < nPuestos; s++) {
      const sx1 = s * anchoPuesto + 0.004;
      const sx2 = (s + 1) * anchoPuesto - 0.004;

      // Front row desktop (y: 0 .. profPuesto - gap)
      const frontY2 = modo === 'doble' ? profPuesto - 0.02 : profPuesto;
      primitives.push(
        {
          kind: 'box',
          id: `cubierta_frente_${s}`,
          x1: sx1,
          y1: 0,
          x2: sx2,
          y2: frontY2,
          zIni: topZIni,
          zFin: altura,
          materialId: 'cubierta',
          lod: LOD_FULL,
          partRole: 'panel',
          subcategory: 'Cubierta',
        },
        {
          kind: 'cylinder',
          id: `pasacables_frente_${s}`,
          cx: quantizeMeters((sx1 + sx2) * 0.5),
          cy: quantizeMeters(frontY2 - 0.09),
          radius: 0.032,
          zIni: altura,
          zFin: altura + 0.006,
          materialId: 'herrajes',
          lod: LOD_NO_COARSE,
          partRole: 'hardware',
          subcategory: 'Herrajes',
        }
      );

      // Under-desk pedestal on right side of each front station
      const pedX1 = sx2 - 0.42;
      const pedX2 = sx2 - 0.02;
      const pedY1 = 0.06;
      const pedY2 = Math.min(frontY2 - 0.04, 0.56);
      const pedTopZ = Math.min(0.62, topZIni - 0.04);

      primitives.push({
        kind: 'box',
        id: `cajonera_cuerpo_${s}`,
        x1: pedX1,
        y1: pedY1,
        x2: pedX2,
        y2: pedY2,
        zIni: 0.04,
        zFin: pedTopZ,
        materialId: 'cubierta',
        lod: LOD_NO_PLAN,
        visibilityParamId: 'Mostrar_Cajonera',
        partRole: 'panel',
        subcategory: 'Cajonera',
      });

      // Lower two static drawers on pedestal
      for (let d = 0; d < 2; d++) {
        const dz1 = 0.06 + d * 0.17;
        const dz2 = dz1 + 0.16;
        primitives.push({
          kind: 'box',
          id: `cajon_fijo_${s}_${d}`,
          x1: pedX1 + 0.01,
          y1: pedY1 - 0.018,
          x2: pedX2 - 0.01,
          y2: pedY1,
          zIni: dz1,
          zFin: dz2,
          materialId: 'cubierta',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Mostrar_Cajonera',
          partRole: 'panel',
          subcategory: 'Cajonera',
        });
      }

      // Top pedestal drawer dual-state gated by Mostrar_Cajonera (Vis_Cajon_Sup_Cerrado / Vis_Cajon_Sup_Abierto)
      const topDz1 = 0.4;
      const topDz2 = pedTopZ - 0.01;
      const cxPed = (pedX1 + pedX2) * 0.5;
      primitives.push(
        {
          kind: 'box',
          id: `cajon_sup_cerrado_${s}`,
          x1: pedX1 + 0.01,
          y1: pedY1 - 0.018,
          x2: pedX2 - 0.01,
          y2: pedY1,
          zIni: topDz1,
          zFin: topDz2,
          materialId: 'cubierta',
          lod: LOD_NO_PLAN,
          visibilityParamId: 'Vis_Cajon_Sup_Cerrado',
          partRole: 'panel',
          subcategory: 'Cajonera',
        },
        {
          kind: 'box',
          id: `tirador_sup_cerrado_${s}`,
          x1: cxPed - 0.06,
          y1: pedY1 - 0.028,
          x2: cxPed + 0.06,
          y2: pedY1 - 0.018,
          zIni: (topDz1 + topDz2) * 0.5 - 0.006,
          zFin: (topDz1 + topDz2) * 0.5 + 0.006,
          materialId: 'herrajes',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Vis_Cajon_Sup_Cerrado',
          partRole: 'hardware',
          subcategory: 'Herrajes',
        },
        {
          kind: 'box',
          id: `cajon_sup_bandeja_${s}`,
          x1: pedX1 + 0.016,
          y1: pedY1 - 0.28,
          x2: pedX2 - 0.016,
          y2: pedY1,
          zIni: topDz1 + 0.005,
          zFin: topDz2 - 0.01,
          materialId: 'estructura',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Vis_Cajon_Sup_Abierto',
          partRole: 'panel',
          subcategory: 'Cajonera',
        },
        {
          kind: 'box',
          id: `cajon_sup_abierto_${s}`,
          x1: pedX1 + 0.01,
          y1: pedY1 - 0.298,
          x2: pedX2 - 0.01,
          y2: pedY1 - 0.28,
          zIni: topDz1,
          zFin: topDz2,
          materialId: 'cubierta',
          lod: LOD_NO_COARSE,
          visibilityParamId: 'Vis_Cajon_Sup_Abierto',
          partRole: 'panel',
          subcategory: 'Cajonera',
        }
      );

      symbolicLines.push(
        {
          kind: 'line',
          id: `sym_cajonera_proy_${s}`,
          x1: pedX1,
          y1: pedY1,
          x2: pedX1,
          y2: pedY2,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Mostrar_Cajonera',
        },
        {
          kind: 'line',
          id: `sym_cajon_abierto_frente_${s}`,
          x1: pedX1 + 0.01,
          y1: pedY1 - 0.298,
          x2: pedX2 - 0.01,
          y2: pedY1 - 0.298,
          z: 0,
          subcategory: 'Proyeccion_2D',
          visibilityParamId: 'Vis_Cajon_Sup_Abierto',
        }
      );

      if (modo === 'doble') {
        const backY1 = profPuesto + 0.02;
        primitives.push(
          {
            kind: 'box',
            id: `cubierta_tras_${s}`,
            x1: sx1,
            y1: backY1,
            x2: sx2,
            y2: totalY,
            zIni: topZIni,
            zFin: altura,
            materialId: 'cubierta',
            lod: LOD_FULL,
            partRole: 'panel',
            subcategory: 'Cubierta',
          },
          {
            kind: 'cylinder',
            id: `pasacables_tras_${s}`,
            cx: quantizeMeters((sx1 + sx2) * 0.5),
            cy: quantizeMeters(backY1 + 0.09),
            radius: 0.032,
            zIni: altura,
            zFin: altura + 0.006,
            materialId: 'herrajes',
            lod: LOD_NO_COARSE,
            partRole: 'hardware',
            subcategory: 'Herrajes',
          },
          {
            kind: 'box',
            id: `cajonera_tras_${s}`,
            x1: sx1 + 0.02,
            y1: Math.max(backY1 + 0.04, totalY - 0.56),
            x2: sx1 + 0.42,
            y2: totalY - 0.06,
            zIni: 0.04,
            zFin: pedTopZ,
            materialId: 'cubierta',
            lod: LOD_NO_PLAN,
            visibilityParamId: 'Mostrar_Cajonera',
            partRole: 'panel',
            subcategory: 'Cajonera',
          }
        );
      }

      // MEP Electrical + Data connectors on the horizontal cable tray for each station
      const stationCx = quantizeMeters((sx1 + sx2) * 0.5);
      const trayCz = quantizeMeters(topZIni - 0.08);
      connectors.push(
        {
          id: `mep_electrical_puesto_${s + 1}`,
          kind: 'electrical',
          label: `Energía puesto #${s + 1}`,
          position: [quantizeMeters(stationCx - 0.06), trayCy, trayCz],
          normal: [0, 0, -1],
          voltage: 120,
          apparentLoadVA: modo === 'doble' ? 1200 : 600,
        },
        {
          id: `mep_data_puesto_${s + 1}`,
          kind: 'data',
          label: `Datos RJ45 puesto #${s + 1}`,
          position: [quantizeMeters(stationCx + 0.06), trayCy, trayCz],
          normal: [0, 0, -1],
        }
      );
    }

    // 3. Acoustic screen divider (Mostrar_Mampara)
    primitives.push({
      kind: 'box',
      id: 'mampara_acustica',
      x1: 0.02,
      y1: screenY - 0.015,
      x2: totalX - 0.02,
      y2: screenY + 0.015,
      zIni: altura,
      zFin: altura + altMampara,
      materialId: 'mampara',
      lod: LOD_FULL,
      visibilityParamId: 'Mostrar_Mampara',
      partRole: 'panel',
      subcategory: 'Mampara',
    });

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);
    const derivedList = [
      {
        id: 'Vis_Cajon_Cerrado',
        revitName: 'Vis_Cajon_Cerrado',
        op: 'not' as const,
        sourceRevitName: 'Abrir_Cajon',
        resolvedValue: !abrirCajon,
      },
      {
        id: 'Vis_Cajon_Sup_Cerrado',
        revitName: 'Vis_Cajon_Sup_Cerrado',
        op: 'and' as const,
        sourceRevitName: 'Mostrar_Cajonera',
        sourceRevitNames: ['Mostrar_Cajonera', 'Vis_Cajon_Cerrado'],
        resolvedValue: showClosedDrawer,
      },
      {
        id: 'Vis_Cajon_Sup_Abierto',
        revitName: 'Vis_Cajon_Sup_Abierto',
        op: 'and' as const,
        sourceRevitName: 'Mostrar_Cajonera',
        sourceRevitNames: ['Mostrar_Cajonera', 'Abrir_Cajon'],
        resolvedValue: showOpenDrawer,
      },
    ];

    const activeBounds = computeBounds(primitives, (p) =>
      evalVisibilityParam(p.visibilityParamId, resolved, derivedList)
    );

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Estación ${modo === 'doble' ? 'Isla Doble' : 'Lineal'} ${nPuestos}x (${totalX.toFixed(2)}x${totalY.toFixed(2)}m)`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      connectors,
      materials,
      infoParams: [
        { revitName: 'Info_Ancho_Puesto', meters: anchoPuesto },
        { revitName: 'Info_Profundidad_Puesto', meters: profPuesto },
        { revitName: 'Info_Altura_Cubierta', meters: altura },
      ],
      visibilityParams: [
        {
          id: 'Mostrar_Mampara',
          revitName: 'Mostrar_Mampara',
          defaultValue: Boolean(resolved.Mostrar_Mampara),
        },
        {
          id: 'Mostrar_Cajonera',
          revitName: 'Mostrar_Cajonera',
          defaultValue: showCajonera,
        },
        {
          id: 'Abrir_Cajon',
          revitName: 'Abrir_Cajon',
          defaultValue: abrirCajon,
        },
      ],
      derivedParams: derivedList,
      identity: {
        description: `Estación operativa ${modo} de ${nPuestos} puesto(s) (${totalX.toFixed(2)}x${totalY.toFixed(2)}m)`,
        typeComments: 'Generado por MuebleGen para Revit 2024–2027 (dimensiones horneadas)',
      },
      fullBounds: computeBounds(primitives),
      activeBounds,
    };

    return validateModelIR(model);
  },
};
