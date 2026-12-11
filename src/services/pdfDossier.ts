import { jsPDF } from 'jspdf';
import {
  BomSummary,
  buildMaterialParamName,
  computeBomSummary,
  computeNestingPlan,
  computePrimitiveBounds,
  CostEstimate,
  createDefaultPricingConfig,
  DrawingViewKind,
  estimateNestingCost,
  exportNestingSvg,
  exportSingleViewSvg,
  filterActivePrimitives,
  getHardwareLabel,
  getHardwareUnitLabel,
  Language,
  ModelIR,
  NestingConfig,
  NestingPlanResult,
  ParamValue,
  PartRole,
  PricingConfig,
  UnitMode,
} from '../core';
import { downloadBinaryFile } from './exporter';
import { getTodayIsoDate, PdfTitleBlockConfig } from './pdfDossierStorage';

export interface ViewportSnapshot {
  dataUrl: string;
  width: number;
  height: number;
}

export interface PdfDossierInput {
  model: ModelIR;
  resolvedParams?: Record<string, ParamValue>;
  language: Language;
  unitMode: UnitMode;
  titleBlock: PdfTitleBlockConfig;
  viewportSnapshot?: ViewportSnapshot | null;
  nestingConfig?: Partial<NestingConfig>;
  pricingConfig?: PricingConfig;
}

export interface PdfDossierResult {
  bytes: Uint8Array;
  filename: string;
  pageCount: number;
  sections: string[];
  planSvg: string;
  frontSvg: string;
  sideSvg: string;
  bomRowCount: number;
  totalSheets: number;
  estimatedGrandTotal: number | null;
  used3DSnapshot: boolean;
  usedRasterizedSvg: boolean;
}

const PAGE_W = 210; // A4 Portrait mm
const PAGE_H = 297;
const MARGIN = 14;
const CONTENT_W = PAGE_W - MARGIN * 2;
const HEADER_H = 19;
const FOOTER_Y = PAGE_H - 10;
const MAX_BODY_Y = PAGE_H - 18;

const COLOR_SLATE_900: [number, number, number] = [15, 23, 42];
const COLOR_SLATE_700: [number, number, number] = [51, 65, 85];
const COLOR_SLATE_500: [number, number, number] = [100, 116, 139];
const COLOR_SLATE_200: [number, number, number] = [226, 232, 240];
const COLOR_SLATE_100: [number, number, number] = [241, 245, 249];
const COLOR_SLATE_50: [number, number, number] = [248, 250, 252];
const COLOR_BLUE_600: [number, number, number] = [37, 99, 235];

interface DossierStrings {
  docTitle: string;
  studio: string;
  project: string;
  code: string;
  date: string;
  category: string;
  origin: string;
  overallDims: string;
  activeSolids: string;
  view3dTitle: string;
  view3dFallbackNote: string;
  bimIdentityTitle: string;
  typeName: string;
  description: string;
  typeComments: string;
  manufacturer: string;
  modelCode: string;
  keynote: string;
  classification: string;
  unitCost: string;
  url: string;
  typeVariants: string;
  mepConnectors: string;
  finishesTitle: string;
  colSwatch: string;
  colMaterial: string;
  colRevitName: string;
  colFamilyParam: string;
  colColorCode: string;
  colFinish: string;
  notesTitle: string;
  drawingsTitle: string;
  drawingsSubtitle: string;
  planLabel: string;
  frontLabel: string;
  sideLabel: string;
  keySpecsTitle: string;
  paramLabel: string;
  valueLabel: string;
  mepSummaryTitle: string;
  bomTitle: string;
  bomColRole: string;
  bomColQty: string;
  bomColPart: string;
  bomColMaterial: string;
  bomColDims: string;
  bomColArea: string;
  bomTotals: string;
  nestingTitle: string;
  kpiSheets: string;
  kpiPanelPieces: string;
  kpiYield: string;
  kpiWaste: string;
  kpiEdgeBand: string;
  kpiBudget: string;
  nestingNoPanels: string;
  nestingColMat: string;
  nestingColThk: string;
  nestingColSheet: string;
  nestingColQty: string;
  nestingColPcs: string;
  nestingColYield: string;
  edgeAndHardwareTitle: string;
  edge045Label: string;
  edge20Label: string;
  hardwareLabel: string;
  noHardware: string;
  costSummaryTitle: string;
  costBoards: string;
  costEdge: string;
  costHardware: string;
  costOverhead: string;
  costGrandTotal: string;
  cuttingPreviewTitle: string;
  pageOf: string;
  footerTag: string;
  originCorner: string;
  originBackCenter: string;
  originCenter: string;
  roleLabels: Record<PartRole, string>;
  yes: string;
  no: string;
}

