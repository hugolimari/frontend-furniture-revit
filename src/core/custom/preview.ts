import {
  computeBounds,
  GeometryValidationError,
  normalizePrimitive,
  quantizeMeters,
} from '../geometry/sanitizer';
import {
  Bounds3D,
  BoxPrimitive,
  buildMaterialParamName,
  evalVisibilityParam,
  LodVisibility,
  Loop2D,
  MaterialSpec,
  ModelIR,
  ParamDescriptor,
  ParamValue,
  RevitCategoryId,
  SolidPrimitive,
  SweepPathSegment,
  Vec2,
  Vec3,
} from '../types';
import { compileCustomTemplate } from './compiler';
import { CustomTemplateValidationError, ExpressionError } from './errors';
import {
  BUILTIN_CONSTANTS,
  compileExpression,
  compileTemplateString,
  detectExpressionCycle,
  evaluateBooleanExpression,
  evaluateNumericExpression,
  evaluateTemplateString,
  ExprScope,
  ExprValue,
} from './expression';
import {
  ConditionExpr,
  CustomLoop2D,
  CustomPartItem,
  CustomPartRepeatBlock,
  CustomPartSpec,
  CustomRepeatSpec,
  CustomSweepPathSegment,
  CustomTemplateSpecV1,
  ExprVec2,
  ExprVec3,
  MAX_REPEAT_ITERATIONS,
  MAX_REPEAT_NESTING_DEPTH,
  MAX_TOTAL_CUSTOM_PRIMITIVES,
  NumericExpr,
} from './schema';
import { validateCustomTemplateSpec } from './validate';

export interface CustomTemplateDiagnostic {
  severity: 'error' | 'warning';
  category: 'schema' | 'expression' | 'geometry';
  code: string;
  path: string;
  message: string;
  partPath?: number[];
  primitiveId?: string;
}

export interface CustomTemplatePreviewResult {
  /** Strictly valid & ready to save/export (zero errors). */
  isValid: boolean;
  /** Preview ModelIR containing valid solids + safe red error proxy solids for B-Rep failures. */
  previewModel: ModelIR;
  /** Resolved parameter values used for preview. */
  resolvedParams: Record<string, ParamValue>;
  /** Evaluated template-level scope (params + valid variables) for live formula previews. */
  scopeValues: Record<string, ExprValue>;
  /** Generated primitive IDs that have B-Rep / geometry errors (highlighted in red in 3D). */
  errorPrimitiveIds: string[];
  /** Mapping from generated primitive ID -> originating spec partPath key (e.g. "6.0"). */
  primitiveToPartPath: Record<string, string>;
  /** Mapping from originating spec partPath key -> generated primitive IDs. */
  partPathToPrimitives: Record<string, string[]>;
  /** All diagnostics across schema, expressions, and B-Rep geometry. */
  diagnostics: CustomTemplateDiagnostic[];
}

const DEFAULT_LOD: LodVisibility = {
  coarse: true,
  medium: true,
  fine: true,
  plan: true,
};

const FALLBACK_MATERIAL: MaterialSpec = {
  id: '_fallback',
  revitName: 'Material Base',
  paramName: 'Mat_Fallback',
  label: { es: 'Material base', en: 'Base material' },
  rgb: [168, 174, 184],
  shininess: 35,
  smoothness: 50,
};

export function encodePartPathKey(partPath: readonly number[]): string {
  return partPath.join('.');
}

function safeEvalNum(expr: NumericExpr, scope: ExprScope, scopeIds: ReadonlySet<string>): number {
  if (typeof expr === 'number') {
    if (!Number.isFinite(expr)) {
      throw new ExpressionError('NON_FINITE_RESULT', String(expr), 'Non-finite number literal');
    }
    return expr;
  }
  const compiled = compileExpression(expr, scopeIds);
  return evaluateNumericExpression(compiled, scope);
}

function safeEvalCond(
  expr: ConditionExpr,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>
): boolean {
  if (typeof expr === 'boolean') return expr;
  const compiled = compileExpression(expr, scopeIds);
  return evaluateBooleanExpression(compiled, scope);
}

function safeEvalTemplate(
  tpl: string,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>,
  iterPath: readonly number[]
): string {
  const compiled = compileTemplateString(tpl, scopeIds);
  const raw = evaluateTemplateString(compiled, scope).trim();
  if (!compiled.hasInterpolation && iterPath.length > 0) {
    return `${raw}_${iterPath.join('_')}`;
  }
  return raw || `part_${iterPath.join('_') || '0'}`;
}

function safeEvalVec2(
  v: ExprVec2,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>
): Vec2 {
  return [safeEvalNum(v[0], scope, scopeIds), safeEvalNum(v[1], scope, scopeIds)];
}

function safeEvalVec3(
  v: ExprVec3,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>
): Vec3 {
  return [
    safeEvalNum(v[0], scope, scopeIds),
    safeEvalNum(v[1], scope, scopeIds),
    safeEvalNum(v[2], scope, scopeIds),
  ];
}

