import { Bounds3D, Vec2, Vec3 } from '../types';
import {
  DoorHingeSide,
  DoorSwingDirection,
  getWallLength,
  getWallThickness,
  ROOM_WALL_IDS,
  RoomEnvelopeSpec,
  RoomFurnitureInstanceSpec,
  RoomOpeningSpec,
  RoomWallId,
  roundRoomMeters,
} from './schema';

export interface OBB2D {
  center: Vec2;
  /** Half-extents along local X (`axisX`) and local Y (`axisY`) in meters. */
  halfExtents: Vec2;
  angleRad: number;
  axisX: Vec2;
  axisY: Vec2;
  /** Exact 4 world XY corners in counter-clockwise order. */
  corners: [Vec2, Vec2, Vec2, Vec2];
}

export interface SpatialFootprint {
  localBounds: Bounds3D;
  obb2d: OBB2D;
  aabb3d: Bounds3D;
  width: number;
  depth: number;
  height: number;
}

export interface Polygon2DSatResult {
  intersects: boolean;
  /** Positive penetration depth in meters when `intersects === true`, else `0`. */
  penetrationMeters: number;
  /** Minimum Euclidean separation distance in meters when `intersects === false`, else `0`. */
  distanceMeters: number;
  /** Approximate contact midpoint or closest points between the two convex polygons. */
  closestA: Vec2;
  closestB: Vec2;
}

export interface DoorSwingGeometry {
  openingId: string;
  wall: RoomWallId;
  hingePoint: Vec2;
  closedTipPoint: Vec2;
  openTipPoint: Vec2;
  radius: number;
  startAngleRad: number;
  endAngleRad: number;
  sweepRad: number;
  swingDirection: DoorSwingDirection;
  hingeSide: DoorHingeSide;
  height: number;
  /** Sampled points along the circular swing arc from closed tip to open tip. */
  arcPoints: Vec2[];
  /** Convex polygon approximating the circular swing sector (hinge + arc points). */
  sectorPolygon: Vec2[];
  /** Axis-aligned 2D bounding box of the swing sector [minX, maxX, minY, maxY]. */
  bounds2d: [number, number, number, number];
}

export interface DoorAccessZoneGeometry {
  openingId: string;
  wall: RoomWallId;
  /** Convex 4-corner rectangle extending inward by `clearanceMeters` in front of the door. */
  polygon: [Vec2, Vec2, Vec2, Vec2];
  height: number;
}

export interface WallSolidBox3D {
  id: string;
  wall: RoomWallId;
  part: 'main' | 'sill' | 'header';
  bounds: Bounds3D;
}

export interface OpeningWorldFrame3D {
  openingId: string;
  wall: RoomWallId;
  kind: RoomOpeningSpec['kind'];
  bounds: Bounds3D;
  opening: RoomOpeningSpec;
}

const DEG_TO_RAD = Math.PI / 180;
const EPS = 1e-7;

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

function dot2(a: Vec2, b: Vec2): number {
  return a[0] * b[0] + a[1] * b[1];
}

function sub2(a: Vec2, b: Vec2): Vec2 {
  return [a[0] - b[0], a[1] - b[1]];
}

function add2(a: Vec2, b: Vec2): Vec2 {
  return [a[0] + b[0], a[1] + b[1]];
}

function scale2(v: Vec2, s: number): Vec2 {
  return [v[0] * s, v[1] * s];
}

