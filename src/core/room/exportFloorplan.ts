import {
  buildMaterialMap,
  filterActivePrimitives,
  filterActiveSymbolicLines,
  sampleArcBandPoints,
  sampleCirclePoints,
  sampleLoopPoints,
  sampleStadiumPoints,
} from '../export/shared';
import { computePrimitiveBounds, resolvePrimitivePivot } from '../geometry/sanitizer';
import {
  computeConvexHull2D,
  extractPrimitiveFaces3D,
  samplePrimitiveSilhouetteVertices3D,
  sampleSweepCenterline3D,
  transformPointsForPrimitive,
} from '../geometry/tessellation';
import { hasNonZeroRotation, rotatePoint3D } from '../geometry/transforms';
import { Language, SolidPrimitive, SymbolicLine2D, UnitMode, Vec2, Vec3 } from '../types';
import { RoomEvaluationResult } from './analysis';
import { degToRad } from './geometry';
import { RoomExportItemPlan, RoomExportPlan, sanitizeRoomSlug } from './naming';
import { RoomSceneSpecV1 } from './schema';

export interface ExportRoomPlanSvgOptions {
  language?: Language;
  unitMode?: UnitMode;
  showDimensions?: boolean;
  showLabels?: boolean;
  showValidationAlerts?: boolean;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDim(meters: number, unitMode: UnitMode): string {
  return unitMode === 'mm' ? `${Math.round(meters * 1000)} mm` : `${meters.toFixed(2)} m`;
}

function rgbCss([r, g, b]: [number, number, number]): string {
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}

/**
 * Exact world 2D transform matching `computeInstanceSpatialFootprint` and `RoomScene.tsx`.
 */
export function transformInstancePoint2D(
  localPt: Vec2,
  position: Vec3,
  rotationDeg: number
): Vec2 {
  const rad = degToRad(rotationDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    position[0] + localPt[0] * cos - localPt[1] * sin,
    position[1] + localPt[0] * sin + localPt[1] * cos,
  ];
}

/**
 * Exact world 3D transform matching `RoomScene.tsx`, GLB, IFC4, and Revit master placement.
 */
export function transformInstancePoint3D(
  localPt: Vec3,
  position: Vec3,
  rotationDeg: number
): Vec3 {
  const rad = degToRad(rotationDeg);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [
    position[0] + localPt[0] * cos - localPt[1] * sin,
    position[1] + localPt[0] * sin + localPt[1] * cos,
    position[2] + localPt[2],
  ];
}

function pointsToSvgPath(
  pts: ReadonlyArray<Vec2>,
  mapX: (x: number) => number,
  mapY: (y: number) => number,
  close = true
): string {
  if (pts.length === 0) return '';
  const head = `M ${mapX(pts[0][0]).toFixed(2)} ${mapY(pts[0][1]).toFixed(2)}`;
  const segs = pts.slice(1).map(([x, y]) => `L ${mapX(x).toFixed(2)} ${mapY(y).toFixed(2)}`);
  return close ? `${head} ${segs.join(' ')} Z` : `${head} ${segs.join(' ')}`;
}

function extractPrimitivePlanPolygonLocal(prim: SolidPrimitive): Vec2[] | null {
  if (prim.kind === 'sweep') {
    const samples = sampleSweepCenterline3D(prim, 14);
    if (samples.length < 2) return null;
    const pts3D = transformPointsForPrimitive(
      samples.map((s) => s.pos),
      prim
    );
    const hull = computeConvexHull2D(pts3D.map((p): Vec2 => [p[0], p[1]]));
    return hull.length >= 3 ? hull : null;
  }

  if (
    prim.kind === 'revolve' ||
    prim.kind === 'blend' ||
    hasNonZeroRotation(prim.rotation)
  ) {
    const verts3D = samplePrimitiveSilhouetteVertices3D(prim, 18);
    const hull = computeConvexHull2D(verts3D.map((v): Vec2 => [v[0], v[1]]));
    if (hull.length >= 3) return hull;
    const [x1, x2, y1, y2] = computePrimitiveBounds(prim);
    return [
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ];
  }

  if (prim.kind === 'box') {
    return [
      [prim.x1, prim.y1],
      [prim.x2, prim.y1],
      [prim.x2, prim.y2],
      [prim.x1, prim.y2],
    ];
  }
  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    if (axis === 'Z') {
      return sampleCirclePoints(prim.cx, prim.cy, prim.radius, 20);
    }
    const [x1, x2, y1, y2] = computePrimitiveBounds(prim);
    return [
      [x1, y1],
      [x2, y1],
      [x2, y2],
      [x1, y2],
    ];
  }
  if (prim.kind === 'polygon') {
    return prim.outer;
  }
  if (prim.kind === 'stadium') {
    return sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      10
    );
  }
  return sampleArcBandPoints(
    prim.cx,
    prim.cy,
    prim.rInt,
    prim.rExt,
    prim.angIni,
    prim.angFin,
    20
  );
}