const DOSSIER_I18N: Record<Language, DossierStrings> = {
  es: {
    docTitle: 'FICHA TÉCNICA DE MOBILIARIO',
    studio: 'Estudio',
    project: 'Proyecto',
    code: 'Código',
    date: 'Fecha',
    category: 'Categoría Revit',
    origin: 'Punto de inserción',
    overallDims: 'Dimensiones totales',
    activeSolids: 'Sólidos activos',
    view3dTitle: 'Vista Isométrica 3D',
    view3dFallbackNote: 'Proyección axonométrica vectorial',
    bimIdentityTitle: 'Identidad BIM y Especificaciones',
    typeName: 'Nombre de Tipo',
    description: 'Descripción',
    typeComments: 'Comentarios de Tipo',
    manufacturer: 'Fabricante',
    modelCode: 'Modelo / SKU',
    keynote: 'Nota clave',
    classification: 'Clasificación',
    unitCost: 'Costo unitario BIM',
    url: 'URL ficha',
    typeVariants: 'Variantes Multi-Tipo',
    mepConnectors: 'Conectores MEP',
    finishesTitle: 'Lista de Acabados y Materiales',
    colSwatch: 'Muestra',
    colMaterial: 'Componente',
    colRevitName: 'Material Revit',
    colFamilyParam: 'Parámetro',
    colColorCode: 'HEX / RGB',
    colFinish: 'Brillo / Suav.',
    notesTitle: 'Notas Técnicas y Observaciones',
    drawingsTitle: 'Planimetría Técnica 2D Acotada',
    drawingsSubtitle: 'Proyección ortogonal Z-up generada desde exportDrawingSvg.ts',
    planLabel: 'Planta (XY)',
    frontLabel: 'Alzado Frontal (XZ)',
    sideLabel: 'Alzado Lateral (YZ)',
    keySpecsTitle: 'Parámetros Clave y Opciones Activas',
    paramLabel: 'Parámetro',
    valueLabel: 'Valor',
    mepSummaryTitle: 'Puntos de Conexión MEP',
    bomTitle: 'Resumen de Despiece (BOM)',
    bomColRole: 'Rol',
    bomColQty: 'Cant.',
    bomColPart: 'Pieza',
    bomColMaterial: 'Material',
    bomColDims: 'L × A × E (mm)',
    bomColArea: 'Área (m²)',
    bomTotals: 'Total piezas',
    nestingTitle: 'Resumen de Planchas, Tapacantos y Costos (Carpintería)',
    kpiSheets: 'Planchas',
    kpiPanelPieces: 'Piezas panel',
    kpiYield: 'Aprovech.',
    kpiWaste: 'Desperdicio',
    kpiEdgeBand: 'Tapacanto',
    kpiBudget: 'Presupuesto',
    nestingNoPanels: 'El mueble actual no contiene piezas activas con rol panel para optimizar.',
    nestingColMat: 'Material',
    nestingColThk: 'Esp.',
    nestingColSheet: 'Plancha comercial',
    nestingColQty: 'Planchas',
    nestingColPcs: 'Piezas',
    nestingColYield: 'Aprov. / Desp.',
    edgeAndHardwareTitle: 'Tapacantos y Herrajes Estimados',
    edge045Label: 'Canto fino 0.45 mm',
    edge20Label: 'Canto grueso 2.0 mm',
    hardwareLabel: 'Herrajes',
    noHardware: 'Sin herrajes detectados',
    costSummaryTitle: 'Resumen de Presupuesto Estimado',
    costBoards: 'Tableros / Planchas',
    costEdge: 'Tapacantos',
    costHardware: 'Herrajes',
    costOverhead: 'Mano de obra / margen',
    costGrandTotal: 'TOTAL ESTIMADO',
    cuttingPreviewTitle: 'Vista Previa de Plano de Corte (Plancha 1)',
    pageOf: 'Página {current} de {total}',
    footerTag: 'MuebleGen BIM Studio (100% Cliente / Offline)',
    originCorner: 'Esquina (0,0)',
    originBackCenter: 'Centro posterior',
    originCenter: 'Centro',
    roleLabels: {
      panel: 'Panel',
      trim: 'Moldura',
      hardware: 'Herraje',
      fixture: 'Equipo',
    },
    yes: 'Sí',
    no: 'No',
  },
  en: {
    docTitle: 'FURNITURE TECHNICAL DOSSIER',
    studio: 'Studio',
    project: 'Project',
    code: 'Code',
    date: 'Date',
    category: 'Revit Category',
    origin: 'Insertion Point',
    overallDims: 'Overall Dimensions',
    activeSolids: 'Active Solids',
    view3dTitle: '3D Isometric View',
    view3dFallbackNote: 'Vector axonometric projection',
    bimIdentityTitle: 'BIM Identity & Specifications',
    typeName: 'Type Name',
    description: 'Description',
    typeComments: 'Type Comments',
    manufacturer: 'Manufacturer',
    modelCode: 'Model / SKU',
    keynote: 'Keynote',
    classification: 'Classification',
    unitCost: 'BIM Unit Cost',
    url: 'Spec URL',
    typeVariants: 'Multi-Type Variants',
    mepConnectors: 'MEP Connectors',
    finishesTitle: 'Finishes & Materials Schedule',
    colSwatch: 'Swatch',
    colMaterial: 'Component',
    colRevitName: 'Revit Material',
    colFamilyParam: 'Parameter',
    colColorCode: 'HEX / RGB',
    colFinish: 'Shin. / Smooth.',
    notesTitle: 'Technical Notes & Remarks',
    drawingsTitle: '2D Dimensioned Technical Drawings',
    drawingsSubtitle: 'Z-up orthographic projections generated from exportDrawingSvg.ts',
    planLabel: 'Plan (XY)',
    frontLabel: 'Front Elevation (XZ)',
    sideLabel: 'Side Elevation (YZ)',
    keySpecsTitle: 'Key Parametric Dimensions & Active Options',
    paramLabel: 'Parameter',
    valueLabel: 'Value',
    mepSummaryTitle: 'MEP Connection Points',
    bomTitle: 'Bill of Materials (BOM) Summary',
    bomColRole: 'Role',
    bomColQty: 'Qty',
    bomColPart: 'Part',
    bomColMaterial: 'Material',
    bomColDims: 'L × W × T (mm)',
    bomColArea: 'Area (m²)',
    bomTotals: 'Total pieces',
    nestingTitle: 'Sheet Nesting, Edge Banding & Cost Summary',
    kpiSheets: 'Sheets',
    kpiPanelPieces: 'Panel pcs',
    kpiYield: 'Yield',
    kpiWaste: 'Waste',
    kpiEdgeBand: 'Banding',
    kpiBudget: 'Est. Cost',
    nestingNoPanels: 'The active furniture model has no active panel-role pieces to nest.',
    nestingColMat: 'Material',
    nestingColThk: 'Thk.',
    nestingColSheet: 'Commercial sheet',
    nestingColQty: 'Sheets',
    nestingColPcs: 'Pieces',
    nestingColYield: 'Yield / Waste',
    edgeAndHardwareTitle: 'Edge Banding & Estimated Hardware',
    edge045Label: 'Thin edge 0.45 mm',
    edge20Label: 'Thick edge 2.0 mm',
    hardwareLabel: 'Hardware',
    noHardware: 'No hardware detected',
    costSummaryTitle: 'Estimated Budget Breakdown',
    costBoards: 'Boards / Sheets',
    costEdge: 'Edge Banding',
    costHardware: 'Hardware',
    costOverhead: 'Labor / overhead',
    costGrandTotal: 'ESTIMATED TOTAL',
    cuttingPreviewTitle: 'Cutting Layout Preview (Sheet 1)',
    pageOf: 'Page {current} of {total}',
    footerTag: 'MuebleGen BIM Studio (100% Client / Offline)',
    originCorner: 'Corner (0,0)',
    originBackCenter: 'Back Center',
    originCenter: 'Center',
    roleLabels: {
      panel: 'Panel',
      trim: 'Trim',
      hardware: 'Hardware',
      fixture: 'Fixture',
    },
    yes: 'Yes',
    no: 'No',
  },
};

/**
 * Normalizes text for PDF standard WinAnsi Helvetica so accented ES/EN strings
 * render cleanly without broken glyphs.
 */