function dist2(a: Vec2, b: Vec2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function normalize2(v: Vec2): Vec2 | null {
  const len = Math.hypot(v[0], v[1]);
  if (!Number.isFinite(len) || len < EPS) return null;
  return [v[0] / len, v[1] / len];
}

/**
 * Computes exact 2D OBB and 3D AABB in room world space for a furniture instance
 * given its local compiled `ModelIR.activeBounds` (`[minX, maxX, minY, maxY, minZ, maxZ]`).
 */
export function computeInstanceSpatialFootprint(
  instance: Pick<RoomFurnitureInstanceSpec, 'position' | 'rotationDeg'>,
  localBounds: Bounds3D
): SpatialFootprint {
  const [lMinX, lMaxX, lMinY, lMaxY, lMinZ, lMaxZ] = localBounds;
  const width = Math.max(0.01, lMaxX - lMinX);
  const depth = Math.max(0.01, lMaxY - lMinY);
  const height = Math.max(0.01, lMaxZ - lMinZ);

  const localCx = (lMinX + lMaxX) * 0.5;
  const localCy = (lMinY + lMaxY) * 0.5;
  const hx = width * 0.5;
  const hy = depth * 0.5;

  const angleRad = degToRad(instance.rotationDeg);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const axisX: Vec2 = [cos, sin];
  const axisY: Vec2 = [-sin, cos];

  const worldCx = instance.position[0] + localCx * cos - localCy * sin;
  const worldCy = instance.position[1] + localCx * sin + localCy * cos;
  const center: Vec2 = [roundRoomMeters(worldCx), roundRoomMeters(worldCy)];

  const ex = scale2(axisX, hx);
  const ey = scale2(axisY, hy);

  const c0: Vec2 = [roundRoomMeters(center[0] - ex[0] - ey[0]), roundRoomMeters(center[1] - ex[1] - ey[1])];
  const c1: Vec2 = [roundRoomMeters(center[0] + ex[0] - ey[0]), roundRoomMeters(center[1] + ex[1] - ey[1])];
  const c2: Vec2 = [roundRoomMeters(center[0] + ex[0] + ey[0]), roundRoomMeters(center[1] + ex[1] + ey[1])];
  const c3: Vec2 = [roundRoomMeters(center[0] - ex[0] + ey[0]), roundRoomMeters(center[1] - ex[1] + ey[1])];
  const corners: [Vec2, Vec2, Vec2, Vec2] = [c0, c1, c2, c3];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const minZ = roundRoomMeters(instance.position[2] + lMinZ);
  const maxZ = roundRoomMeters(instance.position[2] + lMaxZ);

  return {
    localBounds,
    obb2d: {
      center,
      halfExtents: [roundRoomMeters(hx), roundRoomMeters(hy)],
      angleRad,
      axisX,
      axisY,
      corners,
    },
    aabb3d: [
      roundRoomMeters(minX),
      roundRoomMeters(maxX),
      roundRoomMeters(minY),
      roundRoomMeters(maxY),
      minZ,
      maxZ,
    ],
    width: roundRoomMeters(width),
    depth: roundRoomMeters(depth),
    height: roundRoomMeters(height),
  };
}

function projectPolygon(poly: readonly Vec2[], axis: Vec2): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const pt of poly) {
    const p = dot2(pt, axis);
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

function collectEdgeNormals(poly: readonly Vec2[]): Vec2[] {
  const axes: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const edge = sub2(b, a);
    const n = normalize2([-edge[1], edge[0]]);
    if (n) axes.push(n);
  }
  return axes;
}

function closestPointOnSegment2D(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const ab = sub2(b, a);
  const abLenSq = dot2(ab, ab);
  if (abLenSq < 1e-12) return a;
  const t = Math.max(0, Math.min(1, dot2(sub2(p, a), ab) / abLenSq));
  return [a[0] + ab[0] * t, a[1] + ab[1] * t];
}

function computePolygonCentroid(poly: readonly Vec2[]): Vec2 {
  let sx = 0;
  let sy = 0;
  for (const [x, y] of poly) {
    sx += x;
    sy += y;
  }
  return poly.length > 0 ? [sx / poly.length, sy / poly.length] : [0, 0];
}

/**
 * Exact 2D Separating Axis Theorem (SAT) intersection & minimum Euclidean distance
 * between two convex 2D polygons (OBBs, door sweep sectors, access zones).
 */