function renderHorizontalDimSvg(
  x1: number,
  x2: number,
  yRef: number,
  yDim: number,
  label: string
): string {
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const mid = (left + right) * 0.5;
  const tick = 5;
  const dir = yDim >= yRef ? 1 : -1;
  const extStart = yRef + dir * 4;
  const extEnd = yDim + dir * 6;
  const textY = yDim + (dir > 0 ? 15 : -6);
  return [
    `<line x1="${left.toFixed(2)}" y1="${extStart.toFixed(2)}" x2="${left.toFixed(2)}" y2="${extEnd.toFixed(2)}" stroke="#64748B" stroke-width="0.9" />`,
    `<line x1="${right.toFixed(2)}" y1="${extStart.toFixed(2)}" x2="${right.toFixed(2)}" y2="${extEnd.toFixed(2)}" stroke="#64748B" stroke-width="0.9" />`,
    `<line x1="${left.toFixed(2)}" y1="${yDim.toFixed(2)}" x2="${right.toFixed(2)}" y2="${yDim.toFixed(2)}" stroke="#1D4ED8" stroke-width="1.2" />`,
    `<line x1="${(left - tick * 0.65).toFixed(2)}" y1="${(yDim + tick * 0.65).toFixed(2)}" x2="${(left + tick * 0.65).toFixed(2)}" y2="${(yDim - tick * 0.65).toFixed(2)}" stroke="#1D4ED8" stroke-width="1.35" />`,
    `<line x1="${(right - tick * 0.65).toFixed(2)}" y1="${(yDim + tick * 0.65).toFixed(2)}" x2="${(right + tick * 0.65).toFixed(2)}" y2="${(yDim - tick * 0.65).toFixed(2)}" stroke="#1D4ED8" stroke-width="1.35" />`,
    `<text x="${mid.toFixed(2)}" y="${textY.toFixed(2)}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="11" font-weight="700" fill="#1D4ED8">${escapeXml(label)}</text>`,
  ].join('\n    ');
}

function renderVerticalDimSvg(
  y1: number,
  y2: number,
  xRef: number,
  xDim: number,
  label: string
): string {
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);
  const mid = (top + bottom) * 0.5;
  const tick = 5;
  const dir = xDim >= xRef ? 1 : -1;
  const extStart = xRef + dir * 4;
  const extEnd = xDim + dir * 6;
  const textX = xDim + dir * 13;
  return [
    `<line x1="${extStart.toFixed(2)}" y1="${top.toFixed(2)}" x2="${extEnd.toFixed(2)}" y2="${top.toFixed(2)}" stroke="#64748B" stroke-width="0.9" />`,
    `<line x1="${extStart.toFixed(2)}" y1="${bottom.toFixed(2)}" x2="${extEnd.toFixed(2)}" y2="${bottom.toFixed(2)}" stroke="#64748B" stroke-width="0.9" />`,
    `<line x1="${xDim.toFixed(2)}" y1="${top.toFixed(2)}" x2="${xDim.toFixed(2)}" y2="${bottom.toFixed(2)}" stroke="#1D4ED8" stroke-width="1.2" />`,
    `<line x1="${(xDim - tick * 0.65).toFixed(2)}" y1="${(top + tick * 0.65).toFixed(2)}" x2="${(xDim + tick * 0.65).toFixed(2)}" y2="${(top - tick * 0.65).toFixed(2)}" stroke="#1D4ED8" stroke-width="1.35" />`,
    `<line x1="${(xDim - tick * 0.65).toFixed(2)}" y1="${(bottom + tick * 0.65).toFixed(2)}" x2="${(xDim + tick * 0.65).toFixed(2)}" y2="${(bottom - tick * 0.65).toFixed(2)}" stroke="#1D4ED8" stroke-width="1.35" />`,
    `<text x="${textX.toFixed(2)}" y="${mid.toFixed(2)}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${textX.toFixed(2)} ${mid.toFixed(2)})" font-family="ui-monospace, Consolas, monospace" font-size="11" font-weight="700" fill="#1D4ED8">${escapeXml(label)}</text>`,
  ].join('\n    ');
}

/**
 * Generates a complete architectural floorplan SVG of the multi-furniture room:
 * pierced perimeter walls, doors with swing arcs, glazing openings, all furniture
 * instances in exact world position & rotation, and overall architectural dimensions.
 */
