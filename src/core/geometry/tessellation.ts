import { sampleArcBandPoints, sampleLoopPoints, sampleStadiumPoints } from '../export/shared';
import {
  BlendPrimitive,
  Loop2D,
  RevolvePrimitive,
  SolidPrimitive,
  SweepPrimitive,
  Vec2,
  Vec3,
} from '../types';
import { resolvePrimitivePivot, signedArea2D } from './sanitizer';
import {
  add3,
  computeArc3D,
  computeOrthonormalBasis,
  cross3,
  dot3,
  evaluateArc3DPoint,
  evaluateArc3DTangent,
  hasNonZeroRotation,
  len3,
  normalize3,
  rotatePoint3D,
  scale3,
  sub3,
} from './transforms';

export interface MeshData {
  positions: number[];
  indices: number[];
  uvs: number[];
}

export interface Face3DData {
  verts: Vec3[];
  normal: Vec3;
  isCap?: boolean;
}

export interface TessellateOptions {
  detail?: 'low' | 'medium' | 'high';
  radialSegments?: number;
  arcSteps?: number;
  profileSegments?: number;
  curveSegments?: number;
}

function dedupePolygon2D(pts: ReadonlyArray<Vec2>, eps = 1e-8): Vec2[] {
  const out: Vec2[] = [];
  for (const pt of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > eps) {
      out.push([pt[0], pt[1]]);
    }
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= eps) {
      out.pop();
    }
  }
  return out;
}

function ensureCCW2D(pts: ReadonlyArray<Vec2>): Vec2[] {
  const clean = dedupePolygon2D(pts);
  if (clean.length < 3) return clean;
  return signedArea2D(clean) < 0 ? [...clean].reverse() : clean;
}

function orient2D(a: Vec2, b: Vec2, c: Vec2): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointInTriangle2D(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const eps = -1e-10;
  return orient2D(a, b, p) >= eps && orient2D(b, c, p) >= eps && orient2D(c, a, p) >= eps;
}

/**
 * Deterministic ear-clipping 2D polygon triangulator.
 * Returns triangle index triples into `pts` ordered CCW for upward (+normal) winding.
 */
export function triangulatePolygon2D(pts: ReadonlyArray<Vec2>): number[] {
  const n = pts.length;
  if (n < 3) return [];
  const mutablePts = [...pts];
  const area = signedArea2D(mutablePts);
  if (n === 3) {
    return area >= 0 ? [0, 1, 2] : [0, 2, 1];
  }

  const indices: number[] = [];
  const ccw = area >= 0;
  const remaining: number[] = [];
  for (let i = 0; i < n; i++) {
    remaining.push(ccw ? i : n - 1 - i);
  }

  let guard = 0;
  const maxIterations = n * n * 2;
  while (remaining.length > 3 && guard < maxIterations) {
    guard++;
    let earFound = false;
    const len = remaining.length;
    for (let i = 0; i < len; i++) {
      const iPrev = remaining[(i - 1 + len) % len];
      const iCurr = remaining[i];
      const iNext = remaining[(i + 1) % len];
      const a = pts[iPrev];
      const b = pts[iCurr];
      const c = pts[iNext];
      if (orient2D(a, b, c) <= 1e-11) continue;

      let containsAny = false;
      for (let j = 0; j < len; j++) {
        const idx = remaining[j];
        if (idx === iPrev || idx === iCurr || idx === iNext) continue;
        if (pointInTriangle2D(pts[idx], a, b, c)) {
          containsAny = true;
          break;
        }
      }
      if (!containsAny) {
        indices.push(iPrev, iCurr, iNext);
        remaining.splice(i, 1);
        earFound = true;
        break;
      }
    }
    if (!earFound) break;
  }

  if (remaining.length === 3) {
    indices.push(remaining[0], remaining[1], remaining[2]);
  } else if (remaining.length > 3) {
    for (let i = 1; i + 1 < remaining.length; i++) {
      indices.push(remaining[0], remaining[i], remaining[i + 1]);
    }
  }

  return indices;
}

/**
 * Computes the CCW 2D convex hull (Monotone Chain) of a point set.
 */