export function testConvexPolygons2D(
  polyA: readonly Vec2[],
  polyB: readonly Vec2[]
): Polygon2DSatResult {
  const axes = [...collectEdgeNormals(polyA), ...collectEdgeNormals(polyB)];
  let minOverlap = Infinity;
  let separated = false;

  for (const axis of axes) {
    const [minA, maxA] = projectPolygon(polyA, axis);
    const [minB, maxB] = projectPolygon(polyB, axis);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= EPS) {
      separated = true;
      break;
    }
    if (overlap < minOverlap) {
      minOverlap = overlap;
    }
  }

  if (!separated) {
    const cA = computePolygonCentroid(polyA);
    const cB = computePolygonCentroid(polyB);
    const mid: Vec2 = [roundRoomMeters((cA[0] + cB[0]) * 0.5), roundRoomMeters((cA[1] + cB[1]) * 0.5)];
    return {
      intersects: true,
      penetrationMeters: roundRoomMeters(Math.max(0, minOverlap)),
      distanceMeters: 0,
      closestA: mid,
      closestB: mid,
    };
  }

  // Compute exact minimum distance between edges of polyA and polyB
  let bestDist = Infinity;
  let bestA: Vec2 = polyA[0] ?? [0, 0];
  let bestB: Vec2 = polyB[0] ?? [0, 0];

  for (let i = 0; i < polyA.length; i++) {
    const pA = polyA[i];
    for (let j = 0; j < polyB.length; j++) {
      const b1 = polyB[j];
      const b2 = polyB[(j + 1) % polyB.length];
      const q = closestPointOnSegment2D(pA, b1, b2);
      const d = dist2(pA, q);
      if (d < bestDist) {
        bestDist = d;
        bestA = pA;
        bestB = q;
      }
    }
  }

  for (let i = 0; i < polyB.length; i++) {
    const pB = polyB[i];
    for (let j = 0; j < polyA.length; j++) {
      const a1 = polyA[j];
      const a2 = polyA[(j + 1) % polyA.length];
      const q = closestPointOnSegment2D(pB, a1, a2);
      const d = dist2(q, pB);
      if (d < bestDist) {
        bestDist = d;
        bestA = q;
        bestB = pB;
      }
    }
  }

  return {
    intersects: false,
    penetrationMeters: 0,
    distanceMeters: roundRoomMeters(Number.isFinite(bestDist) ? bestDist : 0),
    closestA: [roundRoomMeters(bestA[0]), roundRoomMeters(bestA[1])],
    closestB: [roundRoomMeters(bestB[0]), roundRoomMeters(bestB[1])],
  };
}

/**
 * Checks whether two 1D vertical Z intervals overlap by more than `epsilon`.
 */
export function computeZIntervalOverlap(a: Bounds3D, b: Bounds3D): number {
  return Math.min(a[5], b[5]) - Math.max(a[4], b[4]);
}

/**
 * Computes the wall coordinate frame (start corner on interior face, unit tangent along wall,
 * unit inward normal pointing into room interior).
 */
export function getWallFrame2D(
  envelope: Pick<RoomEnvelopeSpec, 'width' | 'depth'>,
  wall: RoomWallId
): { origin: Vec2; tangent: Vec2; inwardNormal: Vec2; length: number } {
  switch (wall) {
    case 'south':
      return {
        origin: [0, 0],
        tangent: [1, 0],
        inwardNormal: [0, 1],
        length: envelope.width,
      };
    case 'north':
      return {
        origin: [0, envelope.depth],
        tangent: [1, 0],
        inwardNormal: [0, -1],
        length: envelope.width,
      };
    case 'west':
      return {
        origin: [0, 0],
        tangent: [0, 1],
        inwardNormal: [1, 0],
        length: envelope.depth,
      };
    case 'east':
      return {
        origin: [envelope.width, 0],
        tangent: [0, 1],
        inwardNormal: [-1, 0],
        length: envelope.depth,
      };
  }
}

/**
 * Computes exact 2D/3D swing arc & convex sweep sector geometry for a door opening.
 * Returns `null` if the opening is not a door.
 */
