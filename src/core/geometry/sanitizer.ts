import {
  BlendPrimitive,
  Bounds3D,
  buildMaterialParamName,
  Loop2D,
  MepConnectorKind,
  MepConnectorSpec,
  MIN_CURVE_METERS,
  ModelIR,
  OriginMode,
  QUANTIZE_STEP,
  REVIT_NAME_REGEX,
  RevolvePrimitive,
  SolidPrimitive,
  SweepPathSegment,
  SweepPrimitive,
  SweepProfilePlaneLocation,
  SymbolicLine2D,
  TypeVariantMaterialOverride,
  TypeVariantSpec,
  Vec2,
  Vec3,
} from '../types';
import {
  add3,
  applyMat3,
  buildRotationMatrixZYX,
  computeArc3D,
  computeOrthonormalBasis,
  cross3,
  dist3,
  dot3,
  evaluateArc3DPoint,
  evaluateArc3DTangent,
  hasNonZeroRotation,
  hasPolygonSelfIntersection,
  normalize3,
  rotatePoint3D,
  scale3,
  sub3,
} from './transforms';

export class GeometryValidationError extends Error {
  readonly primitiveId: string;
  readonly code: string;

  constructor(primitiveId: string, code: string, message: string) {
    super(message);
    this.name = 'GeometryValidationError';
    this.primitiveId = primitiveId;
    this.code = code;
  }
}

export function quantizeMeters(value: number, primitiveId = 'model'): number {
  if (!Number.isFinite(value)) {
    throw new GeometryValidationError(
      primitiveId,
      'NON_FINITE',
      `Non-finite numeric value detected on "${primitiveId}"`
    );
  }
  const rounded = Math.round(value / QUANTIZE_STEP) * QUANTIZE_STEP;
  const fixed = Number(rounded.toFixed(4));
  return fixed === 0 ? 0 : fixed;
}

function quantizeUnitComponent(value: number, primitiveId: string): number {
  if (!Number.isFinite(value)) {
    throw new GeometryValidationError(
      primitiveId,
      'NON_FINITE',
      `Non-finite vector component detected on "${primitiveId}"`
    );
  }
  const fixed = Number(value.toFixed(6));
  return fixed === 0 ? 0 : fixed;
}

function normalizeAngleRad(value: number, primitiveId: string): number {
  if (!Number.isFinite(value)) {
    throw new GeometryValidationError(
      primitiveId,
      'NON_FINITE',
      `Non-finite angle detected on "${primitiveId}"`
    );
  }
  return value === 0 ? 0 : value;
}

function normalizeVec3Meters(v: Vec3, primitiveId: string, fieldName: string): Vec3 {
  if (!Array.isArray(v) || v.length !== 3) {
    throw new GeometryValidationError(
      primitiveId,
      'INVALID_VECTOR',
      `Field "${fieldName}" on "${primitiveId}" must be a 3-element numeric tuple`
    );
  }
  return [
    quantizeMeters(v[0], primitiveId),
    quantizeMeters(v[1], primitiveId),
    quantizeMeters(v[2], primitiveId),
  ];
}

function normalizeRotation(rotation: Vec3 | undefined, primitiveId: string): Vec3 | undefined {
  if (rotation === undefined) {
    return undefined;
  }
  if (!Array.isArray(rotation) || rotation.length !== 3) {
    throw new GeometryValidationError(
      primitiveId,
      'INVALID_ROTATION',
      `Rotation on "${primitiveId}" must be a 3-element [rx, ry, rz] tuple in radians`
    );
  }
  return [
    normalizeAngleRad(rotation[0], primitiveId),
    normalizeAngleRad(rotation[1], primitiveId),
    normalizeAngleRad(rotation[2], primitiveId),
  ];
}

function normalizePivot(pivot: Vec3 | undefined, primitiveId: string): Vec3 | undefined {
  if (pivot === undefined) {
    return undefined;
  }
  return normalizeVec3Meters(pivot, primitiveId, 'pivot');
}

export function signedArea2D(points: Array<[number, number]>): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    sum += x1 * y2 - x2 * y1;
  }
  return sum * 0.5;
}

function dist2D(a: [number, number], b: [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function validatePointLoop(
  points: Array<[number, number]>,
  wantCCW: boolean,
  primitiveId: string
): Array<[number, number]> {
  if (points.length < 3) {
    throw new GeometryValidationError(
      primitiveId,
      'DEGENERATE_POLYGON',
      `Polygon loop on "${primitiveId}" requires at least 3 vertices`
    );
  }
  const qPts: Array<[number, number]> = points.map(([x, y]) => [
    quantizeMeters(x, primitiveId),
    quantizeMeters(y, primitiveId),
  ]);

  for (let i = 0; i < qPts.length; i++) {
    const len = dist2D(qPts[i], qPts[(i + 1) % qPts.length]);
    if (len < MIN_CURVE_METERS) {
      throw new GeometryValidationError(
        primitiveId,
        'SHORT_CURVE',
        `Polygon edge ${i} on "${primitiveId}" is ${len.toFixed(4)}m (< ${MIN_CURVE_METERS}m)`
      );
    }
  }

  if (hasPolygonSelfIntersection(qPts)) {
    throw new GeometryValidationError(
      primitiveId,
      'SELF_INTERSECTING_POLYGON',
      `Polygon loop on "${primitiveId}" has self-intersecting edges`
    );
  }

  const area = signedArea2D(qPts);
  if (Math.abs(area) < MIN_CURVE_METERS * MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      primitiveId,
      'ZERO_AREA',
      `Polygon loop on "${primitiveId}" has near-zero area`
    );
  }

  const isCCW = area > 0;
  if (isCCW !== wantCCW) {
    return [...qPts].reverse();
  }
  return qPts;
}

function normalizeLoop2D(loop: Loop2D, primitiveId: string, wantCCW = false): Loop2D {
  if (loop.type === 'points') {
    return {
      type: 'points',
      points: validatePointLoop(loop.points, wantCCW, primitiveId),
    };
  }
  if (loop.type === 'circle') {
    const r = quantizeMeters(loop.radius, primitiveId);
    if (r < MIN_CURVE_METERS) {
      throw new GeometryValidationError(
        primitiveId,
        'SHORT_RADIUS',
        `Circle loop radius ${r}m on "${primitiveId}" is below ${MIN_CURVE_METERS}m`
      );
    }
    return {
      type: 'circle',
      cx: quantizeMeters(loop.cx, primitiveId),
      cy: quantizeMeters(loop.cy, primitiveId),
      radius: r,
    };
  }

  const rMinor = quantizeMeters(loop.rMinor, primitiveId);
  const halfStraight = quantizeMeters(loop.halfStraight, primitiveId);
  const cx = quantizeMeters(loop.cx, primitiveId);
  const cy = quantizeMeters(loop.cy, primitiveId);

  if (rMinor < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      primitiveId,
      'SHORT_RADIUS',
      `Stadium loop radius ${rMinor}m on "${primitiveId}" is below ${MIN_CURVE_METERS}m`
    );
  }
  if (halfStraight < 0.0015) {
    return { type: 'circle', cx, cy, radius: rMinor };
  }
  return {
    type: 'stadium',
    cx,
    cy,
    rMinor,
    halfStraight,
    orientation: loop.orientation,
  };
}

function computeLoop2DMaxRadiusFromOrigin(loop: Loop2D): number {
  if (loop.type === 'circle') {
    return Math.hypot(loop.cx, loop.cy) + loop.radius;
  }
  if (loop.type === 'stadium') {
    return Math.hypot(loop.cx, loop.cy) + loop.halfStraight + loop.rMinor;
  }
  let maxR = 0;
  for (const [x, y] of loop.points) {
    const r = Math.hypot(x, y);
    if (r > maxR) maxR = r;
  }
  return maxR;
}

export const FORBIDDEN_REVIT_NAME_CHARS = /[\\:{}[\]|;<>?`~]/;

export function hasForbiddenRevitChars(name: string): boolean {
  return FORBIDDEN_REVIT_NAME_CHARS.test(name);
}

export function sanitizeRevitName(raw: string, fallback = 'MuebleGen'): string {
  const cleaned = raw.replace(/[\\:{}[\]|;<>?`~\r\n\t]+/g, '_').trim();
  return cleaned || fallback;
}

function normalizeSubcategory(
  subcategory: string | undefined,
  elementId: string
): string | undefined {
  if (subcategory === undefined) {
    return undefined;
  }
  const trimmed = subcategory.trim();
  if (!trimmed || FORBIDDEN_REVIT_NAME_CHARS.test(trimmed)) {
    throw new GeometryValidationError(
      elementId,
      'INVALID_SUBCATEGORY',
      `Invalid subcategory "${subcategory}" on "${elementId}"`
    );
  }
  return trimmed;
}

