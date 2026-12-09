import { EdgeBandThickness, Language } from '../types';
import {
  CostEstimate,
  NestingGroupResult,
  NestingPlanResult,
  PackedSheet,
  PlacedPiece,
} from './types';

function csvEscape(value: string | number): string {
  const raw = String(value);
  const str = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function edgeCode(t: EdgeBandThickness | null): string {
  return t ?? 'none';
}

/**
 * Exports the full 2D cutting plan (exact coordinates per sheet), unplaced warnings,
 * edge banding totals, hardware counts, and budgeted cost breakdown as a UTF-8 CSV.
 */
export function exportNestingCsv(
  plan: NestingPlanResult,
  estimate?: CostEstimate,
  language: Language = 'es'
): string {
  const lines: string[] = [];

  // Section 1: Cutting Layout Coordinates
  lines.push(
    'section,material,thickness_mm,grain_locked,sheet_index,sheet_size_mm,piece_id,piece_label,x_mm,y_mm,placed_length_mm,placed_width_mm,rotated,edge_l1,edge_l2,edge_w1,edge_w2'
  );

  for (const group of plan.groups) {
    const sheetSize = `${group.sheetSpec.lengthMm}x${group.sheetSpec.widthMm}`;
    for (const sheet of group.sheets) {
      for (const p of sheet.placements) {
        lines.push(
          [
            'CUT_PIECE',
            csvEscape(group.materialName),
            group.thicknessMm,
            group.grainLocked ? 'true' : 'false',
            sheet.sheetIndex + 1,
            sheetSize,
            csvEscape(p.pieceId),
            csvEscape(p.label),
            p.xMm,
            p.yMm,
            p.placedLengthMm,
            p.placedWidthMm,
            p.rotated ? '90deg' : '0deg',
            edgeCode(p.edgeBanding.length1),
            edgeCode(p.edgeBanding.length2),
            edgeCode(p.edgeBanding.width1),
            edgeCode(p.edgeBanding.width2),
          ].join(',')
        );
      }
    }

    for (const u of group.unplaced) {
      lines.push(
        [
          'UNPLACED',
          csvEscape(group.materialName),
          group.thicknessMm,
          group.grainLocked ? 'true' : 'false',
          0,
          sheetSize,
          csvEscape(u.pieceId),
          csvEscape(u.label),
          '',
          '',
          u.lengthMm,
          u.widthMm,
          csvEscape(u.reason),
          '',
          '',
          '',
          '',
        ].join(',')
      );
    }
  }

  // Section 2: Sheet Utilization Summary
  lines.push('');
  lines.push(
    'summary_section,material,thickness_mm,sheets,pieces,utilization_pct,waste_pct,pieces_area_m2,sheets_area_m2'
  );
  for (const group of plan.groups) {
    lines.push(
      [
        'SHEET_GROUP',
        csvEscape(group.materialName),
        group.thicknessMm,
        group.sheetCount,
        group.pieceCount,
        group.utilizationPct.toFixed(1),
        group.wastePct.toFixed(1),
        group.totalPiecesAreaM2.toFixed(3),
        group.totalSheetsAreaM2.toFixed(3),
      ].join(',')
    );
  }
  lines.push(
    [
      'TOTAL',
      csvEscape(language === 'es' ? 'Todos los tableros' : 'All boards'),
      '',
      plan.totalSheets,
      plan.totalPanelPieces,
      plan.overallUtilizationPct.toFixed(1),
      plan.overallWastePct.toFixed(1),
      plan.totalPiecesAreaM2.toFixed(3),
      plan.totalSheetsAreaM2.toFixed(3),
    ].join(',')
  );

  // Section 3: Cost Breakdown (when estimate is provided)
  if (estimate) {
    lines.push('');
    lines.push('cost_category,item,quantity,unit,unit_price,subtotal,currency');
    for (const item of estimate.lines) {
      lines.push(
        [
          csvEscape(item.category),
          csvEscape(item.label),
          item.quantity,
          csvEscape(item.unit),
          item.unitPrice.toFixed(2),
          item.subtotal.toFixed(2),
          csvEscape(estimate.currency),
        ].join(',')
      );
    }
    if (estimate.laborAndOverheadPct > 0) {
      lines.push(
        [
          'overhead',
          csvEscape(
            language === 'es'
              ? `Mano de obra / margen (${estimate.laborAndOverheadPct}%)`
              : `Labor / overhead (${estimate.laborAndOverheadPct}%)`
          ),
          1,
          'lot',
          estimate.laborAndOverheadAmount.toFixed(2),
          estimate.laborAndOverheadAmount.toFixed(2),
          csvEscape(estimate.currency),
        ].join(',')
      );
    }
    lines.push(
      [
        'GRAND_TOTAL',
        csvEscape(language === 'es' ? 'Total estimado' : 'Estimated total'),
        '',
        '',
        '',
        estimate.grandTotal.toFixed(2),
        csvEscape(estimate.currency),
      ].join(',')
    );
  }

  return `\uFEFF${lines.join('\n')}\n`;
}

/**
 * Resolves which SVG edge of a placed piece corresponds to each logical EdgeBandSpec edge.
 * When `rotated === false`: length1=bottom, length2=top, width1=left, width2=right.
 * When `rotated === true` (90°): length1=left, length2=right, width1=bottom, width2=top.
 */
export function resolvePlacedPieceEdges(p: PlacedPiece): {
  bottom: EdgeBandThickness | null;
  top: EdgeBandThickness | null;
  left: EdgeBandThickness | null;
  right: EdgeBandThickness | null;
} {
  if (!p.rotated) {
    return {
      bottom: p.edgeBanding.length1,
      top: p.edgeBanding.length2,
      left: p.edgeBanding.width1,
      right: p.edgeBanding.width2,
    };
  }
  return {
    left: p.edgeBanding.length1,
    right: p.edgeBanding.length2,
    bottom: p.edgeBanding.width1,
    top: p.edgeBanding.width2,
  };
}

function renderEdgeLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  band: EdgeBandThickness | null
): string {
  if (!band) return '';
  if (band === '2mm') {
    return `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#F59E0B" stroke-width="2.6" stroke-linecap="square" />`;
  }
  return `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#38BDF8" stroke-width="1.4" stroke-dasharray="4 2" />`;
}

