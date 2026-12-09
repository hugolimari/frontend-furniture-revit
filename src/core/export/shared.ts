import { Loop2D, MaterialSpec, ModelIR, SolidPrimitive, SymbolicLine2D } from '../types';

function buildVisibilityMap(model: ModelIR): Map<string, boolean> {
  const visMap = new Map<string, boolean>();
  for (const vp of model.visibilityParams) {
    visMap.set(vp.id, vp.defaultValue);
  }
  for (const dp of model.derivedParams) {
    visMap.set(dp.id, dp.resolvedValue);
  }
  return visMap;
}

/**
 * Returns only the primitives enabled by the current visibilityParams and derivedParams state.
 */
export function filterActivePrimitives(model: ModelIR): SolidPrimitive[] {
  const visMap = buildVisibilityMap(model);
  return model.primitives.filter((p) =>
    p.visibilityParamId ? (visMap.get(p.visibilityParamId) ?? true) : true
  );
}

/**
 * Returns only the 2D symbolic lines enabled by the current visibilityParams and derivedParams state.
 */
export function filterActiveSymbolicLines(model: ModelIR): SymbolicLine2D[] {
  if (!model.symbolicLines || model.symbolicLines.length === 0) {
    return [];
  }
  const visMap = buildVisibilityMap(model);
  return model.symbolicLines.filter((s) =>
    s.visibilityParamId ? (visMap.get(s.visibilityParamId) ?? true) : true
  );
}

export function buildMaterialMap(model: ModelIR): Record<string, MaterialSpec> {
  const map: Record<string, MaterialSpec> = {};
  for (const m of model.materials) {
    map[m.id] = m;
  }
  return map;
}

/**
 * Samples a closed 2D stadium outline in meters (CCW or CW).
 */
export function sampleStadiumPoints(
  cx: number,
  cy: number,
  rMinor: number,
  halfStraight: number,
  orientation: 'H' | 'V',
  arcSteps = 14
): Array<[number, number]> {
  if (halfStraight < 0.0015) {
    return sampleCirclePoints(cx, cy, rMinor, arcSteps * 2);
  }

  const pts: Array<[number, number]> = [];
  if (orientation === 'H') {
    for (let i = 0; i <= arcSteps; i++) {
      const a = -Math.PI / 2 + (Math.PI * i) / arcSteps;
      pts.push([cx + halfStraight + rMinor * Math.cos(a), cy + rMinor * Math.sin(a)]);
    }
    for (let i = 0; i <= arcSteps; i++) {
      const a = Math.PI / 2 + (Math.PI * i) / arcSteps;
      pts.push([cx - halfStraight + rMinor * Math.cos(a), cy + rMinor * Math.sin(a)]);
    }
  } else {
    for (let i = 0; i <= arcSteps; i++) {
      const a = (Math.PI * i) / arcSteps;
      pts.push([cx + rMinor * Math.cos(a), cy + halfStraight + rMinor * Math.sin(a)]);
    }
    for (let i = 0; i <= arcSteps; i++) {
      const a = Math.PI + (Math.PI * i) / arcSteps;
      pts.push([cx + rMinor * Math.cos(a), cy - halfStraight + rMinor * Math.sin(a)]);
    }
  }
  return pts;
}

export function sampleCirclePoints(
  cx: number,
  cy: number,
  radius: number,
  segments = 28
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    pts.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
  }
  return pts;
}

export function sampleLoopPoints(loop: Loop2D): Array<[number, number]> {
  if (loop.type === 'points') return loop.points;
  if (loop.type === 'circle') return sampleCirclePoints(loop.cx, loop.cy, loop.radius);
  return sampleStadiumPoints(loop.cx, loop.cy, loop.rMinor, loop.halfStraight, loop.orientation);
}

export function sampleArcBandPoints(
  cx: number,
  cy: number,
  rInt: number,
  rExt: number,
  angIni: number,
  angFin: number,
  segments = 28
): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= segments; i++) {
    const a = angIni + ((angFin - angIni) * i) / segments;
    pts.push([cx + rExt * Math.cos(a), cy + rExt * Math.sin(a)]);
  }
  for (let i = segments; i >= 0; i--) {
    const a = angIni + ((angFin - angIni) * i) / segments;
    pts.push([cx + rInt * Math.cos(a), cy + rInt * Math.sin(a)]);
  }
  return pts;
}