export function exportRoomPlanSvg(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan,
  options: ExportRoomPlanSvgOptions = {}
): string {
  const language = options.language ?? 'es';
  const unitMode = options.unitMode ?? 'm';
  const showDimensions = options.showDimensions ?? true;
  const showLabels = options.showLabels ?? true;
  const showValidationAlerts = options.showValidationAlerts ?? true;

  const { envelope } = scene;
  const svgW = 1040;
  const svgH = 780;
  const headerH = 66;
  const footerH = 68;
  const padLeft = 104;
  const padRight = 104;
  const padTop = headerH + 62;
  const padBottom = footerH + 66;

  // Compute bounding box covering walls, door swings (including outward swings), and furniture
  let minX = -envelope.wallThickness;
  let maxX = envelope.width + envelope.wallThickness;
  let minY = -envelope.wallThickness;
  let maxY = envelope.depth + envelope.wallThickness;

  for (const sw of evaluation.doorSwings) {
    minX = Math.min(minX, sw.bounds2d[0]);
    maxX = Math.max(maxX, sw.bounds2d[1]);
    minY = Math.min(minY, sw.bounds2d[2]);
    maxY = Math.max(maxY, sw.bounds2d[3]);
  }
  for (const item of plan.items) {
    const b = item.footprint.aabb3d;
    minX = Math.min(minX, b[0]);
    maxX = Math.max(maxX, b[1]);
    minY = Math.min(minY, b[2]);
    maxY = Math.max(maxY, b[3]);
  }

  const worldW = Math.max(0.5, maxX - minX);
  const worldH = Math.max(0.5, maxY - minY);
  const availW = svgW - padLeft - padRight;
  const availH = svgH - padTop - padBottom;
  const scale = Math.min(availW / worldW, availH / worldH);

  const drawW = worldW * scale;
  const drawH = worldH * scale;
  const originX = padLeft + (availW - drawW) * 0.5;
  const originY = padTop + (availH - drawH) * 0.5;

  const mapX = (wx: number) => originX + (wx - minX) * scale;
  // Flip Y so +Y (North) is visually up and -Y (South) is visually down
  const mapY = (wy: number) => originY + (maxY - wy) * scale;

  const parts: string[] = [];

  // Background + subtle 0.5 m architectural grid inside room
  parts.push(`<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#FFFFFF" />`);

  const floorX = mapX(0);
  const floorY = mapY(envelope.depth);
  const floorW = envelope.width * scale;
  const floorH = envelope.depth * scale;
  parts.push(
    `<g id="room-floor">` +
      `<rect x="${floorX.toFixed(2)}" y="${floorY.toFixed(2)}" width="${floorW.toFixed(2)}" height="${floorH.toFixed(2)}" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1" />`
  );
  const gridStep = 0.5;
  for (let gx = gridStep; gx < envelope.width - 0.01; gx += gridStep) {
    const sx = mapX(gx).toFixed(2);
    parts.push(
      `<line x1="${sx}" y1="${floorY.toFixed(2)}" x2="${sx}" y2="${(floorY + floorH).toFixed(2)}" stroke="#E2E8F0" stroke-width="0.65" />`
    );
  }
  for (let gy = gridStep; gy < envelope.depth - 0.01; gy += gridStep) {
    const sy = mapY(gy).toFixed(2);
    parts.push(
      `<line x1="${floorX.toFixed(2)}" y1="${sy}" x2="${(floorX + floorW).toFixed(2)}" y2="${sy}" stroke="#E2E8F0" stroke-width="0.65" />`
    );
  }
  parts.push(`</g>`);

  // Pierced perimeter walls (plan cut solids: full-height 'main' wall segments)
  parts.push(`<g id="room-walls">`);
  for (const wb of evaluation.wallBoxes) {
    if (wb.part !== 'main') continue;
    const [x1, x2, y1, y2] = wb.bounds;
    const rx = mapX(x1);
    const ry = mapY(y2);
    const rw = Math.max(1, (x2 - x1) * scale);
    const rh = Math.max(1, (y2 - y1) * scale);
    parts.push(
      `<rect data-wall="${wb.wall}" x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="#1E293B" stroke="#0F172A" stroke-width="1.2" />`
    );
  }
  parts.push(`</g>`);

  // Architectural openings: glazing frames & door swings
  parts.push(`<g id="room-openings">`);
  for (const frame of evaluation.openingFrames) {
    if (frame.kind !== 'window_opening') continue;
    const [x1, x2, y1, y2] = frame.bounds;
    const rx = mapX(x1);
    const ry = mapY(y2);
    const rw = Math.max(1, (x2 - x1) * scale);
    const rh = Math.max(1, (y2 - y1) * scale);
    const isHoriz = frame.wall === 'north' || frame.wall === 'south';
    const midLine = isHoriz
      ? `<line x1="${rx.toFixed(2)}" y1="${(ry + rh * 0.5).toFixed(2)}" x2="${(rx + rw).toFixed(2)}" y2="${(ry + rh * 0.5).toFixed(2)}" stroke="#0284C7" stroke-width="2" />`
      : `<line x1="${(rx + rw * 0.5).toFixed(2)}" y1="${ry.toFixed(2)}" x2="${(rx + rw * 0.5).toFixed(2)}" y2="${(ry + rh).toFixed(2)}" stroke="#0284C7" stroke-width="2" />`;
    parts.push(
      `<g data-opening-id="${escapeXml(frame.openingId)}" data-opening-kind="glazing">` +
        `<rect x="${rx.toFixed(2)}" y="${ry.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}" fill="#E0F2FE" stroke="#0369A1" stroke-width="1" />` +
        midLine +
        `</g>`
    );
  }

  const collidingDoors = new Set(evaluation.collidingDoorOpeningIds);
  for (const sw of evaluation.doorSwings) {
    const isCol = collidingDoors.has(sw.openingId);
    const stroke = isCol ? '#DC2626' : '#0284C7';
    const fill = isCol ? 'rgba(220, 38, 38, 0.14)' : 'rgba(2, 132, 199, 0.08)';
    const sectorD = pointsToSvgPath(sw.sectorPolygon, mapX, mapY, true);
    const arcD = pointsToSvgPath(sw.arcPoints, mapX, mapY, false);
    const hx = mapX(sw.hingePoint[0]).toFixed(2);
    const hy = mapY(sw.hingePoint[1]).toFixed(2);
    const ox = mapX(sw.openTipPoint[0]).toFixed(2);
    const oy = mapY(sw.openTipPoint[1]).toFixed(2);
    parts.push(
      `<g data-opening-id="${escapeXml(sw.openingId)}" data-opening-kind="door" data-wall="${sw.wall}">` +
        `<path d="${sectorD}" fill="${fill}" stroke="none" />` +
        `<path d="${arcD}" fill="none" stroke="${stroke}" stroke-width="1.2" stroke-dasharray="4 3" />` +
        `<line x1="${hx}" y1="${hy}" x2="${ox}" y2="${oy}" stroke="${isCol ? '#B91C1C' : '#92400E'}" stroke-width="3" stroke-linecap="round" />` +
        `</g>`
    );
  }
  parts.push(`</g>`);

  // Furniture instances in exact world position & rotation
  parts.push(`<g id="room-furniture">`);
  for (const item of plan.items) {
    const matMap = buildMaterialMap(item.model);
    const activePrims = filterActivePrimitives(item.model).filter((p) => !p.isVoid);
    const activeSym = filterActiveSymbolicLines(item.model);
    const primElements: string[] = [];

    for (const prim of activePrims) {
      const localPoly = extractPrimitivePlanPolygonLocal(prim);
      if (!localPoly || localPoly.length < 3) continue;
      const worldPoly = localPoly.map((pt) =>
        transformInstancePoint2D(pt, item.position, item.rotationDeg)
      );
      const mat = matMap[prim.materialId] ?? item.model.materials[0];
      const fill = mat ? rgbCss(mat.rgb) : '#CBD5E1';
      primElements.push(
        `<path d="${pointsToSvgPath(worldPoly, mapX, mapY, true)}" fill="${fill}" fill-opacity="0.72" stroke="#1E293B" stroke-width="0.9" />`
      );
    }

    for (const sym of activeSym) {
      if (sym.kind === 'line') {
        const a = transformInstancePoint2D([sym.x1, sym.y1], item.position, item.rotationDeg);
        const b = transformInstancePoint2D([sym.x2, sym.y2], item.position, item.rotationDeg);
        primElements.push(
          `<line x1="${mapX(a[0]).toFixed(2)}" y1="${mapY(a[1]).toFixed(2)}" x2="${mapX(b[0]).toFixed(2)}" y2="${mapY(b[1]).toFixed(2)}" stroke="#475569" stroke-width="0.75" stroke-dasharray="3 2" />`
        );
      }
    }

    const obbPath = pointsToSvgPath(item.footprint.obb2d.corners, mapX, mapY, true);
    const outlineColor = item.hasCollision
      ? '#DC2626'
      : item.hasCirculationIssue
        ? '#D97706'
        : '#0F172A';
    const outlineWidth = item.hasCollision ? '2.2' : '1.4';
    const cx = mapX(item.footprint.obb2d.center[0]);
    const cy = mapY(item.footprint.obb2d.center[1]);

    const labelMarkup = showLabels
      ? `<g pointer-events="none">` +
        `<rect x="${(cx - 22).toFixed(2)}" y="${(cy - 12).toFixed(2)}" width="44" height="15" rx="2" fill="#0F172A" fill-opacity="0.88" />` +
        `<text x="${cx.toFixed(2)}" y="${(cy - 1.5).toFixed(2)}" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="9.5" font-weight="700" fill="#F8FAFC">${escapeXml(item.code)}</text>` +
        `<text x="${cx.toFixed(2)}" y="${(cy + 13).toFixed(2)}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="9" font-weight="600" fill="#0F172A">${escapeXml(item.name.slice(0, 22))}</text>` +
        `</g>`
      : '';

    parts.push(
      `<g data-instance-id="${escapeXml(item.instanceId)}" data-code="${escapeXml(item.code)}" data-x="${item.position[0].toFixed(4)}" data-y="${item.position[1].toFixed(4)}" data-rotation-deg="${item.rotationDeg.toFixed(2)}">` +
        primElements.join('') +
        `<path d="${obbPath}" fill="none" stroke="${outlineColor}" stroke-width="${outlineWidth}" />` +
        labelMarkup +
        `</g>`
    );
  }
  parts.push(`</g>`);

  // Optional validation overlays (collision points & tight circulation segments)
  if (showValidationAlerts && (evaluation.collisions.length > 0 || evaluation.circulationIssues.length > 0)) {
    parts.push(`<g id="room-alerts">`);
    for (const c of evaluation.collisions) {
      const px = mapX(c.point[0]).toFixed(2);
      const py = mapY(c.point[1]).toFixed(2);
      parts.push(
        `<circle cx="${px}" cy="${py}" r="6" fill="#EF4444" fill-opacity="0.25" stroke="#DC2626" stroke-width="1.6" />`
      );
    }
    for (const ci of evaluation.circulationIssues) {
      parts.push(
        `<line x1="${mapX(ci.segmentStart[0]).toFixed(2)}" y1="${mapY(ci.segmentStart[1]).toFixed(2)}" x2="${mapX(ci.segmentEnd[0]).toFixed(2)}" y2="${mapY(ci.segmentEnd[1]).toFixed(2)}" stroke="#D97706" stroke-width="1.8" stroke-dasharray="4 2" />`
      );
    }
    parts.push(`</g>`);
  }

  // Overall dimensions (interior width & depth + exterior overall dimensions)
  if (showDimensions) {
    const extW = envelope.width + 2 * envelope.wallThickness;
    const extD = envelope.depth + 2 * envelope.wallThickness;
    const topWallY = mapY(envelope.depth + envelope.wallThickness);
    const botWallY = mapY(-envelope.wallThickness);
    const leftWallX = mapX(-envelope.wallThickness);
    const rightWallX = mapX(envelope.width + envelope.wallThickness);

    parts.push(`<g id="room-dimensions">`);
    // Top: Interior width
    parts.push(
      renderHorizontalDimSvg(
        mapX(0),
        mapX(envelope.width),
        topWallY,
        topWallY - 24,
        `${language === 'es' ? 'Ancho int.' : 'Int. width'}: ${formatDim(envelope.width, unitMode)}`
      )
    );
    // Bottom: Exterior overall width
    parts.push(
      renderHorizontalDimSvg(
        leftWallX,
        rightWallX,
        botWallY,
        botWallY + 26,
        `${language === 'es' ? 'Total ext.' : 'Ext. total'}: ${formatDim(extW, unitMode)}`
      )
    );
    // Left: Interior depth
    parts.push(
      renderVerticalDimSvg(
        mapY(envelope.depth),
        mapY(0),
        leftWallX,
        leftWallX - 28,
        `${language === 'es' ? 'Fondo int.' : 'Int. depth'}: ${formatDim(envelope.depth, unitMode)}`
      )
    );
    // Right: Exterior overall depth
    parts.push(
      renderVerticalDimSvg(
        topWallY,
        botWallY,
        rightWallX,
        rightWallX + 28,
        `${language === 'es' ? 'Total ext.' : 'Ext. total'}: ${formatDim(extD, unitMode)}`
      )
    );
    parts.push(`</g>`);
  }

  // Header + North arrow + Footer title block
  const titleText =
    language === 'es'
      ? `PLANTA ARQUITECTÓNICA DE AMBIENTE — ${scene.name}`
      : `ARCHITECTURAL ROOM FLOORPLAN — ${scene.name}`;
  const subtitleText =
    language === 'es'
      ? `Interior: ${formatDim(envelope.width, unitMode)} × ${formatDim(envelope.depth, unitMode)} × H ${formatDim(envelope.ceilingHeight, unitMode)} · Área: ${evaluation.floorAreaM2.toFixed(2)} m² · Ocupación: ${evaluation.occupancyPct.toFixed(1)}% · Muebles: ${plan.items.length}`
      : `Interior: ${formatDim(envelope.width, unitMode)} × ${formatDim(envelope.depth, unitMode)} × H ${formatDim(envelope.ceilingHeight, unitMode)} · Area: ${evaluation.floorAreaM2.toFixed(2)} m² · Occupancy: ${evaluation.occupancyPct.toFixed(1)}% · Furniture: ${plan.items.length}`;

  const footerLegend =
    language === 'es'
      ? `KubicBIM · Escala gráfica 1:1 m · Norte (+Y) arriba · Circulación mín.: ${formatDim(scene.minCirculationMeters, unitMode)} · ${evaluation.isValid ? 'Validación espacial: OK' : `${evaluation.collisions.length} colisión(es) / ${evaluation.circulationIssues.length} alerta(s)`}`
      : `KubicBIM · 1:1 m architectural plan · North (+Y) up · Min. circulation: ${formatDim(scene.minCirculationMeters, unitMode)} · ${evaluation.isValid ? 'Spatial validation: OK' : `${evaluation.collisions.length} collision(s) / ${evaluation.circulationIssues.length} alert(s)`}`;

  parts.push(
    `<g id="title-block">` +
      `<line x1="24" y1="54" x2="${svgW - 24}" y2="54" stroke="#CBD5E1" stroke-width="1" />` +
      `<text x="28" y="28" font-family="ui-monospace, Consolas, monospace" font-size="14" font-weight="700" fill="#0F172A">${escapeXml(titleText)}</text>` +
      `<text x="28" y="45" font-family="ui-monospace, Consolas, monospace" font-size="10.5" fill="#475569">${escapeXml(subtitleText)}</text>` +
      // North arrow top-right
      `<g transform="translate(${svgW - 48}, 30)">` +
      `<circle cx="0" cy="0" r="14" fill="none" stroke="#334155" stroke-width="1.1" />` +
      `<polygon points="0,-11 5,4 0,0 -5,4" fill="#1D4ED8" />` +
      `<text x="0" y="-16" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" font-size="9" font-weight="700" fill="#0F172A">N</text>` +
      `</g>` +
      `<line x1="24" y1="${svgH - 44}" x2="${svgW - 24}" y2="${svgH - 44}" stroke="#CBD5E1" stroke-width="1" />` +
      `<text x="28" y="${svgH - 22}" font-family="ui-monospace, Consolas, monospace" font-size="10" fill="#475569">${escapeXml(footerLegend)}</text>` +
      `</g>`
  );

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" data-room-id="${escapeXml(scene.id)}" data-width-m="${envelope.width.toFixed(4)}" data-depth-m="${envelope.depth.toFixed(4)}" data-furniture-count="${plan.items.length}">\n` +
    `  ${parts.join('\n  ')}\n` +
    `</svg>\n`
  );
}