function renderSheetSvgBlock(
  group: NestingGroupResult,
  sheet: PackedSheet,
  offsetX: number,
  offsetY: number,
  drawWidth: number,
  language: Language
): { svg: string; blockHeight: number } {
  const scale = drawWidth / sheet.sheetSpec.lengthMm;
  const drawHeight = sheet.sheetSpec.widthMm * scale;
  const headerH = 38;
  const footerH = 22;

  const [r, g, b] = group.materialRgb;
  const fillRgba = `rgba(${r}, ${g}, ${b}, 0.24)`;

  const trimX = offsetX + sheet.usableXMinMm * scale;
  const trimY = offsetY + headerH + sheet.usableYMinMm * scale;
  const trimW = sheet.usableLengthMm * scale;
  const trimH = sheet.usableWidthMm * scale;

  const sheetOriginY = offsetY + headerH;
  const grainLabel = group.grainLocked
    ? language === 'es'
      ? 'Veta bloqueada (→ X)'
      : 'Grain locked (→ X)'
    : language === 'es'
      ? 'Rotación 90° libre'
      : 'Free 90° rotation';

  const titleText = `${group.materialName} · ${group.thicknessMm} mm — ${
    language === 'es' ? 'Plancha' : 'Sheet'
  } ${sheet.sheetIndex + 1}/${group.sheetCount} (${sheet.sheetSpec.lengthMm}×${sheet.sheetSpec.widthMm} mm)`;
  const metaText = `${
    language === 'es' ? 'Aprovechamiento' : 'Yield'
  }: ${sheet.utilizationPct.toFixed(1)}% · ${
    language === 'es' ? 'Desperdicio' : 'Waste'
  }: ${sheet.wastePct.toFixed(1)}% · ${sheet.placements.length} ${
    language === 'es' ? 'piezas' : 'pieces'
  } · ${grainLabel}`;

  const piecesMarkup: string[] = [];

  for (const p of sheet.placements) {
    const px = offsetX + p.xMm * scale;
    // Flip Y visually so Y=0 is bottom-left of the board (intuitive carpentry coordinates)
    const py = sheetOriginY + (sheet.sheetSpec.widthMm - p.yMm - p.placedWidthMm) * scale;
    const pw = p.placedLengthMm * scale;
    const ph = p.placedWidthMm * scale;

    const edges = resolvePlacedPieceEdges(p);
    const edgeLines = [
      renderEdgeLine(px, py + ph, px + pw, py + ph, edges.bottom),
      renderEdgeLine(px, py, px + pw, py, edges.top),
      renderEdgeLine(px, py, px, py + ph, edges.left),
      renderEdgeLine(px + pw, py, px + pw, py + ph, edges.right),
    ]
      .filter(Boolean)
      .join('');

    const showLabel = pw >= 44 && ph >= 22;
    const showDims = pw >= 36 && ph >= 14;
    const dimText = `${p.placedLengthMm}×${p.placedWidthMm}${p.rotated ? ' ↻' : ''}`;
    const cx = px + pw * 0.5;
    const cy = py + ph * 0.5;

    piecesMarkup.push(
      `<g data-piece-id="${xmlEscape(p.pieceId)}">` +
        `<rect x="${px.toFixed(2)}" y="${py.toFixed(2)}" width="${pw.toFixed(2)}" height="${ph.toFixed(2)}" fill="${fillRgba}" stroke="#E5E7EB" stroke-width="0.9" />` +
        edgeLines +
        (showLabel
          ? `<text x="${cx.toFixed(2)}" y="${(cy - 3).toFixed(2)}" text-anchor="middle" fill="#F9FAFB" font-size="9" font-family="ui-monospace, Consolas, monospace">${xmlEscape(p.pieceId.slice(0, 18))}</text>`
          : '') +
        (showDims
          ? `<text x="${cx.toFixed(2)}" y="${(cy + (showLabel ? 9 : 3)).toFixed(2)}" text-anchor="middle" fill="#93C5FD" font-size="8.5" font-family="ui-monospace, Consolas, monospace">${xmlEscape(dimText)}</text>`
          : '') +
        `</g>`
    );
  }

  const grainArrow = group.grainLocked
    ? `<g opacity="0.75">` +
      `<line x1="${(offsetX + drawWidth - 95).toFixed(1)}" y1="${(offsetY + 28).toFixed(1)}" x2="${(offsetX + drawWidth - 15).toFixed(1)}" y2="${(offsetY + 28).toFixed(1)}" stroke="#60A5FA" stroke-width="1.2" />` +
      `<polygon points="${(offsetX + drawWidth - 15).toFixed(1)},${(offsetY + 28).toFixed(1)} ${(offsetX + drawWidth - 22).toFixed(1)},${(offsetY + 24.5).toFixed(1)} ${(offsetX + drawWidth - 22).toFixed(1)},${(offsetY + 31.5).toFixed(1)}" fill="#60A5FA" />` +
      `</g>`
    : '';

  const svg =
    `<g data-sheet-group="${xmlEscape(group.groupKey)}" data-sheet-index="${sheet.sheetIndex}">` +
    `<text x="${offsetX}" y="${offsetY + 14}" fill="#F3F4F6" font-size="12" font-weight="600" font-family="ui-monospace, Consolas, monospace">${xmlEscape(titleText)}</text>` +
    `<text x="${offsetX}" y="${offsetY + 30}" fill="#9CA3AF" font-size="10" font-family="ui-monospace, Consolas, monospace">${xmlEscape(metaText)}</text>` +
    grainArrow +
    // Outer commercial sheet
    `<rect x="${offsetX}" y="${sheetOriginY}" width="${drawWidth.toFixed(2)}" height="${drawHeight.toFixed(2)}" fill="#111318" stroke="#6B7280" stroke-width="1.4" />` +
    // Usable inner frame after trim
    `<rect x="${trimX.toFixed(2)}" y="${trimY.toFixed(2)}" width="${trimW.toFixed(2)}" height="${trimH.toFixed(2)}" fill="none" stroke="#3B82F6" stroke-width="0.9" stroke-dasharray="5 3" />` +
    piecesMarkup.join('') +
    `<text x="${offsetX}" y="${(sheetOriginY + drawHeight + 14).toFixed(1)}" fill="#6B7280" font-size="9" font-family="ui-monospace, Consolas, monospace">${xmlEscape(
      `0,0 mm — ${sheet.sheetSpec.lengthMm}×${sheet.sheetSpec.widthMm} mm | trim: ${sheet.usableXMinMm} mm`
    )}</text>` +
    `</g>`;

  return {
    svg,
    blockHeight: headerH + drawHeight + footerH,
  };
}

