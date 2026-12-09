import { computePrimitiveBounds } from '../geometry/sanitizer';
import { ModelIR, SolidPrimitive, SymbolicLine2D } from '../types';
import {
  buildMaterialMap,
  filterActivePrimitives,
  filterActiveSymbolicLines,
  sampleArcBandPoints,
  sampleLoopPoints,
  sampleStadiumPoints,
} from './shared';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pointsToSvgPath(pts: Array<[number, number]>, mapX: (x: number) => number, mapY: (y: number) => number): string {
  if (pts.length === 0) return '';
  const head = `M ${mapX(pts[0][0]).toFixed(2)} ${mapY(pts[0][1]).toFixed(2)}`;
  const segs = pts.slice(1).map(([x, y]) => `L ${mapX(x).toFixed(2)} ${mapY(y).toFixed(2)}`);
  return `${head} ${segs.join(' ')} Z`;
}

function renderPlanPrimitive(
  prim: SolidPrimitive,
  fill: string,
  mapX: (x: number) => number,
  mapY: (y: number) => number
): string {
  const stroke = '#111827';
  const strokeWidth = '1';

  if (prim.kind === 'box') {
    const x = mapX(prim.x1);
    const y = mapY(prim.y2);
    const w = Math.max(0.5, mapX(prim.x2) - mapX(prim.x1));
    const h = Math.max(0.5, mapY(prim.y1) - mapY(prim.y2));
    return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    if (axis === 'X') {
      const x1 = prim.xIni ?? prim.cx - 0.1;
      const x2 = prim.xFin ?? prim.cx + 0.1;
      const x = mapX(x1);
      const y = mapY(prim.cy + prim.radius);
      const w = Math.max(0.5, mapX(x2) - x);
      const h = Math.max(0.5, mapY(prim.cy - prim.radius) - y);
      return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
    }
    if (axis === 'Y') {
      const y1 = prim.yIni ?? prim.cy - 0.1;
      const y2 = prim.yFin ?? prim.cy + 0.1;
      const x = mapX(prim.cx - prim.radius);
      const y = mapY(y2);
      const w = Math.max(0.5, mapX(prim.cx + prim.radius) - x);
      const h = Math.max(0.5, mapY(y1) - y);
      return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
    }
    const cx = mapX(prim.cx);
    const cy = mapY(prim.cy);
    const r = Math.max(0.5, Math.abs(mapX(prim.cx + prim.radius) - cx));
    return `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (prim.kind === 'polygon') {
    const parts = [pointsToSvgPath(prim.outer, mapX, mapY)];
    if (prim.holes) {
      for (const h of prim.holes) {
        parts.push(pointsToSvgPath(sampleLoopPoints(h), mapX, mapY));
      }
    }
    return `<path d="${parts.join(' ')}" fill="${fill}" fill-opacity="0.72" fill-rule="evenodd" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  if (prim.kind === 'stadium') {
    const parts = [
      pointsToSvgPath(
        sampleStadiumPoints(prim.cx, prim.cy, prim.rMinor, prim.halfStraight, prim.orientation),
        mapX,
        mapY
      ),
    ];
    if (prim.innerHole) {
      parts.push(
        pointsToSvgPath(
          sampleStadiumPoints(
            prim.cx,
            prim.cy,
            prim.innerHole.rMinor,
            prim.innerHole.halfStraight,
            prim.orientation
          ),
          mapX,
          mapY
        )
      );
    }
    return `<path d="${parts.join(' ')}" fill="${fill}" fill-opacity="0.72" fill-rule="evenodd" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
  }

  const arcPts = sampleArcBandPoints(
    prim.cx,
    prim.cy,
    prim.rInt,
    prim.rExt,
    prim.angIni,
    prim.angFin
  );
  return `<path d="${pointsToSvgPath(arcPts, mapX, mapY)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
}

function expandBoundsForSymbolicLine(
  bounds: [number, number, number, number],
  sym: SymbolicLine2D
): void {
  const includePt = (x: number, y: number) => {
    if (x < bounds[0]) bounds[0] = x;
    if (x > bounds[1]) bounds[1] = x;
    if (y < bounds[2]) bounds[2] = y;
    if (y > bounds[3]) bounds[3] = y;
  };

  if (sym.kind === 'line') {
    includePt(sym.x1, sym.y1);
    includePt(sym.x2, sym.y2);
    return;
  }

  const angles = [sym.angIni, sym.angFin];
  const baseTurn = Math.floor(sym.angIni / (2 * Math.PI)) * 2 * Math.PI;
  for (let turn = -1; turn <= 2; turn++) {
    for (const card of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const a = baseTurn + turn * 2 * Math.PI + card;
      if (a >= sym.angIni && a <= sym.angFin) {
        angles.push(a);
      }
    }
  }
  for (const a of angles) {
    includePt(sym.cx + sym.radius * Math.cos(a), sym.cy + sym.radius * Math.sin(a));
  }
}

function renderSymbolicPlanLine(
  sym: SymbolicLine2D,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale: number
): string {
  const isSwing = sym.subcategory === 'Abatimiento_2D';
  const stroke = isSwing ? '#0284C7' : '#2563EB';
  const strokeWidth = isSwing ? '0.95' : '1.25';
  const subAttr = sym.subcategory ? ` data-subcategory="${escapeXml(sym.subcategory)}"` : '';
  const common = `stroke="${stroke}" stroke-width="${strokeWidth}" stroke-dasharray="6 4"${subAttr}`;
  if (sym.kind === 'line') {
    return `<line x1="${mapX(sym.x1).toFixed(2)}" y1="${mapY(sym.y1).toFixed(2)}" x2="${mapX(sym.x2).toFixed(2)}" y2="${mapY(sym.y2).toFixed(2)}" ${common} />`;
  }
  const sx = mapX(sym.cx + sym.radius * Math.cos(sym.angIni));
  const sy = mapY(sym.cy + sym.radius * Math.sin(sym.angIni));
  const ex = mapX(sym.cx + sym.radius * Math.cos(sym.angFin));
  const ey = mapY(sym.cy + sym.radius * Math.sin(sym.angFin));
  const rPx = Math.max(0.5, sym.radius * scale);
  const largeArc = sym.angFin - sym.angIni > Math.PI ? 1 : 0;
  return `<path d="M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${rPx.toFixed(2)} ${rPx.toFixed(2)} 0 ${largeArc} 0 ${ex.toFixed(2)} ${ey.toFixed(2)}" fill="none" ${common} />`;
}

/**
 * Generates an architectural 2D SVG technical drawing (Plan XY + Front Elevation XZ + overall dims).
 */
export function exportDrawingSvg(model: ModelIR): string {
  const active = filterActivePrimitives(model);
  const activeSymbolic = filterActiveSymbolicLines(model);
  const matMap = buildMaterialMap(model);
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;

  const planBounds: [number, number, number, number] = [
    Math.min(minX, 0),
    Math.max(maxX, 0),
    Math.min(minY, 0),
    Math.max(maxY, 0),
  ];
  for (const sym of activeSymbolic) {
    expandBoundsForSymbolicLine(planBounds, sym);
  }
  const [planMinX, planMaxX, planMinY, planMaxY] = planBounds;

  const spanX = Math.max(0.2, maxX - minX);
  const spanY = Math.max(0.2, maxY - minY);
  const spanZ = Math.max(0.2, maxZ - minZ);
  const planSpanX = Math.max(0.2, planMaxX - planMinX);
  const planSpanY = Math.max(0.2, planMaxY - planMinY);

  const viewBoxW = 1200;
  const viewBoxH = 740;
  const pad = 60;
  const colW = (viewBoxW - pad * 3) * 0.5;
  const drawH = viewBoxH - pad * 2 - 90;

  const scale = Math.min(colW / Math.max(spanX, planSpanX), drawH / Math.max(planSpanY, spanZ));

  const planOriginX = pad + (colW - planSpanX * scale) * 0.5;
  const planOriginY = pad + 40 + (drawH - planSpanY * scale) * 0.5;
  const mapPlanX = (x: number) => planOriginX + (x - planMinX) * scale;
  const mapPlanY = (y: number) => planOriginY + (planMaxY - y) * scale;

  const elevOriginX = pad * 2 + colW + (colW - spanX * scale) * 0.5;
  const elevOriginY = pad + 40 + (drawH - spanZ * scale) * 0.5;
  const mapElevX = (x: number) => elevOriginX + (x - minX) * scale;
  const mapElevZ = (z: number) => elevOriginY + (maxZ - z) * scale;

  const planShapes: string[] = [];
  const symbolicShapes: string[] = [];
  const elevShapes: string[] = [];

  // Sort back-to-front for elevation clarity
  const sortedElev = [...active].sort(
    (a, b) => computePrimitiveBounds(b)[3] - computePrimitiveBounds(a)[3]
  );

  for (const prim of active) {
    const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
    const fill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    planShapes.push(renderPlanPrimitive(prim, fill, mapPlanX, mapPlanY));
  }

  for (const sym of activeSymbolic) {
    symbolicShapes.push(renderSymbolicPlanLine(sym, mapPlanX, mapPlanY, scale));
  }

  for (const prim of sortedElev) {
    const [x1, x2, , , z1, z2] = computePrimitiveBounds(prim);
    const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
    const fill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    const rx = mapElevX(x1);
    const ry = mapElevZ(z2);
    const rw = Math.max(0.5, mapElevX(x2) - mapElevX(x1));
    const rh = Math.max(0.5, mapElevZ(z1) - mapElevZ(z2));
    elevShapes.push(
      `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="#111827" stroke-width="1" />`
    );
  }

  const originMode = model.originMode ?? 'corner';
  const originPlanX = mapPlanX(0);
  const originPlanY = mapPlanY(0);
  const originElevX = mapElevX(0);
  const originElevZ = mapElevZ(0);
  const originPlanMarker = `<g id="origin-marker-plan" data-origin-mode="${escapeXml(originMode)}" data-origin-x="${originPlanX.toFixed(2)}" data-origin-y="${originPlanY.toFixed(2)}">
    <circle cx="${originPlanX.toFixed(2)}" cy="${originPlanY.toFixed(2)}" r="5.5" fill="none" stroke="#DC2626" stroke-width="1.5" />
    <line x1="${(originPlanX - 9).toFixed(2)}" y1="${originPlanY.toFixed(2)}" x2="${(originPlanX + 9).toFixed(2)}" y2="${originPlanY.toFixed(2)}" stroke="#DC2626" stroke-width="1.5" />
    <line x1="${originPlanX.toFixed(2)}" y1="${(originPlanY - 9).toFixed(2)}" x2="${originPlanX.toFixed(2)}" y2="${(originPlanY + 9).toFixed(2)}" stroke="#DC2626" stroke-width="1.5" />
  </g>`;
  const originElevMarker = `<g id="origin-marker-elev" data-origin-mode="${escapeXml(originMode)}" data-origin-x="${originElevX.toFixed(2)}" data-origin-z="${originElevZ.toFixed(2)}">
    <circle cx="${originElevX.toFixed(2)}" cy="${originElevZ.toFixed(2)}" r="5" fill="none" stroke="#DC2626" stroke-width="1.4" />
    <line x1="${(originElevX - 8).toFixed(2)}" y1="${originElevZ.toFixed(2)}" x2="${(originElevX + 8).toFixed(2)}" y2="${originElevZ.toFixed(2)}" stroke="#DC2626" stroke-width="1.4" />
    <line x1="${originElevX.toFixed(2)}" y1="${(originElevZ - 8).toFixed(2)}" x2="${originElevX.toFixed(2)}" y2="${(originElevZ + 8).toFixed(2)}" stroke="#DC2626" stroke-width="1.4" />
  </g>`;

  const dimXMm = Math.round(spanX * 1000);
  const dimYMm = Math.round(spanY * 1000);
  const dimZMm = Math.round(spanZ * 1000);
  const symbolicGroup =
    symbolicShapes.length > 0
      ? `\n  <g id="plan-symbolic">\n    ${symbolicShapes.join('\n    ')}\n  </g>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxW} ${viewBoxH}" width="${viewBoxW}" height="${viewBoxH}">
  <rect width="100%" height="100%" fill="#F8FAFC" />
  <rect x="16" y="16" width="${viewBoxW - 32}" height="${viewBoxH - 32}" fill="none" stroke="#CBD5E1" stroke-width="1.5" />

  <text x="${pad}" y="48" font-family="monospace" font-size="16" font-weight="700" fill="#0F172A">${escapeXml(model.typeName)}</text>
  <text x="${pad}" y="68" font-family="monospace" font-size="12" fill="#475569">${escapeXml(model.category)} | Active solids: ${active.length} | ${dimXMm} x ${dimYMm} x ${dimZMm} mm | Origin: ${escapeXml(originMode)}</text>

  <text x="${planOriginX.toFixed(1)}" y="${pad + 26}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">PLANTA (XY) — ${dimXMm} x ${dimYMm} mm</text>
  <g id="plan-view">
    ${planShapes.join('\n    ')}
  </g>${symbolicGroup}
  ${originPlanMarker}

  <text x="${elevOriginX.toFixed(1)}" y="${pad + 26}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">ELEVACIÓN FRENTE (XZ) — ${dimXMm} x ${dimZMm} mm</text>
  <g id="front-elevation">
    ${elevShapes.join('\n    ')}
  </g>
  ${originElevMarker}

  <text x="${pad}" y="${viewBoxH - 28}" font-family="monospace" font-size="11" fill="#64748B">MuebleGen CAD 2D Sheet (Z-up, mm) — ${escapeXml(model.identity.description)}</text>
</svg>
`;
}
