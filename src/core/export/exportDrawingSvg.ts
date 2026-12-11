import { computePrimitiveBounds } from '../geometry/sanitizer';
import {
  computeConvexHull2D,
  estimateSweepStrokeRadius,
  samplePrimitiveSilhouetteVertices3D,
  sampleSweepCenterline3D,
  transformPointsForPrimitive,
} from '../geometry/tessellation';
import { hasNonZeroRotation } from '../geometry/transforms';
import { Language, ModelIR, RevolvePrimitive, SolidPrimitive, SweepPrimitive, SymbolicLine2D, Vec2, Vec3, UnitMode } from '../types';
import {
  buildMaterialMap,
  filterActivePrimitives,
  filterActiveSymbolicLines,
  sampleArcBandPoints,
  sampleLoopPoints,
  sampleStadiumPoints,
} from './shared';

export type DrawingViewKind = 'plan' | 'front' | 'side';

export interface ExportDrawingSvgOptions {
  language?: Language;
  unitMode?: UnitMode;
  includeSideElevation?: boolean;
  showDimensions?: boolean;
}

export interface ExportSingleViewSvgOptions {
  language?: Language;
  unitMode?: UnitMode;
  width?: number;
  height?: number;
  showHeader?: boolean;
}

function formatDimLabel(meters: number, unitMode: UnitMode): string {
  if (unitMode === 'm') {
    return `${meters.toFixed(2)} m`;
  }
  return `${Math.round(meters * 1000)} mm`;
}

function renderHorizontalDimLine(
  x1: number,
  x2: number,
  yRef: number,
  yDim: number,
  label: string
): string {
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const mid = (left + right) * 0.5;
  const tick = 4.5;
  const dir = yDim >= yRef ? 1 : -1;
  const extStart = yRef + dir * 4;
  const extEnd = yDim + dir * 5;
  const textY = yDim + (dir > 0 ? 13 : -6);
  return [
    `<line x1="${left.toFixed(2)}" y1="${extStart.toFixed(2)}" x2="${left.toFixed(2)}" y2="${extEnd.toFixed(2)}" stroke="#64748B" stroke-width="0.85" />`,
    `<line x1="${right.toFixed(2)}" y1="${extStart.toFixed(2)}" x2="${right.toFixed(2)}" y2="${extEnd.toFixed(2)}" stroke="#64748B" stroke-width="0.85" />`,
    `<line x1="${left.toFixed(2)}" y1="${yDim.toFixed(2)}" x2="${right.toFixed(2)}" y2="${yDim.toFixed(2)}" stroke="#2563EB" stroke-width="1.1" />`,
    `<line x1="${(left - tick * 0.65).toFixed(2)}" y1="${(yDim + tick * 0.65).toFixed(2)}" x2="${(left + tick * 0.65).toFixed(2)}" y2="${(yDim - tick * 0.65).toFixed(2)}" stroke="#2563EB" stroke-width="1.25" />`,
    `<line x1="${(right - tick * 0.65).toFixed(2)}" y1="${(yDim + tick * 0.65).toFixed(2)}" x2="${(right + tick * 0.65).toFixed(2)}" y2="${(yDim - tick * 0.65).toFixed(2)}" stroke="#2563EB" stroke-width="1.25" />`,
    `<text x="${mid.toFixed(2)}" y="${textY.toFixed(2)}" text-anchor="middle" font-family="monospace" font-size="10.5" font-weight="700" fill="#1D4ED8">${escapeXml(label)}</text>`,
  ].join('\n    ');
}