export interface ExportNestingSvgOptions {
  groupKey?: string;
  sheetIndex?: number;
  language?: Language;
}

/**
 * Generates a standalone vector SVG of the 2D cutting layout (either all sheets or a specific sheet).
 */
export function exportNestingSvg(
  plan: NestingPlanResult,
  options: ExportNestingSvgOptions = {}
): string {
  const language = options.language ?? 'es';
  const margin = 28;
  const drawWidth = 880;
  const pageWidth = drawWidth + margin * 2;

  const targetEntries: Array<{ group: NestingGroupResult; sheet: PackedSheet }> = [];
  for (const group of plan.groups) {
    if (options.groupKey && group.groupKey !== options.groupKey) continue;
    for (const sheet of group.sheets) {
      if (options.sheetIndex !== undefined && sheet.sheetIndex !== options.sheetIndex) continue;
      targetEntries.push({ group, sheet });
    }
  }

  let cursorY = 74;
  const blocks: string[] = [];

  for (const entry of targetEntries) {
    const rendered = renderSheetSvgBlock(
      entry.group,
      entry.sheet,
      margin,
      cursorY,
      drawWidth,
      language
    );
    blocks.push(rendered.svg);
    cursorY += rendered.blockHeight + 26;
  }

  const totalHeight = Math.max(220, cursorY + 24);
  const headerTitle =
    language === 'es'
      ? `PLANO DE CORTE 2D — ${plan.typeName}`
      : `2D CUTTING PLAN — ${plan.typeName}`;
  const headerSub =
    language === 'es'
      ? `Planchas: ${plan.totalSheets} · Piezas: ${plan.totalPlacedPieces}/${plan.totalPanelPieces} · Aprovechamiento: ${plan.overallUtilizationPct.toFixed(1)}% · Kerf: ${plan.config.kerfMm} mm · Refilado: ${plan.config.trimMm} mm · Algoritmo: ${plan.config.algorithm}`
      : `Sheets: ${plan.totalSheets} · Pieces: ${plan.totalPlacedPieces}/${plan.totalPanelPieces} · Yield: ${plan.overallUtilizationPct.toFixed(1)}% · Kerf: ${plan.config.kerfMm} mm · Trim: ${plan.config.trimMm} mm · Algorithm: ${plan.config.algorithm}`;

  const legendY = totalHeight - 16;
  const legendText =
    language === 'es'
      ? 'Leyenda cantos: Línea sólida naranja = 2 mm ABS · Línea punteada azul = 0.45 mm PVC · Marco azul punteado = área útil tras refilado'
      : 'Edge banding legend: Solid amber = 2 mm ABS · Dashed cyan = 0.45 mm PVC · Dashed blue frame = usable area after trim';

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageWidth} ${Math.ceil(totalHeight)}" width="${pageWidth}" height="${Math.ceil(totalHeight)}" data-algorithm="${plan.config.algorithm}" data-sheets="${targetEntries.length}">\n` +
    `<rect x="0" y="0" width="${pageWidth}" height="${Math.ceil(totalHeight)}" fill="#0E1013" />\n` +
    `<text x="${margin}" y="30" fill="#F9FAFB" font-size="15" font-weight="700" font-family="ui-monospace, Consolas, monospace">${xmlEscape(headerTitle)}</text>\n` +
    `<text x="${margin}" y="49" fill="#9CA3AF" font-size="10.5" font-family="ui-monospace, Consolas, monospace">${xmlEscape(headerSub)}</text>\n` +
    `<line x1="${margin}" y1="58" x2="${pageWidth - margin}" y2="58" stroke="#2A2F38" stroke-width="1" />\n` +
    (blocks.length > 0
      ? blocks.join('\n')
      : `<text x="${margin}" y="110" fill="#9CA3AF" font-size="12" font-family="ui-monospace, Consolas, monospace">${xmlEscape(
          language === 'es' ? 'Sin planchas generadas para el filtro actual.' : 'No sheets generated for current selection.'
        )}</text>`) +
    `\n<text x="${margin}" y="${legendY.toFixed(1)}" fill="#9CA3AF" font-size="9.5" font-family="ui-monospace, Consolas, monospace">${xmlEscape(legendText)}</text>\n` +
    `</svg>\n`
  );
}