function safeEvalLoop2D(
  loop: CustomLoop2D,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>
): Loop2D {
  if (loop.type === 'points') {
    return {
      type: 'points',
      points: loop.points.map((pt) => safeEvalVec2(pt, scope, scopeIds)),
    };
  }
  if (loop.type === 'circle') {
    return {
      type: 'circle',
      cx: safeEvalNum(loop.cx, scope, scopeIds),
      cy: safeEvalNum(loop.cy, scope, scopeIds),
      radius: safeEvalNum(loop.radius, scope, scopeIds),
    };
  }
  return {
    type: 'stadium',
    cx: safeEvalNum(loop.cx, scope, scopeIds),
    cy: safeEvalNum(loop.cy, scope, scopeIds),
    rMinor: safeEvalNum(loop.rMinor, scope, scopeIds),
    halfStraight: safeEvalNum(loop.halfStraight, scope, scopeIds),
    orientation: loop.orientation,
  };
}

function safeEvalSweepSegment(
  seg: CustomSweepPathSegment,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>
): SweepPathSegment {
  if (seg.kind === 'line') {
    return {
      kind: 'line',
      start: safeEvalVec3(seg.start, scope, scopeIds),
      end: safeEvalVec3(seg.end, scope, scopeIds),
    };
  }
  return {
    kind: 'arc',
    start: safeEvalVec3(seg.start, scope, scopeIds),
    end: safeEvalVec3(seg.end, scope, scopeIds),
    mid: safeEvalVec3(seg.mid, scope, scopeIds),
  };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function makeSpan(a: number, b: number, minSpan = 0.04): [number, number] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi - lo >= minSpan) {
    return [lo, hi];
  }
  const mid = (lo + hi) * 0.5;
  return [mid - minSpan * 0.5, mid + minSpan * 0.5];
}

/**
 * Synthesizes a valid fallback box at the approximate location of a B-Rep failing primitive
 * so the 3D viewport can render it highlighted in red without throwing in Three.js.
 */
function buildErrorProxyPrimitive(
  raw: SolidPrimitive,
  fallbackMaterialId: string
): BoxPrimitive {
  let x1 = 0;
  let x2 = 0.08;
  let y1 = 0;
  let y2 = 0.08;
  let z1 = 0;
  let z2 = 0.08;

  if (raw.kind === 'box') {
    [x1, x2] = makeSpan(finiteOr(raw.x1, 0), finiteOr(raw.x2, 0.08));
    [y1, y2] = makeSpan(finiteOr(raw.y1, 0), finiteOr(raw.y2, 0.08));
    [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.08));
  } else if (raw.kind === 'cylinder') {
    const r = Math.max(0.025, Math.abs(finiteOr(raw.radius, 0.04)));
    const cx = finiteOr(raw.cx, 0);
    const cy = finiteOr(raw.cy, 0);
    const cz = finiteOr(raw.cz, (finiteOr(raw.zIni, 0) + finiteOr(raw.zFin, 0.1)) * 0.5);
    if (raw.axis === 'X') {
      [x1, x2] = makeSpan(finiteOr(raw.xIni, cx - 0.05), finiteOr(raw.xFin, cx + 0.05));
      [y1, y2] = [cy - r, cy + r];
      [z1, z2] = [cz - r, cz + r];
    } else if (raw.axis === 'Y') {
      [x1, x2] = [cx - r, cx + r];
      [y1, y2] = makeSpan(finiteOr(raw.yIni, cy - 0.05), finiteOr(raw.yFin, cy + 0.05));
      [z1, z2] = [cz - r, cz + r];
    } else {
      [x1, x2] = [cx - r, cx + r];
      [y1, y2] = [cy - r, cy + r];
      [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.1));
    }
  } else if (raw.kind === 'polygon') {
    const xs = raw.outer.map((pt) => finiteOr(pt[0], 0));
    const ys = raw.outer.map((pt) => finiteOr(pt[1], 0));
    [x1, x2] = makeSpan(xs.length ? Math.min(...xs) : 0, xs.length ? Math.max(...xs) : 0.1);
    [y1, y2] = makeSpan(ys.length ? Math.min(...ys) : 0, ys.length ? Math.max(...ys) : 0.1);
    [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.08));
  } else if (raw.kind === 'stadium') {
    const cx = finiteOr(raw.cx, 0);
    const cy = finiteOr(raw.cy, 0);
    const r = Math.max(0.025, Math.abs(finiteOr(raw.rMinor, 0.05)));
    const hs = Math.max(0, Math.abs(finiteOr(raw.halfStraight, 0.05)));
    const ex = raw.orientation === 'H' ? r + hs : r;
    const ey = raw.orientation === 'V' ? r + hs : r;
    [x1, x2] = [cx - ex, cx + ex];
    [y1, y2] = [cy - ey, cy + ey];
    [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.08));
  } else if (raw.kind === 'arc_band') {
    const cx = finiteOr(raw.cx, 0);
    const cy = finiteOr(raw.cy, 0);
    const r = Math.max(0.04, Math.abs(finiteOr(raw.rExt, 0.1)));
    [x1, x2] = [cx - r, cx + r];
    [y1, y2] = [cy - r, cy + r];
    [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.08));
  } else if (raw.kind === 'revolve') {
    const ox = finiteOr(raw.axisOrigin?.[0], 0);
    const oy = finiteOr(raw.axisOrigin?.[1], 0);
    const oz = finiteOr(raw.axisOrigin?.[2], 0);
    const maxR = Math.max(
      0.04,
      ...raw.profile.map((pt) => Math.abs(finiteOr(pt[0], 0.04)))
    );
    const zs = raw.profile.map((pt) => oz + finiteOr(pt[1], 0));
    [x1, x2] = [ox - maxR, ox + maxR];
    [y1, y2] = [oy - maxR, oy + maxR];
    [z1, z2] = makeSpan(zs.length ? Math.min(...zs) : oz, zs.length ? Math.max(...zs) : oz + 0.1);
  } else if (raw.kind === 'sweep') {
    const pts: Vec3[] = [];
    for (const seg of raw.path) {
      pts.push(seg.start, seg.end);
      if (seg.kind === 'arc') pts.push(seg.mid);
    }
    const xs = pts.map((p) => finiteOr(p?.[0], 0));
    const ys = pts.map((p) => finiteOr(p?.[1], 0));
    const zs = pts.map((p) => finiteOr(p?.[2], 0));
    [x1, x2] = makeSpan(xs.length ? Math.min(...xs) : 0, xs.length ? Math.max(...xs) : 0.1);
    [y1, y2] = makeSpan(ys.length ? Math.min(...ys) : 0, ys.length ? Math.max(...ys) : 0.1);
    [z1, z2] = makeSpan(zs.length ? Math.min(...zs) : 0, zs.length ? Math.max(...zs) : 0.1);
  } else if (raw.kind === 'blend') {
    const ox =
      raw.bottomProfile.type === 'points'
        ? finiteOr(raw.bottomProfile.points[0]?.[0], 0)
        : finiteOr(raw.bottomProfile.cx, 0);
    const oy =
      raw.bottomProfile.type === 'points'
        ? finiteOr(raw.bottomProfile.points[0]?.[1], 0)
        : finiteOr(raw.bottomProfile.cy, 0);
    const r =
      raw.bottomProfile.type === 'circle'
        ? Math.max(0.04, Math.abs(finiteOr(raw.bottomProfile.radius, 0.08)))
        : 0.08;
    [x1, x2] = [ox - r, ox + r];
    [y1, y2] = [oy - r, oy + r];
    [z1, z2] = makeSpan(finiteOr(raw.zIni, 0), finiteOr(raw.zFin, 0.1));
  }

  return {
    kind: 'box',
    id: raw.id,
    materialId: fallbackMaterialId,
    lod: { ...DEFAULT_LOD },
    ...(raw.visibilityParamId ? { visibilityParamId: raw.visibilityParamId } : {}),
    ...(raw.partRole ? { partRole: raw.partRole } : {}),
    x1: quantizeMeters(x1, raw.id),
    y1: quantizeMeters(y1, raw.id),
    x2: quantizeMeters(x2, raw.id),
    y2: quantizeMeters(y2, raw.id),
    zIni: quantizeMeters(z1, raw.id),
    zFin: quantizeMeters(z2, raw.id),
  };
}