export function pdfSafeText(raw: string): string {
  return raw
    .replace(/\t/g, '  ')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/•/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2013\u2014\u20AC]/g, '');
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function formatSpan(meters: number, unitMode: UnitMode): string {
  if (unitMode === 'mm') {
    return `${Math.round(meters * 1000)} mm`;
  }
  return `${meters.toFixed(2)} m`;
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

function resolveFurnitureCode(model: ModelIR, titleBlock: PdfTitleBlockConfig): string {
  if (titleBlock.furnitureCode.trim()) return titleBlock.furnitureCode.trim();
  if (model.identity.modelCode?.trim()) return model.identity.modelCode.trim();
  return `MG-${model.templateId.toUpperCase().slice(0, 10)}-01`;
}

/**
 * Rasterizes a self-contained SVG string into a high-resolution PNG data URL
 * using offscreen canvas. Returns `null` cleanly in environments without 2D canvas
 * or SVG image decoding (such as jsdom unit tests).
 */
export async function rasterizeSvgToPng(
  svgXml: string,
  pixelWidth: number,
  pixelHeight: number
): Promise<string | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(pixelWidth));
  canvas.height = Math.max(100, Math.round(pixelHeight));
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  const blob = new Blob([svgXml], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      const timer = globalThis.setTimeout(() => resolve(null), 2500);
      el.onload = () => {
        globalThis.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        globalThis.clearTimeout(timer);
        resolve(null);
      };
      el.src = objectUrl;
    });

    if (!img) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/png;base64,') ? dataUrl : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Draws a clean pure-vector isometric projection of the furniture when a live
 * WebGL snapshot is unavailable (e.g., headless environments without WebGL).
 */
function drawVectorIsometricFallback(
  doc: jsPDF,
  model: ModelIR,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  caption: string
): void {
  const active = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const matMap = Object.fromEntries(model.materials.map((m) => [m.id, m]));
  const cos30 = Math.cos(Math.PI / 6);
  const sin30 = 0.5;

  const project = (x: number, y: number, z: number): [number, number] => [
    (x - y) * cos30,
    -(x + y) * sin30 - z,
  ];

  // Collect projected bounds
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const boxes = active.map((prim) => {
    const b = computePrimitiveBounds(prim);
    const corners: Array<[number, number, number]> = [
      [b[0], b[2], b[4]],
      [b[1], b[2], b[4]],
      [b[0], b[3], b[4]],
      [b[1], b[3], b[4]],
      [b[0], b[2], b[5]],
      [b[1], b[2], b[5]],
      [b[0], b[3], b[5]],
      [b[1], b[3], b[5]],
    ];
    for (const [cx, cy, cz] of corners) {
      const [u, v] = project(cx, cy, cz);
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const depth = (b[0] + b[1]) * 0.5 + (b[2] + b[3]) * 0.5 - (b[4] + b[5]) * 0.15;
    return { prim, b, depth };
  });

  if (boxes.length === 0 || !Number.isFinite(minU)) return;

  const pad = 8;
  const spanU = Math.max(0.1, maxU - minU);
  const spanV = Math.max(0.1, maxV - minV);
  const scale = Math.min((boxW - pad * 2) / spanU, (boxH - pad * 2 - 6) / spanV);
  const ox = boxX + (boxW - spanU * scale) * 0.5 - minU * scale;
  const oy = boxY + (boxH - 6 - spanV * scale) * 0.5 - minV * scale;

  const toPdf = (x: number, y: number, z: number): [number, number] => {
    const [u, v] = project(x, y, z);
    return [ox + u * scale, oy + v * scale];
  };

  // Painter's sort back-to-front
  const sorted = [...boxes].sort((a, b) => b.depth - a.depth);
  doc.setLineWidth(0.18);

  const fillPoly = (
    pts: Array<[number, number]>,
    rgb: [number, number, number],
    shade: number
  ) => {
    const r = Math.min(255, Math.max(0, Math.round(rgb[0] * shade)));
    const g = Math.min(255, Math.max(0, Math.round(rgb[1] * shade)));
    const b = Math.min(255, Math.max(0, Math.round(rgb[2] * shade)));
    doc.setFillColor(r, g, b);
    doc.setDrawColor(30, 41, 59);
    const deltas: Array<[number, number]> = [];
    for (let i = 1; i < pts.length; i++) {
      deltas.push([pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]]);
    }
    doc.lines(deltas, pts[0][0], pts[0][1], [1, 1], 'FD', true);
  };

  for (const { prim, b } of sorted) {
    const [x1, x2, y1, y2, z1, z2] = b;
    const rgb = matMap[prim.materialId]?.rgb ?? [180, 180, 180];
    // Top face (z2)
    fillPoly([toPdf(x1, y1, z2), toPdf(x2, y1, z2), toPdf(x2, y2, z2), toPdf(x1, y2, z2)], rgb, 1.0);
    // Front-left face (y1)
    fillPoly([toPdf(x1, y1, z1), toPdf(x2, y1, z1), toPdf(x2, y1, z2), toPdf(x1, y1, z2)], rgb, 0.85);
    // Front-right face (x1)
    fillPoly([toPdf(x1, y1, z1), toPdf(x1, y2, z1), toPdf(x1, y2, z2), toPdf(x1, y1, z2)], rgb, 0.72);
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_SLATE_500);
  doc.text(pdfSafeText(caption), boxX + boxW - 3, boxY + boxH - 2.5, { align: 'right' });
}

/**
 * Draws a crisp pure-vector orthographic view fallback (plan, front, or side)
 * when SVG-to-PNG rasterization is unavailable (e.g., jsdom tests).
 */