function renderVerticalDimLine(
  y1: number,
  y2: number,
  xRef: number,
  xDim: number,
  label: string
): string {
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);
  const mid = (top + bottom) * 0.5;
  const tick = 4.5;
  const dir = xDim >= xRef ? 1 : -1;
  const extStart = xRef + dir * 4;
  const extEnd = xDim + dir * 5;
  const textX = xDim + dir * 12;
  return [
    `<line x1="${extStart.toFixed(2)}" y1="${top.toFixed(2)}" x2="${extEnd.toFixed(2)}" y2="${top.toFixed(2)}" stroke="#64748B" stroke-width="0.85" />`,
    `<line x1="${extStart.toFixed(2)}" y1="${bottom.toFixed(2)}" x2="${extEnd.toFixed(2)}" y2="${bottom.toFixed(2)}" stroke="#64748B" stroke-width="0.85" />`,
    `<line x1="${xDim.toFixed(2)}" y1="${top.toFixed(2)}" x2="${xDim.toFixed(2)}" y2="${bottom.toFixed(2)}" stroke="#2563EB" stroke-width="1.1" />`,
    `<line x1="${(xDim - tick * 0.65).toFixed(2)}" y1="${(top + tick * 0.65).toFixed(2)}" x2="${(xDim + tick * 0.65).toFixed(2)}" y2="${(top - tick * 0.65).toFixed(2)}" stroke="#2563EB" stroke-width="1.25" />`,
    `<line x1="${(xDim - tick * 0.65).toFixed(2)}" y1="${(bottom + tick * 0.65).toFixed(2)}" x2="${(xDim + tick * 0.65).toFixed(2)}" y2="${(bottom - tick * 0.65).toFixed(2)}" stroke="#2563EB" stroke-width="1.25" />`,
    `<text x="${textX.toFixed(2)}" y="${mid.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${textX.toFixed(2)} ${mid.toFixed(2)})" font-family="monospace" font-size="10.5" font-weight="700" fill="#1D4ED8">${escapeXml(label)}</text>`,
  ].join('\n    ');
}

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

function projectVec3ToView(v: Vec3, view: DrawingViewKind): Vec2 {
  if (view === 'plan') return [v[0], v[1]];
  if (view === 'front') return [v[0], v[2]];
  return [v[1], v[2]];
}

function renderOpenSvgPolyline(
  pts: ReadonlyArray<Vec2>,
  mapH: (h: number) => number,
  mapV: (v: number) => number
): string {
  if (pts.length === 0) return '';
  const head = `M ${mapH(pts[0][0]).toFixed(2)} ${mapV(pts[0][1]).toFixed(2)}`;
  const segs = pts.slice(1).map(([h, v]) => `L ${mapH(h).toFixed(2)} ${mapV(v).toFixed(2)}`);
  return `${head} ${segs.join(' ')}`;
}

function renderSweepViewSvg(
  prim: SweepPrimitive,
  view: DrawingViewKind,
  fill: string,
  mapH: (h: number) => number,
  mapV: (v: number) => number,
  scale: number
): string {
  const samples = sampleSweepCenterline3D(prim, 18);
  if (samples.length < 2) return '';
  const pts3D = transformPointsForPrimitive(
    samples.map((s) => s.pos),
    prim
  );
  const pts2D = pts3D.map((p) => projectVec3ToView(p, view));
  const d = renderOpenSvgPolyline(pts2D, mapH, mapV);
  const r = estimateSweepStrokeRadius(prim);
  const innerW = Math.max(1.5, Math.min(24, r * 2 * scale));
  const outerW = innerW + 2;
  return `<g><path d="${d}" fill="none" stroke="#111827" stroke-width="${outerW.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" /><path d="${d}" fill="none" stroke="${fill}" stroke-opacity="0.88" stroke-width="${innerW.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" /></g>`;
}