function buildRawPrimitiveForPreview(
  spec: CustomPartSpec,
  scope: ExprScope,
  scopeIds: ReadonlySet<string>,
  iterPath: readonly number[],
  fallbackMaterialId: string
): SolidPrimitive {
  const id = safeEvalTemplate(spec.id, scope, scopeIds, iterPath);
  const lod: LodVisibility = { ...DEFAULT_LOD, ...(spec.lod ?? {}) };
  const base = {
    id,
    materialId: spec.materialId || fallbackMaterialId,
    lod,
    ...(spec.visibilityParamId ? { visibilityParamId: spec.visibilityParamId } : {}),
    ...(spec.partRole ? { partRole: spec.partRole } : {}),
    ...(spec.subcategory ? { subcategory: spec.subcategory } : {}),
    ...(spec.edgeBanding ? { edgeBanding: { ...spec.edgeBanding } } : {}),
    ...(spec.rotation ? { rotation: safeEvalVec3(spec.rotation, scope, scopeIds) } : {}),
    ...(spec.pivot ? { pivot: safeEvalVec3(spec.pivot, scope, scopeIds) } : {}),
    ...(spec.isVoid ? { isVoid: true } : {}),
    ...(spec.cutTargetIds
      ? {
          cutTargetIds: spec.cutTargetIds.map((t) =>
            evaluateTemplateString(compileTemplateString(t, scopeIds), scope).trim()
          ),
        }
      : {}),
  };

  switch (spec.kind) {
    case 'box':
      return {
        ...base,
        kind: 'box',
        x1: safeEvalNum(spec.x1, scope, scopeIds),
        y1: safeEvalNum(spec.y1, scope, scopeIds),
        x2: safeEvalNum(spec.x2, scope, scopeIds),
        y2: safeEvalNum(spec.y2, scope, scopeIds),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
      };
    case 'cylinder':
      return {
        ...base,
        kind: 'cylinder',
        cx: safeEvalNum(spec.cx, scope, scopeIds),
        cy: safeEvalNum(spec.cy, scope, scopeIds),
        radius: safeEvalNum(spec.radius, scope, scopeIds),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
        ...(spec.axis !== undefined ? { axis: spec.axis } : {}),
        ...(spec.xIni !== undefined ? { xIni: safeEvalNum(spec.xIni, scope, scopeIds) } : {}),
        ...(spec.xFin !== undefined ? { xFin: safeEvalNum(spec.xFin, scope, scopeIds) } : {}),
        ...(spec.yIni !== undefined ? { yIni: safeEvalNum(spec.yIni, scope, scopeIds) } : {}),
        ...(spec.yFin !== undefined ? { yFin: safeEvalNum(spec.yFin, scope, scopeIds) } : {}),
        ...(spec.cz !== undefined ? { cz: safeEvalNum(spec.cz, scope, scopeIds) } : {}),
      };
    case 'polygon':
      return {
        ...base,
        kind: 'polygon',
        outer: spec.outer.map((pt) => safeEvalVec2(pt, scope, scopeIds)),
        ...(spec.holes ? { holes: spec.holes.map((h) => safeEvalLoop2D(h, scope, scopeIds)) } : {}),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
      };
    case 'stadium':
      return {
        ...base,
        kind: 'stadium',
        cx: safeEvalNum(spec.cx, scope, scopeIds),
        cy: safeEvalNum(spec.cy, scope, scopeIds),
        rMinor: safeEvalNum(spec.rMinor, scope, scopeIds),
        halfStraight: safeEvalNum(spec.halfStraight, scope, scopeIds),
        orientation: spec.orientation,
        ...(spec.innerHole
          ? {
              innerHole: {
                rMinor: safeEvalNum(spec.innerHole.rMinor, scope, scopeIds),
                halfStraight: safeEvalNum(spec.innerHole.halfStraight, scope, scopeIds),
              },
            }
          : {}),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
      };
    case 'arc_band':
      return {
        ...base,
        kind: 'arc_band',
        cx: safeEvalNum(spec.cx, scope, scopeIds),
        cy: safeEvalNum(spec.cy, scope, scopeIds),
        rInt: safeEvalNum(spec.rInt, scope, scopeIds),
        rExt: safeEvalNum(spec.rExt, scope, scopeIds),
        angIni: safeEvalNum(spec.angIni, scope, scopeIds),
        angFin: safeEvalNum(spec.angFin, scope, scopeIds),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
      };
    case 'revolve':
      return {
        ...base,
        kind: 'revolve',
        profile: spec.profile.map((pt) => safeEvalVec2(pt, scope, scopeIds)),
        axisOrigin: safeEvalVec3(spec.axisOrigin, scope, scopeIds),
        ...(spec.axisDirection
          ? { axisDirection: safeEvalVec3(spec.axisDirection, scope, scopeIds) }
          : {}),
        angle: safeEvalNum(spec.angle, scope, scopeIds),
        ...(spec.startAngle !== undefined
          ? { startAngle: safeEvalNum(spec.startAngle, scope, scopeIds) }
          : {}),
      };
    case 'sweep':
      return {
        ...base,
        kind: 'sweep',
        profile: safeEvalLoop2D(spec.profile, scope, scopeIds),
        path: spec.path.map((seg) => safeEvalSweepSegment(seg, scope, scopeIds)),
        ...(spec.profilePlaneLocation
          ? { profilePlaneLocation: spec.profilePlaneLocation }
          : {}),
      };
    case 'blend':
      return {
        ...base,
        kind: 'blend',
        bottomProfile: safeEvalLoop2D(spec.bottomProfile, scope, scopeIds),
        topProfile: safeEvalLoop2D(spec.topProfile, scope, scopeIds),
        zIni: safeEvalNum(spec.zIni, scope, scopeIds),
        zFin: safeEvalNum(spec.zFin, scope, scopeIds),
        ...(spec.topOffset ? { topOffset: safeEvalVec2(spec.topOffset, scope, scopeIds) } : {}),
      };
  }
}

