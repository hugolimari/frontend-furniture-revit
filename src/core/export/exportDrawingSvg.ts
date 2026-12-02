import { computePrimitiveBounds } from '../geometry/sanitizer';
import { ModelIR, SolidPrimitive } from '../types';
import {
  buildMaterialMap,
  filterActivePrimitives,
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

/**
 * Generates an architectural 2D SVG technical drawing (Plan XY + Front Elevation XZ + overall dims).
 */
export function exportDrawingSvg(model: ModelIR): string {
  const active = filterActivePrimitives(model);
  const matMap = buildMaterialMap(model);
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;

  const spanX = Math.max(0.2, maxX - minX);
  const spanY = Math.max(0.2, maxY - minY);
  const spanZ = Math.max(0.2, maxZ - minZ);

  const viewBoxW = 1200;
  const viewBoxH = 740;
  const pad = 60;
  const colW = (viewBoxW - pad * 3) * 0.5;
  const drawH = viewBoxH - pad * 2 - 90;

  const scale = Math.min(colW / spanX, drawH / Math.max(spanY, spanZ));

  const planOriginX = pad + (colW - spanX * scale) * 0.5;
  const planOriginY = pad + 40 + (drawH - spanY * scale) * 0.5;
  const mapPlanX = (x: number) => planOriginX + (x - minX) * scale;
  const mapPlanY = (y: number) => planOriginY + (maxY - y) * scale;

  const elevOriginX = pad * 2 + colW + (colW - spanX * scale) * 0.5;
  const elevOriginY = pad + 40 + (drawH - spanZ * scale) * 0.5;
  const mapElevX = (x: number) => elevOriginX + (x - minX) * scale;
  const mapElevZ = (z: number) => elevOriginY + (maxZ - z) * scale;

  const planShapes: string[] = [];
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

  const dimXMm = Math.round(spanX * 1000);
  const dimYMm = Math.round(spanY * 1000);
  const dimZMm = Math.round(spanZ * 1000);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxW} ${viewBoxH}" width="${viewBoxW}" height="${viewBoxH}">
  <rect width="100%" height="100%" fill="#F8FAFC" />
  <rect x="16" y="16" width="${viewBoxW - 32}" height="${viewBoxH - 32}" fill="none" stroke="#CBD5E1" stroke-width="1.5" />

  <text x="${pad}" y="48" font-family="monospace" font-size="16" font-weight="700" fill="#0F172A">${escapeXml(model.typeName)}</text>
  <text x="${pad}" y="68" font-family="monospace" font-size="12" fill="#475569">${escapeXml(model.category)} | Active solids: ${active.length} | ${dimXMm} x ${dimYMm} x ${dimZMm} mm</text>

  <text x="${planOriginX.toFixed(1)}" y="${pad + 26}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">PLANTA (XY) — ${dimXMm} x ${dimYMm} mm</text>
  <g id="plan-view">
    ${planShapes.join('\n    ')}
  </g>

  <text x="${elevOriginX.toFixed(1)}" y="${pad + 26}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">ELEVACIÓN FRENTE (XZ) — ${dimXMm} x ${dimZMm} mm</text>
  <g id="front-elevation">
    ${elevShapes.join('\n    ')}
  </g>

  <text x="${pad}" y="${viewBoxH - 28}" font-family="monospace" font-size="11" fill="#64748B">MuebleGen CAD 2D Sheet (Z-up, mm) — ${escapeXml(model.identity.description)}</text>
</svg>
`;
}