function renderHullViewSvg(
  prim: SolidPrimitive,
  view: DrawingViewKind,
  fill: string,
  mapH: (h: number) => number,
  mapV: (v: number) => number
): string {
  const verts3D = samplePrimitiveSilhouetteVertices3D(prim, 20);
  const projected = verts3D.map((v) => projectVec3ToView(v, view));
  const hull = computeConvexHull2D(projected);
  if (hull.length >= 3) {
    return `<path d="${pointsToSvgPath(hull, mapH, mapV)}" fill="${fill}" fill-opacity="0.72" stroke="#111827" stroke-width="1" />`;
  }
  const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
  const a1 = view === 'side' ? y1 : x1;
  const a2 = view === 'side' ? y2 : x2;
  const b1 = view === 'plan' ? y1 : z1;
  const b2 = view === 'plan' ? y2 : z2;
  const rx = mapH(a1);
  const ry = mapV(b2);
  const rw = Math.max(0.5, mapH(a2) - rx);
  const rh = Math.max(0.5, mapV(b1) - ry);
  return `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="#111827" stroke-width="1" />`;
}

function renderRevolveElevationSvg(
  prim: RevolvePrimitive,
  view: 'front' | 'side',
  fill: string,
  mapH: (h: number) => number,
  mapV: (v: number) => number
): string {
  const dir = prim.axisDirection ?? [0, 0, 1];
  const isVertical = Math.abs(dir[0]) < 1e-4 && Math.abs(dir[1]) < 1e-4 && Math.abs(dir[2]) > 0.99;
  const isFull = prim.angle >= 2 * Math.PI - 0.1;
  if (!hasNonZeroRotation(prim.rotation) && isVertical && isFull && prim.profile.length >= 3) {
    const ch = view === 'front' ? prim.axisOrigin[0] : prim.axisOrigin[1];
    const oz = prim.axisOrigin[2];
    const rightPts: Vec2[] = prim.profile.map(([r, h]) => [ch + r, oz + h]);
    const leftPts: Vec2[] = [...prim.profile].reverse().map(([r, h]) => [ch - r, oz + h]);
    const combined = [...rightPts, ...leftPts];
    return `<path d="${pointsToSvgPath(combined, mapH, mapV)}" fill="${fill}" fill-opacity="0.72" stroke="#111827" stroke-width="1" />`;
  }
  return renderHullViewSvg(prim, view, fill, mapH, mapV);
}