// ---------------------------------------------------------------------------
// Unified Room DXF Exporter (R12 ASCII DXF, AC1009, $INSUNITS = 6 meters, Z-up)
// ---------------------------------------------------------------------------

function fmtDxf(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(4);
}

function sanitizeDxfLayer(raw: string, prefix = 'KB_'): string {
  const clean = sanitizeRoomSlug(raw, 'layer', 24).toUpperCase();
  return `${prefix}${clean}`.slice(0, 31);
}

function dxfLine(layer: string, a: Vec3, b: Vec3, ltype?: string): string[] {
  const out = ['0', 'LINE', '8', layer];
  if (ltype) out.push('6', ltype);
  out.push(
    '10', fmtDxf(a[0]), '20', fmtDxf(a[1]), '30', fmtDxf(a[2]),
    '11', fmtDxf(b[0]), '21', fmtDxf(b[1]), '31', fmtDxf(b[2])
  );
  return out;
}

function dxfText(layer: string, pos: Vec3, height: number, text: string, rotDeg = 0): string[] {
  const safe = text.replace(/[\r\n]+/g, ' ').slice(0, 120);
  return [
    '0', 'TEXT', '8', layer,
    '10', fmtDxf(pos[0]), '20', fmtDxf(pos[1]), '30', fmtDxf(pos[2]),
    '40', fmtDxf(height),
    '1', safe,
    '50', fmtDxf(rotDeg),
  ];
}

