import {
  Bounds3D,
  buildMaterialParamName,
  Loop2D,
  MIN_CURVE_METERS,
  ModelIR,
  OriginMode,
  QUANTIZE_STEP,
  REVIT_NAME_REGEX,
  SolidPrimitive,
  SymbolicLine2D,
} from '../types';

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

function normalizeLoop2D(loop: Loop2D, primitiveId: string): Loop2D {
  if (loop.type === 'points') {
    return {
      type: 'points',
      points: validatePointLoop(loop.points, false, primitiveId),
    };
  }
  if (loop.type === 'circle') {
    const r = quantizeMeters(loop.radius, primitiveId);
    if (r < MIN_CURVE_METERS) {
      throw new GeometryValidationError(
        primitiveId,
        'SHORT_RADIUS',
        `Circle hole radius ${r}m on "${primitiveId}" is below ${MIN_CURVE_METERS}m`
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
      `Stadium hole radius ${rMinor}m on "${primitiveId}" is below ${MIN_CURVE_METERS}m`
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

function normalizeSymbolicLine(s: SymbolicLine2D): SymbolicLine2D {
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

function normalizePrimitive(p: SolidPrimitive): SolidPrimitive {
  const subcategory = normalizeSubcategory(p.subcategory, p.id);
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
      return { ...p, x1, y1, x2, y2, zIni, zFin, ...(subcategory !== undefined ? { subcategory } : {}) };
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
          ...(subcategory !== undefined ? { subcategory } : {}),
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
          ...(subcategory !== undefined ? { subcategory } : {}),
        };
      }
      const cx = quantizeMeters(p.cx, p.id);
      const cy = quantizeMeters(p.cy, p.id);
      return { ...p, cx, cy, radius, zIni, zFin, ...(subcategory !== undefined ? { subcategory } : {}) };
    }
    case 'polygon': {
      const outer = validatePointLoop(p.outer, true, p.id);
      const holes = p.holes?.map((h) => normalizeLoop2D(h, p.id));
      return { ...p, outer, holes, zIni, zFin, ...(subcategory !== undefined ? { subcategory } : {}) };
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
      return { ...p, cx, cy, rMinor, halfStraight, innerHole, zIni, zFin, ...(subcategory !== undefined ? { subcategory } : {}) };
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
      return { ...p, cx, cy, rInt, rExt, zIni, zFin, ...(subcategory !== undefined ? { subcategory } : {}) };
    }
  }
}

export function computePrimitiveBounds(p: SolidPrimitive): Bounds3D {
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
  }
}

export function computeBounds(
  primitives: SolidPrimitive[],
  isVisibleFn: (p: SolidPrimitive) => boolean = () => true
): Bounds3D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let any = false;

  for (const p of primitives) {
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

export function validateModelIR(model: ModelIR): ModelIR {
  if (model.originMode !== undefined && !VALID_ORIGIN_MODES.has(model.originMode)) {
    throw new GeometryValidationError(
      'originMode',
      'INVALID_ORIGIN_MODE',
      `Invalid originMode "${String(model.originMode)}"`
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

  const normalizedPrimitives = model.primitives.map((rawPrim) => {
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
    fullBounds,
    activeBounds,
  };
}