export function computeConvexHull2D(pts: ReadonlyArray<Vec2>): Vec2[] {
  if (pts.length <= 2) return pts.map((p) => [p[0], p[1]]);
  const sorted = [...pts].sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
  const unique: Vec2[] = [];
  for (const p of sorted) {
    const prev = unique[unique.length - 1];
    if (!prev || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > 1e-8) {
      unique.push([p[0], p[1]]);
    }
  }
  if (unique.length <= 2) return unique;

  const lower: Vec2[] = [];
  for (const p of unique) {
    while (lower.length >= 2 && orient2D(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-10) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: Vec2[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    const p = unique[i];
    while (upper.length >= 2 && orient2D(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-10) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function rotateVectorAroundAxis(v: Vec3, axisUnit: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const axv = cross3(axisUnit, v);
  const adotv = dot3(axisUnit, v);
  return add3(add3(scale3(v, c), scale3(axv, s)), scale3(axisUnit, adotv * (1 - c)));
}

function transportFrameRodrigues(
  prevTan: Vec3,
  nextTan: Vec3,
  prevN: Vec3
): { n: Vec3; b: Vec3 } {
  const d = Math.max(-1, Math.min(1, dot3(prevTan, nextTan)));
  const cr = cross3(prevTan, nextTan);
  const crLen = len3(cr);
  let nextN: Vec3;
  if (crLen > 1e-7) {
    const axis: Vec3 = [cr[0] / crLen, cr[1] / crLen, cr[2] / crLen];
    const angle = Math.atan2(crLen, d);
    nextN = rotateVectorAroundAxis(prevN, axis, angle);
  } else if (d < -0.999) {
    const fallback = computeOrthonormalBasis(nextTan);
    nextN = fallback ? fallback.u : prevN;
  } else {
    nextN = prevN;
  }
  // Enforce exact orthogonality to nextTan
  const orthoN = sub3(nextN, scale3(nextTan, dot3(nextN, nextTan)));
  const normN = normalize3(orthoN) ?? computeOrthonormalBasis(nextTan)?.u ?? [1, 0, 0];
  const nextB = cross3(nextTan, normN);
  return { n: normN, b: nextB };
}

export interface SweepSamplePoint {
  pos: Vec3;
  tan: Vec3;
  isCorner?: boolean;
  tanOut?: Vec3;
}

/**
 * Samples the 3D centerline of a SweepPrimitive (lines and 3-point circular arcs),
 * preserving corner tangent transitions at segment junctions.
 */
export function sampleSweepCenterline3D(p: SweepPrimitive, arcSteps = 20): SweepSamplePoint[] {
  interface RawSeg {
    points: Array<{ pos: Vec3; tan: Vec3 }>;
  }

  const segSamples: RawSeg[] = [];
  for (const seg of p.path) {
    if (seg.kind === 'line') {
      const tan = normalize3(sub3(seg.end, seg.start)) ?? [0, 0, 1];
      segSamples.push({
        points: [
          { pos: seg.start, tan },
          { pos: seg.end, tan },
        ],
      });
    } else {
      const arc = computeArc3D(seg.start, seg.mid, seg.end);
      if (!arc) {
        const tan = normalize3(sub3(seg.end, seg.start)) ?? [0, 0, 1];
        segSamples.push({
          points: [
            { pos: seg.start, tan },
            { pos: seg.end, tan },
          ],
        });
      } else {
        const steps = Math.max(4, arcSteps);
        const pts: Array<{ pos: Vec3; tan: Vec3 }> = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          pts.push({
            pos: evaluateArc3DPoint(arc, t),
            tan: evaluateArc3DTangent(arc, t),
          });
        }
        segSamples.push({ points: pts });
      }
    }
  }

  if (segSamples.length === 0) return [];

  const combined: SweepSamplePoint[] = [];
  for (let sIdx = 0; sIdx < segSamples.length; sIdx++) {
    const pts = segSamples[sIdx].points;
    for (let i = 0; i < pts.length; i++) {
      if (sIdx > 0 && i === 0 && combined.length > 0) {
        const prev = combined[combined.length - 1];
        const dist = len3(sub3(pts[0].pos, prev.pos));
        if (dist < 1e-5) {
          const d = dot3(prev.tan, pts[0].tan);
          if (d < 0.999) {
            prev.isCorner = true;
            prev.tanOut = pts[0].tan;
          }
          continue;
        }
      }
      combined.push({ pos: pts[i].pos, tan: pts[i].tan });
    }
  }

  return combined;
}

export interface SweepFrame {
  pos: Vec3;
  tan: Vec3;
  n: Vec3;
  b: Vec3;
  ringN: Vec3;
  ringB: Vec3;
  arcLen: number;
}

function projectVectorMiter(vec: Vec3, tanIn: Vec3, tMid: Vec3): Vec3 {
  const denom = dot3(tanIn, tMid);
  if (Math.abs(denom) < 0.25) {
    return vec;
  }
  const factor = Math.min(2.5, Math.max(-2.5, dot3(vec, tMid) / denom));
  return sub3(vec, scale3(tanIn, factor));
}

/**
 * Computes twist-free Rotation-Minimizing Frames (RMF) along a sweep trajectory,
 * with exact bisector miter framing at sharp 3D corners.
 */
export function buildSweepFrames(p: SweepPrimitive, arcSteps = 20): SweepFrame[] {
  const samples = sampleSweepCenterline3D(p, arcSteps);
  if (samples.length === 0) return [];

  const firstBasis = computeOrthonormalBasis(samples[0].tan) ?? {
    u: [1, 0, 0] as Vec3,
    v: [0, 1, 0] as Vec3,
    w: [0, 0, 1] as Vec3,
  };

  let currN = firstBasis.u;
  let currB = firstBasis.v;
  let currTan = samples[0].tan;
  let arcLen = 0;

  const frames: SweepFrame[] = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (i > 0) {
      arcLen += len3(sub3(s.pos, samples[i - 1].pos));
      const transported = transportFrameRodrigues(currTan, s.tan, currN);
      currN = transported.n;
      currB = transported.b;
      currTan = s.tan;
    }

    let ringN = currN;
    let ringB = currB;

    if (s.isCorner && s.tanOut) {
      const tMid = normalize3(add3(currTan, s.tanOut));
      if (tMid && dot3(currTan, s.tanOut) > -0.9) {
        ringN = projectVectorMiter(currN, currTan, tMid);
        ringB = projectVectorMiter(currB, currTan, tMid);
      }
      const afterCorner = transportFrameRodrigues(currTan, s.tanOut, currN);
      currN = afterCorner.n;
      currB = afterCorner.b;
      currTan = s.tanOut;
    }

    frames.push({
      pos: s.pos,
      tan: currTan,
      n: currN,
      b: currB,
      ringN,
      ringB,
      arcLen,
    });
  }

  return frames;
}

function applyPrimitiveRotationToMesh(
  positions: number[],
  prim: SolidPrimitive
): void {
  if (!hasNonZeroRotation(prim.rotation)) return;
  const pivot = resolvePrimitivePivot(prim);
  for (let i = 0; i < positions.length; i += 3) {
    const r = rotatePoint3D(
      [positions[i], positions[i + 1], positions[i + 2]],
      prim.rotation,
      pivot
    );
    positions[i] = r[0];
    positions[i + 1] = r[1];
    positions[i + 2] = r[2];
  }
}

/**
 * Tessellates a RevolvePrimitive into an outward-oriented indexed triangle mesh
 * matching Revit `NewRevolution` and `sanitizer.ts` coordinates 1:1.
 */
export function tessellateRevolve(p: RevolvePrimitive, radialSegments = 36): MeshData {
  const basis = computeOrthonormalBasis(p.axisDirection ?? [0, 0, 1]) ?? {
    u: [1, 0, 0] as Vec3,
    v: [0, 1, 0] as Vec3,
    w: [0, 0, 1] as Vec3,
  };

  const ccwProfile = ensureCCW2D(p.profile);
  const nProf = ccwProfile.length;
  if (nProf < 3) {
    return { positions: [], indices: [], uvs: [] };
  }

  const startAngle = p.startAngle ?? 0;
  const sweepAngle = p.angle;
  const isFull = sweepAngle >= 2 * Math.PI - 1e-4;
  const segs = Math.max(8, Math.round((radialSegments * sweepAngle) / (2 * Math.PI)));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const evalRevolvePt = (r: number, h: number, theta: number): Vec3 => {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const radial = add3(scale3(basis.u, r * cosT), scale3(basis.v, r * sinT));
    return add3(add3(p.axisOrigin, radial), scale3(basis.w, h));
  };

  // Emit each profile edge as its own smoothed-around-theta band to keep sharp profile corners crisp
  for (let k = 0; k < nProf; k++) {
    const [r0, h0] = ccwProfile[k];
    const [r1, h1] = ccwProfile[(k + 1) % nProf];
    if (r0 < 1e-6 && r1 < 1e-6) continue;

    const edgeLen = Math.hypot(r1 - r0, h1 - h0);
    if (edgeLen < 1e-8) continue;

    const baseVertex = positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const uFrac = i / segs;
      const theta = startAngle + uFrac * sweepAngle;
      const p0 = evalRevolvePt(r0, h0, theta);
      const p1 = evalRevolvePt(r1, h1, theta);
      positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
      uvs.push(uFrac, 0, uFrac, edgeLen);
    }

    for (let i = 0; i < segs; i++) {
      const a = baseVertex + i * 2;
      const d = a + 1;
      const b = baseVertex + (i + 1) * 2;
      const c = b + 1;

      if (r0 < 1e-6) {
        // Pole at r0: a and b collapse to same axis point
        indices.push(a, c, d);
      } else if (r1 < 1e-6) {
        // Pole at r1: c and d collapse to same axis point
        indices.push(a, b, c);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  // Partial revolution end caps
  if (!isFull) {
    const capTris = triangulatePolygon2D(ccwProfile);
    if (capTris.length >= 3) {
      let minR = Infinity;
      let maxR = -Infinity;
      let minH = Infinity;
      let maxH = -Infinity;
      for (const [r, h] of ccwProfile) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
      const spanR = Math.max(1e-4, maxR - minR);
      const spanH = Math.max(1e-4, maxH - minH);

      // Start cap at theta = startAngle (outward normal = -v_s = u_s x w -> CCW)
      const startBase = positions.length / 3;
      for (const [r, h] of ccwProfile) {
        const pt = evalRevolvePt(r, h, startAngle);
        positions.push(pt[0], pt[1], pt[2]);
        uvs.push((r - minR) / spanR, (h - minH) / spanH);
      }
      for (let t = 0; t < capTris.length; t += 3) {
        indices.push(startBase + capTris[t], startBase + capTris[t + 1], startBase + capTris[t + 2]);
      }

      // End cap at theta = startAngle + sweepAngle (outward normal = +v_e -> reverse winding)
      const endAngle = startAngle + sweepAngle;
      const endBase = positions.length / 3;
      for (const [r, h] of ccwProfile) {
        const pt = evalRevolvePt(r, h, endAngle);
        positions.push(pt[0], pt[1], pt[2]);
        uvs.push((r - minR) / spanR, (h - minH) / spanH);
      }
      for (let t = 0; t < capTris.length; t += 3) {
        indices.push(endBase + capTris[t], endBase + capTris[t + 2], endBase + capTris[t + 1]);
      }
    }
  }

  applyPrimitiveRotationToMesh(positions, p);
  return { positions, indices, uvs };
}

function sampleLoopForSweep(loop: Loop2D, profileSegments: number): { pts: Vec2[]; smooth: boolean } {
  if (loop.type === 'points') {
    return { pts: ensureCCW2D(loop.points), smooth: false };
  }
  if (loop.type === 'circle') {
    const n = Math.max(12, profileSegments);
    const pts: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      pts.push([loop.cx + loop.radius * Math.cos(a), loop.cy + loop.radius * Math.sin(a)]);
    }
    return { pts, smooth: true };
  }
  const arcSteps = Math.max(6, Math.round(profileSegments / 2));
  return {
    pts: ensureCCW2D(sampleStadiumPoints(loop.cx, loop.cy, loop.rMinor, loop.halfStraight, loop.orientation, arcSteps)),
    smooth: true,
  };
}

/**
 * Tessellates a SweepPrimitive along its 3D line/arc trajectory using twist-free
 * rotation-minimizing frames and closed start/end caps.
 */
export function tessellateSweep(p: SweepPrimitive, options: TessellateOptions = {}): MeshData {
  const arcSteps = options.arcSteps ?? (options.detail === 'low' ? 10 : options.detail === 'medium' ? 16 : 24);
  const profileSegments = options.profileSegments ?? (options.detail === 'low' ? 12 : options.detail === 'medium' ? 16 : 24);

  const frames = buildSweepFrames(p, arcSteps);
  const { pts: profPts, smooth } = sampleLoopForSweep(p.profile, profileSegments);
  const nProf = profPts.length;
  if (frames.length < 2 || nProf < 3) {
    return { positions: [], indices: [], uvs: [] };
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const totalLen = Math.max(1e-4, frames[frames.length - 1].arcLen);
  const evalRingPt = (frame: SweepFrame, uvPt: Vec2): Vec3 =>
    add3(frame.pos, add3(scale3(frame.ringN, uvPt[0]), scale3(frame.ringB, uvPt[1])));

  if (smooth) {
    // Shared vertices around the profile per ring for smooth shading on round/stadium tubes
    const ringCols = nProf + 1;
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      const uTex = frame.arcLen / totalLen;
      for (let j = 0; j <= nProf; j++) {
        const uvPt = profPts[j % nProf];
        const pt = evalRingPt(frame, uvPt);
        positions.push(pt[0], pt[1], pt[2]);
        uvs.push(uTex, j / nProf);
      }
    }
    for (let i = 0; i < frames.length - 1; i++) {
      for (let j = 0; j < nProf; j++) {
        const a = i * ringCols + j;
        const b = i * ringCols + (j + 1);
        const c = (i + 1) * ringCols + (j + 1);
        const d = (i + 1) * ringCols + j;
        indices.push(a, b, c, a, c, d);
      }
    }
  } else {
    // Split edges for crisp normals on polygonal cross-sections
    for (let j = 0; j < nProf; j++) {
      const pA = profPts[j];
      const pB = profPts[(j + 1) % nProf];
      const bandBase = positions.length / 3;
      for (let i = 0; i < frames.length; i++) {
        const frame = frames[i];
        const uTex = frame.arcLen / totalLen;
        const ptA = evalRingPt(frame, pA);
        const ptB = evalRingPt(frame, pB);
        positions.push(ptA[0], ptA[1], ptA[2], ptB[0], ptB[1], ptB[2]);
        uvs.push(uTex, 0, uTex, 1);
      }
      for (let i = 0; i < frames.length - 1; i++) {
        const a = bandBase + i * 2;
        const b = a + 1;
        const d = bandBase + (i + 1) * 2;
        const c = d + 1;
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  // Start & end caps
  const capTris = triangulatePolygon2D(profPts);
  if (capTris.length >= 3) {
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const [u, v] of profPts) {
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const spanU = Math.max(1e-4, maxU - minU);
    const spanV = Math.max(1e-4, maxV - minV);

    // Start cap (normal = -tan0 -> reverse winding)
    const startFrame = frames[0];
    const startBase = positions.length / 3;
    for (const uvPt of profPts) {
      const pt = evalRingPt(startFrame, uvPt);
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push((uvPt[0] - minU) / spanU, (uvPt[1] - minV) / spanV);
    }
    for (let t = 0; t < capTris.length; t += 3) {
      indices.push(startBase + capTris[t], startBase + capTris[t + 2], startBase + capTris[t + 1]);
    }

    // End cap (normal = +tanLast -> CCW winding)
    const endFrame = frames[frames.length - 1];
    const endBase = positions.length / 3;
    for (const uvPt of profPts) {
      const pt = evalRingPt(endFrame, uvPt);
      positions.push(pt[0], pt[1], pt[2]);
      uvs.push((uvPt[0] - minU) / spanU, (uvPt[1] - minV) / spanV);
    }
    for (let t = 0; t < capTris.length; t += 3) {
      indices.push(endBase + capTris[t], endBase + capTris[t + 1], endBase + capTris[t + 2]);
    }
  }

  applyPrimitiveRotationToMesh(positions, p);
  return { positions, indices, uvs };
}

function resampleClosedLoop2D(pts: ReadonlyArray<Vec2>, targetCount: number): Vec2[] {
  const n = pts.length;
  if (n < 3) return pts.map((pt) => [pt[0], pt[1]]);
  const cumLen: number[] = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cumLen.push(total);
  }
  if (total < 1e-8) return pts.map((pt) => [pt[0], pt[1]]);

  const res: Vec2[] = [];
  let segIdx = 0;
  for (let k = 0; k < targetCount; k++) {
    const targetDist = (k / targetCount) * total;
    while (segIdx + 1 < cumLen.length && cumLen[segIdx + 1] < targetDist - 1e-9) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segLen = Math.max(1e-9, segEnd - segStart);
    const t = Math.max(0, Math.min(1, (targetDist - segStart) / segLen));
    const a = pts[segIdx % n];
    const b = pts[(segIdx + 1) % n];
    res.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return res;
}

function centroid2D(pts: ReadonlyArray<Vec2>): Vec2 {
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
  }
  const n = Math.max(1, pts.length);
  return [sx / n, sy / n];
}

function alignTopLoopCyclic(bot: ReadonlyArray<Vec2>, top: ReadonlyArray<Vec2>): Vec2[] {
  const n = bot.length;
  if (n !== top.length || n === 0) return [...top];
  const cBot = centroid2D(bot);
  const cTop = centroid2D(top);

  const botDirs = bot.map(([x, y]) => {
    const dx = x - cBot[0];
    const dy = y - cBot[1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l] as Vec2;
  });
  const topDirs = top.map(([x, y]) => {
    const dx = x - cTop[0];
    const dy = y - cTop[1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l] as Vec2;
  });

  let bestShift = 0;
  let bestScore = -Infinity;
  for (let shift = 0; shift < n; shift++) {
    let score = 0;
    for (let i = 0; i < n; i++) {
      const b = botDirs[i];
      const t = topDirs[(i + shift) % n];
      score += b[0] * t[0] + b[1] * t[1];
    }
    if (score > bestScore) {
      bestScore = score;
      bestShift = shift;
    }
  }

  if (bestShift === 0) return [...top];
  const rotated: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    rotated.push(top[(i + bestShift) % n]);
  }
  return rotated;
}

function sampleBlendProfile(loop: Loop2D, curveSegments: number, ox = 0, oy = 0): Vec2[] {
  if (loop.type === 'points') {
    return ensureCCW2D(loop.points.map(([x, y]) => [x + ox, y + oy] as Vec2));
  }
  if (loop.type === 'circle') {
    const n = Math.max(12, curveSegments);
    const pts: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      pts.push([loop.cx + ox + loop.radius * Math.cos(a), loop.cy + oy + loop.radius * Math.sin(a)]);
    }
    return pts;
  }
  const arcSteps = Math.max(6, Math.round(curveSegments / 2));
  return ensureCCW2D(
    sampleStadiumPoints(
      loop.cx + ox,
      loop.cy + oy,
      loop.rMinor,
      loop.halfStraight,
      loop.orientation,
      arcSteps
    )
  );
}

/**
 * Tessellates a BlendPrimitive lofted cleanly between `bottomProfile` at `zIni`
 * and `topProfile` (shifted by `topOffset`) at `zFin`.
 */
export function tessellateBlend(p: BlendPrimitive, curveSegments = 36): MeshData {
  const ox = p.topOffset?.[0] ?? 0;
  const oy = p.topOffset?.[1] ?? 0;
  const rawBot = sampleBlendProfile(p.bottomProfile, curveSegments, 0, 0);
  const rawTop = sampleBlendProfile(p.topProfile, curveSegments, ox, oy);
  if (rawBot.length < 3 || rawTop.length < 3) {
    return { positions: [], indices: [], uvs: [] };
  }

  const samePolygonCount =
    p.bottomProfile.type === 'points' &&
    p.topProfile.type === 'points' &&
    rawBot.length === rawTop.length;

  const targetCount = samePolygonCount
    ? rawBot.length
    : Math.max(16, curveSegments);

  const botLoop = samePolygonCount ? rawBot : resampleClosedLoop2D(rawBot, targetCount);
  const topUnaligned = samePolygonCount ? rawTop : resampleClosedLoop2D(rawTop, targetCount);
  const topLoop = alignTopLoopCyclic(botLoop, topUnaligned);
  const n = botLoop.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const smoothSides = p.bottomProfile.type !== 'points' || p.topProfile.type !== 'points';
  if (smoothSides) {
    const cols = n + 1;
    const botBase = 0;
    for (let i = 0; i <= n; i++) {
      const [bx, by] = botLoop[i % n];
      positions.push(bx, by, p.zIni);
      uvs.push(i / n, 0);
    }
    const topBase = cols;
    for (let i = 0; i <= n; i++) {
      const [tx, ty] = topLoop[i % n];
      positions.push(tx, ty, p.zFin);
      uvs.push(i / n, 1);
    }
    for (let i = 0; i < n; i++) {
      const b0 = botBase + i;
      const b1 = botBase + i + 1;
      const t1 = topBase + i + 1;
      const t0 = topBase + i;
      indices.push(b0, b1, t1, b0, t1, t0);
    }
  } else {
    // Crisp faceted edges for polygonal tapered legs / pedestals
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const [bx0, by0] = botLoop[i];
      const [bx1, by1] = botLoop[next];
      const [tx1, ty1] = topLoop[next];
      const [tx0, ty0] = topLoop[i];
      const base = positions.length / 3;
      positions.push(
        bx0, by0, p.zIni,
        bx1, by1, p.zIni,
        tx1, ty1, p.zFin,
        tx0, ty0, p.zFin
      );
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  // Bottom & top caps
  const botTris = triangulatePolygon2D(botLoop);
  if (botTris.length >= 3) {
    const botCapBase = positions.length / 3;
    for (const [x, y] of botLoop) {
      positions.push(x, y, p.zIni);
      uvs.push(x, y);
    }
    for (let t = 0; t < botTris.length; t += 3) {
      // Bottom cap faces -Z -> reverse CCW order
      indices.push(botCapBase + botTris[t], botCapBase + botTris[t + 2], botCapBase + botTris[t + 1]);
    }
  }

  const topTris = triangulatePolygon2D(topLoop);
  if (topTris.length >= 3) {
    const topCapBase = positions.length / 3;
    for (const [x, y] of topLoop) {
      positions.push(x, y, p.zFin);
      uvs.push(x, y);
    }
    for (let t = 0; t < topTris.length; t += 3) {
      // Top cap faces +Z -> CCW order
      indices.push(topCapBase + topTris[t], topCapBase + topTris[t + 1], topCapBase + topTris[t + 2]);
    }
  }

  applyPrimitiveRotationToMesh(positions, p);
  return { positions, indices, uvs };
}

/**
 * Unified 3D tessellation dispatcher for `revolve`, `sweep`, and `blend` primitives.
 */
export function tessellatePrimitiveMesh(
  p: RevolvePrimitive | SweepPrimitive | BlendPrimitive,
  options: TessellateOptions = {}
): MeshData {
  const detail = options.detail ?? 'high';
  if (p.kind === 'revolve') {
    const segs = options.radialSegments ?? (detail === 'low' ? 16 : detail === 'medium' ? 24 : 40);
    return tessellateRevolve(p, segs);
  }
  if (p.kind === 'sweep') {
    return tessellateSweep(p, options);
  }
  const curveSegs = options.curveSegments ?? (detail === 'low' ? 16 : detail === 'medium' ? 24 : 40);
  return tessellateBlend(p, curveSegs);
}

/**
 * Extracts world-space triangular faces with unit normals from `revolve`, `sweep`, or `blend`
 * for pure CAD exporters (DXF 3DFACE, vector thumbnails, 2D SVG projections).
 */
export function extractPrimitiveFaces3D(
  p: RevolvePrimitive | SweepPrimitive | BlendPrimitive,
  detail: 'low' | 'medium' = 'medium'
): Face3DData[] {
  const mesh = tessellatePrimitiveMesh(p, { detail });
  const faces: Face3DData[] = [];
  const pos = mesh.positions;
  const idx = mesh.indices;

  for (let i = 0; i + 2 < idx.length; i += 3) {
    const ia = idx[i] * 3;
    const ib = idx[i + 1] * 3;
    const ic = idx[i + 2] * 3;
    const a: Vec3 = [pos[ia], pos[ia + 1], pos[ia + 2]];
    const b: Vec3 = [pos[ib], pos[ib + 1], pos[ib + 2]];
    const c: Vec3 = [pos[ic], pos[ic + 1], pos[ic + 2]];
    const rawN = cross3(sub3(b, a), sub3(c, a));
    const normal = normalize3(rawN);
    if (!normal) continue;
    faces.push({ verts: [a, b, c], normal });
  }

  return faces;
}

/**
 * Applies a primitive's optional 3D ZYX rotation around its resolved pivot to an array of 3D points.
 */
export function transformPointsForPrimitive(
  pts: ReadonlyArray<Vec3>,
  prim: SolidPrimitive
): Vec3[] {
  if (!hasNonZeroRotation(prim.rotation)) {
    return pts.map((pt) => [pt[0], pt[1], pt[2]]);
  }
  const pivot = resolvePrimitivePivot(prim);
  return pts.map((pt) => rotatePoint3D(pt, prim.rotation!, pivot));
}

/**
 * Samples a primitive's outer 3D vertices in CAD world space (including rotation/pivot)
 * for accurate 2D orthographic silhouettes in SVG technical drawings.
 */
export function samplePrimitiveSilhouetteVertices3D(
  prim: SolidPrimitive,
  curveSteps = 20
): Vec3[] {
  if (prim.kind === 'box') {
    return transformPointsForPrimitive(
      [
        [prim.x1, prim.y1, prim.zIni],
        [prim.x2, prim.y1, prim.zIni],
        [prim.x2, prim.y2, prim.zIni],
        [prim.x1, prim.y2, prim.zIni],
        [prim.x1, prim.y1, prim.zFin],
        [prim.x2, prim.y1, prim.zFin],
        [prim.x2, prim.y2, prim.zFin],
        [prim.x1, prim.y2, prim.zFin],
      ],
      prim
    );
  }
  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    const pts: Vec3[] = [];
    if (axis === 'X') {
      const x1 = prim.xIni ?? prim.cx - 0.1;
      const x2 = prim.xFin ?? prim.cx + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      for (let i = 0; i < curveSteps; i++) {
        const a = (2 * Math.PI * i) / curveSteps;
        const y = prim.cy + prim.radius * Math.cos(a);
        const z = cz + prim.radius * Math.sin(a);
        pts.push([x1, y, z], [x2, y, z]);
      }
    } else if (axis === 'Y') {
      const y1 = prim.yIni ?? prim.cy - 0.1;
      const y2 = prim.yFin ?? prim.cy + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      for (let i = 0; i < curveSteps; i++) {
        const a = (2 * Math.PI * i) / curveSteps;
        const x = prim.cx + prim.radius * Math.cos(a);
        const z = cz + prim.radius * Math.sin(a);
        pts.push([x, y1, z], [x, y2, z]);
      }
    } else {
      for (let i = 0; i < curveSteps; i++) {
        const a = (2 * Math.PI * i) / curveSteps;
        const x = prim.cx + prim.radius * Math.cos(a);
        const y = prim.cy + prim.radius * Math.sin(a);
        pts.push([x, y, prim.zIni], [x, y, prim.zFin]);
      }
    }
    return transformPointsForPrimitive(pts, prim);
  }
  if (prim.kind === 'polygon') {
    const pts: Vec3[] = [];
    for (const [x, y] of prim.outer) {
      pts.push([x, y, prim.zIni], [x, y, prim.zFin]);
    }
    return transformPointsForPrimitive(pts, prim);
  }
  if (prim.kind === 'stadium') {
    const ring = sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      Math.max(6, Math.round(curveSteps / 2))
    );
    const pts: Vec3[] = [];
    for (const [x, y] of ring) {
      pts.push([x, y, prim.zIni], [x, y, prim.zFin]);
    }
    return transformPointsForPrimitive(pts, prim);
  }
  if (prim.kind === 'arc_band') {
    const ring = sampleArcBandPoints(
      prim.cx,
      prim.cy,
      prim.rInt,
      prim.rExt,
      prim.angIni,
      prim.angFin,
      curveSteps
    );
    const pts: Vec3[] = [];
    for (const [x, y] of ring) {
      pts.push([x, y, prim.zIni], [x, y, prim.zFin]);
    }
    return transformPointsForPrimitive(pts, prim);
  }
  if (prim.kind === 'blend') {
    const ox = prim.topOffset?.[0] ?? 0;
    const oy = prim.topOffset?.[1] ?? 0;
    const bot = sampleBlendProfile(prim.bottomProfile, curveSteps, 0, 0);
    const top = sampleBlendProfile(prim.topProfile, curveSteps, ox, oy);
    const pts: Vec3[] = [];
    for (const [x, y] of bot) pts.push([x, y, prim.zIni]);
    for (const [x, y] of top) pts.push([x, y, prim.zFin]);
    return transformPointsForPrimitive(pts, prim);
  }
  if (prim.kind === 'revolve' || prim.kind === 'sweep') {
    const mesh = tessellatePrimitiveMesh(prim, { detail: 'low' });
    const pts: Vec3[] = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      pts.push([mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    }
    return pts;
  }
  return [];
}

export function estimateSweepStrokeRadius(p: SweepPrimitive): number {
  const loop = p.profile;
  if (loop.type === 'circle') return loop.radius;
  if (loop.type === 'stadium') return loop.rMinor;
  const pts = sampleLoopPoints(loop);
  if (pts.length === 0) return 0.01;
  let maxR = 0;
  for (const [u, v] of pts) {
    maxR = Math.max(maxR, Math.hypot(u, v));
  }
  return maxR;
}
