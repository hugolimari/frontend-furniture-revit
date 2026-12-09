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

export const mostradorCajaTemplate: TemplateDefinition = {
  id: 'mostrador_caja',
  version: 1,
  label: {
    es: 'Mostrador Comercial con Caja',
    en: 'Commercial Counter with Cashier Bay',
  },
  description: {
    es: 'Mostrador de atención en L con listones frontales, módulo de caja POS, gaveta abierta/cerrada, tabique y silla de cajero.',
    en: 'L-shaped service counter with front slats, POS cashier bay, dual-state cash drawer, side partition, and curved-back chair.',
  },
  defaultCategory: 'OST_Furniture',
  viewportHint: {
    usageDirection: [-0.55, -1.0, 0.65],
    frontSideLabel: '-Y',
  },
  params: [
    {
      id: 'largo_total_x',
      kind: 'number',
      label: { es: 'Largo total X', en: 'Total length X' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Total_X',
      defaultValue: 5.4,
      min: 2.2,
      max: 7.0,
      step: 0.1,
    },
    {
      id: 'largo_modulo_caja_x',
      kind: 'number',
      label: { es: 'Largo módulo caja', en: 'Cashier bay length' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Largo_Modulo_Caja_X',
      defaultValue: 1.2,
      min: 1.0,
      max: 1.8,
      step: 0.05,
    },
    {
      id: 'fondo_mostrador_y',
      kind: 'number',
      label: { es: 'Profundidad mostrador', en: 'Counter depth' },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'info_length',
      revitName: 'Info_Profundidad_Mostrador_Y',
      defaultValue: 0.8,
      min: 0.65,
      max: 1.1,
      step: 0.05,
    },
    {
      id: 'altura_atencion',
      kind: 'number',
      label: { es: 'Altura barra atención', en: 'Service bar height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Mostrador_Atencion',
      defaultValue: 1.1,
      min: 1.0,
      max: 1.25,
      step: 0.02,
    },
    {
      id: 'altura_trabajo',
      kind: 'number',
      label: { es: 'Altura mesa trabajo', en: 'Work counter height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'info_length',
      revitName: 'Info_Altura_Mesa_Trabajo',
      defaultValue: 0.9,
      min: 0.8,
      max: 1.0,
      step: 0.02,
    },
    {
      id: 'altura_escritorio',
      kind: 'number',
      label: { es: 'Altura escritorio cajero', en: 'Cashier desk height' },
      group: { es: 'Alturas', en: 'Heights' },
      revitBinding: 'structural',
      defaultValue: 0.78,
      min: 0.7,
      max: 0.82,
      step: 0.02,
    },
    {
      id: 'cantidad_listones',
      kind: 'number',
      label: { es: 'Cantidad de listones', en: 'Front slat count' },
      group: { es: 'Modulación', en: 'Modulation' },
      revitBinding: 'structural',
      defaultValue: 28,
      min: 4,
      max: 40,
      step: 1,
    },
    {
      id: 'Abrir_Gaveta_Dinero',
      kind: 'boolean',
      label: { es: 'Abrir gaveta dinero', en: 'Open cash drawer' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Abrir_Gaveta_Dinero',
      defaultValue: false,
    },
    {
      id: 'Mostrar_Silla_Cajero',
      kind: 'boolean',
      label: { es: 'Mostrar silla cajero', en: 'Show cashier chair' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Silla_Cajero',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Tabique_Lateral',
      kind: 'boolean',
      label: { es: 'Mostrar tabique lateral', en: 'Show side partition' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Tabique_Lateral',
      defaultValue: true,
    },
    {
      id: 'Mostrar_Equipo_POS',
      kind: 'boolean',
      label: { es: 'Mostrar equipo POS', en: 'Show POS hardware' },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: 'Mostrar_Equipo_POS',
      defaultValue: true,
    },
  ],
  derivedParams: [
    {
      id: 'Vis_Gaveta_Cerrada',
      revitName: 'Vis_Gaveta_Cerrada',
      label: { es: 'Visibilidad gaveta cerrada', en: 'Closed drawer visibility' },
      op: 'not',
      sourceParamId: 'Abrir_Gaveta_Dinero',
    },
  ],
  defaultMaterials: [
    {
      id: 'nogal',
      revitName: 'Madera Nogal Oscuro - Mostrador Caja',
      label: { es: 'Madera nogal oscuro', en: 'Dark walnut wood' },
      rgb: [68, 46, 34],
      shininess: 45,
      smoothness: 60,
    },
    {
      id: 'marmol',
      revitName: 'Mármol Negro Marquina - Cubierta Caja',
      label: { es: 'Mármol negro cubierta', en: 'Black marble top' },
      rgb: [34, 37, 40],
      shininess: 120,
      smoothness: 90,
    },
    {
      id: 'laton',
      revitName: 'Latón Dorado Cepillado - Zócalo y Perfiles',
      label: { es: 'Latón dorado perfiles', en: 'Brushed brass trim' },
      rgb: [196, 164, 98],
      shininess: 110,
      smoothness: 85,
    },
    {
      id: 'pos_neg',
      revitName: 'Gris Antracita / Negro Mate - Equipo POS',
      label: { es: 'Equipo POS negro mate', en: 'Matte black POS' },
      rgb: [40, 43, 47],
      shininess: 55,
      smoothness: 65,
    },
    {
      id: 'pantalla',
      revitName: 'Pantalla Táctil POS - Cristal Oscuro',
      label: { es: 'Pantalla POS', en: 'POS display' },
      rgb: [22, 34, 46],
      shininess: 115,
      smoothness: 90,
    },
    {
      id: 'acero',
      revitName: 'Stainless Steel - Matte/Satin',
      label: { es: 'Acero inoxidable', en: 'Stainless steel' },
      rgb: [198, 203, 208],
      shininess: 96,
      smoothness: 75,
    },
    {
      id: 'cuero',
      revitName: 'Cuero Cognac - Silla Cajero',
      label: { es: 'Cuero silla cajero', en: 'Cashier chair leather' },
      rgb: [125, 68, 42],
      shininess: 40,
      smoothness: 50,
    },
  ],

  resolveParams(raw: Record<string, ParamValue>) {
    const notices: ClampNotice[] = [];

    const largoTot = clampLengthWithNotice(
      raw.largo_total_x,
      2.0,
      25.0,
      5.4,
      'largo_total_x',
      'CLAMP_TOTAL_LEN',
      notices
    );
    const maxCaja = quantizeMeters(Math.max(0.85, largoTot - 1.0));
    const largoCaja = clampLengthWithNotice(
      raw.largo_modulo_caja_x,
      0.85,
      maxCaja,
      1.2,
      'largo_modulo_caja_x',
      'CLAMP_CAJA_LEN',
      notices
    );

    const fondo = clampLengthWithNotice(
      raw.fondo_mostrador_y,
      0.55,
      2.5,
      0.8,
      'fondo_mostrador_y',
      'CLAMP_DEPTH',
      notices
    );
    const altAtencion = clampLengthWithNotice(
      raw.altura_atencion,
      0.85,
      2.5,
      1.1,
      'altura_atencion',
      'CLAMP_BAR_HEIGHT',
      notices
    );

    const maxTrab = quantizeMeters(altAtencion - 0.1);
    const altTrab = clampLengthWithNotice(
      raw.altura_trabajo,
      0.65,
      maxTrab,
      0.9,
      'altura_trabajo',
      'CLAMP_WORK_HEIGHT',
      notices
    );

    const maxEsc = quantizeMeters(altTrab - 0.11);
    const altEsc = clampLengthWithNotice(
      raw.altura_escritorio,
      0.58,
      maxEsc,
      0.78,
      'altura_escritorio',
      'CLAMP_DESK_HEIGHT',
      notices
    );

    const xIniCaja = largoTot - largoCaja;
    const maxListones = Math.max(2, Math.floor((xIniCaja - 0.1) / 0.035));
    const listones = clampIntWithNotice(
      raw.cantidad_listones,
      2,
      maxListones,
      28,
      'cantidad_listones',
      'CLAMP_SLATS',
      notices
    );

    const resolved: Record<string, ParamValue> = {
      largo_total_x: largoTot,
      largo_modulo_caja_x: largoCaja,
      fondo_mostrador_y: fondo,
      altura_atencion: altAtencion,
      altura_trabajo: altTrab,
      altura_escritorio: altEsc,
      cantidad_listones: listones,
      Abrir_Gaveta_Dinero:
        typeof raw.Abrir_Gaveta_Dinero === 'boolean' ? raw.Abrir_Gaveta_Dinero : false,
      Mostrar_Silla_Cajero:
        typeof raw.Mostrar_Silla_Cajero === 'boolean' ? raw.Mostrar_Silla_Cajero : true,
      Mostrar_Tabique_Lateral:
        typeof raw.Mostrar_Tabique_Lateral === 'boolean' ? raw.Mostrar_Tabique_Lateral : true,
      Mostrar_Equipo_POS:
        typeof raw.Mostrar_Equipo_POS === 'boolean' ? raw.Mostrar_Equipo_POS : true,
    };

    return { resolved, notices };
  },

  buildModel(
    resolved: Record<string, ParamValue>,
    materialsMap: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR {
    const xTot = Number(resolved.largo_total_x);
    const largoCaja = Number(resolved.largo_modulo_caja_x);
    const yTot = Number(resolved.fondo_mostrador_y);
    const altAtencion = Number(resolved.altura_atencion);
    const altTrab = Number(resolved.altura_trabajo);
    const altEsc = Number(resolved.altura_escritorio);
    const nListones = Number(resolved.cantidad_listones);

    const x0 = 0;
    const xQuiebreIzq = 0.8;
    const xIniCaja = quantizeMeters(xTot - largoCaja);
    const xDivCaja = quantizeMeters(xIniCaja + 0.34);
    const y0 = 0;
    const yMed = quantizeMeters(yTot * 0.5);
    const espBorde = 0.035;

    const primitives: SolidPrimitive[] = [];

    // 1. Brass plinth
    primitives.push({
      kind: 'box',
      id: 'zocalo_general',
      x1: x0 + 0.02,
      y1: y0 + 0.02,
      x2: xTot - 0.02,
      y2: yTot - 0.02,
      zIni: 0,
      zFin: 0.08,
      materialId: 'laton',
      lod: LOD_NO_PLAN,
      partRole: 'trim',
      subcategory: 'Zocalo',
    });

    // 2. Left low service body + steel top
    primitives.push({
      kind: 'box',
      id: 'cuerpo_bajo_izq',
      x1: xQuiebreIzq,
      y1: y0,
      x2: xIniCaja,
      y2: yMed,
      zIni: 0.08,
      zFin: altTrab - 0.04,
      materialId: 'nogal',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'tope_bajo_izq',
      x1: xQuiebreIzq,
      y1: y0,
      x2: xIniCaja,
      y2: yMed,
      zIni: altTrab - 0.04,
      zFin: altTrab,
      materialId: 'acero',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });

    // 3. High L service bar
    const barraAltaOuter: Array<[number, number]> = [
      [x0, y0],
      [xQuiebreIzq, y0],
      [xQuiebreIzq, yMed],
      [xIniCaja, yMed],
      [xIniCaja, yTot],
      [x0, yTot],
    ];
    primitives.push({
      kind: 'polygon',
      id: 'cuerpo_alto_izq',
      outer: barraAltaOuter,
      zIni: 0.08,
      zFin: altAtencion - 0.05,
      materialId: 'nogal',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'polygon',
      id: 'canto_laton_izq',
      outer: barraAltaOuter,
      zIni: altAtencion - 0.05,
      zFin: altAtencion - 0.035,
      materialId: 'laton',
      lod: LOD_FULL,
      partRole: 'trim',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'polygon',
      id: 'tope_marmol_izq',
      outer: barraAltaOuter,
      zIni: altAtencion - 0.035,
      zFin: altAtencion,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });

    // 4. Parametric front slats
    const pasoL = (xIniCaja - 0.1) / nListones;
    for (let il = 0; il <= nListones; il++) {
      const lx = 0.04 + il * pasoL;
      primitives.push({
        kind: 'box',
        id: `liston_${il}`,
        x1: lx,
        y1: -0.015,
        x2: lx + 0.02,
        y2: 0,
        zIni: 0.08,
        zFin: altTrab,
        materialId: 'nogal',
        lod: LOD_NO_COARSE,
        partRole: 'trim',
        subcategory: 'Listones',
      });
    }

    // 5. Cashier module surround + side bay
    primitives.push({
      kind: 'box',
      id: 'borde_izq_caja',
      x1: xIniCaja,
      y1: y0,
      x2: xIniCaja + espBorde,
      y2: yTot,
      zIni: 0.08,
      zFin: altAtencion,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'borde_der_caja',
      x1: xTot - espBorde,
      y1: y0,
      x2: xTot,
      y2: yTot,
      zIni: 0.08,
      zFin: altAtencion,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'borde_sup_caja',
      x1: xIniCaja + espBorde,
      y1: yTot - espBorde,
      x2: xTot - espBorde,
      y2: yTot,
      zIni: 0.08,
      zFin: altAtencion,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });

    primitives.push({
      kind: 'box',
      id: 'blq_lat_base',
      x1: xIniCaja + espBorde,
      y1: y0 + 0.02,
      x2: xDivCaja,
      y2: yTot - espBorde,
      zIni: 0.08,
      zFin: altTrab + 0.01,
      materialId: 'nogal',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'blq_lat_tope',
      x1: xIniCaja + espBorde,
      y1: y0,
      x2: xDivCaja,
      y2: yTot - espBorde,
      zIni: altTrab + 0.01,
      zFin: altTrab + 0.05,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    const divVertZIni = quantizeMeters(altTrab + 0.05);
    const divVertZFin = quantizeMeters(altAtencion - 0.08);
    if (divVertZFin - divVertZIni >= 0.005) {
      primitives.push({
        kind: 'box',
        id: 'div_vert_int',
        x1: xDivCaja - 0.02,
        y1: y0,
        x2: xDivCaja,
        y2: yTot - espBorde,
        zIni: divVertZIni,
        zFin: divVertZFin,
        materialId: 'laton',
        lod: LOD_FULL,
        partRole: 'trim',
        subcategory: 'Estructura',
      });
    }

    primitives.push({
      kind: 'box',
      id: 'base_cobro',
      x1: xDivCaja,
      y1: yMed,
      x2: xTot - espBorde,
      y2: yTot - espBorde,
      zIni: 0.08,
      zFin: altTrab - 0.04,
      materialId: 'nogal',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'tope_cobro',
      x1: xDivCaja,
      y1: yMed,
      x2: xTot - espBorde,
      y2: yTot - espBorde,
      zIni: altTrab - 0.04,
      zFin: altTrab,
      materialId: 'marmol',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });
    primitives.push({
      kind: 'box',
      id: 'div_horiz_caja',
      x1: xDivCaja,
      y1: yMed - 0.015,
      x2: xTot - espBorde,
      y2: yMed + 0.015,
      zIni: altTrab,
      zFin: altTrab + 0.08,
      materialId: 'laton',
      lod: LOD_FULL,
      partRole: 'trim',
      subcategory: 'Estructura',
    });

    // 6. POS equipment (Mostrar_Equipo_POS)
    const posX1 = xDivCaja + 0.06;
    const posX2 = xTot - espBorde - 0.06;
    const posY1 = yMed + 0.04;
    const posY2 = yTot - espBorde - 0.04;
    const posSpanY = posY2 - posY1;
    const printerDepthY = Math.min(0.13, Math.max(0.05, posSpanY * 0.48));
    const datafonoDepthY = Math.min(0.08, Math.max(0.04, posSpanY * 0.36));
    const posHalfW = Math.min(0.18, Math.max(0.1, (posX2 - posX1) * 0.32));
    const cxPos = posX1 + posHalfW + 0.02;
    const cyPos = (posY1 + posY2) * 0.5;

    primitives.push(
      {
        kind: 'box',
        id: 'pos_base',
        x1: posX1,
        y1: posY1,
        x2: posX2,
        y2: posY2,
        zIni: altTrab,
        zFin: altTrab + 0.03,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_columna',
        x1: cxPos - 0.04,
        y1: cyPos - 0.03,
        x2: cxPos + 0.04,
        y2: cyPos + 0.03,
        zIni: altTrab + 0.03,
        zFin: altTrab + 0.14,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_carcasa',
        x1: cxPos - posHalfW,
        y1: cyPos - 0.04,
        x2: cxPos + posHalfW,
        y2: cyPos + 0.01,
        zIni: altTrab + 0.1,
        zFin: altTrab + 0.34,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_display',
        x1: cxPos - (posHalfW - 0.02),
        y1: cyPos - 0.045,
        x2: cxPos + (posHalfW - 0.02),
        y2: cyPos - 0.04,
        zIni: altTrab + 0.12,
        zFin: altTrab + 0.32,
        materialId: 'pantalla',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_visor_cliente',
        x1: cxPos - 0.1,
        y1: cyPos + 0.01,
        x2: cxPos + 0.1,
        y2: cyPos + 0.035,
        zIni: altTrab + 0.22,
        zFin: altTrab + 0.3,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_impresora',
        x1: posX2 - 0.14,
        y1: posY1 + 0.005,
        x2: posX2 - 0.01,
        y2: posY1 + 0.005 + printerDepthY,
        zIni: altTrab + 0.03,
        zFin: altTrab + 0.15,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      },
      {
        kind: 'box',
        id: 'pos_datafono',
        x1: posX2 - 0.11,
        y1: posY2 - 0.005 - datafonoDepthY,
        x2: posX2 - 0.02,
        y2: posY2 - 0.005,
        zIni: altTrab + 0.03,
        zFin: altTrab + 0.09,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Equipo_POS',
        partRole: 'fixture',
        subcategory: 'Equipo_POS',
      }
    );

    // 7. Cashier desk & dual-state cash drawer (Abrir_Gaveta_Dinero / Vis_Gaveta_Cerrada)
    primitives.push({
      kind: 'box',
      id: 'escritorio_cajero',
      x1: xDivCaja,
      y1: y0,
      x2: xTot - espBorde,
      y2: yMed,
      zIni: altEsc - 0.04,
      zFin: altEsc,
      materialId: 'nogal',
      lod: LOD_FULL,
      partRole: 'panel',
      subcategory: 'Estructura',
    });

    const gavX1 = xDivCaja + 0.08;
    const gavX2 = xTot - espBorde - 0.08;
    const gavY1 = y0 + 0.04;
    const gavY2 = yMed - 0.04;

    primitives.push({
      kind: 'box',
      id: 'gaveta_carcasa',
      x1: gavX1,
      y1: gavY1,
      x2: gavX2,
      y2: gavY2,
      zIni: altEsc,
      zFin: altEsc + 0.1,
      materialId: 'pos_neg',
      lod: LOD_FULL,
      partRole: 'hardware',
      subcategory: 'Gaveta',
    });

    // Closed drawer front & lock -> Vis_Gaveta_Cerrada = not(Abrir_Gaveta_Dinero)
    primitives.push(
      {
        kind: 'box',
        id: 'gaveta_frente_cerrada',
        x1: gavX1 + 0.01,
        y1: gavY1 - 0.01,
        x2: gavX2 - 0.01,
        y2: gavY1,
        zIni: altEsc + 0.01,
        zFin: altEsc + 0.09,
        materialId: 'acero',
        lod: LOD_FULL,
        visibilityParamId: 'Vis_Gaveta_Cerrada',
        partRole: 'hardware',
        subcategory: 'Gaveta',
      },
      {
        kind: 'cylinder',
        id: 'gaveta_cerradura',
        cx: (gavX1 + gavX2) * 0.5,
        cy: gavY1 - 0.012,
        radius: 0.012,
        zIni: altEsc + 0.04,
        zFin: altEsc + 0.06,
        materialId: 'laton',
        lod: LOD_FULL,
        visibilityParamId: 'Vis_Gaveta_Cerrada',
        partRole: 'hardware',
        subcategory: 'Gaveta',
      }
    );

    // Open drawer tray pulled toward -Y -> Abrir_Gaveta_Dinero
    primitives.push(
      {
        kind: 'box',
        id: 'gaveta_bandeja_abierta',
        x1: gavX1 + 0.015,
        y1: gavY1 - 0.26,
        x2: gavX2 - 0.015,
        y2: gavY1,
        zIni: altEsc + 0.01,
        zFin: altEsc + 0.085,
        materialId: 'pos_neg',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Abrir_Gaveta_Dinero',
        partRole: 'hardware',
        subcategory: 'Gaveta',
      },
      {
        kind: 'box',
        id: 'gaveta_frente_abierta',
        x1: gavX1 + 0.01,
        y1: gavY1 - 0.275,
        x2: gavX2 - 0.01,
        y2: gavY1 - 0.26,
        zIni: altEsc + 0.01,
        zFin: altEsc + 0.09,
        materialId: 'acero',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Abrir_Gaveta_Dinero',
        partRole: 'hardware',
        subcategory: 'Gaveta',
      }
    );

    for (let ib = 1; ib <= 3; ib++) {
      const bxDiv = gavX1 + 0.02 + ib * ((gavX2 - gavX1 - 0.04) / 4);
      primitives.push({
        kind: 'box',
        id: `gaveta_div_${ib}`,
        x1: bxDiv,
        y1: gavY1 - 0.25,
        x2: bxDiv + 0.008,
        y2: gavY1 - 0.02,
        zIni: altEsc + 0.02,
        zFin: altEsc + 0.088,
        materialId: 'acero',
        lod: LOD_NO_COARSE,
        visibilityParamId: 'Abrir_Gaveta_Dinero',
        partRole: 'hardware',
        subcategory: 'Gaveta',
      });
    }

    // 8. Side partition (Mostrar_Tabique_Lateral)
    primitives.push(
      {
        kind: 'box',
        id: 'tabique_lateral',
        x1: xTot - 0.08,
        y1: -0.45,
        x2: xTot,
        y2: y0,
        zIni: 0,
        zFin: altAtencion - 0.035,
        materialId: 'nogal',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Tabique_Lateral',
        partRole: 'panel',
        subcategory: 'Estructura',
      },
      {
        kind: 'box',
        id: 'tope_tabique_lateral',
        x1: xTot - 0.08,
        y1: -0.45,
        x2: xTot,
        y2: y0,
        zIni: altAtencion - 0.035,
        zFin: altAtencion,
        materialId: 'marmol',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Tabique_Lateral',
        partRole: 'panel',
        subcategory: 'Estructura',
      }
    );

    // 9. Cashier chair with arc_band backrest (Mostrar_Silla_Cajero)
    const cxSilla = (xDivCaja + xTot - 0.08) * 0.5;
    const cySilla = -0.32;
    primitives.push(
      {
        kind: 'cylinder',
        id: 'silla_base',
        cx: cxSilla,
        cy: cySilla,
        radius: 0.2,
        zIni: 0,
        zFin: 0.03,
        materialId: 'laton',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Silla_Cajero',
        partRole: 'fixture',
        subcategory: 'Silla_Cajero',
      },
      {
        kind: 'cylinder',
        id: 'silla_piston',
        cx: cxSilla,
        cy: cySilla,
        radius: 0.028,
        zIni: 0.03,
        zFin: 0.46,
        materialId: 'pos_neg',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Silla_Cajero',
        partRole: 'fixture',
        subcategory: 'Silla_Cajero',
      },
      {
        kind: 'cylinder',
        id: 'silla_aro_pies',
        cx: cxSilla,
        cy: cySilla,
        radius: 0.16,
        zIni: 0.18,
        zFin: 0.2,
        materialId: 'laton',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Silla_Cajero',
        partRole: 'fixture',
        subcategory: 'Silla_Cajero',
      },
      {
        kind: 'cylinder',
        id: 'silla_asiento',
        cx: cxSilla,
        cy: cySilla,
        radius: 0.21,
        zIni: 0.46,
        zFin: 0.52,
        materialId: 'cuero',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Silla_Cajero',
        partRole: 'fixture',
        subcategory: 'Silla_Cajero',
      },
      {
        kind: 'arc_band',
        id: 'silla_respaldo',
        cx: cxSilla,
        cy: cySilla,
        rInt: 0.18,
        rExt: 0.22,
        angIni: Math.PI * 1.15,
        angFin: Math.PI * 1.85,
        zIni: 0.5,
        zFin: 0.84,
        materialId: 'cuero',
        lod: LOD_FULL,
        visibilityParamId: 'Mostrar_Silla_Cajero',
        partRole: 'fixture',
        subcategory: 'Silla_Cajero',
      }
    );

    const symbolicLines: SymbolicLine2D[] = [
      {
        kind: 'line',
        id: 'sym_gaveta_proy_izq',
        x1: gavX1 + 0.01,
        y1: gavY1,
        x2: gavX1 + 0.01,
        y2: gavY1 - 0.275,
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
      {
        kind: 'line',
        id: 'sym_gaveta_proy_frente',
        x1: gavX1 + 0.01,
        y1: gavY1 - 0.275,
        x2: gavX2 - 0.01,
        y2: gavY1 - 0.275,
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
      {
        kind: 'line',
        id: 'sym_gaveta_proy_der',
        x1: gavX2 - 0.01,
        y1: gavY1 - 0.275,
        x2: gavX2 - 0.01,
        y2: gavY1,
        z: 0,
        subcategory: 'Proyeccion_2D',
      },
    ];

    const materials = this.defaultMaterials.map((def) => materialsMap[def.id] ?? def);
    const abrirGaveta = Boolean(resolved.Abrir_Gaveta_Dinero);

    const model: ModelIR = {
      templateId: this.id,
      typeName: `Mostrador Caja ${xTot.toFixed(2)}x${yTot.toFixed(2)}m (Caja ${largoCaja.toFixed(2)}m)`,
      category: categoryOverride ?? this.defaultCategory,
      frontSideLabel: this.viewportHint.frontSideLabel,
      primitives,
      symbolicLines,
      materials,
      infoParams: [
        { revitName: 'Info_Largo_Total_X', meters: xTot },
        { revitName: 'Info_Largo_Modulo_Caja_X', meters: largoCaja },
        { revitName: 'Info_Profundidad_Mostrador_Y', meters: yTot },
        { revitName: 'Info_Altura_Mostrador_Atencion', meters: altAtencion },
        { revitName: 'Info_Altura_Mesa_Trabajo', meters: altTrab },
      ],
      visibilityParams: [
        {
          id: 'Abrir_Gaveta_Dinero',
          revitName: 'Abrir_Gaveta_Dinero',
          defaultValue: abrirGaveta,
        },
        {
          id: 'Mostrar_Silla_Cajero',
          revitName: 'Mostrar_Silla_Cajero',
          defaultValue: Boolean(resolved.Mostrar_Silla_Cajero),
        },
        {
          id: 'Mostrar_Tabique_Lateral',
          revitName: 'Mostrar_Tabique_Lateral',
          defaultValue: Boolean(resolved.Mostrar_Tabique_Lateral),
        },
        {
          id: 'Mostrar_Equipo_POS',
          revitName: 'Mostrar_Equipo_POS',
          defaultValue: Boolean(resolved.Mostrar_Equipo_POS),
        },
      ],
      derivedParams: [
        {
          id: 'Vis_Gaveta_Cerrada',
          revitName: 'Vis_Gaveta_Cerrada',
          op: 'not',
          sourceRevitName: 'Abrir_Gaveta_Dinero',
          resolvedValue: !abrirGaveta,
        },
      ],
      identity: {
        description: `Mostrador comercial con módulo de caja ${xTot.toFixed(2)}x${yTot.toFixed(2)}m`,
        typeComments: 'Generado por MuebleGen para Revit 2024–2027 (dimensiones horneadas)',
      },
      fullBounds: computeBounds(primitives),
      activeBounds: computeBounds(primitives, (p) =>
        evalVisibilityParam(p.visibilityParamId, resolved, [
          {
            id: 'Vis_Gaveta_Cerrada',
            op: 'not',
            sourceParamId: 'Abrir_Gaveta_Dinero',
            resolvedValue: !abrirGaveta,
          },
        ])
      ),
    };

    return validateModelIR(model);
  },
};