export function computeDoorSwingGeometry(
  envelope: RoomEnvelopeSpec,
  opening: RoomOpeningSpec,
  arcSteps = 16
): DoorSwingGeometry | null {
  if (opening.kind !== 'door') {
    return null;
  }

  const frame = getWallFrame2D(envelope, opening.wall);
  const swingDirection: DoorSwingDirection = opening.swingDirection ?? 'inward';
  const hingeSide: DoorHingeSide = opening.hingeSide ?? 'left';
  const swingAngleDeg = opening.swingAngleDeg ?? 90;
  const swingAngleRad = degToRad(swingAngleDeg);
  const radius = opening.width;

  const startEdge = add2(frame.origin, scale2(frame.tangent, opening.offset));
  const endEdge = add2(frame.origin, scale2(frame.tangent, opening.offset + opening.width));

  const hingePoint = hingeSide === 'left' ? startEdge : endEdge;
  const closedTipPoint = hingeSide === 'left' ? endEdge : startEdge;

  const closedDir = normalize2(sub2(closedTipPoint, hingePoint)) ?? frame.tangent;
  const swingTargetDir: Vec2 =
    swingDirection === 'inward'
      ? frame.inwardNormal
      : [-frame.inwardNormal[0], -frame.inwardNormal[1]];

  // Signed rotation direction from closedDir toward swingTargetDir (+1 = CCW, -1 = CW)
  const crossZ = closedDir[0] * swingTargetDir[1] - closedDir[1] * swingTargetDir[0];
  const sign = crossZ >= 0 ? 1 : -1;

  const startAngleRad = Math.atan2(closedDir[1], closedDir[0]);
  const sweepRad = sign * swingAngleRad;
  const endAngleRad = startAngleRad + sweepRad;

  const steps = Math.max(8, arcSteps);
  const arcPoints: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = startAngleRad + (sweepRad * i) / steps;
    arcPoints.push([
      roundRoomMeters(hingePoint[0] + Math.cos(theta) * radius),
      roundRoomMeters(hingePoint[1] + Math.sin(theta) * radius),
    ]);
  }

  const openTipPoint = arcPoints[arcPoints.length - 1];
  const roundedHinge: Vec2 = [roundRoomMeters(hingePoint[0]), roundRoomMeters(hingePoint[1])];
  const roundedClosedTip: Vec2 = [
    roundRoomMeters(closedTipPoint[0]),
    roundRoomMeters(closedTipPoint[1]),
  ];

  // Ensure CCW winding for SAT polygon
  const sectorPolygon: Vec2[] =
    sign >= 0 ? [roundedHinge, ...arcPoints] : [roundedHinge, ...[...arcPoints].reverse()];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of sectorPolygon) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return {
    openingId: opening.id,
    wall: opening.wall,
    hingePoint: roundedHinge,
    closedTipPoint: roundedClosedTip,
    openTipPoint,
    radius: roundRoomMeters(radius),
    startAngleRad,
    endAngleRad,
    sweepRad,
    swingDirection,
    hingeSide,
    height: opening.height,
    arcPoints,
    sectorPolygon,
    bounds2d: [
      roundRoomMeters(minX),
      roundRoomMeters(maxX),
      roundRoomMeters(minY),
      roundRoomMeters(maxY),
    ],
  };
}

/**
 * Computes the inward clear access landing zone immediately inside a door opening
 * (`opening.width × clearanceMeters`).
 */
export function computeDoorAccessZone(
  envelope: RoomEnvelopeSpec,
  opening: RoomOpeningSpec,
  clearanceMeters: number
): DoorAccessZoneGeometry | null {
  if (opening.kind !== 'door') return null;
  const frame = getWallFrame2D(envelope, opening.wall);
  const p0 = add2(frame.origin, scale2(frame.tangent, opening.offset));
  const p1 = add2(frame.origin, scale2(frame.tangent, opening.offset + opening.width));
  const depthVec = scale2(frame.inwardNormal, clearanceMeters);
  const p2 = add2(p1, depthVec);
  const p3 = add2(p0, depthVec);

  const cross = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
  const rawPoly: [Vec2, Vec2, Vec2, Vec2] =
    cross >= 0 ? [p0, p1, p2, p3] : [p0, p3, p2, p1];

  return {
    openingId: opening.id,
    wall: opening.wall,
    polygon: rawPoly.map(([x, y]) => [roundRoomMeters(x), roundRoomMeters(y)]) as [
      Vec2,
      Vec2,
      Vec2,
      Vec2,
    ],
    height: opening.height,
  };
}