function drawVectorOrthographicFallback(
  doc: jsPDF,
  model: ModelIR,
  view: DrawingViewKind,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  title: string,
  unitMode: UnitMode
): void {
  const active = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const matMap = Object.fromEntries(model.materials.map((m) => [m.id, m]));
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;

  const spanH = view === 'side' ? Math.max(0.2, maxY - minY) : Math.max(0.2, maxX - minX);
  const spanV = view === 'plan' ? Math.max(0.2, maxY - minY) : Math.max(0.2, maxZ - minZ);
  const hMin = view === 'side' ? minY : minX;
  const vMax = view === 'plan' ? maxY : maxZ;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.3);
  doc.rect(boxX, boxY, boxW, boxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(title), boxX + 3, boxY + 5.5);

  const padL = 8;
  const padR = 14;
  const padT = 9;
  const padB = 11;
  const availW = Math.max(10, boxW - padL - padR);
  const availH = Math.max(10, boxH - padT - padB);
  const scale = Math.min(availW / spanH, availH / spanV);
  const ox = boxX + padL + (availW - spanH * scale) * 0.5;
  const oy = boxY + padT + (availH - spanV * scale) * 0.5;

  const mapH = (val: number) => ox + (val - hMin) * scale;
  const mapV = (val: number) => oy + (vMax - val) * scale;

  doc.setLineWidth(0.2);
  for (const prim of active) {
    const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
    const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.setDrawColor(17, 24, 39);
    const a1 = view === 'side' ? y1 : x1;
    const a2 = view === 'side' ? y2 : x2;
    const b1 = view === 'plan' ? y1 : z1;
    const b2 = view === 'plan' ? y2 : z2;
    const rx = mapH(a1);
    const ry = mapV(b2);
    const rw = Math.max(0.4, mapH(a2) - rx);
    const rh = Math.max(0.4, mapV(b1) - ry);
    doc.rect(rx, ry, rw, rh, 'FD');
  }

  // Dimension lines
  const dimY = oy + spanV * scale + 4.5;
  const dimX = ox + spanH * scale + 4.5;
  doc.setDrawColor(...COLOR_BLUE_600);
  doc.setLineWidth(0.25);
  doc.line(ox, dimY, ox + spanH * scale, dimY);
  doc.line(dimX, oy, dimX, oy + spanV * scale);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...COLOR_BLUE_600);
  doc.text(pdfSafeText(formatSpan(spanH, unitMode)), ox + (spanH * scale) * 0.5, dimY + 3.2, {
    align: 'center',
  });
  doc.text(pdfSafeText(formatSpan(spanV, unitMode)), dimX + 1.5, oy + (spanV * scale) * 0.5 + 1);
}

function drawSectionHeading(doc: jsPDF, title: string, y: number, subtitle?: string): number {
  doc.setFillColor(...COLOR_SLATE_100);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.25);
  doc.rect(MARGIN, y, CONTENT_W, 7, 'FD');

  doc.setFillColor(...COLOR_BLUE_600);
  doc.rect(MARGIN, y, 2.2, 7, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(title), MARGIN + 4.5, y + 4.8);

  if (subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_SLATE_500);
    doc.text(pdfSafeText(subtitle), MARGIN + CONTENT_W - 2.5, y + 4.8, { align: 'right' });
  }
  return y + 9.5;
}

function drawHeaderAndFooterOnAllPages(
  doc: jsPDF,
  model: ModelIR,
  titleBlock: PdfTitleBlockConfig,
  furnitureCode: string,
  t: DossierStrings
): void {
  const totalPages = doc.getNumberOfPages();
  const studio = titleBlock.studioName.trim() || 'MuebleGen Studio';
  const project = titleBlock.projectName.trim() || model.typeName;
  const dateStr = titleBlock.date.trim() || getTodayIsoDate();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    // Top dark architectural header band
    doc.setFillColor(...COLOR_SLATE_900);
    doc.rect(0, 0, PAGE_W, HEADER_H - 1, 'F');
    doc.setFillColor(...COLOR_BLUE_600);
    doc.rect(0, HEADER_H - 1, PAGE_W, 1.2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(pdfSafeText(studio.toUpperCase()), MARGIN, 8.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(pdfSafeText(t.docTitle), MARGIN, 13.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(pdfSafeText(`${t.code}: ${furnitureCode}`), PAGE_W - MARGIN, 8.2, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(pdfSafeText(`${t.date}: ${dateStr}`), PAGE_W - MARGIN, 13.8, { align: 'right' });

    // Footer separator & text
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.25);
    doc.line(MARGIN, FOOTER_Y - 3.5, PAGE_W - MARGIN, FOOTER_Y - 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_SLATE_500);
    doc.text(pdfSafeText(`${project}  |  ${t.footerTag}`), MARGIN, FOOTER_Y);

    const pageText = t.pageOf
      .replace('{current}', String(p))
      .replace('{total}', String(totalPages));
    doc.text(pdfSafeText(pageText), PAGE_W - MARGIN, FOOTER_Y, { align: 'right' });
  }
}

function drawKeyValueGrid(
  doc: jsPDF,
  entries: Array<{ label: string; value: string }>,
  startY: number
): number {
  let y = startY;
  const colW = CONTENT_W * 0.5;
  const rowH = 6.2;

  for (let i = 0; i < entries.length; i += 2) {
    if (y + rowH > MAX_BODY_Y) {
      doc.addPage();
      y = HEADER_H + 6;
    }
    const left = entries[i];
    const right = entries[i + 1];

    const bg = (i / 2) % 2 === 0 ? COLOR_SLATE_50 : ([255, 255, 255] as [number, number, number]);
    doc.setFillColor(...bg);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.2);
    doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');
    doc.line(MARGIN + colW, y, MARGIN + colW, y + rowH);

    const renderCell = (entry: { label: string; value: string }, x: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...COLOR_SLATE_700);
      doc.text(pdfSafeText(entry.label), x + 2.2, y + 4.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(...COLOR_SLATE_900);
      const valMaxW = colW - 33;
      const truncated = doc.splitTextToSize(pdfSafeText(entry.value), valMaxW)[0] ?? '';
      doc.text(truncated, x + 31.5, y + 4.2);
    };

    renderCell(left, MARGIN);
    if (right) {
      renderCell(right, MARGIN + colW);
    }
    y += rowH;
  }

  return y + 4;
}

function drawFinishesTable(
  doc: jsPDF,
  model: ModelIR,
  language: Language,
  t: DossierStrings,
  startY: number
): number {
  let y = startY;
  const cols = [14, 34, 48, 34, 32, 20]; // sums to 182mm = CONTENT_W
  const headers = [
    t.colSwatch,
    t.colMaterial,
    t.colRevitName,
    t.colFamilyParam,
    t.colColorCode,
    t.colFinish,
  ];

  const renderHeader = (curY: number): number => {
    doc.setFillColor(...COLOR_SLATE_900);
    doc.rect(MARGIN, curY, CONTENT_W, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    let cx = MARGIN;
    for (let i = 0; i < headers.length; i++) {
      doc.text(pdfSafeText(headers[i]), cx + 1.8, curY + 4.2);
      cx += cols[i];
    }
    return curY + 6.2;
  };

  if (y + 14 > MAX_BODY_Y) {
    doc.addPage();
    y = HEADER_H + 6;
  }
  y = renderHeader(y);

  const rowH = 6.8;
  model.materials.forEach((mat, idx) => {
    if (y + rowH > MAX_BODY_Y) {
      doc.addPage();
      y = HEADER_H + 6;
      y = renderHeader(y);
    }

    const bg = idx % 2 === 0 ? ([255, 255, 255] as [number, number, number]) : COLOR_SLATE_50;
    doc.setFillColor(...bg);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.18);
    doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');

    // RGB Color swatch box
    doc.setFillColor(mat.rgb[0], mat.rgb[1], mat.rgb[2]);
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.22);
    doc.rect(MARGIN + 2.5, y + 1.3, 9, 4.2, 'FD');

    const paramName = mat.paramName ?? buildMaterialParamName(mat.id);
    const hex = rgbToHex(mat.rgb);
    const rgbStr = `${hex} (${mat.rgb[0]},${mat.rgb[1]},${mat.rgb[2]})`;
    const finishStr = `${mat.shininess} / ${mat.smoothness}`;

    const cells = [
      '',
      mat.label[language] ?? mat.id,
      mat.revitName,
      paramName,
      rgbStr,
      finishStr,
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...COLOR_SLATE_900);
    let cx = MARGIN + cols[0];
    for (let i = 1; i < cells.length; i++) {
      const clipped = doc.splitTextToSize(pdfSafeText(cells[i]), cols[i] - 2.5)[0] ?? '';
      doc.text(clipped, cx + 1.5, y + 4.5);
      cx += cols[i];
    }

    y += rowH;
  });

  return y + 4;
}

