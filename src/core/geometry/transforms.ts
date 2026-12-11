import { Vec2, Vec3 } from '../types';

export type Mat3 = [Vec3, Vec3, Vec3];

export const ROTATION_EPSILON = 1e-7;

export function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(v: Vec3, s: number): Vec3 {
  return [v[0] * s, v[1] * s, v[2] * s];
}

export function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function len3(v: Vec3): number {
  return Math.hypot(v[0], v[1], v[2]);
}

export function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

export function normalize3(v: Vec3): Vec3 | null {
  const len = len3(v);
  if (!Number.isFinite(len) || len < 1e-8) {
    return null;
  }
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function hasNonZeroRotation(rotation?: Vec3): rotation is Vec3 {
  if (!rotation) return false;
  return (
    Math.abs(rotation[0]) >= ROTATION_EPSILON ||
    Math.abs(rotation[1]) >= ROTATION_EPSILON ||
    Math.abs(rotation[2]) >= ROTATION_EPSILON
  );
}

/**
 * Builds the 3x3 rotation matrix `M = Rz(rz) * Ry(ry) * Rx(rx)` matching
 * sequential extrinsic rotations around world X (`rx`), Y (`ry`), and Z (`rz`).
 * Identical to Revit sequential `ElementTransformUtils.RotateElement` (X -> Y -> Z)
 * and Three.js `Euler(rx, ry, rz, 'ZYX')`.
 */
export function buildRotationMatrixZYX(rotation: Vec3): Mat3 {
  const [rx, ry, rz] = rotation;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
}

export function applyMat3(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export function rotateVector3D(v: Vec3, rotation: Vec3): Vec3 {
  if (!hasNonZeroRotation(rotation)) {
    return [v[0], v[1], v[2]];
  }
  return applyMat3(buildRotationMatrixZYX(rotation), v);
}

export function rotatePoint3D(point: Vec3, rotation: Vec3, pivot: Vec3): Vec3 {
  if (!hasNonZeroRotation(rotation)) {
    return [point[0], point[1], point[2]];
  }
  const rel = sub3(point, pivot);
  const rotated = applyMat3(buildRotationMatrixZYX(rotation), rel);
  return add3(pivot, rotated);
}

/**
 * Deterministic right-handed orthonormal basis `(u, v, w)` for any non-zero axis vector `axisDir`,
 * where `w = normalize(axisDir)` and `u x v = w`.
 * Mirrors `compute_orthonormal_basis` in `revitKernelTemplate.ts`.
 */
export function computeOrthonormalBasis(axisDir: Vec3): { u: Vec3; v: Vec3; w: Vec3 } | null {
  const w = normalize3(axisDir);
  if (!w) return null;

  let u: Vec3;
  let v: Vec3;
  if (Math.hypot(w[0], w[1]) < 1e-6) {
    u = [1, 0, 0];
    v = w[2] >= 0 ? [0, 1, 0] : [0, -1, 0];
  } else {
    const rawU = cross3([0, 0, 1], w);
    const normU = normalize3(rawU);
    if (!normU) return null;
    u = normU;
    v = cross3(w, u);
  }

  return { u, v, w };
}

export interface Arc3DInfo {
  center: Vec3;
  radius: number;
  normal: Vec3;
  e1: Vec3;
  e2: Vec3;
  angStart: number;
  sweepAngle: number;
  arcLength: number;
  startTangent: Vec3;
  endTangent: Vec3;
}

function positiveMod2Pi(angle: number): number {
  const twoPi = 2 * Math.PI;
  const wrapped = ((angle % twoPi) + twoPi) % twoPi;
  return wrapped;
}

/**
 * Solves the unique circular arc passing through `start -> mid -> end` in 3D space.
 * Returns `null` if points are collinear or degenerate.
 */
export function computeArc3D(start: Vec3, mid: Vec3, end: Vec3): Arc3DInfo | null {
  const u1 = sub3(mid, start);
  const u2 = sub3(end, start);
  const mx = len3(u1);
  if (mx < 1e-8) return null;

  const nRaw = cross3(u1, u2);
  const nLen = len3(nRaw);
  if (!Number.isFinite(nLen) || nLen < 1e-8) {
    return null;
  }

  const normal: Vec3 = [nRaw[0] / nLen, nRaw[1] / nLen, nRaw[2] / nLen];
  const e1: Vec3 = [u1[0] / mx, u1[1] / mx, u1[2] / mx];
  const e2 = cross3(normal, e1);

  const bx = dot3(u2, e1);
  const by = dot3(u2, e2);
  if (!Number.isFinite(by) || Math.abs(by) < 1e-8) {
    return null;
  }

  const cx2 = mx * 0.5;
  const cy2 = (bx * bx + by * by - mx * bx) / (2 * by);
  const radius = Math.hypot(cx2, cy2);
  if (!Number.isFinite(radius) || radius < 1e-8 || radius > 1e6) {
    return null;
  }

  const center = add3(add3(start, scale3(e1, cx2)), scale3(e2, cy2));
  const angStart = Math.atan2(-cy2, -cx2);
  const angMid = Math.atan2(-cy2, mx - cx2);
  const angEnd = Math.atan2(by - cy2, bx - cx2);

  const sweepMid = positiveMod2Pi(angMid - angStart);
  const sweepAngle = positiveMod2Pi(angEnd - angStart);
  if (sweepMid <= 1e-6 || sweepAngle <= sweepMid + 1e-6) {
    return null;
  }

  const startTangent = add3(scale3(e1, -Math.sin(angStart)), scale3(e2, Math.cos(angStart)));
  const angFin = angStart + sweepAngle;
  const endTangent = add3(scale3(e1, -Math.sin(angFin)), scale3(e2, Math.cos(angFin)));

  return {
    center,
    radius,
    normal,
    e1,
    e2,
    angStart,
    sweepAngle,
    arcLength: radius * sweepAngle,
    startTangent,
    endTangent,
  };
}

export function evaluateArc3DPoint(arc: Arc3DInfo, t: number): Vec3 {
  const theta = arc.angStart + t * arc.sweepAngle;
  const c = Math.cos(theta) * arc.radius;
  const s = Math.sin(theta) * arc.radius;
  return add3(add3(arc.center, scale3(arc.e1, c)), scale3(arc.e2, s));
}

export function evaluateArc3DTangent(arc: Arc3DInfo, t: number): Vec3 {
  const theta = arc.angStart + t * arc.sweepAngle;
  return add3(scale3(arc.e1, -Math.sin(theta)), scale3(arc.e2, Math.cos(theta)));
}

function orient2D(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointOnSegment2D(a: Vec2, b: Vec2, p: Vec2, eps = 1e-8): boolean {
  return (
    p[0] >= Math.min(a[0], b[0]) - eps &&
    p[0] <= Math.max(a[0], b[0]) + eps &&
    p[1] >= Math.min(a[1], b[1]) - eps &&
    p[1] <= Math.max(a[1], b[1]) + eps
  );
}

function segmentsIntersect2D(a: Vec2, b: Vec2, c: Vec2, d: Vec2, eps = 1e-9): boolean {
  const o1 = orient2D(a, b, c);
  const o2 = orient2D(a, b, d);
  const o3 = orient2D(c, d, a);
  const o4 = orient2D(c, d, b);

  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
    return true;
  }
  if (Math.abs(o1) <= eps && pointOnSegment2D(a, b, c)) return true;
  if (Math.abs(o2) <= eps && pointOnSegment2D(a, b, d)) return true;
  if (Math.abs(o3) <= eps && pointOnSegment2D(c, d, a)) return true;
  if (Math.abs(o4) <= eps && pointOnSegment2D(c, d, b)) return true;
  return false;
}

/**
 * Returns `true` if a closed 2D polygon loop has any self-intersecting edges
 * or 180-degree collinear foldbacks.
 */
export function hasPolygonSelfIntersection(points: ReadonlyArray<Vec2>): boolean {
  const n = points.length;
  if (n < 3) return false;

  // Check adjacent edge 180-degree foldbacks
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];
    const e1x = curr[0] - prev[0];
    const e1y = curr[1] - prev[1];
    const e2x = next[0] - curr[0];
    const e2y = next[1] - curr[1];
    const l1 = Math.hypot(e1x, e1y);
    const l2 = Math.hypot(e2x, e2y);
    if (l1 > 1e-8 && l2 > 1e-8) {
      const cosAng = (e1x * e2x + e1y * e2y) / (l1 * l2);
      if (cosAng < -0.999999) {
        return true;
      }
    }
  }

  // Check non-adjacent segment pairs
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = points[j];
      const d = points[(j + 1) % n];
      if (segmentsIntersect2D(a, b, c, d)) {
        return true;
      }
    }
  }

  return false;
}