function dxf3DFace(layer: string, p1: Vec3, p2: Vec3, p3: Vec3, p4: Vec3): string[] {
  return [
    '0', '3DFACE', '8', layer,
    '10', fmtDxf(p1[0]), '20', fmtDxf(p1[1]), '30', fmtDxf(p1[2]),
    '11', fmtDxf(p2[0]), '21', fmtDxf(p2[1]), '31', fmtDxf(p2[2]),
    '12', fmtDxf(p3[0]), '22', fmtDxf(p3[1]), '32', fmtDxf(p3[2]),
    '13', fmtDxf(p4[0]), '23', fmtDxf(p4[1]), '33', fmtDxf(p4[2]),
  ];
}

function dxfClosedPolyline3D(layer: string, pts: ReadonlyArray<Vec3>, ltype?: string): string[] {
  const out = ['0', 'POLYLINE', '8', layer];
  if (ltype) out.push('6', ltype);
  out.push('66', '1', '70', '9');
  for (const [x, y, z] of pts) {
    out.push('0', 'VERTEX', '8', layer, '70', '32', '10', fmtDxf(x), '20', fmtDxf(y), '30', fmtDxf(z));
  }
  out.push('0', 'SEQEND');
  return out;
}

function dxfOpenPolyline3D(layer: string, pts: ReadonlyArray<Vec3>, ltype?: string): string[] {
  const out = ['0', 'POLYLINE', '8', layer];
  if (ltype) out.push('6', ltype);
  out.push('66', '1', '70', '8');
  for (const [x, y, z] of pts) {
    out.push('0', 'VERTEX', '8', layer, '70', '32', '10', fmtDxf(x), '20', fmtDxf(y), '30', fmtDxf(z));
  }
  out.push('0', 'SEQEND');
  return out;
}