function drawBomTable(
  doc: jsPDF,
  bom: BomSummary,
  t: DossierStrings,
  startY: number
): number {
  let y = startY;
  const cols = [19, 13, 46, 48, 36, 20]; // sum = 182mm
  const headers = [
    t.bomColRole,
    t.bomColQty,
    t.bomColPart,
    t.bomColMaterial,
    t.bomColDims,
    t.bomColArea,
  ];

  const renderHeader = (curY: number): number => {
    doc.setFillColor(...COLOR_SLATE_900);
    doc.rect(MARGIN, curY, CONTENT_W, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    let cx = MARGIN;
    for (let i = 0; i < headers.length; i++) {
      doc.text(pdfSafeText(headers[i]), cx + 1.6, curY + 4.2);
      cx += cols[i];
    }
    return curY + 6.2;
  };

  y = renderHeader(y);
  const rowH = 5.6;

  bom.rows.forEach((row, idx) => {
    if (y + rowH > MAX_BODY_Y) {
      doc.addPage();
      y = HEADER_H + 6;
      y = renderHeader(y);
    }
    const bg = idx % 2 === 0 ? ([255, 255, 255] as [number, number, number]) : COLOR_SLATE_50;
    doc.setFillColor(...bg);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.16);
    doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');

    const values = [
      t.roleLabels[row.role],
      String(row.quantity),
      row.partName,
      row.material,
      `${row.lengthMm} × ${row.widthMm} × ${row.thicknessMm}`,
      row.areaM2.toFixed(3),
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...COLOR_SLATE_900);
    let cx = MARGIN;
    for (let i = 0; i < values.length; i++) {
      const clipped = doc.splitTextToSize(pdfSafeText(values[i]), cols[i] - 2.4)[0] ?? '';
      doc.text(clipped, cx + 1.6, y + 3.9);
      cx += cols[i];
    }
    y += rowH;
  });

  // Totals bar
  if (y + 7 > MAX_BODY_Y) {
    doc.addPage();
    y = HEADER_H + 6;
  }
  doc.setFillColor(...COLOR_SLATE_100);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.rect(MARGIN, y, CONTENT_W, 6.4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(
    pdfSafeText(
      `${t.bomTotals}: ${bom.totalPieces}   |   ${t.bomColArea}: ${bom.totalAreaM2.toFixed(3)} m²   |   Vol: ${bom.totalVolumeM3.toFixed(4)} m³`
    ),
    MARGIN + 2.5,
    y + 4.3
  );

  return y + 10;
}

function drawNestingAndCostSection(
  doc: jsPDF,
  plan: NestingPlanResult,
  estimate: CostEstimate,
  language: Language,
  t: DossierStrings,
  startY: number
): number {
  let y = startY;
  if (y + 52 > MAX_BODY_Y) {
    doc.addPage();
    y = HEADER_H + 6;
  }

  y = drawSectionHeading(doc, t.nestingTitle, y);

  // 6 KPI cards
  const kpis = [
    { label: t.kpiSheets, value: String(plan.totalSheets) },
    { label: t.kpiPanelPieces, value: `${plan.totalPlacedPieces}/${plan.totalPanelPieces}` },
    { label: t.kpiYield, value: `${plan.overallUtilizationPct.toFixed(1)}%` },
    { label: t.kpiWaste, value: `${plan.overallWastePct.toFixed(1)}%` },
    { label: t.kpiEdgeBand, value: `${plan.edgeBanding.totalGrossMeters.toFixed(2)} m` },
    { label: t.kpiBudget, value: formatMoney(estimate.grandTotal, estimate.currency) },
  ];
  const cardGap = 2.2;
  const cardW = (CONTENT_W - cardGap * (kpis.length - 1)) / kpis.length;
  const cardH = 12.5;

  kpis.forEach((kpi, idx) => {
    const x = MARGIN + idx * (cardW + cardGap);
    doc.setFillColor(...COLOR_SLATE_50);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.setLineWidth(0.2);
    doc.rect(x, y, cardW, cardH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...COLOR_SLATE_500);
    doc.text(pdfSafeText(kpi.label), x + 2, y + 4.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...(idx === kpis.length - 1 ? COLOR_BLUE_600 : COLOR_SLATE_900));
    const valClip = doc.splitTextToSize(pdfSafeText(kpi.value), cardW - 3)[0] ?? '';
    doc.text(valClip, x + 2, y + 9.8);
  });
  y += cardH + 4;

  // Board groups table
  if (plan.groups.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_SLATE_500);
    doc.text(pdfSafeText(t.nestingNoPanels), MARGIN + 2, y + 4);
    y += 9;
  } else {
    const cols = [54, 15, 49, 17, 17, 30]; // 182mm
    const headers = [
      t.nestingColMat,
      t.nestingColThk,
      t.nestingColSheet,
      t.nestingColQty,
      t.nestingColPcs,
      t.nestingColYield,
    ];
    const renderHeader = (curY: number): number => {
      doc.setFillColor(...COLOR_SLATE_900);
      doc.rect(MARGIN, curY, CONTENT_W, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(255, 255, 255);
      let cx = MARGIN;
      for (let i = 0; i < headers.length; i++) {
        doc.text(pdfSafeText(headers[i]), cx + 1.6, curY + 4.1);
        cx += cols[i];
      }
      return curY + 6;
    };

    if (y + 14 > MAX_BODY_Y) {
      doc.addPage();
      y = HEADER_H + 6;
    }
    y = renderHeader(y);

    const rowH = 6;
    plan.groups.forEach((grp, idx) => {
      if (y + rowH > MAX_BODY_Y) {
        doc.addPage();
        y = HEADER_H + 6;
        y = renderHeader(y);
      }
      const bg = idx % 2 === 0 ? ([255, 255, 255] as [number, number, number]) : COLOR_SLATE_50;
      doc.setFillColor(...bg);
      doc.setDrawColor(...COLOR_SLATE_200);
      doc.setLineWidth(0.16);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'FD');

      // Material mini swatch
      doc.setFillColor(grp.materialRgb[0], grp.materialRgb[1], grp.materialRgb[2]);
      doc.setDrawColor(51, 65, 85);
      doc.rect(MARGIN + 1.8, y + 1.4, 3.6, 3.2, 'FD');

      const cells = [
        grp.materialName,
        `${grp.thicknessMm} mm`,
        `${grp.sheetSpec.name[language]} (${grp.sheetSpec.lengthMm}×${grp.sheetSpec.widthMm})`,
        String(grp.sheetCount),
        String(grp.pieceCount),
        `${grp.utilizationPct.toFixed(1)}% / ${grp.wastePct.toFixed(1)}%`,
      ];

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.1);
      doc.setTextColor(...COLOR_SLATE_900);

      let cx = MARGIN;
      for (let i = 0; i < cells.length; i++) {
        const textOffset = i === 0 ? 7.0 : 1.6;
        const clipped = doc.splitTextToSize(pdfSafeText(cells[i]), cols[i] - textOffset - 1.2)[0] ?? '';
        doc.text(clipped, cx + textOffset, y + 4.1);
        cx += cols[i];
      }
      y += rowH;
    });
    y += 4;
  }

  // Side-by-side: Edge Banding + Hardware (left) & Cost Breakdown (right)
  const blockH = 38;
  if (y + blockH > MAX_BODY_Y) {
    doc.addPage();
    y = HEADER_H + 6;
  }

  const halfW = (CONTENT_W - 4) * 0.5;
  const rightX = MARGIN + halfW + 4;

  // Left card: Edge Banding + Hardware
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.2);
  doc.rect(MARGIN, y, halfW, blockH, 'FD');

  doc.setFillColor(...COLOR_SLATE_100);
  doc.rect(MARGIN, y, halfW, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(t.edgeAndHardwareTitle), MARGIN + 2.5, y + 4.1);

  let ly = y + 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...COLOR_SLATE_700);
  doc.text(
    pdfSafeText(
      `${t.edge045Label}: ${plan.edgeBanding.thin045NetMeters.toFixed(2)} m -> ${plan.edgeBanding.thin045GrossMeters.toFixed(2)} m (+${plan.edgeBanding.wastePct}%)`
    ),
    MARGIN + 2.5,
    ly
  );
  ly += 4.5;
  doc.text(
    pdfSafeText(
      `${t.edge20Label}: ${plan.edgeBanding.thick20NetMeters.toFixed(2)} m -> ${plan.edgeBanding.thick20GrossMeters.toFixed(2)} m (+${plan.edgeBanding.wastePct}%)`
    ),
    MARGIN + 2.5,
    ly
  );
  ly += 5.5;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(`${t.hardwareLabel}:`), MARGIN + 2.5, ly);
  ly += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLOR_SLATE_700);
  if (plan.hardware.items.length === 0) {
    doc.text(pdfSafeText(t.noHardware), MARGIN + 2.5, ly);
  } else {
    for (const hw of plan.hardware.items.slice(0, 4)) {
      const label = getHardwareLabel(hw.kind, language);
      const unit = getHardwareUnitLabel(hw.unit, language);
      doc.text(pdfSafeText(`- ${label}: ${hw.quantity} ${unit}`), MARGIN + 2.5, ly);
      ly += 3.8;
    }
  }

  // Right card: Cost Breakdown
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.rect(rightX, y, halfW, blockH, 'FD');

  doc.setFillColor(...COLOR_SLATE_100);
  doc.rect(rightX, y, halfW, 6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_SLATE_900);
  doc.text(pdfSafeText(t.costSummaryTitle), rightX + 2.5, y + 4.1);

  const costRows: Array<[string, string, boolean]> = [
    [t.costBoards, formatMoney(estimate.boardsSubtotal, estimate.currency), false],
    [t.costEdge, formatMoney(estimate.edgeBandingSubtotal, estimate.currency), false],
    [t.costHardware, formatMoney(estimate.hardwareSubtotal, estimate.currency), false],
    [
      `${t.costOverhead} (${estimate.laborAndOverheadPct}%)`,
      formatMoney(estimate.laborAndOverheadAmount, estimate.currency),
      false,
    ],
    [t.costGrandTotal, formatMoney(estimate.grandTotal, estimate.currency), true],
  ];

  let ry = y + 10.5;
  for (const [label, amount, isTotal] of costRows) {
    if (isTotal) {
      doc.setDrawColor(...COLOR_SLATE_200);
      doc.line(rightX + 2, ry - 3.5, rightX + halfW - 2, ry - 3.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...COLOR_BLUE_600);
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.3);
      doc.setTextColor(...COLOR_SLATE_700);
    }
    doc.text(pdfSafeText(label), rightX + 2.5, ry);
    doc.text(pdfSafeText(amount), rightX + halfW - 2.5, ry, { align: 'right' });
    ry += isTotal ? 5.5 : 4.8;
  }

  return y + blockH + 5;
}