export function normalizeSymbolicLine(s: SymbolicLine2D): SymbolicLine2D {
  const z = quantizeMeters(s.z ?? 0, s.id);
  const subcategory = normalizeSubcategory(s.subcategory, s.id);

  if (s.kind === 'line') {
    const x1 = quantizeMeters(s.x1, s.id);
    const y1 = quantizeMeters(s.y1, s.id);
    const x2 = quantizeMeters(s.x2, s.id);
    const y2 = quantizeMeters(s.y2, s.id);
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < MIN_CURVE_METERS) {
      throw new GeometryValidationError(
        s.id,
        'SHORT_CURVE',
        `Symbolic line "${s.id}" length ${len.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
      );
    }
    return {
      ...s,
      x1,
      y1,
      x2,
      y2,
      z,
      ...(subcategory !== undefined ? { subcategory } : {}),
    };
  }

  const cx = quantizeMeters(s.cx, s.id);
  const cy = quantizeMeters(s.cy, s.id);
  const radius = quantizeMeters(s.radius, s.id);
  if (radius < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      s.id,
      'SHORT_RADIUS',
      `Symbolic arc "${s.id}" radius ${radius}m is below ${MIN_CURVE_METERS}m`
    );
  }
  if (!Number.isFinite(s.angIni) || !Number.isFinite(s.angFin)) {
    throw new GeometryValidationError(
      s.id,
      'NON_FINITE',
      `Non-finite arc angles on symbolic arc "${s.id}"`
    );
  }
  const sweep = s.angFin - s.angIni;
  if (sweep < 0.05 || sweep > 1.95 * Math.PI) {
    throw new GeometryValidationError(
      s.id,
      'INVALID_ARC_SWEEP',
      `Symbolic arc "${s.id}" sweep ${sweep.toFixed(4)} rad must lie in [0.05, ${(1.95 * Math.PI).toFixed(4)}]`
    );
  }
  const chordAngle = sweep > Math.PI ? sweep / 4 : sweep / 2;
  const chord = 2 * radius * Math.sin(chordAngle);
  if (chord < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      s.id,
      'SHORT_ARC_CHORD',
      `Symbolic arc "${s.id}" chord ${chord.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
    );
  }
  return {
    ...s,
    cx,
    cy,
    radius,
    z,
    ...(subcategory !== undefined ? { subcategory } : {}),
  };
}

const VALID_PROFILE_LOCATIONS = new Set<SweepProfilePlaneLocation>(['start', 'mid', 'end']);

function normalizeRevolvePrimitive(
  p: RevolvePrimitive,
  common: {
    subcategory?: string;
    rotation?: Vec3;
    pivot?: Vec3;
  }
): RevolvePrimitive {
  const profile = validatePointLoop(p.profile, true, p.id);

  let maxR = -Infinity;
  let minH = Infinity;
  let maxH = -Infinity;
  const clampedProfile: Vec2[] = profile.map(([r, h]) => {
    if (r < -1e-6) {
      throw new GeometryValidationError(
        p.id,
        'NEGATIVE_REVOLVE_RADIUS',
        `Revolve "${p.id}" profile contains negative radius ${r}m (must stay on r >= 0 half-plane)`
      );
    }
    const safeR = r < 0 ? 0 : r;
    if (safeR > maxR) maxR = safeR;
    if (h < minH) minH = h;
    if (h > maxH) maxH = h;
    return [safeR, h];
  });

  if (maxR < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      p.id,
      'SHORT_RADIUS',
      `Revolve "${p.id}" max profile radius ${maxR.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
    );
  }
  if (maxH - minH < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      p.id,
      'SHORT_HEIGHT',
      `Revolve "${p.id}" profile axial span ${(maxH - minH).toFixed(4)}m is below ${MIN_CURVE_METERS}m`
    );
  }

  const axisOrigin = normalizeVec3Meters(p.axisOrigin, p.id, 'axisOrigin');

  const rawDir: Vec3 = p.axisDirection ?? [0, 0, 1];
  if (!Array.isArray(rawDir) || rawDir.length !== 3 || !rawDir.every(Number.isFinite)) {
    throw new GeometryValidationError(
      p.id,
      'INVALID_REVOLVE_AXIS',
      `Revolve "${p.id}" axisDirection must be a finite 3-element vector`
    );
  }
  const normDir = normalize3(rawDir);
  if (!normDir) {
    throw new GeometryValidationError(
      p.id,
      'ZERO_REVOLVE_AXIS',
      `Revolve "${p.id}" axisDirection cannot be a zero-length vector`
    );
  }
  const axisDirection: Vec3 = [
    quantizeUnitComponent(normDir[0], p.id),
    quantizeUnitComponent(normDir[1], p.id),
    quantizeUnitComponent(normDir[2], p.id),
  ];

  const startAngle = normalizeAngleRad(p.startAngle ?? 0, p.id);
  const rawAngle = normalizeAngleRad(p.angle, p.id);
  const twoPi = 2 * Math.PI;
  if (rawAngle < 0.05 || rawAngle > twoPi + 1e-6) {
    throw new GeometryValidationError(
      p.id,
      'INVALID_REVOLVE_ANGLE',
      `Revolve "${p.id}" angle ${rawAngle.toFixed(4)} rad must lie in [0.05, ${twoPi.toFixed(4)}]`
    );
  }
  const angle = rawAngle > twoPi ? twoPi : rawAngle;
  const arcLen = maxR * angle;
  if (arcLen < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      p.id,
      'SHORT_ARC_CHORD',
      `Revolve "${p.id}" outer swept arc length ${arcLen.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
    );
  }

  return {
    ...p,
    profile: clampedProfile,
    axisOrigin,
    axisDirection,
    angle,
    ...(p.startAngle !== undefined ? { startAngle } : {}),
    ...(common.subcategory !== undefined ? { subcategory: common.subcategory } : {}),
    ...(common.rotation !== undefined ? { rotation: common.rotation } : {}),
    ...(common.pivot !== undefined ? { pivot: common.pivot } : {}),
  };
}

function normalizeSweepPrimitive(
  p: SweepPrimitive,
  common: {
    subcategory?: string;
    rotation?: Vec3;
    pivot?: Vec3;
  }
): SweepPrimitive {
  if (
    p.profilePlaneLocation !== undefined &&
    !VALID_PROFILE_LOCATIONS.has(p.profilePlaneLocation)
  ) {
    throw new GeometryValidationError(
      p.id,
      'INVALID_SWEEP_PROFILE_LOCATION',
      `Sweep "${p.id}" profilePlaneLocation "${String(p.profilePlaneLocation)}" is invalid`
    );
  }

  const profile = normalizeLoop2D(p.profile, p.id, true);
  const profileMaxR = computeLoop2DMaxRadiusFromOrigin(profile);

  if (!Array.isArray(p.path) || p.path.length === 0) {
    throw new GeometryValidationError(
      p.id,
      'EMPTY_SWEEP_PATH',
      `Sweep "${p.id}" requires at least 1 path segment`
    );
  }

  const normalizedPath: SweepPathSegment[] = [];
  let prevEnd: Vec3 | null = null;
  let prevEndTangent: Vec3 | null = null;

  for (let i = 0; i < p.path.length; i++) {
    const seg = p.path[i];
    if (seg.kind === 'line') {
      let start = normalizeVec3Meters(seg.start, p.id, `path[${i}].start`);
      const end = normalizeVec3Meters(seg.end, p.id, `path[${i}].end`);

      if (prevEnd !== null) {
        const gap = dist3(prevEnd, start);
        if (gap > 0.001) {
          throw new GeometryValidationError(
            p.id,
            'DISCONTINUOUS_SWEEP_PATH',
            `Sweep "${p.id}" path segment ${i} start is ${gap.toFixed(4)}m away from previous end`
          );
        }
        start = prevEnd;
      }

      const len = dist3(start, end);
      if (len < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_CURVE',
          `Sweep "${p.id}" line segment ${i} length ${len.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
        );
      }

      const tangent = scale3(sub3(end, start), 1 / len);
      if (prevEndTangent !== null && dot3(prevEndTangent, tangent) < -0.999) {
        throw new GeometryValidationError(
          p.id,
          'SWEEP_SELF_INTERSECTION',
          `Sweep "${p.id}" path reverses 180° onto itself at segment ${i}`
        );
      }

      normalizedPath.push({ kind: 'line', start, end });
      prevEnd = end;
      prevEndTangent = tangent;
    } else if (seg.kind === 'arc') {
      let start = normalizeVec3Meters(seg.start, p.id, `path[${i}].start`);
      const mid = normalizeVec3Meters(seg.mid, p.id, `path[${i}].mid`);
      const end = normalizeVec3Meters(seg.end, p.id, `path[${i}].end`);

      if (prevEnd !== null) {
        const gap = dist3(prevEnd, start);
        if (gap > 0.001) {
          throw new GeometryValidationError(
            p.id,
            'DISCONTINUOUS_SWEEP_PATH',
            `Sweep "${p.id}" arc segment ${i} start is ${gap.toFixed(4)}m away from previous end`
          );
        }
        start = prevEnd;
      }

      if (
        dist3(start, mid) < MIN_CURVE_METERS ||
        dist3(mid, end) < MIN_CURVE_METERS ||
        dist3(start, end) < MIN_CURVE_METERS
      ) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_CURVE',
          `Sweep "${p.id}" arc segment ${i} chords must be >= ${MIN_CURVE_METERS}m`
        );
      }

      const arc = computeArc3D(start, mid, end);
      if (!arc) {
        throw new GeometryValidationError(
          p.id,
          'INVALID_SWEEP_ARC',
          `Sweep "${p.id}" arc segment ${i} points are collinear or degenerate`
        );
      }
      if (arc.radius < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_RADIUS',
          `Sweep "${p.id}" arc segment ${i} radius ${arc.radius.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
        );
      }
      if (arc.sweepAngle < 0.05 || arc.sweepAngle > 2 * Math.PI - 0.05) {
        throw new GeometryValidationError(
          p.id,
          'INVALID_ARC_SWEEP',
          `Sweep "${p.id}" arc segment ${i} sweep ${arc.sweepAngle.toFixed(4)} rad is out of valid B-Rep range`
        );
      }
      if (arc.arcLength < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_ARC_CHORD',
          `Sweep "${p.id}" arc segment ${i} length ${arc.arcLength.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
        );
      }
      if (profileMaxR >= arc.radius - 1e-4) {
        throw new GeometryValidationError(
          p.id,
          'SWEEP_SELF_INTERSECTION',
          `Sweep "${p.id}" profile radius (${profileMaxR.toFixed(4)}m) >= arc bend radius (${arc.radius.toFixed(4)}m) on segment ${i}`
        );
      }
      if (prevEndTangent !== null && dot3(prevEndTangent, arc.startTangent) < -0.999) {
        throw new GeometryValidationError(
          p.id,
          'SWEEP_SELF_INTERSECTION',
          `Sweep "${p.id}" path reverses 180° onto itself at arc segment ${i}`
        );
      }

      normalizedPath.push({ kind: 'arc', start, mid, end });
      prevEnd = end;
      prevEndTangent = arc.endTangent;
    } else {
      throw new GeometryValidationError(
        p.id,
        'INVALID_SWEEP_SEGMENT',
        `Sweep "${p.id}" has unsupported path segment kind`
      );
    }
  }

  return {
    ...p,
    profile,
    path: normalizedPath,
    ...(common.subcategory !== undefined ? { subcategory: common.subcategory } : {}),
    ...(common.rotation !== undefined ? { rotation: common.rotation } : {}),
    ...(common.pivot !== undefined ? { pivot: common.pivot } : {}),
  };
}

function normalizeBlendPrimitive(
  p: BlendPrimitive,
  zIni: number,
  zFin: number,
  common: {
    subcategory?: string;
    rotation?: Vec3;
    pivot?: Vec3;
  }
): BlendPrimitive {
  const bottomProfile = normalizeLoop2D(p.bottomProfile, p.id, true);
  const topProfile = normalizeLoop2D(p.topProfile, p.id, true);

  let topOffset: Vec2 | undefined;
  if (p.topOffset !== undefined) {
    if (!Array.isArray(p.topOffset) || p.topOffset.length !== 2) {
      throw new GeometryValidationError(
        p.id,
        'INVALID_TOP_OFFSET',
        `Blend "${p.id}" topOffset must be a 2-element [dx, dy] tuple`
      );
    }
    topOffset = [
      quantizeMeters(p.topOffset[0], p.id),
      quantizeMeters(p.topOffset[1], p.id),
    ];
  }

  return {
    ...p,
    bottomProfile,
    topProfile,
    zIni,
    zFin,
    ...(topOffset !== undefined ? { topOffset } : {}),
    ...(common.subcategory !== undefined ? { subcategory: common.subcategory } : {}),
    ...(common.rotation !== undefined ? { rotation: common.rotation } : {}),
    ...(common.pivot !== undefined ? { pivot: common.pivot } : {}),
  };
}

export function normalizePrimitive(p: SolidPrimitive): SolidPrimitive {
  const subcategory = normalizeSubcategory(p.subcategory, p.id);
  const rotation = normalizeRotation(p.rotation, p.id);
  const pivot = normalizePivot(p.pivot, p.id);
  const common = { subcategory, rotation, pivot };
  const commonSpread = {
    ...(subcategory !== undefined ? { subcategory } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(pivot !== undefined ? { pivot } : {}),
  };

  if (p.kind === 'revolve') {
    return normalizeRevolvePrimitive(p, common);
  }
  if (p.kind === 'sweep') {
    return normalizeSweepPrimitive(p, common);
  }

  const isHorizontalCyl = p.kind === 'cylinder' && (p.axis === 'X' || p.axis === 'Y');
  const zIni = isHorizontalCyl ? 0 : quantizeMeters(p.zIni, p.id);
  const zFin = isHorizontalCyl ? 0 : quantizeMeters(p.zFin, p.id);
  if (!isHorizontalCyl && zFin - zIni < MIN_CURVE_METERS) {
    throw new GeometryValidationError(
      p.id,
      'SHORT_HEIGHT',
      `Extrusion height ${(zFin - zIni).toFixed(4)}m on "${p.id}" is below ${MIN_CURVE_METERS}m`
    );
  }

  switch (p.kind) {
    case 'box': {
      const x1 = quantizeMeters(p.x1, p.id);
      const y1 = quantizeMeters(p.y1, p.id);
      const x2 = quantizeMeters(p.x2, p.id);
      const y2 = quantizeMeters(p.y2, p.id);
      if (x2 - x1 < MIN_CURVE_METERS || y2 - y1 < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_BOX_DIM',
          `Box "${p.id}" spans (${(x2 - x1).toFixed(4)}m x ${(y2 - y1).toFixed(4)}m) below ${MIN_CURVE_METERS}m`
        );
      }
      return { ...p, x1, y1, x2, y2, zIni, zFin, ...commonSpread };
    }
    case 'cylinder': {
      const axis = p.axis ?? 'Z';
      const radius = quantizeMeters(p.radius, p.id);
      if (radius < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_RADIUS',
          `Cylinder "${p.id}" radius ${radius}m is below ${MIN_CURVE_METERS}m`
        );
      }
      if (axis === 'X') {
        const xIni = quantizeMeters(p.xIni ?? p.cx - 0.1, p.id);
        const xFin = quantizeMeters(p.xFin ?? p.cx + 0.1, p.id);
        if (xFin - xIni < MIN_CURVE_METERS) {
          throw new GeometryValidationError(
            p.id,
            'SHORT_HEIGHT',
            `Horizontal X cylinder length ${(xFin - xIni).toFixed(4)}m on "${p.id}" is below ${MIN_CURVE_METERS}m`
          );
        }
        const fallbackCz =
          Number.isFinite(p.zIni) && Number.isFinite(p.zFin) ? (p.zIni + p.zFin) * 0.5 : 0;
        const cz = quantizeMeters(p.cz ?? fallbackCz, p.id);
        const cy = quantizeMeters(p.cy, p.id);
        const cx = quantizeMeters((xIni + xFin) * 0.5, p.id);
        return {
          ...p,
          axis: 'X',
          cx,
          cy,
          cz,
          xIni,
          xFin,
          radius,
          zIni: quantizeMeters(cz - radius, p.id),
          zFin: quantizeMeters(cz + radius, p.id),
          ...commonSpread,
        };
      }
      if (axis === 'Y') {
        const yIni = quantizeMeters(p.yIni ?? p.cy - 0.1, p.id);
        const yFin = quantizeMeters(p.yFin ?? p.cy + 0.1, p.id);
        if (yFin - yIni < MIN_CURVE_METERS) {
          throw new GeometryValidationError(
            p.id,
            'SHORT_HEIGHT',
            `Horizontal Y cylinder length ${(yFin - yIni).toFixed(4)}m on "${p.id}" is below ${MIN_CURVE_METERS}m`
          );
        }
        const fallbackCz =
          Number.isFinite(p.zIni) && Number.isFinite(p.zFin) ? (p.zIni + p.zFin) * 0.5 : 0;
        const cz = quantizeMeters(p.cz ?? fallbackCz, p.id);
        const cx = quantizeMeters(p.cx, p.id);
        const cy = quantizeMeters((yIni + yFin) * 0.5, p.id);
        return {
          ...p,
          axis: 'Y',
          cx,
          cy,
          cz,
          yIni,
          yFin,
          radius,
          zIni: quantizeMeters(cz - radius, p.id),
          zFin: quantizeMeters(cz + radius, p.id),
          ...commonSpread,
        };
      }
      const cx = quantizeMeters(p.cx, p.id);
      const cy = quantizeMeters(p.cy, p.id);
      return { ...p, cx, cy, radius, zIni, zFin, ...commonSpread };
    }
    case 'polygon': {
      const outer = validatePointLoop(p.outer, true, p.id);
      const holes = p.holes?.map((h) => normalizeLoop2D(h, p.id, false));
      return { ...p, outer, holes, zIni, zFin, ...commonSpread };
    }
    case 'stadium': {
      const cx = quantizeMeters(p.cx, p.id);
      const cy = quantizeMeters(p.cy, p.id);
      const rMinor = quantizeMeters(p.rMinor, p.id);
      const rawHalfStraight = quantizeMeters(p.halfStraight, p.id);
      if (rMinor < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_RADIUS',
          `Stadium "${p.id}" rMinor ${rMinor}m is below ${MIN_CURVE_METERS}m`
        );
      }
      const halfStraight = rawHalfStraight < 0.0015 ? 0 : rawHalfStraight;
      let innerHole = p.innerHole;
      if (innerHole) {
        const ir = quantizeMeters(innerHole.rMinor, p.id);
        const ih = quantizeMeters(innerHole.halfStraight, p.id);
        if (ir < MIN_CURVE_METERS || rMinor - ir < MIN_CURVE_METERS) {
          throw new GeometryValidationError(
            p.id,
            'INVALID_INNER_STADIUM',
            `Stadium "${p.id}" innerHole clearance violates ${MIN_CURVE_METERS}m`
          );
        }
        innerHole = { rMinor: ir, halfStraight: ih < 0.0015 ? 0 : ih };
      }
      return { ...p, cx, cy, rMinor, halfStraight, innerHole, zIni, zFin, ...commonSpread };
    }
    case 'arc_band': {
      const cx = quantizeMeters(p.cx, p.id);
      const cy = quantizeMeters(p.cy, p.id);
      const rInt = quantizeMeters(p.rInt, p.id);
      const rExt = quantizeMeters(p.rExt, p.id);
      if (!Number.isFinite(p.angIni) || !Number.isFinite(p.angFin)) {
        throw new GeometryValidationError(p.id, 'NON_FINITE', `Non-finite arc angles on "${p.id}"`);
      }
      const sweep = p.angFin - p.angIni;
      if (sweep < 0.05 || sweep > 1.95 * Math.PI) {
        throw new GeometryValidationError(
          p.id,
          'INVALID_ARC_SWEEP',
          `Arc band "${p.id}" sweep ${sweep.toFixed(4)} rad must lie in [0.05, ${(1.95 * Math.PI).toFixed(4)}]`
        );
      }
      if (rInt < MIN_CURVE_METERS || rExt - rInt < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'INVALID_ARC_RADII',
          `Arc band "${p.id}" radii rInt=${rInt}, rExt=${rExt} violate ${MIN_CURVE_METERS}m`
        );
      }
      const chordAngle = sweep > Math.PI ? sweep / 4 : sweep / 2;
      const innerChord = 2 * rInt * Math.sin(chordAngle);
      if (innerChord < MIN_CURVE_METERS) {
        throw new GeometryValidationError(
          p.id,
          'SHORT_ARC_CHORD',
          `Arc band "${p.id}" inner chord ${innerChord.toFixed(4)}m is below ${MIN_CURVE_METERS}m`
        );
      }
      return { ...p, cx, cy, rInt, rExt, zIni, zFin, ...commonSpread };
    }
    case 'blend':
      return normalizeBlendPrimitive(p, zIni, zFin, common);
  }
}

function sampleLoop2DOutline(loop: Loop2D, segments = 32): Vec2[] {
  if (loop.type === 'points') {
    return loop.points;
  }
  if (loop.type === 'circle') {
    const pts: Vec2[] = [];
    for (let i = 0; i < segments; i++) {
      const a = (2 * Math.PI * i) / segments;
      pts.push([loop.cx + loop.radius * Math.cos(a), loop.cy + loop.radius * Math.sin(a)]);
    }
    return pts;
  }
  if (loop.halfStraight < 0.0015) {
    return sampleLoop2DOutline({ type: 'circle', cx: loop.cx, cy: loop.cy, radius: loop.rMinor }, segments);
  }
  const arcSteps = Math.max(8, Math.round(segments / 2));
  const pts: Vec2[] = [];
  if (loop.orientation === 'H') {
    for (let i = 0; i <= arcSteps; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / arcSteps;
      pts.push([
        loop.cx + loop.halfStraight + loop.rMinor * Math.cos(a),
        loop.cy + loop.rMinor * Math.sin(a),
      ]);
    }
    for (let i = 0; i <= arcSteps; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / arcSteps;
      pts.push([
        loop.cx - loop.halfStraight + loop.rMinor * Math.cos(a),
        loop.cy + loop.rMinor * Math.sin(a),
      ]);
    }
  } else {
    for (let i = 0; i <= arcSteps; i++) {
      const a = (Math.PI * i) / arcSteps;
      pts.push([
        loop.cx + loop.rMinor * Math.cos(a),
        loop.cy + loop.halfStraight + loop.rMinor * Math.sin(a),
      ]);
    }
    for (let i = 0; i <= arcSteps; i++) {
      const a = Math.PI + (Math.PI * i) / arcSteps;
      pts.push([
        loop.cx + loop.rMinor * Math.cos(a),
        loop.cy - loop.halfStraight + loop.rMinor * Math.sin(a),
      ]);
    }
  }
  return pts;
}

function computeLoop2DBounds(loop: Loop2D, offsetX = 0, offsetY = 0): [number, number, number, number] {
  if (loop.type === 'circle') {
    return [
      loop.cx + offsetX - loop.radius,
      loop.cx + offsetX + loop.radius,
      loop.cy + offsetY - loop.radius,
      loop.cy + offsetY + loop.radius,
    ];
  }
  if (loop.type === 'stadium') {
    const extX = loop.orientation === 'H' ? loop.halfStraight + loop.rMinor : loop.rMinor;
    const extY = loop.orientation === 'V' ? loop.halfStraight + loop.rMinor : loop.rMinor;
    return [
      loop.cx + offsetX - extX,
      loop.cx + offsetX + extX,
      loop.cy + offsetY - extY,
      loop.cy + offsetY + extY,
    ];
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of loop.points) {
    const px = x + offsetX;
    const py = y + offsetY;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  return [minX, maxX, minY, maxY];
}

function expandBoundsWith3DArc(
  bounds: [number, number, number, number, number, number],
  center: Vec3,
  radius: number,
  u: Vec3,
  v: Vec3,
  startAngle: number,
  endAngle: number
): void {
  const twoPi = 2 * Math.PI;
  const fullCircle = endAngle - startAngle >= twoPi - 1e-6;

  for (let axis = 0; axis < 3; axis++) {
    const a = radius * u[axis];
    const b = radius * v[axis];
    const amp = Math.hypot(a, b);
    const c = center[axis];
    if (amp < 1e-10) {
      if (c < bounds[axis * 2]) bounds[axis * 2] = c;
      if (c > bounds[axis * 2 + 1]) bounds[axis * 2 + 1] = c;
      continue;
    }
    if (fullCircle) {
      const lo = c - amp;
      const hi = c + amp;
      if (lo < bounds[axis * 2]) bounds[axis * 2] = lo;
      if (hi > bounds[axis * 2 + 1]) bounds[axis * 2 + 1] = hi;
      continue;
    }

    const candidates = [startAngle, endAngle];
    const phi = Math.atan2(b, a);
    const baseK = Math.floor((startAngle - phi) / Math.PI) - 1;
    for (let k = baseK; k <= baseK + 6; k++) {
      const theta = phi + k * Math.PI;
      if (theta >= startAngle - 1e-9 && theta <= endAngle + 1e-9) {
        candidates.push(theta);
      }
    }

    for (const th of candidates) {
      const val = c + a * Math.cos(th) + b * Math.sin(th);
      if (val < bounds[axis * 2]) bounds[axis * 2] = val;
      if (val > bounds[axis * 2 + 1]) bounds[axis * 2 + 1] = val;
    }
  }
}

function computeRevolveBounds(
  p: RevolvePrimitive,
  rotation?: Vec3,
  pivot?: Vec3
): Bounds3D {
  const basis = computeOrthonormalBasis(p.axisDirection ?? [0, 0, 1]) ?? {
    u: [1, 0, 0] as Vec3,
    v: [0, 1, 0] as Vec3,
    w: [0, 0, 1] as Vec3,
  };
  const useRot = hasNonZeroRotation(rotation) && pivot !== undefined;
  const mat = useRot ? buildRotationMatrixZYX(rotation) : null;
  const origin = useRot ? rotatePoint3D(p.axisOrigin, rotation, pivot) : p.axisOrigin;
  const u = mat ? applyMat3(mat, basis.u) : basis.u;
  const v = mat ? applyMat3(mat, basis.v) : basis.v;
  const w = mat ? applyMat3(mat, basis.w) : basis.w;

  const startAngle = p.startAngle ?? 0;
  const endAngle = startAngle + p.angle;
  const bounds: [number, number, number, number, number, number] = [
    Infinity,
    -Infinity,
    Infinity,
    -Infinity,
    Infinity,
    -Infinity,
  ];

  for (const [r, h] of p.profile) {
    const center = add3(origin, scale3(w, h));
    expandBoundsWith3DArc(bounds, center, r, u, v, startAngle, endAngle);
  }

  return [
    quantizeMeters(bounds[0], p.id),
    quantizeMeters(bounds[1], p.id),
    quantizeMeters(bounds[2], p.id),
    quantizeMeters(bounds[3], p.id),
    quantizeMeters(bounds[4], p.id),
    quantizeMeters(bounds[5], p.id),
  ];
}

function sampleSweepSurfacePoints(p: SweepPrimitive): Vec3[] {
  const profilePts = sampleLoop2DOutline(p.profile, 32);
  const pathSamples: Array<{ pos: Vec3; tan: Vec3 }> = [];

  for (const seg of p.path) {
    if (seg.kind === 'line') {
      const tan = normalize3(sub3(seg.end, seg.start)) ?? [0, 0, 1];
      pathSamples.push({ pos: seg.start, tan });
      pathSamples.push({ pos: seg.end, tan });
    } else {
      const arc = computeArc3D(seg.start, seg.mid, seg.end);
      if (!arc) {
        const tan = normalize3(sub3(seg.end, seg.start)) ?? [0, 0, 1];
        pathSamples.push({ pos: seg.start, tan }, { pos: seg.mid, tan }, { pos: seg.end, tan });
      } else {
        const steps = 24;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pathSamples.push({
            pos: evaluateArc3DPoint(arc, t),
            tan: evaluateArc3DTangent(arc, t),
          });
        }
      }
    }
  }

  if (pathSamples.length === 0) return [];

  const firstBasis = computeOrthonormalBasis(pathSamples[0].tan) ?? {
    u: [1, 0, 0] as Vec3,
    v: [0, 1, 0] as Vec3,
    w: [0, 0, 1] as Vec3,
  };
  let currN: Vec3 = firstBasis.u;
  let currB: Vec3 = firstBasis.v;

  const out: Vec3[] = [];
  for (let i = 0; i < pathSamples.length; i++) {
    const { pos, tan } = pathSamples[i];
    if (i > 0) {
      // Parallel-transport frame onto plane orthogonal to current tangent
      const proj = dot3(currN, tan);
      const orthoN = sub3(currN, scale3(tan, proj));
      const nextN = normalize3(orthoN);
      if (nextN) {
        currN = nextN;
        currB = cross3(tan, currN);
      } else {
        const fallback = computeOrthonormalBasis(tan);
        if (fallback) {
          currN = fallback.u;
          currB = fallback.v;
        }
      }
    }
    for (const [uVal, vVal] of profilePts) {
      out.push(add3(pos, add3(scale3(currN, uVal), scale3(currB, vVal))));
    }
  }
  return out;
}

function computePoints3DBounds(
  points: ReadonlyArray<Vec3>,
  primitiveId: string,
  rotation?: Vec3,
  pivot?: Vec3
): Bounds3D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const useRot = hasNonZeroRotation(rotation) && pivot !== undefined;
  const mat = useRot ? buildRotationMatrixZYX(rotation) : null;

  for (const pt of points) {
    const p = mat && pivot ? add3(pivot, applyMat3(mat, sub3(pt, pivot))) : pt;
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
    if (p[2] < minZ) minZ = p[2];
    if (p[2] > maxZ) maxZ = p[2];
  }

  if (!Number.isFinite(minX)) {
    return [0, 0, 0, 0, 0, 0];
  }
  return [
    quantizeMeters(minX, primitiveId),
    quantizeMeters(maxX, primitiveId),
    quantizeMeters(minY, primitiveId),
    quantizeMeters(maxY, primitiveId),
    quantizeMeters(minZ, primitiveId),
    quantizeMeters(maxZ, primitiveId),
  ];
}

export function computeUnrotatedPrimitiveBounds(p: SolidPrimitive): Bounds3D {
  switch (p.kind) {
    case 'box':
      return [p.x1, p.x2, p.y1, p.y2, p.zIni, p.zFin];
    case 'cylinder': {
      const axis = p.axis ?? 'Z';
      if (axis === 'X') {
        const x1 = p.xIni ?? p.cx - 0.1;
        const x2 = p.xFin ?? p.cx + 0.1;
        const cz = p.cz ?? (p.zIni + p.zFin) * 0.5;
        return [x1, x2, p.cy - p.radius, p.cy + p.radius, cz - p.radius, cz + p.radius];
      }
      if (axis === 'Y') {
        const y1 = p.yIni ?? p.cy - 0.1;
        const y2 = p.yFin ?? p.cy + 0.1;
        const cz = p.cz ?? (p.zIni + p.zFin) * 0.5;
        return [p.cx - p.radius, p.cx + p.radius, y1, y2, cz - p.radius, cz + p.radius];
      }
      return [
        p.cx - p.radius,
        p.cx + p.radius,
        p.cy - p.radius,
        p.cy + p.radius,
        p.zIni,
        p.zFin,
      ];
    }
    case 'polygon': {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of p.outer) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return [minX, maxX, minY, maxY, p.zIni, p.zFin];
    }
    case 'stadium': {
      const extX = p.orientation === 'H' ? p.halfStraight + p.rMinor : p.rMinor;
      const extY = p.orientation === 'V' ? p.halfStraight + p.rMinor : p.rMinor;
      return [p.cx - extX, p.cx + extX, p.cy - extY, p.cy + extY, p.zIni, p.zFin];
    }
    case 'arc_band': {
      const candidateAngles = [p.angIni, p.angFin];
      const baseTurn = Math.floor(p.angIni / (2 * Math.PI)) * 2 * Math.PI;
      for (let turn = -1; turn <= 2; turn++) {
        for (const card of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
          const a = baseTurn + turn * 2 * Math.PI + card;
          if (a >= p.angIni && a <= p.angFin) {
            candidateAngles.push(a);
          }
        }
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const a of candidateAngles) {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        for (const r of [p.rInt, p.rExt]) {
          const x = p.cx + r * ca;
          const y = p.cy + r * sa;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      return [
        quantizeMeters(minX, p.id),
        quantizeMeters(maxX, p.id),
        quantizeMeters(minY, p.id),
        quantizeMeters(maxY, p.id),
        p.zIni,
        p.zFin,
      ];
    }
    case 'revolve':
      return computeRevolveBounds(p);
    case 'sweep':
      return computePoints3DBounds(sampleSweepSurfacePoints(p), p.id);
    case 'blend': {
      const [bMinX, bMaxX, bMinY, bMaxY] = computeLoop2DBounds(p.bottomProfile, 0, 0);
      const ox = p.topOffset?.[0] ?? 0;
      const oy = p.topOffset?.[1] ?? 0;
      const [tMinX, tMaxX, tMinY, tMaxY] = computeLoop2DBounds(p.topProfile, ox, oy);
      return [
        quantizeMeters(Math.min(bMinX, tMinX), p.id),
        quantizeMeters(Math.max(bMaxX, tMaxX), p.id),
        quantizeMeters(Math.min(bMinY, tMinY), p.id),
        quantizeMeters(Math.max(bMaxY, tMaxY), p.id),
        p.zIni,
        p.zFin,
      ];
    }
  }
}

/**
 * Resolves the world-space 3D rotation pivot for a primitive:
 * returns explicit `p.pivot` when present, or the center of its unrotated bounding box.
 */
export function resolvePrimitivePivot(p: SolidPrimitive): Vec3 {
  if (p.pivot) {
    return p.pivot;
  }
  const [minX, maxX, minY, maxY, minZ, maxZ] = computeUnrotatedPrimitiveBounds(p);
  return [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5];
}

export function computePrimitiveBounds(p: SolidPrimitive): Bounds3D {
  if (!hasNonZeroRotation(p.rotation)) {
    return computeUnrotatedPrimitiveBounds(p);
  }

  const rotation = p.rotation;
  const pivot = resolvePrimitivePivot(p);

  switch (p.kind) {
    case 'box': {
      const corners: Vec3[] = [
        [p.x1, p.y1, p.zIni],
        [p.x2, p.y1, p.zIni],
        [p.x2, p.y2, p.zIni],
        [p.x1, p.y2, p.zIni],
        [p.x1, p.y1, p.zFin],
        [p.x2, p.y1, p.zFin],
        [p.x2, p.y2, p.zFin],
        [p.x1, p.y2, p.zFin],
      ];
      return computePoints3DBounds(corners, p.id, rotation, pivot);
    }
    case 'cylinder': {
      const axis = p.axis ?? 'Z';
      const mat = buildRotationMatrixZYX(rotation);
      let c1: Vec3;
      let c2: Vec3;
      let u: Vec3;
      let v: Vec3;
      if (axis === 'X') {
        const x1 = p.xIni ?? p.cx - 0.1;
        const x2 = p.xFin ?? p.cx + 0.1;
        const cz = p.cz ?? (p.zIni + p.zFin) * 0.5;
        c1 = [x1, p.cy, cz];
        c2 = [x2, p.cy, cz];
        u = [0, 1, 0];
        v = [0, 0, 1];
      } else if (axis === 'Y') {
        const y1 = p.yIni ?? p.cy - 0.1;
        const y2 = p.yFin ?? p.cy + 0.1;
        const cz = p.cz ?? (p.zIni + p.zFin) * 0.5;
        c1 = [p.cx, y1, cz];
        c2 = [p.cx, y2, cz];
        u = [1, 0, 0];
        v = [0, 0, 1];
      } else {
        c1 = [p.cx, p.cy, p.zIni];
        c2 = [p.cx, p.cy, p.zFin];
        u = [1, 0, 0];
        v = [0, 1, 0];
      }
      const rc1 = rotatePoint3D(c1, rotation, pivot);
      const rc2 = rotatePoint3D(c2, rotation, pivot);
      const ru = applyMat3(mat, u);
      const rv = applyMat3(mat, v);
      const b: [number, number, number, number, number, number] = [
        Infinity,
        -Infinity,
        Infinity,
        -Infinity,
        Infinity,
        -Infinity,
      ];
      expandBoundsWith3DArc(b, rc1, p.radius, ru, rv, 0, 2 * Math.PI);
      expandBoundsWith3DArc(b, rc2, p.radius, ru, rv, 0, 2 * Math.PI);
      return [
        quantizeMeters(b[0], p.id),
        quantizeMeters(b[1], p.id),
        quantizeMeters(b[2], p.id),
        quantizeMeters(b[3], p.id),
        quantizeMeters(b[4], p.id),
        quantizeMeters(b[5], p.id),
      ];
    }
    case 'polygon': {
      const pts: Vec3[] = [];
      for (const [x, y] of p.outer) {
        pts.push([x, y, p.zIni], [x, y, p.zFin]);
      }
      return computePoints3DBounds(pts, p.id, rotation, pivot);
    }
    case 'stadium': {
      const outline = sampleLoop2DOutline(
        {
          type: 'stadium',
          cx: p.cx,
          cy: p.cy,
          rMinor: p.rMinor,
          halfStraight: p.halfStraight,
          orientation: p.orientation,
        },
        36
      );
      const pts: Vec3[] = [];
      for (const [x, y] of outline) {
        pts.push([x, y, p.zIni], [x, y, p.zFin]);
      }
      return computePoints3DBounds(pts, p.id, rotation, pivot);
    }
    case 'arc_band': {
      const pts: Vec3[] = [];
      const segs = 32;
      for (let i = 0; i <= segs; i++) {
        const a = p.angIni + ((p.angFin - p.angIni) * i) / segs;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ex = p.cx + p.rExt * ca;
        const ey = p.cy + p.rExt * sa;
        const ix = p.cx + p.rInt * ca;
        const iy = p.cy + p.rInt * sa;
        pts.push([ex, ey, p.zIni], [ex, ey, p.zFin], [ix, iy, p.zIni], [ix, iy, p.zFin]);
      }
      return computePoints3DBounds(pts, p.id, rotation, pivot);
    }
    case 'revolve':
      return computeRevolveBounds(p, rotation, pivot);
    case 'sweep':
      return computePoints3DBounds(sampleSweepSurfacePoints(p), p.id, rotation, pivot);
    case 'blend': {
      const botPts = sampleLoop2DOutline(p.bottomProfile, 36);
      const topPts = sampleLoop2DOutline(p.topProfile, 36);
      const ox = p.topOffset?.[0] ?? 0;
      const oy = p.topOffset?.[1] ?? 0;
      const pts: Vec3[] = [];
      for (const [x, y] of botPts) {
        pts.push([x, y, p.zIni]);
      }
      for (const [x, y] of topPts) {
        pts.push([x + ox, y + oy, p.zFin]);
      }
      return computePoints3DBounds(pts, p.id, rotation, pivot);
    }
  }
}

export function computeBounds(
  primitives: SolidPrimitive[],
  isVisibleFn: (p: SolidPrimitive) => boolean = () => true,
  includeVoids = false
): Bounds3D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let any = false;

  for (const p of primitives) {
    if (!includeVoids && p.isVoid) continue;
    if (!isVisibleFn(p)) continue;
    any = true;
    const [px1, px2, py1, py2, pz1, pz2] = computePrimitiveBounds(p);
    if (px1 < minX) minX = px1;
    if (px2 > maxX) maxX = px2;
    if (py1 < minY) minY = py1;
    if (py2 > maxY) maxY = py2;
    if (pz1 < minZ) minZ = pz1;
    if (pz2 > maxZ) maxZ = pz2;
  }

  if (!any) {
    return [0, 0, 0, 0, 0, 0];
  }
  return [minX, maxX, minY, maxY, minZ, maxZ];
}

const VALID_ORIGIN_MODES = new Set<OriginMode>(['corner', 'back-center', 'center']);

const VALID_MEP_KINDS = new Set<MepConnectorKind>([
  'cold_water',
  'hot_water',
  'sanitary',
  'electrical',
  'data',
]);

const PIPE_MEP_KINDS = new Set<MepConnectorKind>(['cold_water', 'hot_water', 'sanitary']);

function normalizeMepConnector(
  conn: MepConnectorSpec,
  visIds: Set<string>,
  seenIds: Set<string>
): MepConnectorSpec {
  const id = conn.id.trim();
  if (!id) {
    throw new GeometryValidationError('connector', 'INVALID_CONNECTOR_ID', 'MEP connector id cannot be empty');
  }
  if (seenIds.has(id)) {
    throw new GeometryValidationError(id, 'DUPLICATE_CONNECTOR_ID', `Duplicate MEP connector id "${id}"`);
  }
  seenIds.add(id);

  if (!VALID_MEP_KINDS.has(conn.kind)) {
    throw new GeometryValidationError(id, 'INVALID_CONNECTOR_KIND', `Invalid MEP connector kind "${String(conn.kind)}"`);
  }

  if (conn.visibilityParamId && !visIds.has(conn.visibilityParamId)) {
    throw new GeometryValidationError(
      id,
      'UNKNOWN_VISIBILITY_PARAM',
      `MEP connector "${id}" references unknown visibilityParamId "${conn.visibilityParamId}"`
    );
  }

  const position: [number, number, number] = [
    quantizeMeters(conn.position[0], id),
    quantizeMeters(conn.position[1], id),
    quantizeMeters(conn.position[2], id),
  ];

  const [nx, ny, nz] = conn.normal;
  if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
    throw new GeometryValidationError(id, 'NON_FINITE', `Non-finite normal on MEP connector "${id}"`);
  }
  const nLen = Math.hypot(nx, ny, nz);
  if (nLen < 1e-6) {
    throw new GeometryValidationError(id, 'ZERO_NORMAL', `Zero-length normal on MEP connector "${id}"`);
  }
  const normal: [number, number, number] = [
    quantizeMeters(nx / nLen, id),
    quantizeMeters(ny / nLen, id),
    quantizeMeters(nz / nLen, id),
  ];

  let diameterMeters: number | undefined;
  if (conn.diameterMeters !== undefined) {
    diameterMeters = quantizeMeters(conn.diameterMeters, id);
    if (diameterMeters < MIN_CURVE_METERS) {
      throw new GeometryValidationError(
        id,
        'SHORT_DIAMETER',
        `MEP connector "${id}" diameter ${diameterMeters}m is below ${MIN_CURVE_METERS}m`
      );
    }
  } else if (PIPE_MEP_KINDS.has(conn.kind)) {
    diameterMeters = conn.kind === 'sanitary' ? 0.04 : 0.015;
  }

  let voltage: number | undefined;
  if (conn.voltage !== undefined) {
    if (!Number.isFinite(conn.voltage) || conn.voltage <= 0) {
      throw new GeometryValidationError(id, 'INVALID_VOLTAGE', `Invalid voltage on MEP connector "${id}"`);
    }
    voltage = Math.round(conn.voltage * 100) / 100;
  }

  let apparentLoadVA: number | undefined;
  if (conn.apparentLoadVA !== undefined) {
    if (!Number.isFinite(conn.apparentLoadVA) || conn.apparentLoadVA < 0) {
      throw new GeometryValidationError(id, 'INVALID_LOAD', `Invalid apparentLoadVA on MEP connector "${id}"`);
    }
    apparentLoadVA = Math.round(conn.apparentLoadVA * 100) / 100;
  }

  const label = conn.label?.trim();
  return {
    id,
    kind: conn.kind,
    ...(label ? { label } : {}),
    position,
    normal,
    ...(diameterMeters !== undefined ? { diameterMeters } : {}),
    ...(voltage !== undefined ? { voltage } : {}),
    ...(apparentLoadVA !== undefined ? { apparentLoadVA } : {}),
    ...(conn.visibilityParamId ? { visibilityParamId: conn.visibilityParamId } : {}),
  };
}

function normalizeTypeVariant(
  variant: TypeVariantSpec,
  matIds: Set<string>,
  baseVisIds: Set<string>,
  seenIds: Set<string>,
  seenNamesLower: Set<string>
): TypeVariantSpec {
  const id = variant.id.trim();
  if (!id) {
    throw new GeometryValidationError('typeVariants', 'INVALID_VARIANT_ID', 'Type variant id cannot be empty');
  }
  if (seenIds.has(id)) {
    throw new GeometryValidationError(id, 'DUPLICATE_VARIANT_ID', `Duplicate type variant id "${id}"`);
  }
  seenIds.add(id);

  const typeName = variant.typeName.trim();
  if (!typeName || FORBIDDEN_REVIT_NAME_CHARS.test(typeName)) {
    throw new GeometryValidationError(
      id,
      'INVALID_TYPE_NAME',
      `Invalid Revit type variant name "${variant.typeName}"`
    );
  }
  const lower = typeName.toLowerCase();
  if (seenNamesLower.has(lower)) {
    throw new GeometryValidationError(
      id,
      'DUPLICATE_TYPE_NAME',
      `Duplicate Revit type variant name "${typeName}"`
    );
  }
  seenNamesLower.add(lower);

  let visibilityOverrides: Record<string, boolean> | undefined;
  if (variant.visibilityOverrides) {
    const cleanedVis: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(variant.visibilityOverrides)) {
      if (!baseVisIds.has(k)) {
        throw new GeometryValidationError(
          id,
          'UNKNOWN_VISIBILITY_PARAM',
          `Type variant "${typeName}" references unknown visibility param "${k}"`
        );
      }
      cleanedVis[k] = Boolean(v);
    }
    if (Object.keys(cleanedVis).length > 0) {
      visibilityOverrides = cleanedVis;
    }
  }

  let materialOverrides: Record<string, TypeVariantMaterialOverride> | undefined;
  if (variant.materialOverrides) {
    const cleanedMats: Record<string, TypeVariantMaterialOverride> = {};
    for (const [matId, matOv] of Object.entries(variant.materialOverrides)) {
      if (!matIds.has(matId)) {
        throw new GeometryValidationError(
          id,
          'UNKNOWN_MATERIAL',
          `Type variant "${typeName}" references unknown material "${matId}"`
        );
      }
      if (
        !Array.isArray(matOv.rgb) ||
        matOv.rgb.length !== 3 ||
        !matOv.rgb.every((c) => typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 255)
      ) {
        throw new GeometryValidationError(
          id,
          'INVALID_MATERIAL_RGB',
          `Invalid RGB tuple on variant "${typeName}" material "${matId}"`
        );
      }
      const revitName = matOv.revitName?.trim();
      if (revitName && FORBIDDEN_REVIT_NAME_CHARS.test(revitName)) {
        throw new GeometryValidationError(
          id,
          'INVALID_MATERIAL_NAME',
          `Invalid Revit material name "${revitName}" on variant "${typeName}"`
        );
      }
      const shininess =
        typeof matOv.shininess === 'number' && Number.isFinite(matOv.shininess)
          ? Math.max(0, Math.min(128, Math.round(matOv.shininess)))
          : undefined;
      const smoothness =
        typeof matOv.smoothness === 'number' && Number.isFinite(matOv.smoothness)
          ? Math.max(0, Math.min(100, Math.round(matOv.smoothness)))
          : undefined;
      cleanedMats[matId] = {
        ...(revitName ? { revitName } : {}),
        rgb: [Math.round(matOv.rgb[0]), Math.round(matOv.rgb[1]), Math.round(matOv.rgb[2])],
        ...(shininess !== undefined ? { shininess } : {}),
        ...(smoothness !== undefined ? { smoothness } : {}),
      };
    }
    if (Object.keys(cleanedMats).length > 0) {
      materialOverrides = cleanedMats;
    }
  }

  let identity: TypeVariantSpec['identity'];
  if (variant.identity) {
    const rec = variant.identity;
    if (rec.unitCost !== undefined && (!Number.isFinite(rec.unitCost) || rec.unitCost < 0)) {
      throw new GeometryValidationError(
        id,
        'INVALID_UNIT_COST',
        `Invalid unitCost on variant "${typeName}"`
      );
    }
    const cleanedIdent: NonNullable<TypeVariantSpec['identity']> = {};
    if (rec.description?.trim()) cleanedIdent.description = rec.description.trim();
    if (rec.typeComments?.trim()) cleanedIdent.typeComments = rec.typeComments.trim();
    if (rec.manufacturer?.trim()) cleanedIdent.manufacturer = rec.manufacturer.trim();
    if (rec.modelCode?.trim()) cleanedIdent.modelCode = rec.modelCode.trim();
    if (rec.keynote?.trim()) cleanedIdent.keynote = rec.keynote.trim();
    if (rec.classificationCode?.trim()) cleanedIdent.classificationCode = rec.classificationCode.trim();
    if (rec.url?.trim()) cleanedIdent.url = rec.url.trim();
    if (rec.unitCost !== undefined) cleanedIdent.unitCost = Math.round(rec.unitCost * 100) / 100;
    if (Object.keys(cleanedIdent).length > 0) {
      identity = cleanedIdent;
    }
  }

  return {
    id,
    typeName,
    ...(visibilityOverrides ? { visibilityOverrides } : {}),
    ...(materialOverrides ? { materialOverrides } : {}),
    ...(identity ? { identity } : {}),
  };
}

function validateVoidCutTargets(primitives: SolidPrimitive[]): SolidPrimitive[] {
  const byId = new Map<string, SolidPrimitive>();
  for (const p of primitives) {
    byId.set(p.id, p);
  }

  return primitives.map((p) => {
    if (!p.isVoid) {
      if (p.cutTargetIds && p.cutTargetIds.length > 0) {
        throw new GeometryValidationError(
          p.id,
          'CUT_TARGETS_ON_SOLID',
          `Non-void primitive "${p.id}" cannot declare cutTargetIds`
        );
      }
      return p;
    }

    if (p.cutTargetIds === undefined) {
      return p;
    }

    const cleaned: string[] = [];
    const seen = new Set<string>();
    for (const rawTarget of p.cutTargetIds) {
      const targetId = typeof rawTarget === 'string' ? rawTarget.trim() : '';
      if (!targetId) {
        throw new GeometryValidationError(
          p.id,
          'INVALID_CUT_TARGET',
          `Void "${p.id}" contains an empty cutTargetId`
        );
      }
      if (targetId === p.id) {
        throw new GeometryValidationError(
          p.id,
          'VOID_SELF_CUT',
          `Void "${p.id}" cannot cut itself`
        );
      }
      if (seen.has(targetId)) {
        throw new GeometryValidationError(
          p.id,
          'DUPLICATE_CUT_TARGET',
          `Void "${p.id}" lists duplicate cutTargetId "${targetId}"`
        );
      }
      const target = byId.get(targetId);
      if (!target) {
        throw new GeometryValidationError(
          p.id,
          'UNKNOWN_CUT_TARGET',
          `Void "${p.id}" references non-existent cutTargetId "${targetId}"`
        );
      }
      if (target.isVoid) {
        throw new GeometryValidationError(
          p.id,
          'VOID_CUT_VOID_TARGET',
          `Void "${p.id}" cannot target another void "${targetId}"`
        );
      }
      seen.add(targetId);
      cleaned.push(targetId);
    }

    return { ...p, cutTargetIds: cleaned };
  });
}

export function validateModelIR(model: ModelIR): ModelIR {
  if (model.originMode !== undefined && !VALID_ORIGIN_MODES.has(model.originMode)) {
    throw new GeometryValidationError(
      'originMode',
      'INVALID_ORIGIN_MODE',
      `Invalid originMode "${String(model.originMode)}"`
    );
  }

  if (
    model.identity.unitCost !== undefined &&
    (!Number.isFinite(model.identity.unitCost) || model.identity.unitCost < 0)
  ) {
    throw new GeometryValidationError(
      'identity',
      'INVALID_UNIT_COST',
      `Invalid identity.unitCost "${String(model.identity.unitCost)}"`
    );
  }

  const matIds = new Set(model.materials.map((m) => m.id));
  const visIds = new Set<string>([
    ...model.visibilityParams.map((v) => v.id),
    ...model.derivedParams.map((d) => d.id),
  ]);

  const usedNames = new Set<string>();
  const normalizedMaterials = model.materials.map((mat) => {
    const paramName = (mat.paramName ?? buildMaterialParamName(mat.id)).trim();
    if (!REVIT_NAME_REGEX.test(paramName)) {
      throw new GeometryValidationError(
        mat.id,
        'INVALID_REVIT_NAME',
        `Invalid material paramName "${paramName}" on material "${mat.id}"`
      );
    }
    if (usedNames.has(paramName)) {
      throw new GeometryValidationError(
        mat.id,
        'DUPLICATE_REVIT_NAME',
        `Duplicate material paramName "${paramName}"`
      );
    }
    usedNames.add(paramName);
    return { ...mat, paramName };
  });
  for (const ip of model.infoParams) {
    if (!REVIT_NAME_REGEX.test(ip.revitName)) {
      throw new GeometryValidationError(ip.revitName, 'INVALID_REVIT_NAME', `Invalid revitName "${ip.revitName}"`);
    }
    if (!Number.isFinite(ip.meters) || ip.meters < 0) {
      throw new GeometryValidationError(ip.revitName, 'INVALID_INFO_METERS', `Invalid meters on "${ip.revitName}"`);
    }
    if (usedNames.has(ip.revitName)) {
      throw new GeometryValidationError(ip.revitName, 'DUPLICATE_REVIT_NAME', `Duplicate revitName "${ip.revitName}"`);
    }
    usedNames.add(ip.revitName);
  }
  for (const vp of model.visibilityParams) {
    if (!REVIT_NAME_REGEX.test(vp.revitName)) {
      throw new GeometryValidationError(vp.revitName, 'INVALID_REVIT_NAME', `Invalid revitName "${vp.revitName}"`);
    }
    if (usedNames.has(vp.revitName)) {
      throw new GeometryValidationError(vp.revitName, 'DUPLICATE_REVIT_NAME', `Duplicate revitName "${vp.revitName}"`);
    }
    usedNames.add(vp.revitName);
  }
  for (const dp of model.derivedParams) {
    if (!REVIT_NAME_REGEX.test(dp.revitName)) {
      throw new GeometryValidationError(dp.revitName, 'INVALID_REVIT_NAME', `Invalid derived revitName "${dp.revitName}"`);
    }
    if (dp.op === 'and') {
      if (!dp.sourceRevitNames || dp.sourceRevitNames.length < 2 || dp.sourceRevitNames.some((n) => !REVIT_NAME_REGEX.test(n))) {
        throw new GeometryValidationError(dp.revitName, 'INVALID_REVIT_NAME', `Invalid derived sourceRevitNames on "${dp.revitName}"`);
      }
    } else if (!REVIT_NAME_REGEX.test(dp.sourceRevitName)) {
      throw new GeometryValidationError(dp.revitName, 'INVALID_REVIT_NAME', `Invalid derived revitName "${dp.revitName}"`);
    }
    if (usedNames.has(dp.revitName)) {
      throw new GeometryValidationError(dp.revitName, 'DUPLICATE_REVIT_NAME', `Duplicate revitName "${dp.revitName}"`);
    }
    usedNames.add(dp.revitName);
  }

  const rawNormalizedPrimitives = model.primitives.map((rawPrim) => {
    if (!matIds.has(rawPrim.materialId)) {
      throw new GeometryValidationError(
        rawPrim.id,
        'UNKNOWN_MATERIAL',
        `Primitive "${rawPrim.id}" references unknown material "${rawPrim.materialId}"`
      );
    }
    if (rawPrim.visibilityParamId && !visIds.has(rawPrim.visibilityParamId)) {
      throw new GeometryValidationError(
        rawPrim.id,
        'UNKNOWN_VISIBILITY_PARAM',
        `Primitive "${rawPrim.id}" references unknown visibilityParamId "${rawPrim.visibilityParamId}"`
      );
    }
    return normalizePrimitive(rawPrim);
  });

  const normalizedPrimitives = validateVoidCutTargets(rawNormalizedPrimitives);

  const normalizedSymbolicLines = model.symbolicLines?.map((rawSym) => {
    if (rawSym.visibilityParamId && !visIds.has(rawSym.visibilityParamId)) {
      throw new GeometryValidationError(
        rawSym.id,
        'UNKNOWN_VISIBILITY_PARAM',
        `Symbolic line "${rawSym.id}" references unknown visibilityParamId "${rawSym.visibilityParamId}"`
      );
    }
    return normalizeSymbolicLine(rawSym);
  });

  const seenConnectorIds = new Set<string>();
  const normalizedConnectors = model.connectors?.map((rawConn) =>
    normalizeMepConnector(rawConn, visIds, seenConnectorIds)
  );

  const baseVisIds = new Set<string>(model.visibilityParams.map((v) => v.id));
  const seenVariantIds = new Set<string>();
  const seenVariantNamesLower = new Set<string>();
  const normalizedTypeVariants = model.typeVariants?.map((rawVar) =>
    normalizeTypeVariant(rawVar, matIds, baseVisIds, seenVariantIds, seenVariantNamesLower)
  );

  const normalizedSharedParams = model.sharedParameters
    ? {
        ...(model.sharedParameters.filePath?.trim()
          ? { filePath: model.sharedParameters.filePath.trim() }
          : {}),
        ...(model.sharedParameters.bindInfoParams !== undefined
          ? { bindInfoParams: Boolean(model.sharedParameters.bindInfoParams) }
          : {}),
      }
    : undefined;

  const visMap = new Map<string, boolean>();
  for (const vp of model.visibilityParams) visMap.set(vp.id, vp.defaultValue);
  for (const dp of model.derivedParams) visMap.set(dp.id, dp.resolvedValue);

  const fullBounds = computeBounds(normalizedPrimitives, () => true);
  const activeBounds = computeBounds(normalizedPrimitives, (p) =>
    p.visibilityParamId ? visMap.get(p.visibilityParamId) ?? true : true
  );

  return {
    ...model,
    materials: normalizedMaterials,
    primitives: normalizedPrimitives,
    ...(normalizedSymbolicLines !== undefined ? { symbolicLines: normalizedSymbolicLines } : {}),
    ...(normalizedConnectors !== undefined ? { connectors: normalizedConnectors } : {}),
    ...(normalizedTypeVariants !== undefined ? { typeVariants: normalizedTypeVariants } : {}),
    ...(normalizedSharedParams !== undefined ? { sharedParameters: normalizedSharedParams } : {}),
    fullBounds,
    activeBounds,
  };
}