function renderPlanPrimitive(
  prim: SolidPrimitive,
  fill: string,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  scale = 100
): string {
  const stroke = '#111827';
  const strokeWidth = '1';

  if (prim.kind === 'sweep') {
    return renderSweepViewSvg(prim, 'plan', fill, mapX, mapY, scale);
  }

  if (hasNonZeroRotation(prim.rotation)) {
    return renderHullViewSvg(prim, 'plan', fill, mapX, mapY);
  }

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

  if (prim.kind === 'arc_band') {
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

  if (prim.kind === 'revolve') {
    const dir = prim.axisDirection ?? [0, 0, 1];
    const isVertical = Math.abs(dir[0]) < 1e-4 && Math.abs(dir[1]) < 1e-4 && Math.abs(dir[2]) > 0.99;
    if (isVertical && prim.angle >= 2 * Math.PI - 0.1) {
      let rMax = 0;
      for (const [r] of prim.profile) {
        if (r > rMax) rMax = r;
      }
      const cx = mapX(prim.axisOrigin[0]);
      const cy = mapY(prim.axisOrigin[1]);
      const rPx = Math.max(0.5, Math.abs(mapX(prim.axisOrigin[0] + rMax) - cx));
      return `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${rPx.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" />`;
    }
    return renderHullViewSvg(prim, 'plan', fill, mapX, mapY);
  }

  // blend: draw outer hull + top profile outline so taper & topOffset read cleanly in plan
  const ox = prim.topOffset?.[0] ?? 0;
  const oy = prim.topOffset?.[1] ?? 0;
  const botPts = sampleLoopPoints(prim.bottomProfile);
  const topPts = sampleLoopPoints(prim.topProfile).map(([x, y]) => [x + ox, y + oy] as Vec2);
  const hull = computeConvexHull2D([...botPts, ...topPts]);
  const hullPath = hull.length >= 3 ? pointsToSvgPath(hull, mapX, mapY) : '';
  const topPath = pointsToSvgPath(topPts, mapX, mapY);
  return `<g>${
    hullPath
      ? `<path d="${hullPath}" fill="${fill}" fill-opacity="0.55" stroke="${stroke}" stroke-width="${strokeWidth}" />`
      : ''
  }<path d="${topPath}" fill="${fill}" fill-opacity="0.72" stroke="${stroke}" stroke-width="${strokeWidth}" /></g>`;
}

function renderElevationPrimitive(
  prim: SolidPrimitive,
  view: 'front' | 'side',
  fill: string,
  mapH: (h: number) => number,
  mapZ: (z: number) => number,
  scale: number
): string {
  if (prim.kind === 'sweep') {
    return renderSweepViewSvg(prim, view, fill, mapH, mapZ, scale);
  }
  if (prim.kind === 'revolve') {
    return renderRevolveElevationSvg(prim, view, fill, mapH, mapZ);
  }
  if (prim.kind === 'blend' || hasNonZeroRotation(prim.rotation)) {
    return renderHullViewSvg(prim, view, fill, mapH, mapZ);
  }

  const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
  const a1 = view === 'front' ? x1 : y1;
  const a2 = view === 'front' ? x2 : y2;
  const rx = mapH(a1);
  const ry = mapZ(z2);
  const rw = Math.max(0.5, mapH(a2) - mapH(a1));
  const rh = Math.max(0.5, mapZ(z1) - mapZ(z2));
  return `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="${fill}" fill-opacity="0.72" stroke="#111827" stroke-width="1" />`;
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
 * Generates an architectural 2D SVG technical drawing (Plan XY + Front Elevation XZ +
 * Side Elevation YZ + CAD dimension lines).
 */
export function exportDrawingSvg(model: ModelIR, options?: ExportDrawingSvgOptions): string {
  const language: Language = options?.language ?? 'es';
  const unitMode: UnitMode = options?.unitMode ?? 'mm';
  const includeSideElevation = options?.includeSideElevation ?? true;
  const showDimensions = options?.showDimensions ?? true;

  const active = filterActivePrimitives(model).filter((p) => !p.isVoid);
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

  const viewBoxW = includeSideElevation ? 1480 : 1200;
  const viewBoxH = 740;
  const pad = 64;
  const dimMargin = showDimensions ? 42 : 12;
  const drawTop = pad + 54;
  const drawH = viewBoxH - drawTop - pad - dimMargin;

  // Layout columns: Plan (XY), Front Elevation (XZ), optional Side Elevation (YZ)
  const totalDrawableW = viewBoxW - pad * (includeSideElevation ? 4 : 3) - dimMargin * (includeSideElevation ? 3 : 2);
  const planColW = includeSideElevation ? totalDrawableW * 0.37 : totalDrawableW * 0.5;
  const frontColW = includeSideElevation ? totalDrawableW * 0.37 : totalDrawableW * 0.5;
  const sideColW = includeSideElevation ? totalDrawableW * 0.26 : 0;

  const scaleCandidates = [
    planColW / planSpanX,
    drawH / planSpanY,
    frontColW / spanX,
    drawH / spanZ,
  ];
  if (includeSideElevation) {
    scaleCandidates.push(sideColW / spanY);
  }
  const scale = Math.max(1, Math.min(...scaleCandidates));

  const planColStart = pad;
  const planOriginX = planColStart + (planColW - planSpanX * scale) * 0.5;
  const planOriginY = drawTop + (drawH - planSpanY * scale) * 0.5;
  const mapPlanX = (x: number) => planOriginX + (x - planMinX) * scale;
  const mapPlanY = (y: number) => planOriginY + (planMaxY - y) * scale;

  const frontColStart = planColStart + planColW + dimMargin + pad;
  const elevOriginX = frontColStart + (frontColW - spanX * scale) * 0.5;
  const elevOriginY = drawTop + (drawH - spanZ * scale) * 0.5;
  const mapElevX = (x: number) => elevOriginX + (x - minX) * scale;
  const mapElevZ = (z: number) => elevOriginY + (maxZ - z) * scale;

  const sideColStart = frontColStart + frontColW + dimMargin + pad;
  const sideOriginX = sideColStart + (sideColW - spanY * scale) * 0.5;
  const sideOriginY = drawTop + (drawH - spanZ * scale) * 0.5;
  const mapSideY = (y: number) => sideOriginX + (y - minY) * scale;
  const mapSideZ = (z: number) => sideOriginY + (maxZ - z) * scale;

  const planShapes: string[] = [];
  const symbolicShapes: string[] = [];
  const elevShapes: string[] = [];
  const sideShapes: string[] = [];

  // Sort back-to-front for elevation clarity
  const sortedFront = [...active].sort(
    (a, b) => computePrimitiveBounds(b)[3] - computePrimitiveBounds(a)[3]
  );
  const sortedSide = [...active].sort(
    (a, b) => computePrimitiveBounds(b)[1] - computePrimitiveBounds(a)[1]
  );

  for (const prim of active) {
    const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
    const fill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    planShapes.push(renderPlanPrimitive(prim, fill, mapPlanX, mapPlanY, scale));
  }

  for (const sym of activeSymbolic) {
    symbolicShapes.push(renderSymbolicPlanLine(sym, mapPlanX, mapPlanY, scale));
  }

  for (const prim of sortedFront) {
    const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
    const fill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
    elevShapes.push(renderElevationPrimitive(prim, 'front', fill, mapElevX, mapElevZ, scale));
  }

  if (includeSideElevation) {
    for (const prim of sortedSide) {
      const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
      const fill = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      sideShapes.push(renderElevationPrimitive(prim, 'side', fill, mapSideY, mapSideZ, scale));
    }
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
  const dimLabelX = formatDimLabel(spanX, unitMode);
  const dimLabelY = formatDimLabel(spanY, unitMode);
  const dimLabelZ = formatDimLabel(spanZ, unitMode);

  const planDims = showDimensions
    ? `\n  <g id="dimensions-plan">\n    ${renderHorizontalDimLine(
        mapPlanX(minX),
        mapPlanX(maxX),
        mapPlanY(planMinY),
        mapPlanY(planMinY) + 22,
        dimLabelX
      )}\n    ${renderVerticalDimLine(
        mapPlanY(maxY),
        mapPlanY(minY),
        mapPlanX(planMaxX),
        mapPlanX(planMaxX) + 22,
        dimLabelY
      )}\n  </g>`
    : '';

  const frontDims = showDimensions
    ? `\n  <g id="dimensions-front">\n    ${renderHorizontalDimLine(
        mapElevX(minX),
        mapElevX(maxX),
        mapElevZ(minZ),
        mapElevZ(minZ) + 22,
        dimLabelX
      )}\n    ${renderVerticalDimLine(
        mapElevZ(maxZ),
        mapElevZ(minZ),
        mapElevX(maxX),
        mapElevX(maxX) + 22,
        dimLabelZ
      )}\n  </g>`
    : '';

  const sideDims =
    includeSideElevation && showDimensions
      ? `\n  <g id="dimensions-side">\n    ${renderHorizontalDimLine(
          mapSideY(minY),
          mapSideY(maxY),
          mapSideZ(minZ),
          mapSideZ(minZ) + 22,
          dimLabelY
        )}\n    ${renderVerticalDimLine(
          mapSideZ(maxZ),
          mapSideZ(minZ),
          mapSideY(maxY),
          mapSideY(maxY) + 22,
          dimLabelZ
        )}\n  </g>`
      : '';

  const planTitle =
    language === 'en'
      ? `PLAN (XY) — ${dimLabelX} × ${dimLabelY}`
      : `PLANTA (XY) — ${dimXMm} x ${dimYMm} mm`;
  const frontTitle =
    language === 'en'
      ? `FRONT ELEVATION (XZ) — ${dimLabelX} × ${dimLabelZ}`
      : `ELEVACIÓN FRENTE (XZ) — ${dimXMm} x ${dimZMm} mm`;
  const sideTitle =
    language === 'en'
      ? `SIDE ELEVATION (YZ) — ${dimLabelY} × ${dimLabelZ}`
      : `ELEVACIÓN LATERAL (YZ) — ${dimYMm} x ${dimZMm} mm`;

  const symbolicGroup =
    symbolicShapes.length > 0
      ? `\n  <g id="plan-symbolic">\n    ${symbolicShapes.join('\n    ')}\n  </g>`
      : '';

  const sideSection = includeSideElevation
    ? `\n  <text x="${sideColStart.toFixed(1)}" y="${drawTop - 16}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">${escapeXml(sideTitle)}</text>
  <g id="side-elevation">
    ${sideShapes.join('\n    ')}
  </g>${sideDims}`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxW} ${viewBoxH}" width="${viewBoxW}" height="${viewBoxH}">
  <rect width="100%" height="100%" fill="#F8FAFC" />
  <rect x="16" y="16" width="${viewBoxW - 32}" height="${viewBoxH - 32}" fill="none" stroke="#CBD5E1" stroke-width="1.5" />

  <text x="${pad}" y="48" font-family="monospace" font-size="16" font-weight="700" fill="#0F172A">${escapeXml(model.typeName)}</text>
  <text x="${pad}" y="68" font-family="monospace" font-size="12" fill="#475569">${escapeXml(model.category)} | Active solids: ${active.length} | ${dimXMm} x ${dimYMm} x ${dimZMm} mm | Origin: ${escapeXml(originMode)}</text>

  <text x="${planColStart.toFixed(1)}" y="${drawTop - 16}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">${escapeXml(planTitle)}</text>
  <g id="plan-view">
    ${planShapes.join('\n    ')}
  </g>${symbolicGroup}
  ${originPlanMarker}${planDims}

  <text x="${frontColStart.toFixed(1)}" y="${drawTop - 16}" font-family="monospace" font-size="12" font-weight="700" fill="#1E293B">${escapeXml(frontTitle)}</text>
  <g id="front-elevation">
    ${elevShapes.join('\n    ')}
  </g>
  ${originElevMarker}${frontDims}${sideSection}

  <text x="${pad}" y="${viewBoxH - 28}" font-family="monospace" font-size="11" fill="#64748B">MuebleGen CAD 2D Sheet (Z-up, ${unitMode}) — ${escapeXml(model.identity.description)}</text>
</svg>
`;
}

/**
 * Generates a standalone dimensioned 2D orthographic SVG for a single view
 * ('plan' | 'front' | 'side'), intended for crisp embedding in technical dossiers.
 */
export function exportSingleViewSvg(
  model: ModelIR,
  view: DrawingViewKind,
  options?: ExportSingleViewSvgOptions
): string {
  const language: Language = options?.language ?? 'es';
  const unitMode: UnitMode = options?.unitMode ?? 'mm';
  const viewBoxW = Math.max(320, Math.round(options?.width ?? 760));
  const viewBoxH = Math.max(240, Math.round(options?.height ?? 520));
  const showHeader = options?.showHeader ?? true;

  const active = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const activeSymbolic = filterActiveSymbolicLines(model);
  const matMap = buildMaterialMap(model);
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;

  const spanX = Math.max(0.2, maxX - minX);
  const spanY = Math.max(0.2, maxY - minY);
  const spanZ = Math.max(0.2, maxZ - minZ);
  const originMode = model.originMode ?? 'corner';

  const padLeft = 36;
  const padRight = 62;
  const padTop = showHeader ? 46 : 24;
  const padBottom = 52;
  const availW = Math.max(80, viewBoxW - padLeft - padRight);
  const availH = Math.max(80, viewBoxH - padTop - padBottom);

  const labelX = formatDimLabel(spanX, unitMode);
  const labelY = formatDimLabel(spanY, unitMode);
  const labelZ = formatDimLabel(spanZ, unitMode);

  let title = '';
  let shapes = '';
  let dims = '';
  let marker = '';

  if (view === 'plan') {
    const planBounds: [number, number, number, number] = [
      Math.min(minX, 0),
      Math.max(maxX, 0),
      Math.min(minY, 0),
      Math.max(maxY, 0),
    ];
    for (const sym of activeSymbolic) {
      expandBoundsForSymbolicLine(planBounds, sym);
    }
    const [pMinX, pMaxX, pMinY, pMaxY] = planBounds;
    const pSpanX = Math.max(0.2, pMaxX - pMinX);
    const pSpanY = Math.max(0.2, pMaxY - pMinY);
    const scale = Math.max(1, Math.min(availW / pSpanX, availH / pSpanY));
    const ox = padLeft + (availW - pSpanX * scale) * 0.5;
    const oy = padTop + (availH - pSpanY * scale) * 0.5;
    const mapX = (x: number) => ox + (x - pMinX) * scale;
    const mapY = (y: number) => oy + (pMaxY - y) * scale;

    const planList = active.map((prim) => {
      const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
      return renderPlanPrimitive(prim, `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`, mapX, mapY, scale);
    });
    const symList = activeSymbolic.map((sym) => renderSymbolicPlanLine(sym, mapX, mapY, scale));
    shapes = `<g id="plan-view">\n    ${planList.join('\n    ')}\n  </g>${
      symList.length > 0 ? `\n  <g id="plan-symbolic">\n    ${symList.join('\n    ')}\n  </g>` : ''
    }`;

    const opX = mapX(0);
    const opY = mapY(0);
    marker = `<g id="origin-marker-plan" data-origin-mode="${escapeXml(originMode)}" data-origin-x="${opX.toFixed(2)}" data-origin-y="${opY.toFixed(2)}">
    <circle cx="${opX.toFixed(2)}" cy="${opY.toFixed(2)}" r="5" fill="none" stroke="#DC2626" stroke-width="1.4" />
    <line x1="${(opX - 8).toFixed(2)}" y1="${opY.toFixed(2)}" x2="${(opX + 8).toFixed(2)}" y2="${opY.toFixed(2)}" stroke="#DC2626" stroke-width="1.4" />
    <line x1="${opX.toFixed(2)}" y1="${(opY - 8).toFixed(2)}" x2="${opX.toFixed(2)}" y2="${(opY + 8).toFixed(2)}" stroke="#DC2626" stroke-width="1.4" />
  </g>`;

    dims = `<g id="dimensions-plan">\n    ${renderHorizontalDimLine(
      mapX(minX),
      mapX(maxX),
      mapY(pMinY),
      mapY(pMinY) + 22,
      labelX
    )}\n    ${renderVerticalDimLine(
      mapY(maxY),
      mapY(minY),
      mapX(pMaxX),
      mapX(pMaxX) + 22,
      labelY
    )}\n  </g>`;

    title =
      language === 'en'
        ? `PLAN (XY) — ${labelX} × ${labelY}`
        : `PLANTA (XY) — ${labelX} × ${labelY}`;
  } else if (view === 'front') {
    const scale = Math.max(1, Math.min(availW / spanX, availH / spanZ));
    const ox = padLeft + (availW - spanX * scale) * 0.5;
    const oy = padTop + (availH - spanZ * scale) * 0.5;
    const mapX = (x: number) => ox + (x - minX) * scale;
    const mapZ = (z: number) => oy + (maxZ - z) * scale;

    const sorted = [...active].sort(
      (a, b) => computePrimitiveBounds(b)[3] - computePrimitiveBounds(a)[3]
    );
    const rects = sorted.map((prim) => {
      const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
      return renderElevationPrimitive(prim, 'front', `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`, mapX, mapZ, scale);
    });
    shapes = `<g id="front-elevation">\n    ${rects.join('\n    ')}\n  </g>`;
    const oeX = mapX(0);
    const oeZ = mapZ(0);
    marker = `<g id="origin-marker-elev" data-origin-mode="${escapeXml(originMode)}" data-origin-x="${oeX.toFixed(2)}" data-origin-z="${oeZ.toFixed(2)}">
    <circle cx="${oeX.toFixed(2)}" cy="${oeZ.toFixed(2)}" r="4.5" fill="none" stroke="#DC2626" stroke-width="1.3" />
    <line x1="${(oeX - 7).toFixed(2)}" y1="${oeZ.toFixed(2)}" x2="${(oeX + 7).toFixed(2)}" y2="${oeZ.toFixed(2)}" stroke="#DC2626" stroke-width="1.3" />
    <line x1="${oeX.toFixed(2)}" y1="${(oeZ - 7).toFixed(2)}" x2="${oeX.toFixed(2)}" y2="${(oeZ + 7).toFixed(2)}" stroke="#DC2626" stroke-width="1.3" />
  </g>`;

    dims = `<g id="dimensions-front">\n    ${renderHorizontalDimLine(
      mapX(minX),
      mapX(maxX),
      mapZ(minZ),
      mapZ(minZ) + 22,
      labelX
    )}\n    ${renderVerticalDimLine(
      mapZ(maxZ),
      mapZ(minZ),
      mapX(maxX),
      mapX(maxX) + 22,
      labelZ
    )}\n  </g>`;

    title =
      language === 'en'
        ? `FRONT ELEVATION (XZ) — ${labelX} × ${labelZ}`
        : `ALZADO FRONTAL (XZ) — ${labelX} × ${labelZ}`;
  } else {
    const scale = Math.max(1, Math.min(availW / spanY, availH / spanZ));
    const ox = padLeft + (availW - spanY * scale) * 0.5;
    const oy = padTop + (availH - spanZ * scale) * 0.5;
    const mapY = (y: number) => ox + (y - minY) * scale;
    const mapZ = (z: number) => oy + (maxZ - z) * scale;

    const sorted = [...active].sort(
      (a, b) => computePrimitiveBounds(b)[1] - computePrimitiveBounds(a)[1]
    );
    const rects = sorted.map((prim) => {
      const rgb = matMap[prim.materialId]?.rgb ?? [200, 200, 200];
      return renderElevationPrimitive(prim, 'side', `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`, mapY, mapZ, scale);
    });
    shapes = `<g id="side-elevation">\n    ${rects.join('\n    ')}\n  </g>`;

    dims = `<g id="dimensions-side">\n    ${renderHorizontalDimLine(
      mapY(minY),
      mapY(maxY),
      mapZ(minZ),
      mapZ(minZ) + 22,
      labelY
    )}\n    ${renderVerticalDimLine(
      mapZ(maxZ),
      mapZ(minZ),
      mapY(maxY),
      mapY(maxY) + 22,
      labelZ
    )}\n  </g>`;

    title =
      language === 'en'
        ? `SIDE ELEVATION (YZ) — ${labelY} × ${labelZ}`
        : `ALZADO LATERAL (YZ) — ${labelY} × ${labelZ}`;
  }

  const headerXml = showHeader
    ? `\n  <text x="18" y="26" font-family="monospace" font-size="13" font-weight="700" fill="#0F172A">${escapeXml(title)}</text>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxW} ${viewBoxH}" width="${viewBoxW}" height="${viewBoxH}">
  <rect width="100%" height="100%" fill="#FFFFFF" />
  <rect x="4" y="4" width="${viewBoxW - 8}" height="${viewBoxH - 8}" fill="none" stroke="#CBD5E1" stroke-width="1.2" />${headerXml}
  ${shapes}
  ${marker}
  ${dims}
</svg>
`;
}