function wallSpanToBox3D(
  envelope: RoomEnvelopeSpec,
  wall: RoomWallId,
  tStart: number,
  tEnd: number,
  zMin: number,
  zMax: number
): Bounds3D {
  const thickness = getWallThickness(envelope, wall);
  const a = roundRoomMeters(tStart);
  const b = roundRoomMeters(tEnd);
  const z0 = roundRoomMeters(zMin);
  const z1 = roundRoomMeters(zMax);

  switch (wall) {
    case 'south':
      return [a, b, roundRoomMeters(-thickness), 0, z0, z1];
    case 'north':
      return [a, b, envelope.depth, roundRoomMeters(envelope.depth + thickness), z0, z1];
    case 'west':
      return [roundRoomMeters(-thickness), 0, a, b, z0, z1];
    case 'east':
      return [envelope.width, roundRoomMeters(envelope.width + thickness), a, b, z0, z1];
  }
}

/**
 * Splits every enabled perimeter wall into exact solid 3D rectangular segments
 * with genuine cutouts for all hosted doors and window openings (including sills & headers).
 * Also returns the exact 3D world bounds of every opening frame for rendering doors/glazing.
 */
export function computeRoomWallGeometry(envelope: RoomEnvelopeSpec): {
  wallBoxes: WallSolidBox3D[];
  openingFrames: OpeningWorldFrame3D[];
} {
  const wallBoxes: WallSolidBox3D[] = [];
  const openingFrames: OpeningWorldFrame3D[] = [];
  const H = envelope.ceilingHeight;

  for (const wall of ROOM_WALL_IDS) {
    if (!envelope.walls[wall]?.enabled) {
      continue;
    }

    const wallLen = getWallLength(envelope, wall);
    const tPadStart = wall === 'south' || wall === 'north' ? -getWallThickness(envelope, 'west') : 0;
    const tPadEnd =
      wall === 'south' || wall === 'north'
        ? wallLen + getWallThickness(envelope, 'east')
        : wallLen;

    const hosted = envelope.openings
      .filter((o) => o.wall === wall)
      .sort((a, b) => a.offset - b.offset);

    let cursor = tPadStart;
    let segIdx = 0;

    for (const op of hosted) {
      const opStart = Math.max(0, Math.min(wallLen, op.offset));
      const opEnd = Math.max(opStart, Math.min(wallLen, op.offset + op.width));
      if (opEnd - opStart < 0.05) continue;

      // Full-height wall segment before this opening
      if (opStart > cursor + 0.002) {
        wallBoxes.push({
          id: `wall_${wall}_seg_${++segIdx}`,
          wall,
          part: 'main',
          bounds: wallSpanToBox3D(envelope, wall, cursor, opStart, 0, H),
        });
      }

      const sillH = op.kind === 'door' ? 0 : Math.max(0, Math.min(H - 0.1, op.sillHeight));
      const topH = Math.max(sillH + 0.1, Math.min(H, sillH + op.height));

      // Sill solid below window opening
      if (sillH > 0.005) {
        wallBoxes.push({
          id: `wall_${wall}_sill_${op.id}`,
          wall,
          part: 'sill',
          bounds: wallSpanToBox3D(envelope, wall, opStart, opEnd, 0, sillH),
        });
      }

      // Header/lintel solid above opening
      if (H - topH > 0.005) {
        wallBoxes.push({
          id: `wall_${wall}_header_${op.id}`,
          wall,
          part: 'header',
          bounds: wallSpanToBox3D(envelope, wall, opStart, opEnd, topH, H),
        });
      }

      openingFrames.push({
        openingId: op.id,
        wall,
        kind: op.kind,
        bounds: wallSpanToBox3D(envelope, wall, opStart, opEnd, sillH, topH),
        opening: op,
      });

      cursor = Math.max(cursor, opEnd);
    }

    // Trailing full-height wall segment after last opening
    if (tPadEnd > cursor + 0.002) {
      wallBoxes.push({
        id: `wall_${wall}_seg_${++segIdx}`,
        wall,
        part: 'main',
        bounds: wallSpanToBox3D(envelope, wall, cursor, tPadEnd, 0, H),
      });
    }
  }

  return { wallBoxes, openingFrames };
}

/**
 * Helper to compute the world 3D center of a `Bounds3D`.
 */
export function boundsCenter3D(b: Bounds3D): Vec3 {
  return [
    roundRoomMeters((b[0] + b[1]) * 0.5),
    roundRoomMeters((b[2] + b[3]) * 0.5),
    roundRoomMeters((b[4] + b[5]) * 0.5),
  ];
}
