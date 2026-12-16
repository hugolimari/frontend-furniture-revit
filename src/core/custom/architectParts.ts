import { EdgeBandSpec, EdgeBandThickness, PartRole } from '../types';
import {
  compileExpression,
  evaluateNumericExpression,
  ExprScope,
} from './expression';
import {
  CustomBoxPartSpec,
  CustomCylinderPartSpec,
  CustomPartRepeatBlock,
  CustomTemplateSpecV1,
  NumericExpr,
} from './schema';

export type AxisId = 'X' | 'Y' | 'Z';
export type AxisAnchorMode = 'stretch_inner' | 'stretch_full' | 'start' | 'center' | 'end';

export type AxisSizeSpec =
  | { mode: 'thickness' }
  | { mode: 'fixed'; meters: number };

export interface AxisPlacementSpec {
  anchor: AxisAnchorMode;
  /** Size along this axis when anchor is `'start' | 'center' | 'end'` (or piece size when repeated along this axis). */
  size: AxisSizeSpec;
  /**
   * Offset / clearance / overhang in meters (defaults to `0`):
   * - `'start'`: distance from `0` (left / front / bottom)
   * - `'end'`: distance from `total` (right / back / top)
   * - `'center'`: shift from exact center
   * - `'stretch_inner'`: symmetric inward clearance beyond thickness
   * - `'stretch_full'`: symmetric outward overhang (`> 0`) or inward inset (`< 0`)
   */
  offset?: number;
  /** Optional asymmetric start/end offsets in meters for stretch modes. */
  startOffset?: number;
  endOffset?: number;
  /** Optional single-sided thickness inset for `'stretch_full'` (e.g. vertical side panel stopping below top deck). */
  insetStartByThickness?: boolean;
  insetEndByThickness?: boolean;
}

export interface AnchoredBoxSpec {
  x: AxisPlacementSpec;
  y: AxisPlacementSpec;
  z: AxisPlacementSpec;
}

export interface CenterAnchorSpec {
  anchor: 'start' | 'center' | 'end';
  /** Distance from start (`'start'`), distance from end (`'end'`), or shift from center (`'center'`) in meters. */
  offset: number;
}

export interface AnchoredCylinderSpec {
  axis: AxisId;
  diameterMeters: number;
  /** Placement along the cylinder's length axis (`axis`). */
  span: AxisPlacementSpec;
  /**
   * Cross-section center placement along `(u, v)`:
   * - `axis === 'Z'`: `u = X`, `v = Y`
   * - `axis === 'X'`: `u = Y`, `v = Z`
   * - `axis === 'Y'`: `u = X`, `v = Z`
   */
  uCenter: CenterAnchorSpec;
  vCenter: CenterAnchorSpec;
}

export interface EnvelopeParamMapping {
  widthParam: string | null;
  depthParam: string | null;
  heightParam: string | null;
  thicknessParam: string | null;
  fallbackWidth: number;
  fallbackDepth: number;
  fallbackHeight: number;
  fallbackThickness: number;
}

export type SimpleRepeatMode = 'distribute' | 'fixed_step';
export type SimpleRepeatSpanMode = 'inner' | 'full';

export type SimpleRepeatCountSpec =
  | { mode: 'fixed'; count: number }
  | { mode: 'param'; paramId: string };

export interface SimpleRepeatConfig {
  axis: AxisId;
  count: SimpleRepeatCountSpec;
  mode: SimpleRepeatMode;
  spanMode: SimpleRepeatSpanMode;
  startMargin: number;
  endMargin: number;
  stepMeters: number;
}

export interface InferredSimpleRepeatBox {
  kind: 'box';
  baseId: string;
  childPart: CustomBoxPartSpec;
  anchored: AnchoredBoxSpec;
  repeat: SimpleRepeatConfig;
}

export interface InferredSimpleRepeatCylinder {
  kind: 'cylinder';
  baseId: string;
  childPart: CustomCylinderPartSpec;
  anchored: AnchoredCylinderSpec;
  repeat: SimpleRepeatConfig;
}

export type InferredSimpleRepeat = InferredSimpleRepeatBox | InferredSimpleRepeatCylinder;

export const STANDARD_BOARD_THICKNESSES_MM = [15, 18, 25, 36] as const;

export type EdgeBandingPresetId = 'none' | 'front_2mm' | 'front_2mm_3_045mm' | 'all_2mm';

export interface EdgeBandingPreset {
  id: EdgeBandingPresetId;
  edgeBanding?: Partial<EdgeBandSpec>;
}

export const EDGE_BANDING_PRESETS: readonly EdgeBandingPreset[] = [
  {
    id: 'none',
    edgeBanding: undefined,
  },
  {
    id: 'front_2mm',
    edgeBanding: { length1: '2mm', length2: null, width1: null, width2: null },
  },
  {
    id: 'front_2mm_3_045mm',
    edgeBanding: { length1: '2mm', length2: '0.45mm', width1: '0.45mm', width2: '0.45mm' },
  },
  {
    id: 'all_2mm',
    edgeBanding: { length1: '2mm', length2: '2mm', width1: '2mm', width2: '2mm' },
  },
];

export const SIMPLE_MODE_PART_KINDS = ['box', 'cylinder', 'stadium', 'arc_band'] as const;
export const ADVANCED_MODE_PART_KINDS = ['polygon', 'revolve', 'sweep', 'blend'] as const;