function dxfBox3D(layer: string, b: [number, number, number, number, number, number]): string[] {
  const [x1, x2, y1, y2, z1, z2] = b;
  return [
    ...dxf3DFace(layer, [x1, y1, z1], [x2, y1, z1], [x2, y2, z1], [x1, y2, z1]),
    ...dxf3DFace(layer, [x1, y1, z2], [x2, y1, z2], [x2, y2, z2], [x1, y2, z2]),
    ...dxf3DFace(layer, [x1, y1, z1], [x2, y1, z1], [x2, y1, z2], [x1, y1, z2]),
    ...dxf3DFace(layer, [x2, y1, z1], [x2, y2, z1], [x2, y2, z2], [x2, y1, z2]),
    ...dxf3DFace(layer, [x2, y2, z1], [x1, y2, z1], [x1, y2, z2], [x2, y2, z2]),
    ...dxf3DFace(layer, [x1, y2, z1], [x1, y1, z1], [x1, y1, z2], [x1, y2, z2]),
  ];
}

function makeWorldPrimitivePointMapper(
  prim: SolidPrimitive,
  item: RoomExportItemPlan
): (pt: Vec3) => Vec3 {
  const localRot = hasNonZeroRotation(prim.rotation) ? prim.rotation : undefined;
  const pivot = localRot ? resolvePrimitivePivot(prim) : ([0, 0, 0] as Vec3);
  return (localPt: Vec3) => {
    const afterLocal = localRot ? rotatePoint3D(localPt, localRot, pivot) : localPt;
    return transformInstancePoint3D(afterLocal, item.position, item.rotationDeg);
  };
}

function emitWorldExtrudedLoopDxf(
  layer: string,
  pts: ReadonlyArray<Vec2>,
  zIni: number,
  zFin: number,
  mapPt: (pt: Vec3) => Vec3
): string[] {
  const out: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push(
      ...dxf3DFace(
        layer,
        mapPt([a[0], a[1], zIni]),
        mapPt([b[0], b[1], zIni]),
        mapPt([b[0], b[1], zFin]),
        mapPt([a[0], a[1], zFin])
      )
    );
  }
  out.push(...dxfClosedPolyline3D(layer, pts.map(([x, y]) => mapPt([x, y, zIni]))));
  out.push(...dxfClosedPolyline3D(layer, pts.map(([x, y]) => mapPt([x, y, zFin]))));
  return out;
}