/**
 * Generates a complete, multi-page A4 architectural Technical Dossier PDF
 * entirely client-side (lazy-loaded via dynamic `import()`).
 */
export async function generatePdfDossier(input: PdfDossierInput): Promise<PdfDossierResult> {
  const { model, resolvedParams, language, unitMode, titleBlock, viewportSnapshot } = input;
  const t = DOSSIER_I18N[language];
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const sections: string[] = [];

  const furnitureCode = resolveFurnitureCode(model, titleBlock);
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;
  const spanX = Math.max(0, maxX - minX);
  const spanY = Math.max(0, maxY - minY);
  const spanZ = Math.max(0, maxZ - minZ);
  const dimsText = `${formatSpan(spanX, unitMode)} × ${formatSpan(spanY, unitMode)} × ${formatSpan(spanZ, unitMode)}`;
  const activePrims = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const originLabel =
    model.originMode === 'back-center'
      ? t.originBackCenter
      : model.originMode === 'center'
        ? t.originCenter
        : t.originCorner;

  // ============================================================================
  // PAGE 1 — Cover Title Block, 3D Viewport Capture, BIM Identity, Finishes
  // ============================================================================
  sections.push('cover_3d_bim_finishes');
  let y = HEADER_H + 5;

  // Title Block / Cajetín box
  doc.setFillColor(...COLOR_SLATE_50);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.28);
  doc.rect(MARGIN, y, CONTENT_W, 20, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...COLOR_SLATE_900);
  const titleLine = doc.splitTextToSize(pdfSafeText(model.typeName), CONTENT_W - 58)[0] ?? '';
  doc.text(titleLine, MARGIN + 3.5, y + 6.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...COLOR_SLATE_700);
  const projectSub = titleBlock.projectName.trim()
    ? `${t.project}: ${titleBlock.projectName.trim()}  |  ${t.category}: ${model.category}`
    : `${t.category}: ${model.category}  |  ${t.origin}: ${originLabel}`;
  doc.text(pdfSafeText(projectSub), MARGIN + 3.5, y + 12.2);

  doc.setFontSize(7.6);
  doc.setTextColor(...COLOR_SLATE_500);
  doc.text(
    pdfSafeText(
      `${t.overallDims}: ${dimsText}   |   ${t.origin}: ${originLabel}   |   ${t.activeSolids}: ${activePrims.length}`
    ),
    MARGIN + 3.5,
    y + 17.2
  );

  // Dimensions pill on top right of title block
  doc.setFillColor(...COLOR_SLATE_900);
  doc.rect(MARGIN + CONTENT_W - 52, y + 2.5, 49, 10.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(pdfSafeText(t.overallDims.toUpperCase()), MARGIN + CONTENT_W - 27.5, y + 6.2, {
    align: 'center',
  });
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(
    pdfSafeText(`${Math.round(spanX * 1000)}×${Math.round(spanY * 1000)}×${Math.round(spanZ * 1000)} mm`),
    MARGIN + CONTENT_W - 27.5,
    y + 10.8,
    { align: 'center' }
  );

  y += 24;

  // Clean 3D Viewport Capture Frame
  y = drawSectionHeading(doc, t.view3dTitle, y, dimsText);
  const view3dH = 74;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...COLOR_SLATE_200);
  doc.setLineWidth(0.3);
  doc.rect(MARGIN, y, CONTENT_W, view3dH, 'FD');

  let used3DSnapshot = false;
  if (
    viewportSnapshot?.dataUrl &&
    viewportSnapshot.dataUrl.startsWith('data:image/') &&
    viewportSnapshot.width > 0 &&
    viewportSnapshot.height > 0
  ) {
    try {
      const innerPad = 2;
      const maxImgW = CONTENT_W - innerPad * 2;
      const maxImgH = view3dH - innerPad * 2;
      const aspect = viewportSnapshot.width / viewportSnapshot.height;
      let drawW = maxImgW;
      let drawH = drawW / aspect;
      if (drawH > maxImgH) {
        drawH = maxImgH;
        drawW = drawH * aspect;
      }
      const imgX = MARGIN + (CONTENT_W - drawW) * 0.5;
      const imgY = y + (view3dH - drawH) * 0.5;
      const format = viewportSnapshot.dataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
      doc.addImage(viewportSnapshot.dataUrl, format, imgX, imgY, drawW, drawH, undefined, 'FAST');
      used3DSnapshot = true;
    } catch {
      used3DSnapshot = false;
    }
  }

  if (!used3DSnapshot) {
    drawVectorIsometricFallback(doc, model, MARGIN, y, CONTENT_W, view3dH, t.view3dFallbackNote);
  }
  y += view3dH + 5;

  // BIM Identity Table
  y = drawSectionHeading(doc, t.bimIdentityTitle, y);
  const bimEntries: Array<{ label: string; value: string }> = [
    { label: t.typeName, value: model.typeName },
    { label: t.category, value: model.category },
    { label: t.description, value: model.identity.description || '—' },
    { label: t.typeComments, value: model.identity.typeComments || '—' },
    { label: t.manufacturer, value: model.identity.manufacturer || '—' },
    { label: t.modelCode, value: model.identity.modelCode || furnitureCode },
    { label: t.keynote, value: model.identity.keynote || '—' },
    { label: t.classification, value: model.identity.classificationCode || '—' },
    {
      label: t.unitCost,
      value:
        model.identity.unitCost !== undefined
          ? `${input.pricingConfig?.currency ?? 'USD'} ${model.identity.unitCost.toFixed(2)}`
          : '—',
    },
    { label: t.url, value: model.identity.url || '—' },
  ];
  if (model.typeVariants && model.typeVariants.length > 0) {
    bimEntries.push({
      label: t.typeVariants,
      value: `${1 + model.typeVariants.length} (${model.typeVariants.map((v) => v.typeName).join(', ')})`,
    });
  }
  if (model.connectors && model.connectors.length > 0) {
    bimEntries.push({
      label: t.mepConnectors,
      value: String(model.connectors.length),
    });
  }
  y = drawKeyValueGrid(doc, bimEntries, y);

  // Finishes & Materials Schedule with Color Swatches
  y = drawSectionHeading(doc, t.finishesTitle, y);
  y = drawFinishesTable(doc, model, language, t, y);

  // Optional Notes Box
  if (titleBlock.notes.trim()) {
    const noteLines = doc.splitTextToSize(pdfSafeText(titleBlock.notes.trim()), CONTENT_W - 6);
    const boxH = Math.max(12, noteLines.length * 4 + 8);
    if (y + boxH > MAX_BODY_Y) {
      doc.addPage();
      y = HEADER_H + 6;
    }
    doc.setFillColor(...COLOR_SLATE_50);
    doc.setDrawColor(...COLOR_SLATE_200);
    doc.rect(MARGIN, y, CONTENT_W, boxH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(...COLOR_SLATE_900);
    doc.text(pdfSafeText(t.notesTitle), MARGIN + 3, y + 4.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...COLOR_SLATE_700);
    doc.text(noteLines, MARGIN + 3, y + 9.2);
  }

  // ============================================================================
  // PAGE 2 — 2D Dimensioned Orthographic Drawings (from exportDrawingSvg.ts)
  // ============================================================================
  doc.addPage();
  sections.push('orthographic_drawings_2d');
  y = HEADER_H + 5;
  y = drawSectionHeading(doc, t.drawingsTitle, y, t.drawingsSubtitle);

  const planSvg = exportSingleViewSvg(model, 'plan', {
    language,
    unitMode,
    width: 1120,
    height: 600,
    showHeader: true,
  });
  const frontSvg = exportSingleViewSvg(model, 'front', {
    language,
    unitMode,
    width: 720,
    height: 540,
    showHeader: true,
  });
  const sideSvg = exportSingleViewSvg(model, 'side', {
    language,
    unitMode,
    width: 560,
    height: 540,
    showHeader: true,
  });

  const [planPng, frontPng, sidePng] = await Promise.all([
    rasterizeSvgToPng(planSvg, 1680, 900),
    rasterizeSvgToPng(frontSvg, 1080, 810),
    rasterizeSvgToPng(sideSvg, 840, 810),
  ]);

  let usedRasterizedSvg = false;
  const planH = 96;
  if (planPng) {
    doc.addImage(planPng, 'PNG', MARGIN, y, CONTENT_W, planH, undefined, 'FAST');
    usedRasterizedSvg = true;
  } else {
    drawVectorOrthographicFallback(
      doc,
      model,
      'plan',
      MARGIN,
      y,
      CONTENT_W,
      planH,
      `${t.planLabel} — ${formatSpan(spanX, unitMode)} × ${formatSpan(spanY, unitMode)}`,
      unitMode
    );
  }
  y += planH + 4;

  const elevH = 82;
  const frontW = CONTENT_W * 0.56;
  const sideGap = 4;
  const sideW = CONTENT_W - frontW - sideGap;

  if (frontPng) {
    doc.addImage(frontPng, 'PNG', MARGIN, y, frontW, elevH, undefined, 'FAST');
  } else {
    drawVectorOrthographicFallback(
      doc,
      model,
      'front',
      MARGIN,
      y,
      frontW,
      elevH,
      `${t.frontLabel} — ${formatSpan(spanX, unitMode)} × ${formatSpan(spanZ, unitMode)}`,
      unitMode
    );
  }

  if (sidePng) {
    doc.addImage(sidePng, 'PNG', MARGIN + frontW + sideGap, y, sideW, elevH, undefined, 'FAST');
  } else {
    drawVectorOrthographicFallback(
      doc,
      model,
      'side',
      MARGIN + frontW + sideGap,
      y,
      sideW,
      elevH,
      `${t.sideLabel} — ${formatSpan(spanY, unitMode)} × ${formatSpan(spanZ, unitMode)}`,
      unitMode
    );
  }
  y += elevH + 6;

  // Parametric dimensions & options summary on Page 2
  const specEntries: Array<{ label: string; value: string }> = [
    ...model.infoParams.slice(0, 8).map((ip) => ({
      label: ip.revitName.replace(/^Info_/, ''),
      value: formatSpan(ip.meters, unitMode),
    })),
    ...model.visibilityParams.slice(0, 6).map((vp) => ({
      label: vp.revitName,
      value: vp.defaultValue ? t.yes : t.no,
    })),
  ];

  if (specEntries.length > 0) {
    y = drawSectionHeading(doc, t.keySpecsTitle, y);
    y = drawKeyValueGrid(doc, specEntries, y);
  }

  if (model.connectors && model.connectors.length > 0 && y + 18 <= MAX_BODY_Y) {
    y = drawSectionHeading(doc, t.mepSummaryTitle, y);
    const mepEntries = model.connectors.slice(0, 6).map((c) => ({
      label: c.label ?? c.id,
      value: `${c.kind}${c.diameterMeters ? ` Ø${Math.round(c.diameterMeters * 1000)}mm` : ''}${
        c.voltage ? ` ${c.voltage}V` : ''
      } (${c.position.map((v) => v.toFixed(2)).join(', ')})`,
    }));
    drawKeyValueGrid(doc, mepEntries, y);
  }

  // ============================================================================
  // PAGE 3 — BOM Cut List Summary & Part 5 Nesting / Costs Summary
  // ============================================================================
  doc.addPage();
  sections.push('bom_summary');
  y = HEADER_H + 5;

  const bom = computeBomSummary(model);
  y = drawSectionHeading(doc, t.bomTitle, y, `${bom.rows.length} / ${bom.totalPieces}`);
  y = drawBomTable(doc, bom, t, y);

  let totalSheets = 0;
  let estimatedGrandTotal: number | null = null;

  if (titleBlock.includeNestingSummary) {
    sections.push('nesting_and_costs');
    const plan = computeNestingPlan(model, input.nestingConfig, resolvedParams);
    const estimate = estimateNestingCost(
      plan,
      input.pricingConfig ?? createDefaultPricingConfig(),
      language
    );
    totalSheets = plan.totalSheets;
    estimatedGrandTotal = estimate.grandTotal;
    y = drawNestingAndCostSection(doc, plan, estimate, language, t, y);

    // Optional first-sheet visual cutting diagram preview when sheets exist
    if (plan.groups.length > 0 && plan.groups[0].sheets.length > 0) {
      const firstGroup = plan.groups[0];
      const sheetSvg = exportNestingSvg(plan, {
        language,
        groupKey: firstGroup.groupKey,
        sheetIndex: 0,
      });
      const sheetPng = await rasterizeSvgToPng(sheetSvg, 1440, 860);
      if (sheetPng) {
        const previewH = 74;
        if (y + previewH + 12 > MAX_BODY_Y) {
          doc.addPage();
          y = HEADER_H + 6;
        }
        y = drawSectionHeading(doc, t.cuttingPreviewTitle, y, firstGroup.materialName);
        doc.addImage(sheetPng, 'PNG', MARGIN, y, CONTENT_W, previewH, undefined, 'FAST');
      }
    }
  }

  // Stamp architectural header & footer with page X of Y across all pages
  drawHeaderAndFooterOnAllPages(doc, model, titleBlock, furnitureCode, t);

  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);
  const filename =
    language === 'en'
      ? `${model.templateId}_technical_dossier.pdf`
      : `${model.templateId}_ficha_tecnica.pdf`;

  return {
    bytes,
    filename,
    pageCount: doc.getNumberOfPages(),
    sections,
    planSvg,
    frontSvg,
    sideSvg,
    bomRowCount: bom.rows.length,
    totalSheets,
    estimatedGrandTotal,
    used3DSnapshot,
    usedRasterizedSvg,
  };
}

/**
 * Generates and triggers download of the multi-page Technical Dossier PDF.
 */
export async function exportPdfDossierFile(input: PdfDossierInput): Promise<PdfDossierResult> {
  const result = await generatePdfDossier(input);
  downloadBinaryFile(result.filename, 'application/pdf', result.bytes);
  return result;
}