function classifyError(err: unknown, defaultPath: string, partPath?: number[]): CustomTemplateDiagnostic {
  if (err instanceof ExpressionError) {
    return {
      severity: 'error',
      category: 'expression',
      code: err.code,
      path: defaultPath,
      message: err.message,
      ...(partPath ? { partPath } : {}),
    };
  }
  if (err instanceof GeometryValidationError) {
    return {
      severity: 'error',
      category: 'geometry',
      code: err.code,
      path: defaultPath,
      message: err.message,
      primitiveId: err.primitiveId,
      ...(partPath ? { partPath } : {}),
    };
  }
  if (err instanceof CustomTemplateValidationError) {
    const category =
      err.code === 'EXPRESSION_ERROR' || err.code === 'CIRCULAR_DEPENDENCY'
        ? 'expression'
        : 'schema';
    return {
      severity: 'error',
      category,
      code: err.code,
      path: err.path || defaultPath,
      message: err.message,
      ...(partPath ? { partPath } : {}),
    };
  }
  return {
    severity: 'error',
    category: 'schema',
    code: 'UNKNOWN_ERROR',
    path: defaultPath,
    message: err instanceof Error ? err.message : String(err),
    ...(partPath ? { partPath } : {}),
  };
}

/**
 * Evaluates a `CustomTemplateSpecV1` draft in resilient preview mode:
 * - Collects all schema, expression, and per-part B-Rep geometry diagnostics without throwing.
 * - Keeps all valid parts rendered normally while isolating B-Rep failing parts into
 *   `errorPrimitiveIds` with safe fallback geometry so the 3D viewport highlights ONLY
 *   the failing piece(s) in red without crashing.
 * - Produces bidirectional `primitiveToPartPath` / `partPathToPrimitives` maps for direct
 *   3D click selection synchronized with the Visual Builder parts list.
 */