function emitWorldPrimitiveDxf(
  prim: SolidPrimitive,
  item: RoomExportItemPlan,
  layer: string
): string[] {
  if (prim.kind === 'revolve' || prim.kind === 'sweep' || prim.kind === 'blend') {
    const faces = extractPrimitiveFaces3D(prim, 'low');
    const out: string[] = [];
    for (const f of faces) {
      const v0 = transformInstancePoint3D(f.verts[0], item.position, item.rotationDeg);
      const v1 = transformInstancePoint3D(f.verts[1], item.position, item.rotationDeg);
      const v2 = transformInstancePoint3D(f.verts[2], item.position, item.rotationDeg);
      out.push(...dxf3DFace(layer, v0, v1, v2, v2));
    }
    return out;
  }

  const mapPt = makeWorldPrimitivePointMapper(prim, item);

  if (prim.kind === 'box') {
    const { x1, y1, x2, y2, zIni, zFin } = prim;
    return [
      ...dxf3DFace(layer, mapPt([x1, y1, zIni]), mapPt([x2, y1, zIni]), mapPt([x2, y2, zIni]), mapPt([x1, y2, zIni])),
      ...dxf3DFace(layer, mapPt([x1, y1, zFin]), mapPt([x2, y1, zFin]), mapPt([x2, y2, zFin]), mapPt([x1, y2, zFin])),
      ...dxf3DFace(layer, mapPt([x1, y1, zIni]), mapPt([x2, y1, zIni]), mapPt([x2, y1, zFin]), mapPt([x1, y1, zFin])),
      ...dxf3DFace(layer, mapPt([x2, y1, zIni]), mapPt([x2, y2, zIni]), mapPt([x2, y2, zFin]), mapPt([x2, y1, zFin])),
      ...dxf3DFace(layer, mapPt([x2, y2, zIni]), mapPt([x1, y2, zIni]), mapPt([x1, y2, zFin]), mapPt([x2, y2, zFin])),
      ...dxf3DFace(layer, mapPt([x1, y2, zIni]), mapPt([x1, y1, zIni]), mapPt([x1, y1, zFin]), mapPt([x1, y2, zFin])),
    ];
  }

  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    const segments = 16;
    if (axis === 'X') {
      const xIni = prim.xIni ?? prim.cx - 0.1;
      const xFin = prim.xFin ?? prim.cx + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const ring = sampleCirclePoints(prim.cy, cz, prim.radius, segments);
      const out: string[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        out.push(
          ...dxf3DFace(
            layer,
            mapPt([xIni, a[0], a[1]]),
            mapPt([xIni, b[0], b[1]]),
            mapPt([xFin, b[0], b[1]]),
            mapPt([xFin, a[0], a[1]])
          )
        );
      }
      return out;
    }
    if (axis === 'Y') {
      const yIni = prim.yIni ?? prim.cy - 0.1;
      const yFin = prim.yFin ?? prim.cy + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const ring = sampleCirclePoints(prim.cx, cz, prim.radius, segments);
      const out: string[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        out.push(
          ...dxf3DFace(
            layer,
            mapPt([a[0], yIni, a[1]]),
            mapPt([b[0], yIni, b[1]]),
            mapPt([b[0], yFin, b[1]]),
            mapPt([a[0], yFin, a[1]])
          )
        );
      }
      return out;
    }
    const pts = sampleCirclePoints(prim.cx, prim.cy, prim.radius, segments);
    return emitWorldExtrudedLoopDxf(layer, pts, prim.zIni, prim.zFin, mapPt);
  }

  if (prim.kind === 'polygon') {
    const out = emitWorldExtrudedLoopDxf(layer, prim.outer, prim.zIni, prim.zFin, mapPt);
    if (prim.holes) {
      for (const h of prim.holes) {
        out.push(...emitWorldExtrudedLoopDxf(layer, sampleLoopPoints(h), prim.zIni, prim.zFin, mapPt));
      }
    }
    return out;
  }

  if (prim.kind === 'stadium') {
    const pts = sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      10
    );
    const out = emitWorldExtrudedLoopDxf(layer, pts, prim.zIni, prim.zFin, mapPt);
    if (prim.innerHole) {
      const holePts = sampleStadiumPoints(
        prim.cx,
        prim.cy,
        prim.innerHole.rMinor,
        prim.innerHole.halfStraight,
        prim.orientation,
        10
      );
      out.push(...emitWorldExtrudedLoopDxf(layer, holePts, prim.zIni, prim.zFin, mapPt));
    }
    return out;
  }

  const arcPts = sampleArcBandPoints(
    prim.cx,
    prim.cy,
    prim.rInt,
    prim.rExt,
    prim.angIni,
    prim.angFin,
    18
  );
  return emitWorldExtrudedLoopDxf(layer, arcPts, prim.zIni, prim.zFin, mapPt);
}

function emitWorldSymbolicDxf(sym: SymbolicLine2D, item: RoomExportItemPlan, layer: string): string[] {
  const z = (sym.z ?? 0) + item.position[2];
  if (sym.kind === 'line') {
    const a = transformInstancePoint2D([sym.x1, sym.y1], item.position, item.rotationDeg);
    const b = transformInstancePoint2D([sym.x2, sym.y2], item.position, item.rotationDeg);
    return dxfLine(layer, [a[0], a[1], z], [b[0], b[1], z], 'DASHED');
  }
  const steps = 16;
  const pts: Vec3[] = [];
  for (let i = 0; i <= steps; i++) {
    const ang = sym.angIni + ((sym.angFin - sym.angIni) * i) / steps;
    const lx = sym.cx + sym.radius * Math.cos(ang);
    const ly = sym.cy + sym.radius * Math.sin(ang);
    const w = transformInstancePoint2D([lx, ly], item.position, item.rotationDeg);
    pts.push([w[0], w[1], z]);
  }
  return dxfOpenPolyline3D(layer, pts, 'DASHED');
}

/**
 * Generates a unified R12 ASCII DXF file (meters, Z-up) for the complete room:
 * pierced architectural walls, floor perimeter, door swing arcs, glazing frames,
 * all placed/rotated furniture geometry on dedicated layers, and overall room dimensions.
 */