const EPS = 1e-6;
const NON_LINEAR_FN_REGEX =
  /\b(?:min|max|floor|ceil|round|clamp|if|abs|sin|cos|tan|sqrt|deg2rad|rad2deg)\s*\(/i;

function cleanNum(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const rounded = Number(n.toFixed(6));
  return Object.is(rounded, -0) || Math.abs(rounded) < 1e-7 ? 0 : rounded;
}

function approxEq(a: number, b: number, tol = EPS): boolean {
  return Math.abs(a - b) <= tol;
}

function formatNumberToken(n: number): string {
  const c = cleanNum(n);
  return String(c);
}

// ---------------------------------------------------------------------------
// Edge Banding Presets
// ---------------------------------------------------------------------------

function normEdge(v: EdgeBandThickness | null | undefined): EdgeBandThickness | null {
  return v === '2mm' || v === '0.45mm' ? v : null;
}

export function getEdgeBandingForPreset(
  presetId: EdgeBandingPresetId
): Partial<EdgeBandSpec> | undefined {
  const found = EDGE_BANDING_PRESETS.find((p) => p.id === presetId);
  return found?.edgeBanding ? { ...found.edgeBanding } : undefined;
}

export function inferEdgeBandingPreset(
  edgeBanding?: Partial<EdgeBandSpec>
): EdgeBandingPresetId | 'custom' {
  const l1 = normEdge(edgeBanding?.length1);
  const l2 = normEdge(edgeBanding?.length2);
  const w1 = normEdge(edgeBanding?.width1);
  const w2 = normEdge(edgeBanding?.width2);

  if (!l1 && !l2 && !w1 && !w2) return 'none';
  if (l1 === '2mm' && !l2 && !w1 && !w2) return 'front_2mm';
  if (l1 === '2mm' && l2 === '0.45mm' && w1 === '0.45mm' && w2 === '0.45mm') {
    return 'front_2mm_3_045mm';
  }
  if (l1 === '2mm' && l2 === '2mm' && w1 === '2mm' && w2 === '2mm') return 'all_2mm';
  return 'custom';
}

// ---------------------------------------------------------------------------
// Envelope Parameter Detection
// ---------------------------------------------------------------------------

const WIDTH_CANDIDATES = [
  'ancho',
  'ancho_total',
  'width',
  'total_width',
  'largo',
  'largo_total',
  'length',
];
const DEPTH_CANDIDATES = [
  'profundidad',
  'profundidad_total',
  'fondo',
  'depth',
  'total_depth',
];
const HEIGHT_CANDIDATES = [
  'alto',
  'alto_total',
  'altura',
  'altura_total',
  'height',
  'total_height',
];
const THICKNESS_CANDIDATES = [
  'espesor',
  'espesor_tablero',
  'espesor_tapa',
  'grosor',
  'thickness',
  'board_thickness',
];

function isLengthParam(
  p: CustomTemplateSpecV1['params'][number],
  spec: CustomTemplateSpecV1
): boolean {
  if (p.kind !== 'number') return false;
  if ((p.step ?? 0.05) >= 1) return false;
  if (spec.clampRules?.some((r) => r.paramId === p.id && Boolean(r.integer))) return false;
  return true;
}

function findMatchingParam(
  candidates: readonly CustomTemplateSpecV1['params'][number][],
  exactNames: readonly string[],
  fallbackRegex: RegExp,
  excludeRegex?: RegExp,
  excludeIds?: ReadonlySet<string>
): CustomTemplateSpecV1['params'][number] | undefined {
  const byLower = new Map<string, CustomTemplateSpecV1['params'][number]>();
  for (const p of candidates) {
    if (excludeIds?.has(p.id)) continue;
    byLower.set(p.id.toLowerCase(), p);
  }
  for (const name of exactNames) {
    const hit = byLower.get(name);
    if (hit) return hit;
  }
  return candidates.find((p) => {
    if (excludeIds?.has(p.id)) return false;
    const lower = p.id.toLowerCase();
    if (excludeRegex && excludeRegex.test(lower)) return false;
    return fallbackRegex.test(lower);
  });
}

export function detectEnvelopeParams(spec: CustomTemplateSpecV1): EnvelopeParamMapping {
  const lengthParams = spec.params.filter((p) => isLengthParam(p, spec));
  const used = new Set<string>();

  const thicknessP = findMatchingParam(
    lengthParams,
    THICKNESS_CANDIDATES,
    /espesor|grosor|thick/,
    undefined,
    used
  );
  if (thicknessP) used.add(thicknessP.id);

  const heightP = findMatchingParam(
    lengthParams,
    HEIGHT_CANDIDATES,
    /^(alto|altura|height)/,
    /base|zocalo|pata|patas|plinth|leg|cajon|repisa/,
    used
  );
  if (heightP) used.add(heightP.id);

  let depthP = findMatchingParam(
    lengthParams,
    DEPTH_CANDIDATES,
    /profund|fondo|depth/,
    undefined,
    used
  );
  if (depthP) used.add(depthP.id);

  // Special case (e.g. tables): both `largo` and `ancho` exist without `profundidad` -> largo=X, ancho=Y
  const hasLargo = lengthParams.some((p) => !used.has(p.id) && p.id.toLowerCase() === 'largo');
  const hasAncho = lengthParams.some((p) => !used.has(p.id) && p.id.toLowerCase() === 'ancho');

  let widthP: CustomTemplateSpecV1['params'][number] | undefined;
  if (!depthP && hasLargo && hasAncho) {
    widthP = lengthParams.find((p) => !used.has(p.id) && p.id.toLowerCase() === 'largo');
    depthP = lengthParams.find((p) => !used.has(p.id) && p.id.toLowerCase() === 'ancho');
    if (widthP) used.add(widthP.id);
    if (depthP) used.add(depthP.id);
  } else {
    widthP = findMatchingParam(
      lengthParams,
      WIDTH_CANDIDATES,
      /ancho|width|largo|length/,
      /liston|puerta|cajon|repisa/,
      used
    );
    if (widthP) used.add(widthP.id);
  }

  return {
    widthParam: widthP?.id ?? null,
    depthParam: depthP?.id ?? null,
    heightParam: heightP?.id ?? null,
    thicknessParam: thicknessP?.id ?? null,
    fallbackWidth: Number(widthP?.defaultValue ?? 1.2) || 1.2,
    fallbackDepth: Number(depthP?.defaultValue ?? 0.5) || 0.5,
    fallbackHeight: Number(heightP?.defaultValue ?? 0.78) || 0.78,
    fallbackThickness: Number(thicknessP?.defaultValue ?? 0.018) || 0.018,
  };
}

export function getAxisTotalRef(axis: AxisId, env: EnvelopeParamMapping): string | number {
  if (axis === 'X') return env.widthParam ?? env.fallbackWidth;
  if (axis === 'Y') return env.depthParam ?? env.fallbackDepth;
  return env.heightParam ?? env.fallbackHeight;
}

export function getThicknessRef(env: EnvelopeParamMapping): string | number {
  return env.thicknessParam ?? env.fallbackThickness;
}

// ---------------------------------------------------------------------------
// Clean Affine Expression Formatting & Exact Probing
// ---------------------------------------------------------------------------

function formatAffineExpr(
  a: number,
  b: number,
  c: number,
  totalRef: string | number,
  thicknessRef: string | number
): NumericExpr {
  let coeffA = cleanNum(a);
  let coeffB = cleanNum(b);
  let constC = cleanNum(c);

  if (typeof totalRef === 'number') {
    constC = cleanNum(constC + coeffA * totalRef);
    coeffA = 0;
  }
  if (typeof thicknessRef === 'number') {
    constC = cleanNum(constC + coeffB * thicknessRef);
    coeffB = 0;
  }

  if (coeffA === 0 && coeffB === 0) {
    return constC;
  }

  // Clean centered pattern: (Total - S) * 0.5 [+ offset] or (Total + S) * 0.5 [+ offset]
  if (approxEq(coeffA, 0.5) && typeof totalRef === 'string') {
    if (typeof thicknessRef === 'string' && approxEq(Math.abs(coeffB), 0.5)) {
      const sign = coeffB > 0 ? '+' : '-';
      const base = `(${totalRef} ${sign} ${thicknessRef}) * 0.5`;
      if (constC === 0) return base;
      return constC > 0
        ? `${base} + ${formatNumberToken(constC)}`
        : `${base} - ${formatNumberToken(Math.abs(constC))}`;
    }
  }

  const terms: Array<{ sign: '+' | '-'; text: string }> = [];

  const pushTerm = (coeff: number, name: string) => {
    if (coeff === 0) return;
    const sign: '+' | '-' = coeff > 0 ? '+' : '-';
    const abs = cleanNum(Math.abs(coeff));
    const text = approxEq(abs, 1) ? name : `${formatNumberToken(abs)} * ${name}`;
    terms.push({ sign, text });
  };

  if (typeof totalRef === 'string') pushTerm(coeffA, totalRef);
  if (typeof thicknessRef === 'string') pushTerm(coeffB, thicknessRef);
  if (constC !== 0) {
    terms.push({
      sign: constC > 0 ? '+' : '-',
      text: formatNumberToken(Math.abs(constC)),
    });
  }

  if (terms.length === 0) return 0;

  let out = terms[0].sign === '-' ? `-${terms[0].text}` : terms[0].text;
  for (let i = 1; i < terms.length; i++) {
    out += ` ${terms[i].sign} ${terms[i].text}`;
  }
  return out;
}

function formatCenteredPair(
  totalRef: string | number,
  thicknessRef: string | number,
  size: AxisSizeSpec,
  offset: number
): [NumericExpr, NumericExpr] {
  const off = cleanNum(offset);
  if (typeof totalRef === 'number') {
    const sizeVal =
      size.mode === 'thickness'
        ? typeof thicknessRef === 'number'
          ? thicknessRef
          : null
        : cleanNum(Math.max(0.003, size.meters));
    if (sizeVal !== null) {
      return [
        cleanNum((totalRef - sizeVal) * 0.5 + off),
        cleanNum((totalRef + sizeVal) * 0.5 + off),
      ];
    }
  }

  const sizeExprStr =
    size.mode === 'thickness'
      ? typeof thicknessRef === 'string'
        ? thicknessRef
        : formatNumberToken(thicknessRef)
      : formatNumberToken(Math.max(0.003, size.meters));

  if (typeof totalRef === 'string') {
    const minBase = `(${totalRef} - ${sizeExprStr}) * 0.5`;
    const maxBase = `(${totalRef} + ${sizeExprStr}) * 0.5`;
    if (off === 0) return [minBase, maxBase];
    const tail = off > 0 ? ` + ${formatNumberToken(off)}` : ` - ${formatNumberToken(Math.abs(off))}`;
    return [`${minBase}${tail}`, `${maxBase}${tail}`];
  }

  // totalRef is number, size is thickness param
  return [
    formatAffineExpr(0, -0.5, totalRef * 0.5 + off, totalRef, thicknessRef),
    formatAffineExpr(0, 0.5, totalRef * 0.5 + off, totalRef, thicknessRef),
  ];
}

interface Affine2 {
  a: number;
  b: number;
  c: number;
}

/**
 * Evaluates a `NumericExpr` (optionally expanding pure linear `variables`) and extracts
 * exact affine coefficients `a * varA + b * varB + c`, or returns `null` if the expression
 * uses unknown identifiers, non-linear functions, or non-linear arithmetic.
 */
function extractAffine2(
  expr: NumericExpr,
  varA: string | null,
  varB: string | null,
  variables?: Record<string, NumericExpr>
): Affine2 | null {
  if (typeof expr === 'number') {
    return Number.isFinite(expr) ? { a: 0, b: 0, c: cleanNum(expr) } : null;
  }
  const trimmed = expr.trim();
  if (!trimmed || NON_LINEAR_FN_REGEX.test(trimmed)) return null;

  const allowedLeaf = new Set<string>();
  if (varA) allowedLeaf.add(varA);
  if (varB) allowedLeaf.add(varB);

  const varKeys = new Set(Object.keys(variables ?? {}));
  const scopeAllow = new Set([...allowedLeaf, ...varKeys]);

  let compiledRoot;
  try {
    compiledRoot = compileExpression(trimmed, scopeAllow);
  } catch {
    return null;
  }

  // Recursively collect ordered variable dependencies and verify every leaf is in allowedLeaf
  const orderedVars: Array<{ name: string; compiled: ReturnType<typeof compileExpression> }> = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const collectDeps = (ids: ReadonlySet<string>): boolean => {
    for (const id of ids) {
      if (allowedLeaf.has(id)) continue;
      if (!variables || !(id in variables)) return false;
      if (visited.has(id)) continue;
      if (visiting.has(id)) return false;
      const vRaw = variables[id];
      if (typeof vRaw === 'string' && NON_LINEAR_FN_REGEX.test(vRaw)) return false;
      visiting.add(id);
      let cVar;
      try {
        cVar = compileExpression(String(vRaw), scopeAllow);
      } catch {
        return false;
      }
      if (!collectDeps(cVar.identifiers)) return false;
      visiting.delete(id);
      visited.add(id);
      orderedVars.push({ name: id, compiled: cVar });
    }
    return true;
  };

  if (!collectDeps(compiledRoot.identifiers)) return null;

  const evalAt = (valA: number, valB: number): number | null => {
    const scope: Record<string, number> = {};
    if (varA) scope[varA] = valA;
    if (varB) scope[varB] = valB;
    try {
      for (const item of orderedVars) {
        scope[item.name] = evaluateNumericExpression(item.compiled, scope);
      }
      const res = evaluateNumericExpression(compiledRoot, scope);
      return Number.isFinite(res) ? res : null;
    } catch {
      return null;
    }
  };

  const p0 = evalAt(1.0, 0.02);
  const pA = evalAt(2.0, 0.02);
  const pB = evalAt(1.0, 0.05);
  if (p0 === null || pA === null || pB === null) return null;

  const a = varA ? pA - p0 : 0;
  const b = varB ? (pB - p0) / 0.03 : 0;
  const c = p0 - a * 1.0 - b * 0.02;

  // Verify exact linearity at 3 independent probe points (catches products, divisions by var, powers)
  const probes: Array<[number, number]> = [
    [0.0, 0.0],
    [1.73, 0.031],
    [3.41, 0.077],
  ];
  for (const [ta, tb] of probes) {
    const actual = evalAt(ta, tb);
    if (actual === null) return null;
    const expected = a * ta + b * tb + c;
    if (Math.abs(actual - expected) > 1e-6) return null;
  }

  return { a: cleanNum(a), b: cleanNum(b), c: cleanNum(c) };
}

// ---------------------------------------------------------------------------
// Axis Placement Compiler & Recognizer
// ---------------------------------------------------------------------------

export function compileAxisPlacement(
  axisSpec: AxisPlacementSpec,
  totalRef: string | number,
  thicknessRef: string | number
): [NumericExpr, NumericExpr] {
  const safeFixedSize =
    axisSpec.size.mode === 'fixed' ? cleanNum(Math.max(0.003, axisSpec.size.meters)) : 0;
  const off = cleanNum(axisSpec.offset ?? 0);

  switch (axisSpec.anchor) {
    case 'stretch_inner': {
      const startOff = cleanNum(axisSpec.startOffset ?? off);
      const endOff = cleanNum(axisSpec.endOffset ?? off);
      return [
        formatAffineExpr(0, 1, startOff, totalRef, thicknessRef),
        formatAffineExpr(1, -1, -endOff, totalRef, thicknessRef),
      ];
    }
    case 'stretch_full': {
      const startOff = cleanNum(axisSpec.startOffset ?? -off);
      const endOff = cleanNum(axisSpec.endOffset ?? -off);
      const bStart = axisSpec.insetStartByThickness ? 1 : 0;
      const bEnd = axisSpec.insetEndByThickness ? -1 : 0;
      return [
        formatAffineExpr(0, bStart, startOff, totalRef, thicknessRef),
        formatAffineExpr(1, bEnd, -endOff, totalRef, thicknessRef),
      ];
    }
    case 'start': {
      if (axisSpec.size.mode === 'thickness') {
        return [
          formatAffineExpr(0, 0, off, totalRef, thicknessRef),
          formatAffineExpr(0, 1, off, totalRef, thicknessRef),
        ];
      }
      return [
        formatAffineExpr(0, 0, off, totalRef, thicknessRef),
        formatAffineExpr(0, 0, off + safeFixedSize, totalRef, thicknessRef),
      ];
    }
    case 'end': {
      if (axisSpec.size.mode === 'thickness') {
        return [
          formatAffineExpr(1, -1, -off, totalRef, thicknessRef),
          formatAffineExpr(1, 0, -off, totalRef, thicknessRef),
        ];
      }
      return [
        formatAffineExpr(1, 0, -off - safeFixedSize, totalRef, thicknessRef),
        formatAffineExpr(1, 0, -off, totalRef, thicknessRef),
      ];
    }
    case 'center': {
      return formatCenteredPair(totalRef, thicknessRef, axisSpec.size, off);
    }
  }
}

export function inferAxisPlacement(
  minExpr: NumericExpr,
  maxExpr: NumericExpr,
  totalRef: string | number,
  thicknessRef: string | number,
  variables?: Record<string, NumericExpr>
): AxisPlacementSpec | null {
  const totalName = typeof totalRef === 'string' ? totalRef : null;
  const thickName = typeof thicknessRef === 'string' ? thicknessRef : null;
  const fallbackThick = typeof thicknessRef === 'number' ? thicknessRef : 0.018;

  const lo = extractAffine2(minExpr, totalName, thickName, variables);
  const hi = extractAffine2(maxExpr, totalName, thickName, variables);
  if (!lo || !hi) return null;

  // 1. start: a1 = 0, a2 = 0
  if (approxEq(lo.a, 0) && approxEq(hi.a, 0)) {
    if (thickName && approxEq(lo.b, 0) && approxEq(hi.b, 1) && approxEq(lo.c, hi.c)) {
      return {
        anchor: 'start',
        size: { mode: 'thickness' },
        offset: cleanNum(lo.c),
      };
    }
    if (approxEq(lo.b, 0) && approxEq(hi.b, 0) && hi.c - lo.c >= 0.003 - EPS) {
      return {
        anchor: 'start',
        size: { mode: 'fixed', meters: cleanNum(hi.c - lo.c) },
        offset: cleanNum(lo.c),
      };
    }
    return null;
  }

  // 2. end: a1 = 1, a2 = 1
  if (totalName && approxEq(lo.a, 1) && approxEq(hi.a, 1)) {
    if (thickName && approxEq(lo.b, -1) && approxEq(hi.b, 0) && approxEq(lo.c, hi.c)) {
      return {
        anchor: 'end',
        size: { mode: 'thickness' },
        offset: cleanNum(-hi.c),
      };
    }
    if (approxEq(lo.b, 0) && approxEq(hi.b, 0) && hi.c - lo.c >= 0.003 - EPS) {
      return {
        anchor: 'end',
        size: { mode: 'fixed', meters: cleanNum(hi.c - lo.c) },
        offset: cleanNum(-hi.c),
      };
    }
    return null;
  }

  // 3. center: a1 = 0.5, a2 = 0.5
  if (totalName && approxEq(lo.a, 0.5) && approxEq(hi.a, 0.5)) {
    if (thickName && approxEq(lo.b, -0.5) && approxEq(hi.b, 0.5) && approxEq(lo.c, hi.c)) {
      return {
        anchor: 'center',
        size: { mode: 'thickness' },
        offset: cleanNum(lo.c),
      };
    }
    if (approxEq(lo.b, 0) && approxEq(hi.b, 0) && hi.c - lo.c >= 0.003 - EPS) {
      return {
        anchor: 'center',
        size: { mode: 'fixed', meters: cleanNum(hi.c - lo.c) },
        offset: cleanNum((lo.c + hi.c) * 0.5),
      };
    }
    return null;
  }

  // 4. stretch_inner: a1 = 0, a2 = 1, b1 = 1, b2 = -1
  if (
    totalName &&
    thickName &&
    approxEq(lo.a, 0) &&
    approxEq(hi.a, 1) &&
    approxEq(lo.b, 1) &&
    approxEq(hi.b, -1)
  ) {
    const startOff = cleanNum(lo.c);
    const endOff = cleanNum(-hi.c);
    const isSym = approxEq(startOff, endOff);
    return {
      anchor: 'stretch_inner',
      size: { mode: 'thickness' },
      offset: isSym ? startOff : 0,
      ...(!isSym ? { startOffset: startOff, endOffset: endOff } : {}),
    };
  }

  // 5. stretch_full: a1 = 0, a2 = 1, (b1, b2) in {(0,0), (1,0), (0,-1)}
  if (totalName && approxEq(lo.a, 0) && approxEq(hi.a, 1)) {
    const validB =
      (approxEq(lo.b, 0) && approxEq(hi.b, 0)) ||
      (Boolean(thickName) && approxEq(lo.b, 1) && approxEq(hi.b, 0)) ||
      (Boolean(thickName) && approxEq(lo.b, 0) && approxEq(hi.b, -1));
    if (!validB) return null;

    const insetStartByThickness = approxEq(lo.b, 1);
    const insetEndByThickness = approxEq(hi.b, -1);
    const startOff = cleanNum(lo.c);
    const endOff = cleanNum(-hi.c);
    const isSym = approxEq(startOff, endOff);

    return {
      anchor: 'stretch_full',
      size: thickName ? { mode: 'thickness' } : { mode: 'fixed', meters: fallbackThick },
      offset: isSym ? cleanNum(-startOff) : 0,
      ...(!isSym ? { startOffset: startOff, endOffset: endOff } : {}),
      ...(insetStartByThickness ? { insetStartByThickness: true } : {}),
      ...(insetEndByThickness ? { insetEndByThickness: true } : {}),
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Anchored Box Compiler, Recognizer & Defaults
// ---------------------------------------------------------------------------

export function compileAnchoredBoxToCustomBox(
  basePart: CustomBoxPartSpec,
  anchored: AnchoredBoxSpec,
  envelope: EnvelopeParamMapping
): CustomBoxPartSpec {
  const thickRef = getThicknessRef(envelope);
  const [x1, x2] = compileAxisPlacement(anchored.x, getAxisTotalRef('X', envelope), thickRef);
  const [y1, y2] = compileAxisPlacement(anchored.y, getAxisTotalRef('Y', envelope), thickRef);
  const [zIni, zFin] = compileAxisPlacement(anchored.z, getAxisTotalRef('Z', envelope), thickRef);

  return {
    ...basePart,
    kind: 'box',
    x1,
    x2,
    y1,
    y2,
    zIni,
    zFin,
  };
}

export function inferAnchoredBoxFromCustomBox(
  part: CustomBoxPartSpec,
  envelope: EnvelopeParamMapping,
  variables?: Record<string, NumericExpr>
): AnchoredBoxSpec | null {
  const thickRef = getThicknessRef(envelope);
  const x = inferAxisPlacement(part.x1, part.x2, getAxisTotalRef('X', envelope), thickRef, variables);
  if (!x) return null;
  const y = inferAxisPlacement(part.y1, part.y2, getAxisTotalRef('Y', envelope), thickRef, variables);
  if (!y) return null;
  const z = inferAxisPlacement(part.zIni, part.zFin, getAxisTotalRef('Z', envelope), thickRef, variables);
  if (!z) return null;
  return { x, y, z };
}

export function createDefaultAnchoredBox(
  envelope: EnvelopeParamMapping,
  orientation: 'horizontal' | 'vertical_x' | 'vertical_y' = 'horizontal'
): AnchoredBoxSpec {
  const defaultThickness: AxisSizeSpec = envelope.thicknessParam
    ? { mode: 'thickness' }
    : { mode: 'fixed', meters: 0.018 };

  if (orientation === 'vertical_x') {
    return {
      x: { anchor: 'center', size: defaultThickness, offset: 0 },
      y: { anchor: 'stretch_full', size: defaultThickness, offset: 0 },
      z: { anchor: 'stretch_inner', size: defaultThickness, offset: 0 },
    };
  }
  if (orientation === 'vertical_y') {
    return {
      x: { anchor: 'stretch_inner', size: defaultThickness, offset: 0 },
      y: { anchor: 'end', size: defaultThickness, offset: 0 },
      z: { anchor: 'stretch_inner', size: defaultThickness, offset: 0 },
    };
  }
  return {
    x: { anchor: 'stretch_inner', size: defaultThickness, offset: 0 },
    y: { anchor: 'stretch_full', size: defaultThickness, offset: 0 },
    z: { anchor: 'center', size: defaultThickness, offset: 0 },
  };
}

/**
 * Computes a safe visual `AnchoredBoxSpec` approximation from a part's current evaluated
 * coordinates when the user chooses to convert an advanced-formula box to anchored editing.
 */
export function approximateAnchoredBoxFromScope(
  part: CustomBoxPartSpec,
  envelope: EnvelopeParamMapping,
  scopeValues: ExprScope
): AnchoredBoxSpec {
  const safeEval = (expr: NumericExpr, fallback: number): number => {
    if (typeof expr === 'number') return Number.isFinite(expr) ? expr : fallback;
    try {
      const compiled = compileExpression(expr);
      const v = evaluateNumericExpression(compiled, scopeValues);
      return Number.isFinite(v) ? v : fallback;
    } catch {
      return fallback;
    }
  };

  const x1 = safeEval(part.x1, 0);
  const x2 = safeEval(part.x2, Math.max(0.2, envelope.fallbackWidth * 0.5));
  const y1 = safeEval(part.y1, 0);
  const y2 = safeEval(part.y2, Math.max(0.2, envelope.fallbackDepth));
  const z1 = safeEval(part.zIni, 0);
  const z2 = safeEval(part.zFin, 0.018);

  const mkAxis = (lo: number, hi: number): AxisPlacementSpec => {
    const start = Math.min(lo, hi);
    const size = Math.max(0.015, Math.abs(hi - lo));
    return {
      anchor: 'start',
      size: { mode: 'fixed', meters: cleanNum(size) },
      offset: cleanNum(start),
    };
  };

  return {
    x: mkAxis(x1, x2),
    y: mkAxis(y1, y2),
    z: mkAxis(z1, z2),
  };
}

// ---------------------------------------------------------------------------
// Anchored Cylinder Compiler & Recognizer
// ---------------------------------------------------------------------------

function compileCenterAnchor(
  centerSpec: CenterAnchorSpec,
  totalRef: string | number
): NumericExpr {
  const off = cleanNum(centerSpec.offset);
  if (centerSpec.anchor === 'start') {
    return off;
  }
  if (centerSpec.anchor === 'end') {
    return formatAffineExpr(1, 0, -off, totalRef, 0);
  }
  return formatAffineExpr(0.5, 0, off, totalRef, 0);
}

function inferCenterAnchor(
  expr: NumericExpr,
  totalRef: string | number,
  variables?: Record<string, NumericExpr>
): CenterAnchorSpec | null {
  const totalName = typeof totalRef === 'string' ? totalRef : null;
  const aff = extractAffine2(expr, totalName, null, variables);
  if (!aff) return null;
  if (approxEq(aff.a, 0)) {
    return { anchor: 'start', offset: cleanNum(aff.c) };
  }
  if (totalName && approxEq(aff.a, 1)) {
    return { anchor: 'end', offset: cleanNum(-aff.c) };
  }
  if (totalName && approxEq(aff.a, 0.5)) {
    return { anchor: 'center', offset: cleanNum(aff.c) };
  }
  return null;
}

function getCylinderCrossAxes(axis: AxisId): [AxisId, AxisId] {
  if (axis === 'X') return ['Y', 'Z'];
  if (axis === 'Y') return ['X', 'Z'];
  return ['X', 'Y'];
}

function exprMidpoint(a: NumericExpr, b: NumericExpr): NumericExpr {
  if (typeof a === 'number' && typeof b === 'number') {
    return cleanNum((a + b) * 0.5);
  }
  return `(${String(a)} + ${String(b)}) * 0.5`;
}

function exprOffsetByRadius(center: NumericExpr, radius: number, sign: '+' | '-'): NumericExpr {
  const r = cleanNum(radius);
  if (typeof center === 'number') {
    return cleanNum(sign === '+' ? center + r : center - r);
  }
  return `${center} ${sign} ${formatNumberToken(r)}`;
}

export function compileAnchoredCylinderToCustomCylinder(
  basePart: CustomCylinderPartSpec,
  anchored: AnchoredCylinderSpec,
  envelope: EnvelopeParamMapping
): CustomCylinderPartSpec {
  const radius = cleanNum(Math.max(0.003, anchored.diameterMeters * 0.5));
  const thickRef = getThicknessRef(envelope);
  const [uAxis, vAxis] = getCylinderCrossAxes(anchored.axis);
  const uExpr = compileCenterAnchor(anchored.uCenter, getAxisTotalRef(uAxis, envelope));
  const vExpr = compileCenterAnchor(anchored.vCenter, getAxisTotalRef(vAxis, envelope));
  const [spanIni, spanFin] = compileAxisPlacement(
    anchored.span,
    getAxisTotalRef(anchored.axis, envelope),
    thickRef
  );

  // Strip stale axis fields from basePart
  const cleaned: CustomCylinderPartSpec = {
    ...basePart,
    kind: 'cylinder',
    axis: anchored.axis,
    radius,
    cx: 0,
    cy: 0,
    zIni: 0,
    zFin: 0.1,
  };
  delete cleaned.xIni;
  delete cleaned.xFin;
  delete cleaned.yIni;
  delete cleaned.yFin;
  delete cleaned.cz;

  if (anchored.axis === 'Z') {
    cleaned.cx = uExpr;
    cleaned.cy = vExpr;
    cleaned.zIni = spanIni;
    cleaned.zFin = spanFin;
    return cleaned;
  }

  if (anchored.axis === 'X') {
    cleaned.xIni = spanIni;
    cleaned.xFin = spanFin;
    cleaned.cx = exprMidpoint(spanIni, spanFin);
    cleaned.cy = uExpr;
    cleaned.cz = vExpr;
    cleaned.zIni = exprOffsetByRadius(vExpr, radius, '-');
    cleaned.zFin = exprOffsetByRadius(vExpr, radius, '+');
    return cleaned;
  }

  // axis === 'Y'
  cleaned.yIni = spanIni;
  cleaned.yFin = spanFin;
  cleaned.cx = uExpr;
  cleaned.cy = exprMidpoint(spanIni, spanFin);
  cleaned.cz = vExpr;
  cleaned.zIni = exprOffsetByRadius(vExpr, radius, '-');
  cleaned.zFin = exprOffsetByRadius(vExpr, radius, '+');
  return cleaned;
}

export function inferAnchoredCylinderFromCustomCylinder(
  part: CustomCylinderPartSpec,
  envelope: EnvelopeParamMapping,
  variables?: Record<string, NumericExpr>
): AnchoredCylinderSpec | null {
  const axis: AxisId = part.axis ?? 'Z';
  const radAff = extractAffine2(part.radius, null, null, variables);
  if (!radAff || radAff.c < 0.003 - EPS) return null;
  const diameterMeters = cleanNum(radAff.c * 2);

  const thickRef = getThicknessRef(envelope);
  const [uAxis, vAxis] = getCylinderCrossAxes(axis);

  if (axis === 'Z') {
    const uCenter = inferCenterAnchor(part.cx, getAxisTotalRef(uAxis, envelope), variables);
    const vCenter = inferCenterAnchor(part.cy, getAxisTotalRef(vAxis, envelope), variables);
    const span = inferAxisPlacement(
      part.zIni,
      part.zFin,
      getAxisTotalRef('Z', envelope),
      thickRef,
      variables
    );
    if (!uCenter || !vCenter || !span) return null;
    return { axis, diameterMeters, span, uCenter, vCenter };
  }

  const czExpr =
    part.cz !== undefined
      ? part.cz
      : `(${String(part.zIni)} + ${String(part.zFin)}) * 0.5`;

  if (axis === 'X') {
    if (part.xIni === undefined || part.xFin === undefined) return null;
    const uCenter = inferCenterAnchor(part.cy, getAxisTotalRef(uAxis, envelope), variables);
    const vCenter = inferCenterAnchor(czExpr, getAxisTotalRef(vAxis, envelope), variables);
    const span = inferAxisPlacement(
      part.xIni,
      part.xFin,
      getAxisTotalRef('X', envelope),
      thickRef,
      variables
    );
    if (!uCenter || !vCenter || !span) return null;
    return { axis, diameterMeters, span, uCenter, vCenter };
  }

  // axis === 'Y'
  if (part.yIni === undefined || part.yFin === undefined) return null;
  const uCenter = inferCenterAnchor(part.cx, getAxisTotalRef(uAxis, envelope), variables);
  const vCenter = inferCenterAnchor(czExpr, getAxisTotalRef(vAxis, envelope), variables);
  const span = inferAxisPlacement(
    part.yIni,
    part.yFin,
    getAxisTotalRef('Y', envelope),
    thickRef,
    variables
  );
  if (!uCenter || !vCenter || !span) return null;
  return { axis, diameterMeters, span, uCenter, vCenter };
}

export function createDefaultAnchoredCylinder(): AnchoredCylinderSpec {
  return {
    axis: 'Z',
    diameterMeters: 0.036,
    span: { anchor: 'start', size: { mode: 'fixed', meters: 0.4 }, offset: 0 },
    uCenter: { anchor: 'center', offset: 0 },
    vCenter: { anchor: 'center', offset: 0 },
  };
}

// ---------------------------------------------------------------------------
// Simple Visual Repeat Compiler & Recognizer
// ---------------------------------------------------------------------------

function stripTemplateSuffix(rawId: string): string {
  const cleaned = rawId
    .replace(/_\$\{[^}]+\}$/, '')
    .replace(/\$\{[^}]+\}/g, '')
    .replace(/_+$/, '')
    .trim();
  return cleaned || 'pieza';
}

function pickUniqueVar(base: string, occupied: ReadonlySet<string>): string {
  if (!occupied.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}_${i}`;
    if (!occupied.has(candidate)) return candidate;
  }
  return `${base}_v`;
}

function buildRepeatStartAndStep(
  repeat: SimpleRepeatConfig,
  totalRef: string | number,
  thicknessRef: string | number
): { countExpr: NumericExpr; startExpr: NumericExpr; stepExpr: NumericExpr } {
  const countExpr: NumericExpr =
    repeat.count.mode === 'fixed'
      ? Math.max(1, Math.round(repeat.count.count))
      : repeat.count.paramId;

  const startM = cleanNum(repeat.startMargin);
  const endM = cleanNum(repeat.endMargin);
  const isInner = repeat.spanMode === 'inner';

  if (repeat.mode === 'fixed_step') {
    const startExpr = formatAffineExpr(0, isInner ? 1 : 0, startM, totalRef, thicknessRef);
    const stepExpr = cleanNum(Math.max(0.005, repeat.stepMeters));
    return { countExpr, startExpr, stepExpr };
  }

  // Distribute N pieces evenly inside [rangeStart, rangeEnd] with N+1 equal intervals
  const rangeStart = formatAffineExpr(0, isInner ? 1 : 0, startM, totalRef, thicknessRef);
  const spanExpr = formatAffineExpr(
    1,
    isInner ? -2 : 0,
    -(startM + endM),
    totalRef,
    thicknessRef
  );

  const denomStr =
    repeat.count.mode === 'fixed'
      ? String(Math.max(1, Math.round(repeat.count.count)) + 1)
      : `(${repeat.count.paramId} + 1)`;

  const spanWrapped = typeof spanExpr === 'number' ? formatNumberToken(spanExpr) : `(${spanExpr})`;
  const stepExpr: NumericExpr = `${spanWrapped} / ${denomStr}`;
  const startExpr: NumericExpr =
    rangeStart === 0
      ? stepExpr
      : `${typeof rangeStart === 'number' ? formatNumberToken(rangeStart) : rangeStart} + ${stepExpr}`;

  return { countExpr, startExpr, stepExpr };
}

function buildRepeatedAxisPair(
  varName: string,
  size: AxisSizeSpec,
  thicknessRef: string | number,
  mode: SimpleRepeatMode
): [NumericExpr, NumericExpr] {
  const isThick = size.mode === 'thickness' && typeof thicknessRef === 'string';
  const fixedM =
    size.mode === 'thickness'
      ? typeof thicknessRef === 'number'
        ? thicknessRef
        : 0.018
      : cleanNum(Math.max(0.003, size.meters));

  if (mode === 'distribute') {
    if (isThick) {
      return [`${varName} - ${thicknessRef} * 0.5`, `${varName} + ${thicknessRef} * 0.5`];
    }
    const half = formatNumberToken(fixedM * 0.5);
    return [`${varName} - ${half}`, `${varName} + ${half}`];
  }

  // fixed_step: piece starts at varName and extends +size
  if (isThick) {
    return [varName, `${varName} + ${thicknessRef}`];
  }
  return [varName, `${varName} + ${formatNumberToken(fixedM)}`];
}

export function createDefaultSimpleRepeat(axis: AxisId = 'Z'): SimpleRepeatConfig {
  return {
    axis,
    count: { mode: 'fixed', count: 3 },
    mode: 'distribute',
    spanMode: 'inner',
    startMargin: 0,
    endMargin: 0,
    stepMeters: 0.12,
  };
}

export function compileSimpleRepeatBox(
  basePart: CustomBoxPartSpec,
  anchored: AnchoredBoxSpec,
  repeat: SimpleRepeatConfig,
  envelope: EnvelopeParamMapping,
  occupiedVarNames: ReadonlySet<string> = new Set(),
  existingBlockId?: string
): CustomPartRepeatBlock {
  const baseId = stripTemplateSuffix(basePart.id);
  const varName = pickUniqueVar(`pos_${repeat.axis.toLowerCase()}`, occupiedVarNames);
  const nextOccupied = new Set(occupiedVarNames);
  nextOccupied.add(varName);
  const indexVarName = pickUniqueVar('idx', nextOccupied);

  const thickRef = getThicknessRef(envelope);
  const totalRef = getAxisTotalRef(repeat.axis, envelope);
  const { countExpr, startExpr, stepExpr } = buildRepeatStartAndStep(repeat, totalRef, thickRef);

  // Compile non-repeated axes cleanly with AnchoredBoxSpec
  const compiledFull = compileAnchoredBoxToCustomBox(basePart, anchored, envelope);
  const repeatedAxisSpec =
    repeat.axis === 'X' ? anchored.x : repeat.axis === 'Y' ? anchored.y : anchored.z;
  const [repMin, repMax] = buildRepeatedAxisPair(
    varName,
    repeatedAxisSpec.size,
    thickRef,
    repeat.mode
  );

  const childPart: CustomBoxPartSpec = {
    ...compiledFull,
    id: `${baseId}_\${${indexVarName}}`,
  };
  delete childPart.repeat;

  if (repeat.axis === 'X') {
    childPart.x1 = repMin;
    childPart.x2 = repMax;
  } else if (repeat.axis === 'Y') {
    childPart.y1 = repMin;
    childPart.y2 = repMax;
  } else {
    childPart.zIni = repMin;
    childPart.zFin = repMax;
  }

  return {
    kind: 'repeat',
    id: existingBlockId || `rep_${baseId}`,
    repeat: {
      varName,
      indexVarName,
      countExpr,
      startExpr,
      stepExpr,
    },
    parts: [childPart],
  };
}

export function compileSimpleRepeatCylinder(
  basePart: CustomCylinderPartSpec,
  anchored: AnchoredCylinderSpec,
  repeat: SimpleRepeatConfig,
  envelope: EnvelopeParamMapping,
  occupiedVarNames: ReadonlySet<string> = new Set(),
  existingBlockId?: string
): CustomPartRepeatBlock {
  const baseId = stripTemplateSuffix(basePart.id);
  const varName = pickUniqueVar(`pos_${repeat.axis.toLowerCase()}`, occupiedVarNames);
  const nextOccupied = new Set(occupiedVarNames);
  nextOccupied.add(varName);
  const indexVarName = pickUniqueVar('idx', nextOccupied);

  const thickRef = getThicknessRef(envelope);
  const totalRef = getAxisTotalRef(repeat.axis, envelope);
  const { countExpr, startExpr, stepExpr } = buildRepeatStartAndStep(repeat, totalRef, thickRef);

  const compiledFull = compileAnchoredCylinderToCustomCylinder(basePart, anchored, envelope);
  const childPart: CustomCylinderPartSpec = {
    ...compiledFull,
    id: `${baseId}_\${${indexVarName}}`,
  };
  delete childPart.repeat;

  const radius = cleanNum(Math.max(0.003, anchored.diameterMeters * 0.5));

  if (repeat.axis === anchored.axis) {
    // Repeated along cylinder's own length axis
    const [repMin, repMax] = buildRepeatedAxisPair(varName, anchored.span.size, thickRef, repeat.mode);
    if (anchored.axis === 'Z') {
      childPart.zIni = repMin;
      childPart.zFin = repMax;
    } else if (anchored.axis === 'X') {
      childPart.xIni = repMin;
      childPart.xFin = repMax;
      childPart.cx = exprMidpoint(repMin, repMax);
    } else {
      childPart.yIni = repMin;
      childPart.yFin = repMax;
      childPart.cy = exprMidpoint(repMin, repMax);
    }
  } else {
    // Repeated across one of the cylinder's center coordinates
    if (repeat.axis === 'X') {
      childPart.cx = varName;
    } else if (repeat.axis === 'Y') {
      childPart.cy = varName;
    } else {
      childPart.cz = varName;
      childPart.zIni = exprOffsetByRadius(varName, radius, '-');
      childPart.zFin = exprOffsetByRadius(varName, radius, '+');
    }
  }

  return {
    kind: 'repeat',
    id: existingBlockId || `rep_${baseId}`,
    repeat: {
      varName,
      indexVarName,
      countExpr,
      startExpr,
      stepExpr,
    },
    parts: [childPart],
  };
}

function exprUsesIdentifier(expr: NumericExpr | undefined, targetId: string): boolean {
  if (expr === undefined || typeof expr === 'number') return false;
  try {
    return compileExpression(expr).identifiers.has(targetId);
  } catch {
    return false;
  }
}

function inferCountSpec(countExpr: NumericExpr): SimpleRepeatCountSpec | null {
  if (typeof countExpr === 'number') {
    if (Number.isInteger(countExpr) && countExpr >= 1) {
      return { mode: 'fixed', count: countExpr };
    }
    return null;
  }
  const trimmed = countExpr.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number(trimmed);
    return n >= 1 ? { mode: 'fixed', count: n } : null;
  }
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(trimmed)) {
    return { mode: 'param', paramId: trimmed };
  }
  return null;
}

function inferRepeatDistribution(
  repeatSpec: CustomPartRepeatBlock['repeat'],
  expectedMode: SimpleRepeatMode,
  totalRef: string | number,
  thicknessRef: string | number,
  variables?: Record<string, NumericExpr>
): Omit<SimpleRepeatConfig, 'axis'> | null {
  const count = inferCountSpec(repeatSpec.countExpr);
  if (!count) return null;

  const totalName = typeof totalRef === 'string' ? totalRef : null;
  const thickName = typeof thicknessRef === 'string' ? thicknessRef : null;
  const startExpr = repeatSpec.startExpr ?? 0;
  const stepExpr = repeatSpec.stepExpr ?? 1;

  if (expectedMode === 'fixed_step') {
    const stepAff = extractAffine2(stepExpr, null, null, variables);
    if (!stepAff || stepAff.c < 0.003 - EPS) return null;
    const startAff = extractAffine2(startExpr, totalName, thickName, variables);
    if (!startAff || !approxEq(startAff.a, 0)) return null;
    if (!(approxEq(startAff.b, 0) || (thickName && approxEq(startAff.b, 1)))) return null;
    return {
      count,
      mode: 'fixed_step',
      spanMode: approxEq(startAff.b, 1) ? 'inner' : 'full',
      startMargin: cleanNum(startAff.c),
      endMargin: 0,
      stepMeters: cleanNum(stepAff.c),
    };
  }

  // Distribute mode: stepExpr = span / (N + 1) and startExpr = rangeStart + stepExpr
  const denomExprStr =
    count.mode === 'fixed' ? String(count.count + 1) : `(${count.paramId} + 1)`;

  // Substitute paramId with a constant test value when checking affine form in (total, thickness)
  const extraVars: Record<string, NumericExpr> = { ...(variables ?? {}) };
  if (count.mode === 'param') {
    // Probe at two distinct param counts (3 and 5) to verify stepExpr * (param + 1) is invariant in param!
    const vars3 = { ...extraVars, [count.paramId]: 3 };
    const vars5 = { ...extraVars, [count.paramId]: 5 };
    const span3 = extractAffine2(`(${String(stepExpr)}) * 4`, totalName, thickName, vars3);
    const span5 = extractAffine2(`(${String(stepExpr)}) * 6`, totalName, thickName, vars5);
    if (
      !span3 ||
      !span5 ||
      !approxEq(span3.a, span5.a) ||
      !approxEq(span3.b, span5.b) ||
      !approxEq(span3.c, span5.c)
    ) {
      return null;
    }
    const start3 = extractAffine2(`(${String(startExpr)}) - (${String(stepExpr)})`, totalName, thickName, vars3);
    const start5 = extractAffine2(`(${String(startExpr)}) - (${String(stepExpr)})`, totalName, thickName, vars5);
    if (
      !start3 ||
      !start5 ||
      !approxEq(start3.a, start5.a) ||
      !approxEq(start3.b, start5.b) ||
      !approxEq(start3.c, start5.c)
    ) {
      return null;
    }
    if (!approxEq(span3.a, 1) || !approxEq(start3.a, 0)) return null;
    const isInner = Boolean(thickName) && approxEq(span3.b, -2) && approxEq(start3.b, 1);
    const isFull = approxEq(span3.b, 0) && approxEq(start3.b, 0);
    if (!isInner && !isFull) return null;

    const startMargin = cleanNum(start3.c);
    const endMargin = cleanNum(-span3.c - startMargin);
    return {
      count,
      mode: 'distribute',
      spanMode: isInner ? 'inner' : 'full',
      startMargin,
      endMargin,
      stepMeters: 0.12,
    };
  }

  const spanAff = extractAffine2(
    `(${String(stepExpr)}) * ${denomExprStr}`,
    totalName,
    thickName,
    extraVars
  );
  const startAff = extractAffine2(
    `(${String(startExpr)}) - (${String(stepExpr)})`,
    totalName,
    thickName,
    extraVars
  );
  if (!spanAff || !startAff) return null;

  if (totalName) {
    if (!approxEq(spanAff.a, 1) || !approxEq(startAff.a, 0)) return null;
    const isInner = Boolean(thickName) && approxEq(spanAff.b, -2) && approxEq(startAff.b, 1);
    const isFull = approxEq(spanAff.b, 0) && approxEq(startAff.b, 0);
    if (!isInner && !isFull) return null;

    const startMargin = cleanNum(startAff.c);
    const endMargin = cleanNum(-spanAff.c - startMargin);
    return {
      count,
      mode: 'distribute',
      spanMode: isInner ? 'inner' : 'full',
      startMargin,
      endMargin,
      stepMeters: 0.12,
    };
  }

  // Fallback when totalRef is a literal number
  const totalNum = totalRef as number;
  if (!approxEq(startAff.a, 0) || !approxEq(spanAff.a, 0)) return null;
  const isInner = Boolean(thickName) && approxEq(spanAff.b, -2) && approxEq(startAff.b, 1);
  const isFull = approxEq(spanAff.b, 0) && approxEq(startAff.b, 0);
  if (!isInner && !isFull) return null;
  const startMargin = cleanNum(startAff.c);
  const endMargin = cleanNum(totalNum - spanAff.c - startMargin);
  return {
    count,
    mode: 'distribute',
    spanMode: isInner ? 'inner' : 'full',
    startMargin,
    endMargin,
    stepMeters: 0.12,
  };
}

export function inferSimpleRepeatBlock(
  block: CustomPartRepeatBlock,
  envelope: EnvelopeParamMapping,
  variables?: Record<string, NumericExpr>
): InferredSimpleRepeat | null {
  if (block.parts.length !== 1) return null;
  if (block.when) return null;
  if (block.variables && Object.keys(block.variables).length > 0) return null;

  const child = block.parts[0];
  if (child.kind === 'repeat' || child.repeat) return null;

  const varName = block.repeat.varName;
  if (!varName) return null;

  const thickRef = getThicknessRef(envelope);
  const thickName = typeof thickRef === 'string' ? thickRef : null;

  if (child.kind === 'box') {
    const usesX = exprUsesIdentifier(child.x1, varName) || exprUsesIdentifier(child.x2, varName);
    const usesY = exprUsesIdentifier(child.y1, varName) || exprUsesIdentifier(child.y2, varName);
    const usesZ = exprUsesIdentifier(child.zIni, varName) || exprUsesIdentifier(child.zFin, varName);
    const usedCount = Number(usesX) + Number(usesY) + Number(usesZ);
    if (usedCount !== 1) return null;

    const axis: AxisId = usesX ? 'X' : usesY ? 'Y' : 'Z';
    const [repLoExpr, repHiExpr] =
      axis === 'X'
        ? [child.x1, child.x2]
        : axis === 'Y'
          ? [child.y1, child.y2]
          : [child.zIni, child.zFin];

    const loAff = extractAffine2(repLoExpr, varName, thickName, variables);
    const hiAff = extractAffine2(repHiExpr, varName, thickName, variables);
    if (!loAff || !hiAff || !approxEq(loAff.a, 1) || !approxEq(hiAff.a, 1)) return null;

    let detectedMode: SimpleRepeatMode | null = null;
    let pieceSize: AxisSizeSpec | null = null;

    // Centered on varName -> 'distribute'
    if (
      thickName &&
      approxEq(loAff.b, -0.5) &&
      approxEq(hiAff.b, 0.5) &&
      approxEq(loAff.c, 0) &&
      approxEq(hiAff.c, 0)
    ) {
      detectedMode = 'distribute';
      pieceSize = { mode: 'thickness' };
    } else if (
      approxEq(loAff.b, 0) &&
      approxEq(hiAff.b, 0) &&
      hiAff.c > 0.0014 &&
      approxEq(loAff.c, -hiAff.c)
    ) {
      detectedMode = 'distribute';
      pieceSize = { mode: 'fixed', meters: cleanNum(hiAff.c * 2) };
    } else if (approxEq(loAff.b, 0) && approxEq(loAff.c, 0)) {
      // Starting at varName -> 'fixed_step'
      if (thickName && approxEq(hiAff.b, 1) && approxEq(hiAff.c, 0)) {
        detectedMode = 'fixed_step';
        pieceSize = { mode: 'thickness' };
      } else if (approxEq(hiAff.b, 0) && hiAff.c >= 0.003 - EPS) {
        detectedMode = 'fixed_step';
        pieceSize = { mode: 'fixed', meters: cleanNum(hiAff.c) };
      }
    }

    if (!detectedMode || !pieceSize) return null;

    const dist = inferRepeatDistribution(
      block.repeat,
      detectedMode,
      getAxisTotalRef(axis, envelope),
      thickRef,
      variables
    );
    if (!dist) return null;

    const x =
      axis === 'X'
        ? { anchor: 'center' as const, size: pieceSize, offset: 0 }
        : inferAxisPlacement(child.x1, child.x2, getAxisTotalRef('X', envelope), thickRef, variables);
    const y =
      axis === 'Y'
        ? { anchor: 'center' as const, size: pieceSize, offset: 0 }
        : inferAxisPlacement(child.y1, child.y2, getAxisTotalRef('Y', envelope), thickRef, variables);
    const z =
      axis === 'Z'
        ? { anchor: 'center' as const, size: pieceSize, offset: 0 }
        : inferAxisPlacement(child.zIni, child.zFin, getAxisTotalRef('Z', envelope), thickRef, variables);

    if (!x || !y || !z) return null;

    return {
      kind: 'box',
      baseId: stripTemplateSuffix(child.id),
      childPart: child,
      anchored: { x, y, z },
      repeat: { axis, ...dist },
    };
  }

  if (child.kind === 'cylinder') {
    const cylAxis: AxisId = child.axis ?? 'Z';
    const usesX =
      exprUsesIdentifier(child.cx, varName) ||
      exprUsesIdentifier(child.xIni, varName) ||
      exprUsesIdentifier(child.xFin, varName);
    const usesY =
      exprUsesIdentifier(child.cy, varName) ||
      exprUsesIdentifier(child.yIni, varName) ||
      exprUsesIdentifier(child.yFin, varName);
    const usesZ =
      exprUsesIdentifier(child.cz, varName) ||
      exprUsesIdentifier(child.zIni, varName) ||
      exprUsesIdentifier(child.zFin, varName);
    if (Number(usesX) + Number(usesY) + Number(usesZ) !== 1) return null;

    const axis: AxisId = usesX ? 'X' : usesY ? 'Y' : 'Z';
    const radAff = extractAffine2(child.radius, null, null, variables);
    if (!radAff || radAff.c < 0.003 - EPS) return null;
    const diameterMeters = cleanNum(radAff.c * 2);

    const totalRef = getAxisTotalRef(axis, envelope);
    // Try distribute first, then fixed_step (for cross-axis repeats where varName is center directly)
    let dist: Omit<SimpleRepeatConfig, 'axis'> | null = null;
    let spanSpec: AxisPlacementSpec | null = null;

    if (axis === cylAxis) {
      const [loE, hiE] =
        cylAxis === 'Z'
          ? [child.zIni, child.zFin]
          : cylAxis === 'X'
            ? [child.xIni ?? 0, child.xFin ?? 0]
            : [child.yIni ?? 0, child.yFin ?? 0];
      const loAff = extractAffine2(loE, varName, thickName, variables);
      const hiAff = extractAffine2(hiE, varName, thickName, variables);
      if (!loAff || !hiAff || !approxEq(loAff.a, 1) || !approxEq(hiAff.a, 1)) return null;

      if (approxEq(loAff.b, 0) && approxEq(hiAff.b, 0) && hiAff.c > 0.0014 && approxEq(loAff.c, -hiAff.c)) {
        dist = inferRepeatDistribution(block.repeat, 'distribute', totalRef, thickRef, variables);
        spanSpec = { anchor: 'center', size: { mode: 'fixed', meters: cleanNum(hiAff.c * 2) }, offset: 0 };
      } else if (approxEq(loAff.b, 0) && approxEq(loAff.c, 0) && approxEq(hiAff.b, 0) && hiAff.c >= 0.003 - EPS) {
        dist = inferRepeatDistribution(block.repeat, 'fixed_step', totalRef, thickRef, variables);
        spanSpec = { anchor: 'start', size: { mode: 'fixed', meters: cleanNum(hiAff.c) }, offset: 0 };
      }
    } else {
      // Cross-axis center repeat
      dist =
        inferRepeatDistribution(block.repeat, 'distribute', totalRef, thickRef, variables) ??
        inferRepeatDistribution(block.repeat, 'fixed_step', totalRef, thickRef, variables);
      const [loE, hiE] =
        cylAxis === 'Z'
          ? [child.zIni, child.zFin]
          : cylAxis === 'X'
            ? [child.xIni ?? 0, child.xFin ?? 0]
            : [child.yIni ?? 0, child.yFin ?? 0];
      spanSpec = inferAxisPlacement(loE, hiE, getAxisTotalRef(cylAxis, envelope), thickRef, variables);
    }

    if (!dist || !spanSpec) return null;

    const [uAxis, vAxis] = getCylinderCrossAxes(cylAxis);
    const czExpr =
      child.cz !== undefined
        ? child.cz
        : `(${String(child.zIni)} + ${String(child.zFin)}) * 0.5`;

    const rawUExpr = cylAxis === 'X' ? child.cy : child.cx;
    const rawVExpr = cylAxis === 'Z' ? child.cy : czExpr;

    const uCenter: CenterAnchorSpec | null =
      uAxis === axis
        ? { anchor: 'center', offset: 0 }
        : inferCenterAnchor(rawUExpr, getAxisTotalRef(uAxis, envelope), variables);
    const vCenter: CenterAnchorSpec | null =
      vAxis === axis
        ? { anchor: 'center', offset: 0 }
        : inferCenterAnchor(rawVExpr, getAxisTotalRef(vAxis, envelope), variables);

    if (!uCenter || !vCenter) return null;

    return {
      kind: 'cylinder',
      baseId: stripTemplateSuffix(child.id),
      childPart: child,
      anchored: { axis: cylAxis, diameterMeters, span: spanSpec, uCenter, vCenter },
      repeat: { axis, ...dist },
    };
  }

  return null;
}

export function unwrapSimpleRepeatToPart(
  inferred: InferredSimpleRepeat,
  envelope: EnvelopeParamMapping
): CustomBoxPartSpec | CustomCylinderPartSpec {
  if (inferred.kind === 'box') {
    const base: CustomBoxPartSpec = {
      ...inferred.childPart,
      id: inferred.baseId,
    };
    return compileAnchoredBoxToCustomBox(base, inferred.anchored, envelope);
  }
  const base: CustomCylinderPartSpec = {
    ...inferred.childPart,
    id: inferred.baseId,
  };
  return compileAnchoredCylinderToCustomCylinder(base, inferred.anchored, envelope);
}

/**
 * Helper to create a clean default box part using anchored envelope coordinates
 * (ready for Simple Mode without hardcoded arbitrary meter coordinates).
 */
export function createAnchoredDefaultBoxPart(
  id: string,
  materialId: string,
  envelope: EnvelopeParamMapping,
  partRole: PartRole = 'panel'
): CustomBoxPartSpec {
  const base: CustomBoxPartSpec = {
    kind: 'box',
    id,
    materialId,
    partRole,
    subcategory: 'Estructura',
    x1: 0,
    y1: 0,
    x2: 0.4,
    y2: 0.3,
    zIni: 0,
    zFin: 0.018,
  };
  return compileAnchoredBoxToCustomBox(base, createDefaultAnchoredBox(envelope, 'horizontal'), envelope);
}

export function createAnchoredDefaultCylinderPart(
  id: string,
  materialId: string,
  envelope: EnvelopeParamMapping
): CustomCylinderPartSpec {
  const base: CustomCylinderPartSpec = {
    kind: 'cylinder',
    id,
    materialId,
    partRole: 'hardware',
    subcategory: 'Herrajes',
    axis: 'Z',
    cx: 0.25,
    cy: 0.25,
    radius: 0.018,
    zIni: 0,
    zFin: 0.4,
  };
  return compileAnchoredCylinderToCustomCylinder(base, createDefaultAnchoredCylinder(), envelope);
}