export function evaluateCustomTemplatePreview(
  spec: CustomTemplateSpecV1,
  rawParams?: Record<string, ParamValue>,
  materialsOverride?: Record<string, MaterialSpec>,
  categoryOverride?: RevitCategoryId
): CustomTemplatePreviewResult {
  const diagnostics: CustomTemplateDiagnostic[] = [];
  const errorPrimitiveIdSet = new Set<string>();
  const primitiveToPartPath: Record<string, string> = {};
  const partPathToPrimitives: Record<string, string[]> = {};

  // 1. Safe materials
  const rawMaterials = Array.isArray(spec.materials) && spec.materials.length > 0
    ? spec.materials
    : [FALLBACK_MATERIAL];
  const materials: MaterialSpec[] = rawMaterials.map((m, idx) => {
    const id = m.id?.trim() || `mat_${idx + 1}`;
    const override = materialsOverride?.[id];
    const src = override ?? m;
    return {
      ...src,
      id,
      paramName: src.paramName?.trim() || buildMaterialParamName(id),
      rgb: [
        Math.max(0, Math.min(255, Math.round(finiteOr(src.rgb?.[0], 168)))),
        Math.max(0, Math.min(255, Math.round(finiteOr(src.rgb?.[1], 174)))),
        Math.max(0, Math.min(255, Math.round(finiteOr(src.rgb?.[2], 184)))),
      ],
      shininess: Math.max(0, Math.min(128, Math.round(finiteOr(src.shininess, 35)))),
      smoothness: Math.max(0, Math.min(100, Math.round(finiteOr(src.smoothness, 50)))),
    };
  });
  const matIds = new Set(materials.map((m) => m.id));
  const fallbackMaterialId = materials[0].id;

  // 2. Safe params resolution
  const paramsList: ParamDescriptor[] = Array.isArray(spec.params) ? spec.params : [];
  const resolvedParams: Record<string, ParamValue> = {};
  const paramScopeIds = new Set<string>();
  for (const p of paramsList) {
    if (!p?.id?.trim()) continue;
    paramScopeIds.add(p.id);
    const candidate = rawParams?.[p.id];
    if (p.kind === 'number') {
      const defNum = finiteOr(p.defaultValue, 1);
      const rawNum = typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : defNum;
      let val = rawNum;
      if (typeof p.min === 'number' && Number.isFinite(p.min)) val = Math.max(p.min, val);
      if (typeof p.max === 'number' && Number.isFinite(p.max)) val = Math.min(p.max, val);
      resolvedParams[p.id] = val;
    } else if (p.kind === 'boolean') {
      resolvedParams[p.id] = typeof candidate === 'boolean' ? candidate : Boolean(p.defaultValue);
    } else {
      const opts = p.options ?? [];
      const ok = typeof candidate === 'string' && opts.some((o) => o.value === candidate);
      resolvedParams[p.id] = ok
        ? candidate
        : typeof p.defaultValue === 'string'
          ? p.defaultValue
          : opts[0]?.value ?? '';
    }
  }

  // Apply clampRules safely if present
  if (Array.isArray(spec.clampRules)) {
    const paramMap = new Map(paramsList.map((p) => [p.id, p]));
    for (let i = 0; i < spec.clampRules.length; i++) {
      const rule = spec.clampRules[i];
      const p = paramMap.get(rule.paramId);
      if (!p || p.kind !== 'number') continue;
      try {
        let val = Number(resolvedParams[p.id]);
        if (rule.minExpr !== undefined) {
          const lo = safeEvalNum(rule.minExpr, resolvedParams, paramScopeIds);
          val = Math.max(lo, val);
        }
        if (rule.maxExpr !== undefined) {
          const hi = safeEvalNum(rule.maxExpr, resolvedParams, paramScopeIds);
          val = Math.min(hi, val);
        }
        if (rule.integer) {
          val = Math.round(val);
        }
        resolvedParams[p.id] = val;
      } catch (err) {
        diagnostics.push(classifyError(err, `clampRules[${i}]`));
      }
    }
  }

  // 3. Evaluate template-level variables safely in topological order
  const scopeValues: Record<string, ExprValue> = { ...resolvedParams };
  const buildScopeIds = new Set<string>(paramScopeIds);
  if (spec.variables && typeof spec.variables === 'object') {
    const varNames = Object.keys(spec.variables);
    const allVarScope = new Set<string>([...paramScopeIds, ...varNames]);
    const deps = new Map<string, Set<string>>();
    const validCompiled = new Map<string, number | ReturnType<typeof compileExpression>>();

    for (const name of varNames) {
      const expr = spec.variables[name];
      try {
        if (typeof expr === 'number') {
          if (!Number.isFinite(expr)) {
            throw new ExpressionError('NON_FINITE_RESULT', String(expr), `Variable "${name}" is not finite`);
          }
          validCompiled.set(name, expr);
          deps.set(name, new Set());
        } else {
          const compiled = compileExpression(expr, allVarScope);
          validCompiled.set(name, compiled);
          const d = new Set<string>();
          for (const id of compiled.identifiers) {
            if (varNames.includes(id) && !(id in BUILTIN_CONSTANTS)) {
              d.add(id);
            }
          }
          deps.set(name, d);
        }
      } catch (err) {
        diagnostics.push(classifyError(err, `variables.${name}`));
      }
    }

    const cycle = detectExpressionCycle(deps);
    if (cycle) {
      diagnostics.push({
        severity: 'error',
        category: 'expression',
        code: 'CIRCULAR_REFERENCE',
        path: `variables.${cycle[0]}`,
        message: `Circular variable reference: ${cycle.join(' -> ')}`,
      });
    } else {
      const visited = new Set<string>();
      const ordered: string[] = [];
      const visit = (n: string) => {
        if (visited.has(n)) return;
        visited.add(n);
        for (const dep of deps.get(n) ?? []) {
          if (validCompiled.has(dep)) visit(dep);
        }
        if (validCompiled.has(n)) ordered.push(n);
      };
      for (const name of varNames) visit(name);

      for (const name of ordered) {
        const comp = validCompiled.get(name)!;
        try {
          const val = typeof comp === 'number' ? comp : evaluateNumericExpression(comp, scopeValues);
          scopeValues[name] = val;
          buildScopeIds.add(name);
        } catch (err) {
          diagnostics.push(classifyError(err, `variables.${name}`));
        }
      }
    }
  }

  // Visibility params & derived params
  const visParams = paramsList
    .filter((p) => p.kind === 'boolean' && p.revitBinding === 'visibility_yesno')
    .map((p) => ({
      id: p.id,
      revitName: p.revitName ?? p.id,
      defaultValue: Boolean(resolvedParams[p.id]),
    }));

  const visBoolMap = new Map<string, boolean>(visParams.map((v) => [v.id, v.defaultValue]));
  const derivedList: ModelIR['derivedParams'] = [];
  for (const dp of spec.derivedParams ?? []) {
    if (dp.op === 'and') {
      const srcIds = dp.sourceParamIds ?? [];
      const val = srcIds.every((sid) => visBoolMap.get(sid) ?? false);
      visBoolMap.set(dp.id, val);
      derivedList.push({
        id: dp.id,
        revitName: dp.revitName,
        op: 'and',
        sourceRevitName: srcIds[0] ?? '',
        sourceRevitNames: srcIds,
        resolvedValue: val,
      });
    } else if (dp.sourceParamId) {
      const val = !(visBoolMap.get(dp.sourceParamId) ?? false);
      visBoolMap.set(dp.id, val);
      derivedList.push({
        id: dp.id,
        revitName: dp.revitName,
        op: 'not',
        sourceRevitName: dp.sourceParamId,
        resolvedValue: val,
      });
    }
  }
  const allVisIds = new Set<string>([
    ...visParams.map((v) => v.id),
    ...derivedList.map((d) => d.id),
  ]);

  // 4. Per-part resilient expansion + per-primitive B-Rep validation
  const previewPrimitives: SolidPrimitive[] = [];
  const seenPrimIds = new Set<string>();
  const knownNonVoidIds = new Set<string>();

  const registerMapping = (primId: string, pathKey: string) => {
    primitiveToPartPath[primId] = pathKey;
    if (!partPathToPrimitives[pathKey]) {
      partPathToPrimitives[pathKey] = [];
    }
    partPathToPrimitives[pathKey].push(primId);
  };

  const evaluateSinglePart = (
    partSpec: CustomPartSpec,
    activeScope: ExprScope,
    activeScopeIds: ReadonlySet<string>,
    partPath: number[],
    iterPath: readonly number[]
  ) => {
    const pathKey = encodePartPathKey(partPath);
    const diagPath = `parts[${partPath.join('][')}]`;

    try {
      if (partSpec.when !== undefined && !safeEvalCond(partSpec.when, activeScope, activeScopeIds)) {
        return;
      }
    } catch (err) {
      diagnostics.push(classifyError(err, `${diagPath}.when`, partPath));
      return;
    }

    let rawPrim: SolidPrimitive;
    try {
      rawPrim = buildRawPrimitiveForPreview(
        partSpec,
        activeScope,
        activeScopeIds,
        iterPath,
        fallbackMaterialId
      );
    } catch (err) {
      diagnostics.push(classifyError(err, diagPath, partPath));
      return;
    }

    if (seenPrimIds.has(rawPrim.id)) {
      diagnostics.push({
        severity: 'error',
        category: 'schema',
        code: 'DUPLICATE_ID',
        path: `${diagPath}.id`,
        message: `Duplicate generated primitive id "${rawPrim.id}"`,
        partPath,
        primitiveId: rawPrim.id,
      });
      return;
    }
    if (previewPrimitives.length >= MAX_TOTAL_CUSTOM_PRIMITIVES) {
      diagnostics.push({
        severity: 'error',
        category: 'schema',
        code: 'REPEAT_LIMIT_EXCEEDED',
        path: diagPath,
        message: `Generated primitives exceed maximum allowed count (${MAX_TOTAL_CUSTOM_PRIMITIVES})`,
        partPath,
      });
      return;
    }

    // Validate material & visibility refs
    let refError: CustomTemplateDiagnostic | null = null;
    if (!matIds.has(rawPrim.materialId)) {
      refError = {
        severity: 'error',
        category: 'geometry',
        code: 'UNKNOWN_MATERIAL',
        path: `${diagPath}.materialId`,
        message: `Primitive "${rawPrim.id}" references unknown material "${rawPrim.materialId}"`,
        partPath,
        primitiveId: rawPrim.id,
      };
      rawPrim = { ...rawPrim, materialId: fallbackMaterialId };
    }
    if (rawPrim.visibilityParamId && !allVisIds.has(rawPrim.visibilityParamId)) {
      refError = {
        severity: 'error',
        category: 'geometry',
        code: 'UNKNOWN_VISIBILITY_PARAM',
        path: `${diagPath}.visibilityParamId`,
        message: `Primitive "${rawPrim.id}" references unknown visibilityParamId "${rawPrim.visibilityParamId}"`,
        partPath,
        primitiveId: rawPrim.id,
      };
      rawPrim = { ...rawPrim, visibilityParamId: undefined };
    }

    // Validate B-Rep geometry of THIS individual primitive without failing the rest of the model!
    try {
      const normalized = normalizePrimitive(rawPrim);
      seenPrimIds.add(normalized.id);
      previewPrimitives.push(normalized);
      registerMapping(normalized.id, pathKey);
      if (!normalized.isVoid) {
        knownNonVoidIds.add(normalized.id);
      }
      if (refError) {
        diagnostics.push(refError);
        errorPrimitiveIdSet.add(normalized.id);
      }
    } catch (err) {
      const diag = classifyError(err, diagPath, partPath);
      diag.primitiveId = rawPrim.id;
      diagnostics.push(diag);

      // Synthesize a safe red placeholder box at the intended coordinates so ONLY this part turns red in 3D
      const proxy = buildErrorProxyPrimitive(rawPrim, fallbackMaterialId);
      seenPrimIds.add(proxy.id);
      if (!rawPrim.isVoid) {
        knownNonVoidIds.add(proxy.id);
      }
      previewPrimitives.push(proxy);
      registerMapping(proxy.id, pathKey);
      errorPrimitiveIdSet.add(proxy.id);
    }
  };

  const runPreviewRepeat = (
    repeat: CustomRepeatSpec,
    outerScope: ExprScope,
    outerScopeIds: ReadonlySet<string>,
    diagPath: string,
    partPath: number[],
    onIter: (iterScope: Record<string, ExprValue>, iterScopeIds: Set<string>, k: number) => void
  ) => {
    try {
      const rawCount = safeEvalNum(repeat.countExpr, outerScope, outerScopeIds);
      const count = Math.floor(rawCount);
      if (count <= 0) return;
      const cap = repeat.maxCount ?? MAX_REPEAT_ITERATIONS;
      if (count > cap) {
        diagnostics.push({
          severity: 'error',
          category: 'schema',
          code: 'REPEAT_LIMIT_EXCEEDED',
          path: `${diagPath}.repeat.countExpr`,
          message: `Repeat "${repeat.varName}" requested ${count} iterations (limit: ${cap})`,
          partPath,
        });
        return;
      }
      const start =
        repeat.startExpr !== undefined
          ? safeEvalNum(repeat.startExpr, outerScope, outerScopeIds)
          : 0;
      const step =
        repeat.stepExpr !== undefined
          ? safeEvalNum(repeat.stepExpr, outerScope, outerScopeIds)
          : 1;

      const iterScopeIds = new Set<string>(outerScopeIds);
      if (repeat.varName) iterScopeIds.add(repeat.varName);
      if (repeat.indexVarName) iterScopeIds.add(repeat.indexVarName);

      for (let k = 0; k < count; k++) {
        const iterScope: Record<string, ExprValue> = {
          ...outerScope,
          [repeat.varName]: start + k * step,
        };
        if (repeat.indexVarName) {
          iterScope[repeat.indexVarName] = k;
        }
        onIter(iterScope, iterScopeIds, k);
      }
    } catch (err) {
      diagnostics.push(classifyError(err, `${diagPath}.repeat`, partPath));
    }
  };

  const expandItems = (
    items: readonly CustomPartItem[],
    activeScope: ExprScope,
    activeScopeIds: ReadonlySet<string>,
    parentPath: number[],
    iterPath: readonly number[],
    depth: number
  ) => {
    if (depth > MAX_REPEAT_NESTING_DEPTH) {
      diagnostics.push({
        severity: 'error',
        category: 'schema',
        code: 'INVALID_REPEAT',
        path: `parts[${parentPath.join('][')}]`,
        message: `Repeat nesting exceeds maximum depth (${MAX_REPEAT_NESTING_DEPTH})`,
        partPath: parentPath,
      });
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const currentPath = [...parentPath, i];
      const diagPath = `parts[${currentPath.join('][')}]`;

      if (item.kind === 'repeat') {
        const block = item as CustomPartRepeatBlock;
        try {
          if (block.when !== undefined && !safeEvalCond(block.when, activeScope, activeScopeIds)) {
            continue;
          }
        } catch (err) {
          diagnostics.push(classifyError(err, `${diagPath}.when`, currentPath));
          continue;
        }

        runPreviewRepeat(
          block.repeat,
          activeScope,
          activeScopeIds,
          diagPath,
          currentPath,
          (iterScope, iterScopeIds, k) => {
            if (block.variables) {
              const localIds = new Set<string>([...iterScopeIds, ...Object.keys(block.variables)]);
              for (const [vName, vExpr] of Object.entries(block.variables)) {
                try {
                  iterScope[vName] = safeEvalNum(vExpr, iterScope, localIds);
                  iterScopeIds.add(vName);
                } catch (err) {
                  diagnostics.push(classifyError(err, `${diagPath}.variables.${vName}`, currentPath));
                }
              }
            }
            expandItems(block.parts, iterScope, iterScopeIds, currentPath, [...iterPath, k], depth + 1);
          }
        );
        continue;
      }

      if (item.repeat) {
        runPreviewRepeat(
          item.repeat,
          activeScope,
          activeScopeIds,
          diagPath,
          currentPath,
          (iterScope, iterScopeIds, k) => {
            evaluateSinglePart(item, iterScope, iterScopeIds, currentPath, [...iterPath, k]);
          }
        );
      } else {
        evaluateSinglePart(item, activeScope, activeScopeIds, currentPath, iterPath);
      }
    }
  };

  expandItems(Array.isArray(spec.parts) ? spec.parts : [], scopeValues, buildScopeIds, [], [], 0);

  // 5. Validate void cutTargetIds against generated non-void solids
  for (const prim of previewPrimitives) {
    if (!prim.isVoid && prim.cutTargetIds && prim.cutTargetIds.length > 0) {
      const pathKey = primitiveToPartPath[prim.id];
      const partPath = pathKey ? pathKey.split('.').map(Number) : undefined;
      diagnostics.push({
        severity: 'error',
        category: 'geometry',
        code: 'CUT_TARGETS_ON_SOLID',
        path: `parts.${prim.id}.cutTargetIds`,
        message: `Non-void primitive "${prim.id}" cannot declare cutTargetIds`,
        primitiveId: prim.id,
        ...(partPath ? { partPath } : {}),
      });
      errorPrimitiveIdSet.add(prim.id);
    } else if (prim.isVoid && prim.cutTargetIds) {
      for (const targetId of prim.cutTargetIds) {
        if (!targetId || targetId === prim.id || !knownNonVoidIds.has(targetId)) {
          const pathKey = primitiveToPartPath[prim.id];
          const partPath = pathKey ? pathKey.split('.').map(Number) : undefined;
          diagnostics.push({
            severity: 'error',
            category: 'geometry',
            code: targetId === prim.id ? 'VOID_SELF_CUT' : 'UNKNOWN_CUT_TARGET',
            path: `parts.${prim.id}.cutTargetIds`,
            message:
              targetId === prim.id
                ? `Void "${prim.id}" cannot cut itself`
                : `Void "${prim.id}" references non-existent or non-solid cutTargetId "${targetId}"`,
            primitiveId: prim.id,
            ...(partPath ? { partPath } : {}),
          });
          errorPrimitiveIdSet.add(prim.id);
        }
      }
    }
  }

  // 6. Strict end-to-end validation check to guarantee `isValid === true` matches full compiler
  let strictModel: ModelIR | null = null;
  try {
    const normalizedSpec = validateCustomTemplateSpec(spec);
    const compiled = compileCustomTemplate(normalizedSpec);
    const { resolved } = compiled.resolveParams(rawParams ?? {});
    const matMap: Record<string, MaterialSpec> = {};
    for (const m of materials) matMap[m.id] = m;
    strictModel = compiled.buildModel(resolved, matMap, categoryOverride ?? normalizedSpec.defaultCategory);
  } catch (err) {
    const strictDiag = classifyError(err, '$');
    const alreadyRecorded = diagnostics.some(
      (d) =>
        d.code === strictDiag.code &&
        (d.message === strictDiag.message ||
          (strictDiag.primitiveId && d.primitiveId === strictDiag.primitiveId))
    );
    if (!alreadyRecorded) {
      diagnostics.push(strictDiag);
    }
    if (err instanceof GeometryValidationError && seenPrimIds.has(err.primitiveId)) {
      errorPrimitiveIdSet.add(err.primitiveId);
    }
  }

  // 7. Build final previewModel (use strictModel when 100% valid so symbolicLines/connectors/identity are exact)
  let previewModel: ModelIR;
  if (strictModel && diagnostics.length === 0) {
    previewModel = strictModel;
  } else {
    const computedFull = computeBounds(previewPrimitives, () => true, true);
    const isEmptyBounds =
      computedFull[0] === 0 &&
      computedFull[1] === 0 &&
      computedFull[2] === 0 &&
      computedFull[3] === 0 &&
      computedFull[4] === 0 &&
      computedFull[5] === 0;
    const safeBounds: Bounds3D = isEmptyBounds ? [0, 1, 0, 0.5, 0, 0.8] : computedFull;
    const activeBounds = computeBounds(
      previewPrimitives,
      (p) => evalVisibilityParam(p.visibilityParamId, resolvedParams, derivedList),
      true
    );
    const safeActiveBounds: Bounds3D =
      activeBounds[0] === 0 &&
      activeBounds[1] === 0 &&
      activeBounds[2] === 0 &&
      activeBounds[3] === 0 &&
      activeBounds[4] === 0 &&
      activeBounds[5] === 0
        ? safeBounds
        : activeBounds;

    previewModel = {
      templateId: spec.id?.trim() || 'custom_draft',
      typeName: spec.label?.es || spec.id || 'Custom Template',
      category: categoryOverride ?? spec.defaultCategory ?? 'OST_Furniture',
      frontSideLabel: spec.viewportHint?.frontSideLabel ?? '-Y',
      primitives: previewPrimitives,
      materials,
      infoParams: paramsList
        .filter((p) => p.kind === 'number' && p.revitBinding === 'info_length')
        .map((p) => ({
          revitName: p.revitName ?? `Info_${p.id}`,
          meters: finiteOr(resolvedParams[p.id], 0),
        })),
      visibilityParams: visParams,
      derivedParams: derivedList,
      identity: {
        description: spec.description?.es || 'Custom template draft',
        typeComments: 'KubicBIM CustomTemplateSpecV1',
      },
      fullBounds: safeBounds,
      activeBounds: safeActiveBounds,
    };
  }

  return {
    isValid: diagnostics.length === 0 && strictModel !== null,
    previewModel,
    resolvedParams,
    scopeValues,
    errorPrimitiveIds: Array.from(errorPrimitiveIdSet),
    primitiveToPartPath,
    partPathToPrimitives,
    diagnostics,
  };
}