export function exportRoomDxf(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  plan: RoomExportPlan
): string {
  const { envelope } = scene;
  const lines: string[] = [];

  lines.push(
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '6',
    '0', 'ENDSEC'
  );

  lines.push('0', 'SECTION', '2', 'TABLES');
  lines.push(
    '0', 'TABLE', '2', 'LTYPE', '70', '2',
    '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0',
    '0', 'LTYPE', '2', 'DASHED', '70', '0', '3', 'Dashed __ __ __', '72', '65', '73', '2',
    '40', '0.1200', '49', '0.0800', '49', '-0.0400',
    '0', 'ENDTAB'
  );

  const layerDefs: Array<{ name: string; color: number; ltype: string }> = [
    { name: 'KB_WALLS', color: 7, ltype: 'CONTINUOUS' },
    { name: 'KB_FLOOR', color: 8, ltype: 'CONTINUOUS' },
    { name: 'KB_DOORS', color: 5, ltype: 'CONTINUOUS' },
    { name: 'KB_OPENINGS', color: 4, ltype: 'CONTINUOUS' },
    { name: 'KB_DIMS', color: 3, ltype: 'CONTINUOUS' },
    { name: 'KB_LABELS', color: 2, ltype: 'CONTINUOUS' },
    { name: 'KB_FURN_OBB', color: 6, ltype: 'DASHED' },
  ];

  const seenLayerNames = new Set(layerDefs.map((l) => l.name));
  const itemLayers = new Map<string, string>();
  plan.items.forEach((item, idx) => {
    let layerName = sanitizeDxfLayer(`${item.code}_${item.slug}`, 'KB_F_');
    let suffix = 2;
    while (seenLayerNames.has(layerName)) {
      layerName = `${layerName.slice(0, 28)}_${suffix++}`;
    }
    seenLayerNames.add(layerName);
    itemLayers.set(item.instanceId, layerName);
    layerDefs.push({ name: layerName, color: (idx % 6) + 1, ltype: 'CONTINUOUS' });
  });

  lines.push('0', 'TABLE', '2', 'LAYER', '70', String(layerDefs.length));
  for (const ld of layerDefs) {
    lines.push('0', 'LAYER', '2', ld.name, '70', '0', '62', String(ld.color), '6', ld.ltype);
  }
  lines.push('0', 'ENDTAB', '0', 'ENDSEC');

  lines.push('0', 'SECTION', '2', 'ENTITIES');

  // 1. Interior Floor Perimeter
  lines.push(
    ...dxfClosedPolyline3D('KB_FLOOR', [
      [0, 0, 0],
      [envelope.width, 0, 0],
      [envelope.width, envelope.depth, 0],
      [0, envelope.depth, 0],
    ])
  );

  // 2. Pierced 3D Wall Solids + Plan Outlines
  for (const wb of evaluation.wallBoxes) {
    lines.push(...dxfBox3D('KB_WALLS', wb.bounds));
    if (wb.part === 'main') {
      const [x1, x2, y1, y2] = wb.bounds;
      lines.push(
        ...dxfClosedPolyline3D('KB_WALLS', [
          [x1, y1, 0],
          [x2, y1, 0],
          [x2, y2, 0],
          [x1, y2, 0],
        ])
      );
    }
  }

  // 3. Glazing / Opening Frames
  for (const frame of evaluation.openingFrames) {
    if (frame.kind !== 'window_opening') continue;
    lines.push(...dxfBox3D('KB_OPENINGS', frame.bounds));
    const [x1, x2, y1, y2] = frame.bounds;
    const isHoriz = frame.wall === 'north' || frame.wall === 'south';
    if (isHoriz) {
      const ym = (y1 + y2) * 0.5;
      lines.push(...dxfLine('KB_OPENINGS', [x1, ym, 0], [x2, ym, 0]));
    } else {
      const xm = (x1 + x2) * 0.5;
      lines.push(...dxfLine('KB_OPENINGS', [xm, y1, 0], [xm, y2, 0]));
    }
  }

  // 4. Door Leaves + Swing Arcs
  for (const sw of evaluation.doorSwings) {
    lines.push(
      ...dxfLine(
        'KB_DOORS',
        [sw.hingePoint[0], sw.hingePoint[1], 0],
        [sw.openTipPoint[0], sw.openTipPoint[1], 0]
      )
    );
    lines.push(
      ...dxfOpenPolyline3D(
        'KB_DOORS',
        sw.arcPoints.map(([x, y]): Vec3 => [x, y, 0]),
        'DASHED'
      )
    );
  }

  // 5. All Furniture Instances in exact world coordinates & rotation
  for (const item of plan.items) {
    const layer = itemLayers.get(item.instanceId) ?? 'KB_WALLS';
    const activePrims = filterActivePrimitives(item.model).filter((p) => !p.isVoid);
    const activeSym = filterActiveSymbolicLines(item.model);

    for (const prim of activePrims) {
      lines.push(...emitWorldPrimitiveDxf(prim, item, layer));
    }
    for (const sym of activeSym) {
      lines.push(...emitWorldSymbolicDxf(sym, item, layer));
    }

    // Exact world OBB footprint polyline + label text
    lines.push(
      ...dxfClosedPolyline3D(
        'KB_FURN_OBB',
        item.footprint.obb2d.corners.map(([x, y]): Vec3 => [x, y, item.position[2]]),
        'DASHED'
      )
    );
    lines.push(
      ...dxfText(
        'KB_LABELS',
        [item.footprint.obb2d.center[0], item.footprint.obb2d.center[1], item.position[2]],
        0.12,
        `${item.code} ${item.name}`,
        0
      )
    );
  }

  // 6. Overall Architectural Dimensions (Width along North, Depth along West)
  const dimOffset = envelope.wallThickness + 0.45;
  const tick = 0.08;
  const yTopDim = envelope.depth + dimOffset;
  lines.push(
    ...dxfLine('KB_DIMS', [0, envelope.depth + envelope.wallThickness, 0], [0, yTopDim + tick, 0]),
    ...dxfLine('KB_DIMS', [envelope.width, envelope.depth + envelope.wallThickness, 0], [envelope.width, yTopDim + tick, 0]),
    ...dxfLine('KB_DIMS', [0, yTopDim, 0], [envelope.width, yTopDim, 0]),
    ...dxfText('KB_DIMS', [envelope.width * 0.5 - 0.25, yTopDim + 0.12, 0], 0.14, `${envelope.width.toFixed(2)} m`, 0)
  );

  const xLeftDim = -dimOffset;
  lines.push(
    ...dxfLine('KB_DIMS', [-envelope.wallThickness, 0, 0], [xLeftDim - tick, 0, 0]),
    ...dxfLine('KB_DIMS', [-envelope.wallThickness, envelope.depth, 0], [xLeftDim - tick, envelope.depth, 0]),
    ...dxfLine('KB_DIMS', [xLeftDim, 0, 0], [xLeftDim, envelope.depth, 0]),
    ...dxfText('KB_DIMS', [xLeftDim - 0.16, envelope.depth * 0.5 - 0.2, 0], 0.14, `${envelope.depth.toFixed(2)} m`, 90)
  );

  // Room title label below South wall
  lines.push(
    ...dxfText(
      'KB_LABELS',
      [0, -envelope.wallThickness - 0.5, 0],
      0.18,
      `${scene.name} (${envelope.width.toFixed(2)} x ${envelope.depth.toFixed(2)} m)`,
      0
    )
  );

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return `${lines.join('\n')}\n`;
}
