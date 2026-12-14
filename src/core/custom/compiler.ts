import { computeBounds, quantizeMeters, validateModelIR } from '../geometry/sanitizer';
import {
  ClampNotice,
  DerivedParam,
  evalVisibilityParam,
  LodVisibility,
  Loop2D,
  MaterialSpec,
  MepConnectorSpec,
  ModelIdentity,
  ModelIR,
  ParamDescriptor,
  ParamValue,
  RevitCategoryId,
  SolidPrimitive,
  SweepPathSegment,
  SymbolicLine2D,
  TemplateDefinition,
  Vec2,
  Vec3,
} from '../types';
import { CustomTemplateValidationError } from './errors';
import {
  CompiledExpression,
  CompiledTemplateString,
  compileExpression,
  compileOrderedExpressions,
  compileTemplateString,
  evaluateBooleanExpression,
  evaluateNumericExpression,
  evaluateTemplateString,
  ExprScope,
  ExprValue,
} from './expression';
import {
  ConditionExpr,
  CustomClampRule,
  CustomLoop2D,
  CustomMepConnectorSpec,
  CustomPartItem,
  CustomPartRepeatBlock,
  CustomPartSpec,
  CustomRepeatSpec,
  CustomSweepPathSegment,
  CustomSymbolicLineItem,
  CustomSymbolicLineRepeatBlock,
  CustomSymbolicLineSpec,
  CustomTemplateSpecV1,
  ExprVec2,
  ExprVec3,
  MAX_REPEAT_ITERATIONS,
  MAX_TOTAL_CUSTOM_PRIMITIVES,
  MAX_TOTAL_CUSTOM_SYMBOLIC_LINES,
  NumericExpr,
} from './schema';
import { validateCustomTemplateSpec } from './validate';

type CompiledNum = number | CompiledExpression;
type CompiledCond = boolean | CompiledExpression;
type CompiledVec2 = [CompiledNum, CompiledNum];
type CompiledVec3 = [CompiledNum, CompiledNum, CompiledNum];

type CompiledLoop2D =
  | { type: 'points'; points: CompiledVec2[] }
  | { type: 'circle'; cx: CompiledNum; cy: CompiledNum; radius: CompiledNum }
  | {
      type: 'stadium';
      cx: CompiledNum;
      cy: CompiledNum;
      rMinor: CompiledNum;
      halfStraight: CompiledNum;
      orientation: 'H' | 'V';
    };

type CompiledSweepSegment =
  | { kind: 'line'; start: CompiledVec3; end: CompiledVec3 }
  | { kind: 'arc'; start: CompiledVec3; end: CompiledVec3; mid: CompiledVec3 };

interface CompiledRepeat {
  varName: string;
  indexVarName?: string;
  count: CompiledNum;
  start: CompiledNum;
  step: CompiledNum;
  maxCount: number;
}

interface CompiledClampEntry {
  param: ParamDescriptor;
  rule?: CustomClampRule;
  minExpr?: CompiledNum;
  maxExpr?: CompiledNum;
}

type CompiledPartNode =
  | {
      kind: 'repeat';
      when?: CompiledCond;
      repeat: CompiledRepeat;
      localVars: Array<{ name: string; compiled: CompiledNum }>;
      children: CompiledPartNode[];
    }
  | {
      kind: 'part';
      spec: CustomPartSpec;
      repeat?: CompiledRepeat;
      when?: CompiledCond;
      idTemplate: CompiledTemplateString;
      cutTargetTemplates?: CompiledTemplateString[];
      rotation?: CompiledVec3;
      pivot?: CompiledVec3;
      geometry: CompiledPartGeometry;
    };

type CompiledPartGeometry =
  | {
      kind: 'box';
      x1: CompiledNum;
      y1: CompiledNum;
      x2: CompiledNum;
      y2: CompiledNum;
      zIni: CompiledNum;
      zFin: CompiledNum;
    }
  | {
      kind: 'cylinder';
      cx: CompiledNum;
      cy: CompiledNum;
      radius: CompiledNum;
      zIni: CompiledNum;
      zFin: CompiledNum;
      axis?: 'Z' | 'X' | 'Y';
      xIni?: CompiledNum;
      xFin?: CompiledNum;
      yIni?: CompiledNum;
      yFin?: CompiledNum;
      cz?: CompiledNum;
    }
  | {
      kind: 'polygon';
      outer: CompiledVec2[];
      holes?: CompiledLoop2D[];
      zIni: CompiledNum;
      zFin: CompiledNum;
    }
  | {
      kind: 'stadium';
      cx: CompiledNum;
      cy: CompiledNum;
      rMinor: CompiledNum;
      halfStraight: CompiledNum;
      orientation: 'H' | 'V';
      innerHole?: { rMinor: CompiledNum; halfStraight: CompiledNum };
      zIni: CompiledNum;
      zFin: CompiledNum;
    }
  | {
      kind: 'arc_band';
      cx: CompiledNum;
      cy: CompiledNum;
      rInt: CompiledNum;
      rExt: CompiledNum;
      angIni: CompiledNum;
      angFin: CompiledNum;
      zIni: CompiledNum;
      zFin: CompiledNum;
    }
  | {
      kind: 'revolve';
      profile: CompiledVec2[];
      axisOrigin: CompiledVec3;
      axisDirection?: CompiledVec3;
      angle: CompiledNum;
      startAngle?: CompiledNum;
    }
  | {
      kind: 'sweep';
      profile: CompiledLoop2D;
      path: CompiledSweepSegment[];
      profilePlaneLocation?: 'start' | 'mid' | 'end';
    }
  | {
      kind: 'blend';
      bottomProfile: CompiledLoop2D;
      topProfile: CompiledLoop2D;
      zIni: CompiledNum;
      zFin: CompiledNum;
      topOffset?: CompiledVec2;
    };

type CompiledSymbolicNode =
  | {
      kind: 'repeat';
      when?: CompiledCond;
      repeat: CompiledRepeat;
      localVars: Array<{ name: string; compiled: CompiledNum }>;
      children: CompiledSymbolicNode[];
    }
  | {
      kind: 'line';
      spec: Extract<CustomSymbolicLineSpec, { kind: 'line' }>;
      repeat?: CompiledRepeat;
      when?: CompiledCond;
      idTemplate: CompiledTemplateString;
      x1: CompiledNum;
      y1: CompiledNum;
      x2: CompiledNum;
      y2: CompiledNum;
      z?: CompiledNum;
    }
  | {
      kind: 'arc';
      spec: Extract<CustomSymbolicLineSpec, { kind: 'arc' }>;
      repeat?: CompiledRepeat;
      when?: CompiledCond;
      idTemplate: CompiledTemplateString;
      cx: CompiledNum;
      cy: CompiledNum;
      radius: CompiledNum;
      angIni: CompiledNum;
      angFin: CompiledNum;
      z?: CompiledNum;
    };

interface CompiledConnector {
  spec: CustomMepConnectorSpec;
  when?: CompiledCond;
  idTemplate: CompiledTemplateString;
  labelTemplate?: CompiledTemplateString;
  position: CompiledVec3;
  normal: CompiledVec3;
  diameterMeters?: CompiledNum;
  voltage?: CompiledNum;
  apparentLoadVA?: CompiledNum;
}

const DEFAULT_LOD: LodVisibility = {
  coarse: true,
  medium: true,
  fine: true,
  plan: true,
};

function compileNum(expr: NumericExpr, scope: ReadonlySet<string>): CompiledNum {
  return typeof expr === 'number' ? expr : compileExpression(expr, scope);
}

function compileCond(expr: ConditionExpr, scope: ReadonlySet<string>): CompiledCond {
  return typeof expr === 'boolean' ? expr : compileExpression(expr, scope);
}

function compileVec2(vec: ExprVec2, scope: ReadonlySet<string>): CompiledVec2 {
  return [compileNum(vec[0], scope), compileNum(vec[1], scope)];
}

function compileVec3(vec: ExprVec3, scope: ReadonlySet<string>): CompiledVec3 {
  return [
    compileNum(vec[0], scope),
    compileNum(vec[1], scope),
    compileNum(vec[2], scope),
  ];
}

function compileLoop2D(loop: CustomLoop2D, scope: ReadonlySet<string>): CompiledLoop2D {
  if (loop.type === 'points') {
    return { type: 'points', points: loop.points.map((pt) => compileVec2(pt, scope)) };
  }
  if (loop.type === 'circle') {
    return {
      type: 'circle',
      cx: compileNum(loop.cx, scope),
      cy: compileNum(loop.cy, scope),
      radius: compileNum(loop.radius, scope),
    };
  }
  return {
    type: 'stadium',
    cx: compileNum(loop.cx, scope),
    cy: compileNum(loop.cy, scope),
    rMinor: compileNum(loop.rMinor, scope),
    halfStraight: compileNum(loop.halfStraight, scope),
    orientation: loop.orientation,
  };
}

function compileSweepSegment(
  seg: CustomSweepPathSegment,
  scope: ReadonlySet<string>
): CompiledSweepSegment {
  if (seg.kind === 'line') {
    return {
      kind: 'line',
      start: compileVec3(seg.start, scope),
      end: compileVec3(seg.end, scope),
    };
  }
  return {
    kind: 'arc',
    start: compileVec3(seg.start, scope),
    end: compileVec3(seg.end, scope),
    mid: compileVec3(seg.mid, scope),
  };
}

function compileRepeatSpec(
  repeat: CustomRepeatSpec,
  outerScope: ReadonlySet<string>
): { compiled: CompiledRepeat; innerScope: Set<string> } {
  const innerScope = new Set<string>(outerScope);
  innerScope.add(repeat.varName);
  if (repeat.indexVarName) {
    innerScope.add(repeat.indexVarName);
  }
  return {
    compiled: {
      varName: repeat.varName,
      ...(repeat.indexVarName ? { indexVarName: repeat.indexVarName } : {}),
      count: compileNum(repeat.countExpr, outerScope),
      start: repeat.startExpr !== undefined ? compileNum(repeat.startExpr, outerScope) : 0,
      step: repeat.stepExpr !== undefined ? compileNum(repeat.stepExpr, outerScope) : 1,
      maxCount: repeat.maxCount ?? MAX_REPEAT_ITERATIONS,
    },
    innerScope,
  };
}

function compilePartGeometry(
  spec: CustomPartSpec,
  scope: ReadonlySet<string>
): CompiledPartGeometry {
  switch (spec.kind) {
    case 'box':
      return {
        kind: 'box',
        x1: compileNum(spec.x1, scope),
        y1: compileNum(spec.y1, scope),
        x2: compileNum(spec.x2, scope),
        y2: compileNum(spec.y2, scope),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
      };
    case 'cylinder':
      return {
        kind: 'cylinder',
        cx: compileNum(spec.cx, scope),
        cy: compileNum(spec.cy, scope),
        radius: compileNum(spec.radius, scope),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
        ...(spec.axis !== undefined ? { axis: spec.axis } : {}),
        ...(spec.xIni !== undefined ? { xIni: compileNum(spec.xIni, scope) } : {}),
        ...(spec.xFin !== undefined ? { xFin: compileNum(spec.xFin, scope) } : {}),
        ...(spec.yIni !== undefined ? { yIni: compileNum(spec.yIni, scope) } : {}),
        ...(spec.yFin !== undefined ? { yFin: compileNum(spec.yFin, scope) } : {}),
        ...(spec.cz !== undefined ? { cz: compileNum(spec.cz, scope) } : {}),
      };
    case 'polygon':
      return {
        kind: 'polygon',
        outer: spec.outer.map((pt) => compileVec2(pt, scope)),
        ...(spec.holes ? { holes: spec.holes.map((h) => compileLoop2D(h, scope)) } : {}),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
      };
    case 'stadium':
      return {
        kind: 'stadium',
        cx: compileNum(spec.cx, scope),
        cy: compileNum(spec.cy, scope),
        rMinor: compileNum(spec.rMinor, scope),
        halfStraight: compileNum(spec.halfStraight, scope),
        orientation: spec.orientation,
        ...(spec.innerHole
          ? {
              innerHole: {
                rMinor: compileNum(spec.innerHole.rMinor, scope),
                halfStraight: compileNum(spec.innerHole.halfStraight, scope),
              },
            }
          : {}),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
      };
    case 'arc_band':
      return {
        kind: 'arc_band',
        cx: compileNum(spec.cx, scope),
        cy: compileNum(spec.cy, scope),
        rInt: compileNum(spec.rInt, scope),
        rExt: compileNum(spec.rExt, scope),
        angIni: compileNum(spec.angIni, scope),
        angFin: compileNum(spec.angFin, scope),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
      };
    case 'revolve':
      return {
        kind: 'revolve',
        profile: spec.profile.map((pt) => compileVec2(pt, scope)),
        axisOrigin: compileVec3(spec.axisOrigin, scope),
        ...(spec.axisDirection ? { axisDirection: compileVec3(spec.axisDirection, scope) } : {}),
        angle: compileNum(spec.angle, scope),
        ...(spec.startAngle !== undefined ? { startAngle: compileNum(spec.startAngle, scope) } : {}),
      };
    case 'sweep':
      return {
        kind: 'sweep',
        profile: compileLoop2D(spec.profile, scope),
        path: spec.path.map((seg) => compileSweepSegment(seg, scope)),
        ...(spec.profilePlaneLocation ? { profilePlaneLocation: spec.profilePlaneLocation } : {}),
      };
    case 'blend':
      return {
        kind: 'blend',
        bottomProfile: compileLoop2D(spec.bottomProfile, scope),
        topProfile: compileLoop2D(spec.topProfile, scope),
        zIni: compileNum(spec.zIni, scope),
        zFin: compileNum(spec.zFin, scope),
        ...(spec.topOffset ? { topOffset: compileVec2(spec.topOffset, scope) } : {}),
      };
  }
}

function compilePartItems(
  items: readonly CustomPartItem[],
  scope: ReadonlySet<string>
): CompiledPartNode[] {
  return items.map((item): CompiledPartNode => {
    if (item.kind === 'repeat') {
      const block = item as CustomPartRepeatBlock;
      const { compiled: repeat, innerScope } = compileRepeatSpec(block.repeat, scope);
      const localVars = block.variables
        ? compileOrderedExpressions(block.variables, innerScope)
        : [];
      const childScope = new Set<string>(innerScope);
      for (const v of localVars) childScope.add(v.name);
      return {
        kind: 'repeat',
        ...(block.when !== undefined ? { when: compileCond(block.when, scope) } : {}),
        repeat,
        localVars,
        children: compilePartItems(block.parts, childScope),
      };
    }

    let activeScope = scope;
    let repeat: CompiledRepeat | undefined;
    if (item.repeat) {
      const compiledRep = compileRepeatSpec(item.repeat, scope);
      repeat = compiledRep.compiled;
      activeScope = compiledRep.innerScope;
    }

    return {
      kind: 'part',
      spec: item,
      ...(repeat ? { repeat } : {}),
      ...(item.when !== undefined ? { when: compileCond(item.when, activeScope) } : {}),
      idTemplate: compileTemplateString(item.id, activeScope),
      ...(item.cutTargetIds
        ? { cutTargetTemplates: item.cutTargetIds.map((t) => compileTemplateString(t, activeScope)) }
        : {}),
      ...(item.rotation ? { rotation: compileVec3(item.rotation, activeScope) } : {}),
      ...(item.pivot ? { pivot: compileVec3(item.pivot, activeScope) } : {}),
      geometry: compilePartGeometry(item, activeScope),
    };
  });
}

function compileSymbolicItems(
  items: readonly CustomSymbolicLineItem[],
  scope: ReadonlySet<string>
): CompiledSymbolicNode[] {
  return items.map((item): CompiledSymbolicNode => {
    if (item.kind === 'repeat') {
      const block = item as CustomSymbolicLineRepeatBlock;
      const { compiled: repeat, innerScope } = compileRepeatSpec(block.repeat, scope);
      const localVars = block.variables
        ? compileOrderedExpressions(block.variables, innerScope)
        : [];
      const childScope = new Set<string>(innerScope);
      for (const v of localVars) childScope.add(v.name);
      return {
        kind: 'repeat',
        ...(block.when !== undefined ? { when: compileCond(block.when, scope) } : {}),
        repeat,
        localVars,
        children: compileSymbolicItems(block.lines, childScope),
      };
    }

    let activeScope = scope;
    let repeat: CompiledRepeat | undefined;
    if (item.repeat) {
      const compiledRep = compileRepeatSpec(item.repeat, scope);
      repeat = compiledRep.compiled;
      activeScope = compiledRep.innerScope;
    }

    const idTemplate = compileTemplateString(item.id, activeScope);
    const when = item.when !== undefined ? compileCond(item.when, activeScope) : undefined;
    const z = item.z !== undefined ? compileNum(item.z, activeScope) : undefined;

    if (item.kind === 'line') {
      return {
        kind: 'line',
        spec: item,
        ...(repeat ? { repeat } : {}),
        ...(when !== undefined ? { when } : {}),
        idTemplate,
        x1: compileNum(item.x1, activeScope),
        y1: compileNum(item.y1, activeScope),
        x2: compileNum(item.x2, activeScope),
        y2: compileNum(item.y2, activeScope),
        ...(z !== undefined ? { z } : {}),
      };
    }

    return {
      kind: 'arc',
      spec: item,
      ...(repeat ? { repeat } : {}),
      ...(when !== undefined ? { when } : {}),
      idTemplate,
      cx: compileNum(item.cx, activeScope),
      cy: compileNum(item.cy, activeScope),
      radius: compileNum(item.radius, activeScope),
      angIni: compileNum(item.angIni, activeScope),
      angFin: compileNum(item.angFin, activeScope),
      ...(z !== undefined ? { z } : {}),
    };
  });
}

function compileConnectorsList(
  connectors: readonly CustomMepConnectorSpec[],
  scope: ReadonlySet<string>
): CompiledConnector[] {
  return connectors.map((c) => ({
    spec: c,
    ...(c.when !== undefined ? { when: compileCond(c.when, scope) } : {}),
    idTemplate: compileTemplateString(c.id, scope),
    ...(c.label !== undefined ? { labelTemplate: compileTemplateString(c.label, scope) } : {}),
    position: compileVec3(c.position, scope),
    normal: compileVec3(c.normal, scope),
    ...(c.diameterMeters !== undefined
      ? { diameterMeters: compileNum(c.diameterMeters, scope) }
      : {}),
    ...(c.voltage !== undefined ? { voltage: compileNum(c.voltage, scope) } : {}),
    ...(c.apparentLoadVA !== undefined
      ? { apparentLoadVA: compileNum(c.apparentLoadVA, scope) }
      : {}),
  }));
}

function orderClampEntries(
  params: readonly ParamDescriptor[],
  clampRules: readonly CustomClampRule[],
  allParamIds: ReadonlySet<string>
): CompiledClampEntry[] {
  const numericParams = params.filter((p) => p.kind === 'number');
  const numericIds = new Set(numericParams.map((p) => p.id));
  const rulesByParam = new Map(clampRules.map((r) => [r.paramId, r]));

  const compiledEntries = new Map<string, CompiledClampEntry>();
  const deps = new Map<string, Set<string>>();

  for (const param of numericParams) {
    const rule = rulesByParam.get(param.id);
    const minExpr =
      rule?.minExpr !== undefined ? compileNum(rule.minExpr, allParamIds) : undefined;
    const maxExpr =
      rule?.maxExpr !== undefined ? compileNum(rule.maxExpr, allParamIds) : undefined;

    const paramDeps = new Set<string>();
    if (minExpr && typeof minExpr !== 'number') {
      for (const id of minExpr.identifiers) {
        if (numericIds.has(id)) paramDeps.add(id);
      }
    }
    if (maxExpr && typeof maxExpr !== 'number') {
      for (const id of maxExpr.identifiers) {
        if (numericIds.has(id)) paramDeps.add(id);
      }
    }

    compiledEntries.set(param.id, {
      param,
      ...(rule ? { rule } : {}),
      ...(minExpr !== undefined ? { minExpr } : {}),
      ...(maxExpr !== undefined ? { maxExpr } : {}),
    });
    deps.set(param.id, paramDeps);
  }

  const visited = new Set<string>();
  const ordered: CompiledClampEntry[] = [];
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    visited.add(id);
    const d = deps.get(id);
    if (d) {
      for (const depId of d) {
        visit(depId);
      }
    }
    ordered.push(compiledEntries.get(id)!);
  };

  for (const param of numericParams) {
    visit(param.id);
  }

  return ordered;
}

function orderDerivedParams(derived: readonly DerivedParam[]): DerivedParam[] {
  const byId = new Map(derived.map((d) => [d.id, d]));
  const visited = new Set<string>();
  const ordered: DerivedParam[] = [];

  const visit = (id: string): void => {
    if (visited.has(id)) return;
    visited.add(id);
    const item = byId.get(id);
    if (!item) return;
    const sources =
      item.op === 'and'
        ? item.sourceParamIds ?? []
        : item.sourceParamId
          ? [item.sourceParamId]
          : [];
    for (const src of sources) {
      if (byId.has(src)) visit(src);
    }
    ordered.push(item);
  };

  for (const dp of derived) {
    visit(dp.id);
  }
  return ordered;
}

function evalVec2(v: CompiledVec2, scope: ExprScope): Vec2 {
  return [evaluateNumericExpression(v[0], scope), evaluateNumericExpression(v[1], scope)];
}

function evalVec3(v: CompiledVec3, scope: ExprScope): Vec3 {
  return [
    evaluateNumericExpression(v[0], scope),
    evaluateNumericExpression(v[1], scope),
    evaluateNumericExpression(v[2], scope),
  ];
}

function evalLoop2D(loop: CompiledLoop2D, scope: ExprScope): Loop2D {
  if (loop.type === 'points') {
    return { type: 'points', points: loop.points.map((pt) => evalVec2(pt, scope)) };
  }
  if (loop.type === 'circle') {
    return {
      type: 'circle',
      cx: evaluateNumericExpression(loop.cx, scope),
      cy: evaluateNumericExpression(loop.cy, scope),
      radius: evaluateNumericExpression(loop.radius, scope),
    };
  }
  return {
    type: 'stadium',
    cx: evaluateNumericExpression(loop.cx, scope),
    cy: evaluateNumericExpression(loop.cy, scope),
    rMinor: evaluateNumericExpression(loop.rMinor, scope),
    halfStraight: evaluateNumericExpression(loop.halfStraight, scope),
    orientation: loop.orientation,
  };
}

function evalSweepSegment(seg: CompiledSweepSegment, scope: ExprScope): SweepPathSegment {
  if (seg.kind === 'line') {
    return {
      kind: 'line',
      start: evalVec3(seg.start, scope),
      end: evalVec3(seg.end, scope),
    };
  }
  return {
    kind: 'arc',
    start: evalVec3(seg.start, scope),
    end: evalVec3(seg.end, scope),
    mid: evalVec3(seg.mid, scope),
  };
}

function runRepeatIterations(
  repeat: CompiledRepeat,
  scope: ExprScope,
  path: string,
  onIteration: (iterScope: Record<string, ExprValue>, iterIdx: number) => void
): void {
  const rawCount = evaluateNumericExpression(repeat.count, scope);
  const count = Math.floor(rawCount);
  if (count <= 0) {
    return;
  }
  if (count > repeat.maxCount) {
    throw new CustomTemplateValidationError(
      'REPEAT_LIMIT_EXCEEDED',
      path,
      `Repeat block "${repeat.varName}" requested ${count} iterations (limit: ${repeat.maxCount})`
    );
  }
  const start = evaluateNumericExpression(repeat.start, scope);
  const step = evaluateNumericExpression(repeat.step, scope);

  for (let k = 0; k < count; k++) {
    const iterScope: Record<string, ExprValue> = {
      ...scope,
      [repeat.varName]: start + k * step,
    };
    if (repeat.indexVarName) {
      iterScope[repeat.indexVarName] = k;
    }
    onIteration(iterScope, k);
  }
}

function resolveDynamicId(
  template: CompiledTemplateString,
  scope: ExprScope,
  iterPath: readonly number[]
): string {
  const raw = evaluateTemplateString(template, scope).trim();
  if (!template.hasInterpolation && iterPath.length > 0) {
    return `${raw}_${iterPath.join('_')}`;
  }
  return raw;
}

function buildPrimitiveFromNode(
  node: Extract<CompiledPartNode, { kind: 'part' }>,
  scope: ExprScope,
  iterPath: readonly number[]
): SolidPrimitive {
  const { spec, geometry } = node;
  const id = resolveDynamicId(node.idTemplate, scope, iterPath);
  const lod: LodVisibility = {
    ...DEFAULT_LOD,
    ...(spec.lod ?? {}),
  };

  const base = {
    id,
    materialId: spec.materialId,
    lod,
    ...(spec.visibilityParamId ? { visibilityParamId: spec.visibilityParamId } : {}),
    ...(spec.partRole ? { partRole: spec.partRole } : {}),
    ...(spec.subcategory ? { subcategory: spec.subcategory } : {}),
    ...(spec.edgeBanding ? { edgeBanding: { ...spec.edgeBanding } } : {}),
    ...(node.rotation ? { rotation: evalVec3(node.rotation, scope) } : {}),
    ...(node.pivot ? { pivot: evalVec3(node.pivot, scope) } : {}),
    ...(spec.isVoid ? { isVoid: true } : {}),
    ...(node.cutTargetTemplates
      ? {
          cutTargetIds: node.cutTargetTemplates.map((t) =>
            evaluateTemplateString(t, scope).trim()
          ),
        }
      : {}),
  };

  switch (geometry.kind) {
    case 'box':
      return {
        ...base,
        kind: 'box',
        x1: evaluateNumericExpression(geometry.x1, scope),
        y1: evaluateNumericExpression(geometry.y1, scope),
        x2: evaluateNumericExpression(geometry.x2, scope),
        y2: evaluateNumericExpression(geometry.y2, scope),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
      };
    case 'cylinder':
      return {
        ...base,
        kind: 'cylinder',
        cx: evaluateNumericExpression(geometry.cx, scope),
        cy: evaluateNumericExpression(geometry.cy, scope),
        radius: evaluateNumericExpression(geometry.radius, scope),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
        ...(geometry.axis !== undefined ? { axis: geometry.axis } : {}),
        ...(geometry.xIni !== undefined
          ? { xIni: evaluateNumericExpression(geometry.xIni, scope) }
          : {}),
        ...(geometry.xFin !== undefined
          ? { xFin: evaluateNumericExpression(geometry.xFin, scope) }
          : {}),
        ...(geometry.yIni !== undefined
          ? { yIni: evaluateNumericExpression(geometry.yIni, scope) }
          : {}),
        ...(geometry.yFin !== undefined
          ? { yFin: evaluateNumericExpression(geometry.yFin, scope) }
          : {}),
        ...(geometry.cz !== undefined
          ? { cz: evaluateNumericExpression(geometry.cz, scope) }
          : {}),
      };
    case 'polygon':
      return {
        ...base,
        kind: 'polygon',
        outer: geometry.outer.map((pt) => evalVec2(pt, scope)),
        ...(geometry.holes ? { holes: geometry.holes.map((h) => evalLoop2D(h, scope)) } : {}),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
      };
    case 'stadium':
      return {
        ...base,
        kind: 'stadium',
        cx: evaluateNumericExpression(geometry.cx, scope),
        cy: evaluateNumericExpression(geometry.cy, scope),
        rMinor: evaluateNumericExpression(geometry.rMinor, scope),
        halfStraight: evaluateNumericExpression(geometry.halfStraight, scope),
        orientation: geometry.orientation,
        ...(geometry.innerHole
          ? {
              innerHole: {
                rMinor: evaluateNumericExpression(geometry.innerHole.rMinor, scope),
                halfStraight: evaluateNumericExpression(geometry.innerHole.halfStraight, scope),
              },
            }
          : {}),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
      };
    case 'arc_band':
      return {
        ...base,
        kind: 'arc_band',
        cx: evaluateNumericExpression(geometry.cx, scope),
        cy: evaluateNumericExpression(geometry.cy, scope),
        rInt: evaluateNumericExpression(geometry.rInt, scope),
        rExt: evaluateNumericExpression(geometry.rExt, scope),
        angIni: evaluateNumericExpression(geometry.angIni, scope),
        angFin: evaluateNumericExpression(geometry.angFin, scope),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
      };
    case 'revolve':
      return {
        ...base,
        kind: 'revolve',
        profile: geometry.profile.map((pt) => evalVec2(pt, scope)),
        axisOrigin: evalVec3(geometry.axisOrigin, scope),
        ...(geometry.axisDirection
          ? { axisDirection: evalVec3(geometry.axisDirection, scope) }
          : {}),
        angle: evaluateNumericExpression(geometry.angle, scope),
        ...(geometry.startAngle !== undefined
          ? { startAngle: evaluateNumericExpression(geometry.startAngle, scope) }
          : {}),
      };
    case 'sweep':
      return {
        ...base,
        kind: 'sweep',
        profile: evalLoop2D(geometry.profile, scope),
        path: geometry.path.map((seg) => evalSweepSegment(seg, scope)),
        ...(geometry.profilePlaneLocation
          ? { profilePlaneLocation: geometry.profilePlaneLocation }
          : {}),
      };
    case 'blend':
      return {
        ...base,
        kind: 'blend',
        bottomProfile: evalLoop2D(geometry.bottomProfile, scope),
        topProfile: evalLoop2D(geometry.topProfile, scope),
        zIni: evaluateNumericExpression(geometry.zIni, scope),
        zFin: evaluateNumericExpression(geometry.zFin, scope),
        ...(geometry.topOffset ? { topOffset: evalVec2(geometry.topOffset, scope) } : {}),
      };
  }
}

function expandPartNodes(
  nodes: readonly CompiledPartNode[],
  scope: ExprScope,
  iterPath: readonly number[],
  out: SolidPrimitive[],
  seenIds: Set<string>
): void {
  const pushPrimitive = (prim: SolidPrimitive): void => {
    if (seenIds.has(prim.id)) {
      throw new CustomTemplateValidationError(
        'DUPLICATE_ID',
        `parts.${prim.id}`,
        `Duplicate generated primitive id "${prim.id}". Use "\${varName}" interpolation inside repeat blocks to keep IDs unique.`
      );
    }
    if (out.length >= MAX_TOTAL_CUSTOM_PRIMITIVES) {
      throw new CustomTemplateValidationError(
        'REPEAT_LIMIT_EXCEEDED',
        `parts.${prim.id}`,
        `Generated primitives exceed maximum allowed count (${MAX_TOTAL_CUSTOM_PRIMITIVES})`
      );
    }
    seenIds.add(prim.id);
    out.push(prim);
  };

  for (const node of nodes) {
    if (node.kind === 'repeat') {
      if (node.when !== undefined && !evaluateBooleanExpression(node.when, scope)) {
        continue;
      }
      runRepeatIterations(node.repeat, scope, `parts.repeat.${node.repeat.varName}`, (iterScope, idx) => {
        for (const v of node.localVars) {
          iterScope[v.name] = evaluateNumericExpression(v.compiled, iterScope);
        }
        expandPartNodes(node.children, iterScope, [...iterPath, idx], out, seenIds);
      });
      continue;
    }

    if (node.repeat) {
      runRepeatIterations(node.repeat, scope, `parts.${node.spec.id}.repeat`, (iterScope, idx) => {
        if (node.when !== undefined && !evaluateBooleanExpression(node.when, iterScope)) {
          return;
        }
        pushPrimitive(buildPrimitiveFromNode(node, iterScope, [...iterPath, idx]));
      });
      continue;
    }

    if (node.when !== undefined && !evaluateBooleanExpression(node.when, scope)) {
      continue;
    }
    pushPrimitive(buildPrimitiveFromNode(node, scope, iterPath));
  }
}

function expandSymbolicNodes(
  nodes: readonly CompiledSymbolicNode[],
  scope: ExprScope,
  iterPath: readonly number[],
  out: SymbolicLine2D[],
  seenIds: Set<string>
): void {
  const pushLine = (line: SymbolicLine2D): void => {
    if (seenIds.has(line.id)) {
      throw new CustomTemplateValidationError(
        'DUPLICATE_ID',
        `symbolicLines.${line.id}`,
        `Duplicate generated symbolic line id "${line.id}"`
      );
    }
    if (out.length >= MAX_TOTAL_CUSTOM_SYMBOLIC_LINES) {
      throw new CustomTemplateValidationError(
        'REPEAT_LIMIT_EXCEEDED',
        `symbolicLines.${line.id}`,
        `Generated symbolic lines exceed maximum allowed count (${MAX_TOTAL_CUSTOM_SYMBOLIC_LINES})`
      );
    }
    seenIds.add(line.id);
    out.push(line);
  };

  const emitSingle = (
    node: Exclude<CompiledSymbolicNode, { kind: 'repeat' }>,
    activeScope: ExprScope,
    activeIterPath: readonly number[]
  ): void => {
    if (node.when !== undefined && !evaluateBooleanExpression(node.when, activeScope)) {
      return;
    }
    const id = resolveDynamicId(node.idTemplate, activeScope, activeIterPath);
    const common = {
      id,
      ...(node.z !== undefined ? { z: evaluateNumericExpression(node.z, activeScope) } : {}),
      ...(node.spec.subcategory ? { subcategory: node.spec.subcategory } : {}),
      ...(node.spec.visibilityParamId ? { visibilityParamId: node.spec.visibilityParamId } : {}),
      ...(node.spec.lod ? { lod: { ...node.spec.lod } } : {}),
    };

    if (node.kind === 'line') {
      pushLine({
        ...common,
        kind: 'line',
        x1: evaluateNumericExpression(node.x1, activeScope),
        y1: evaluateNumericExpression(node.y1, activeScope),
        x2: evaluateNumericExpression(node.x2, activeScope),
        y2: evaluateNumericExpression(node.y2, activeScope),
      });
    } else {
      pushLine({
        ...common,
        kind: 'arc',
        cx: evaluateNumericExpression(node.cx, activeScope),
        cy: evaluateNumericExpression(node.cy, activeScope),
        radius: evaluateNumericExpression(node.radius, activeScope),
        angIni: evaluateNumericExpression(node.angIni, activeScope),
        angFin: evaluateNumericExpression(node.angFin, activeScope),
      });
    }
  };

  for (const node of nodes) {
    if (node.kind === 'repeat') {
      if (node.when !== undefined && !evaluateBooleanExpression(node.when, scope)) {
        continue;
      }
      runRepeatIterations(
        node.repeat,
        scope,
        `symbolicLines.repeat.${node.repeat.varName}`,
        (iterScope, idx) => {
          for (const v of node.localVars) {
            iterScope[v.name] = evaluateNumericExpression(v.compiled, iterScope);
          }
          expandSymbolicNodes(node.children, iterScope, [...iterPath, idx], out, seenIds);
        }
      );
      continue;
    }

    if (node.repeat) {
      runRepeatIterations(
        node.repeat,
        scope,
        `symbolicLines.${node.spec.id}.repeat`,
        (iterScope, idx) => {
          emitSingle(node, iterScope, [...iterPath, idx]);
        }
      );
      continue;
    }

    emitSingle(node, scope, iterPath);
  }
}

function clampNumericValue(
  rawVal: unknown,
  entry: CompiledClampEntry,
  scope: ExprScope,
  notices: ClampNotice[]
): number {
  const { param, rule } = entry;
  const fallback = param.defaultValue as number;
  const numeric = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : fallback;
  const code = rule?.code ?? `CLAMP_${param.id.toUpperCase()}`;
  const reasonKey = rule?.reasonKey ?? 'clamp.generic';

  const hasMin = entry.minExpr !== undefined || param.min !== undefined;
  const hasMax = entry.maxExpr !== undefined || param.max !== undefined;

  const minRaw =
    entry.minExpr !== undefined
      ? evaluateNumericExpression(entry.minExpr, scope)
      : (param.min ?? -Infinity);
  const maxRaw =
    entry.maxExpr !== undefined
      ? evaluateNumericExpression(entry.maxExpr, scope)
      : (param.max ?? Infinity);

  if (rule?.integer) {
    const requested = Math.round(numeric);
    const lo = hasMin ? Math.ceil(minRaw - 1e-9) : -Infinity;
    const hi = hasMax ? Math.max(lo, Math.floor(maxRaw + 1e-9)) : Infinity;
    const applied = Math.min(hi, Math.max(lo, requested));

    if (applied !== requested) {
      notices.push({
        code,
        paramId: param.id,
        requested,
        applied,
        reasonKey,
        vars: { requested, applied, ...(rule.vars ?? {}) },
      });
    }
    return applied;
  }

  const requested = quantizeMeters(numeric, param.id);
  const lo = hasMin ? quantizeMeters(minRaw, param.id) : -Infinity;
  const hi = hasMax ? quantizeMeters(hasMin ? Math.max(lo, maxRaw) : maxRaw, param.id) : Infinity;
  const applied = quantizeMeters(Math.min(hi, Math.max(lo, requested)), param.id);

  if (Math.abs(applied - requested) > 1e-6) {
    notices.push({
      code,
      paramId: param.id,
      requested,
      applied,
      reasonKey,
      vars: {
        requested: `${requested} m`,
        applied: `${applied} m`,
        ...(rule?.vars ?? {}),
      },
    });
  }
  return applied;
}

function cloneParamDescriptor(p: ParamDescriptor): ParamDescriptor {
  return {
    ...p,
    label: { ...p.label },
    group: { ...p.group },
    ...(p.options
      ? { options: p.options.map((o) => ({ value: o.value, label: { ...o.label } })) }
      : {}),
    ...(p.visibleWhen ? { visibleWhen: { ...p.visibleWhen } } : {}),
  };
}

function cloneDerivedParam(d: DerivedParam): DerivedParam {
  return {
    ...d,
    label: { ...d.label },
    ...(d.sourceParamIds ? { sourceParamIds: [...d.sourceParamIds] } : {}),
  };
}

function cloneMaterialSpec(m: MaterialSpec): MaterialSpec {
  return {
    ...m,
    label: { ...m.label },
    rgb: [m.rgb[0], m.rgb[1], m.rgb[2]],
  };
}

/**
 * Compiles a validated declarative `CustomTemplateSpecV1` into a full `TemplateDefinition`
 * that behaves identically to KubicBIM's 13 native templates across validation, Revit compilation,
 * BOM/DXF/SVG/IFC/GLB/STL/OBJ/USDZ export, thumbnails, and 2D nesting.
 */
export function compileCustomTemplate(spec: CustomTemplateSpecV1): TemplateDefinition {
  const normalized = validateCustomTemplateSpec(spec);

  const paramIds = new Set(normalized.params.map((p) => p.id));
  const orderedClamps = orderClampEntries(normalized.params, normalized.clampRules ?? [], paramIds);
  const orderedDerived = orderDerivedParams(normalized.derivedParams ?? []);
  const orderedVars = normalized.variables
    ? compileOrderedExpressions(normalized.variables, paramIds)
    : [];

  const buildScope = new Set<string>(paramIds);
  for (const v of orderedVars) {
    buildScope.add(v.name);
  }

  const compiledParts = compilePartItems(normalized.parts, buildScope);
  const compiledSymbolic = normalized.symbolicLines
    ? compileSymbolicItems(normalized.symbolicLines, buildScope)
    : [];
  const compiledConnectors = normalized.connectors
    ? compileConnectorsList(normalized.connectors, buildScope)
    : [];

  const typeNameTemplate = normalized.identity?.typeName
    ? compileTemplateString(normalized.identity.typeName, buildScope)
    : undefined;
  const descriptionTemplate = normalized.identity?.description
    ? compileTemplateString(normalized.identity.description, buildScope)
    : undefined;
  const typeCommentsTemplate = normalized.identity?.typeComments
    ? compileTemplateString(normalized.identity.typeComments, buildScope)
    : undefined;

  const revitNameByParamId = new Map<string, string>();
  for (const p of normalized.params) {
    if (p.revitBinding === 'visibility_yesno') {
      revitNameByParamId.set(p.id, p.revitName ?? p.id);
    }
  }
  for (const dp of orderedDerived) {
    revitNameByParamId.set(dp.id, dp.revitName);
  }

  const viewportHint = normalized.viewportHint!;
  const paramsSnapshot = normalized.params.map(cloneParamDescriptor);
  const derivedSnapshot = orderedDerived.map(cloneDerivedParam);
  const materialsSnapshot = normalized.materials.map(cloneMaterialSpec);

  const template: TemplateDefinition = {
    id: normalized.id,
    version: normalized.version,
    label: { ...normalized.label },
    description: { ...normalized.description },
    ...(normalized.environment ? { environment: normalized.environment } : {}),
    ...(normalized.tags ? { tags: [...normalized.tags] } : {}),
    defaultCategory: normalized.defaultCategory,
    viewportHint: {
      usageDirection: [...viewportHint.usageDirection] as Vec3,
      frontSideLabel: viewportHint.frontSideLabel,
    },
    params: paramsSnapshot,
    derivedParams: derivedSnapshot,
    defaultMaterials: materialsSnapshot,

    resolveParams(raw: Record<string, ParamValue>) {
      const safeRaw = raw ?? {};
      const resolved: Record<string, ParamValue> = {};
      const notices: ClampNotice[] = [];

      // 1. Resolve booleans and enums first so numeric clamp expressions can inspect them
      for (const p of normalized.params) {
        if (p.kind === 'boolean') {
          const v = safeRaw[p.id];
          resolved[p.id] = typeof v === 'boolean' ? v : Boolean(p.defaultValue);
        } else if (p.kind === 'enum') {
          const v = safeRaw[p.id];
          const allowed = p.options?.some((o) => o.value === v) ?? false;
          resolved[p.id] = typeof v === 'string' && allowed ? v : String(p.defaultValue);
        }
      }

      // 2. Resolve numeric parameters in topological dependency order
      for (const entry of orderedClamps) {
        resolved[entry.param.id] = clampNumericValue(
          safeRaw[entry.param.id],
          entry,
          resolved,
          notices
        );
      }

      return { resolved, notices };
    },

    buildModel(
      resolved: Record<string, ParamValue>,
      materialsMap: Record<string, MaterialSpec>,
      categoryOverride?: RevitCategoryId
    ): ModelIR {
      const scope: Record<string, ExprValue> = {};
      for (const p of normalized.params) {
        const val = resolved[p.id];
        if (p.kind === 'number') {
          scope[p.id] =
            typeof val === 'number' && Number.isFinite(val) ? val : (p.defaultValue as number);
        } else if (p.kind === 'boolean') {
          scope[p.id] = typeof val === 'boolean' ? val : Boolean(p.defaultValue);
        } else {
          const allowed = p.options?.some((o) => o.value === val) ?? false;
          scope[p.id] = typeof val === 'string' && allowed ? val : String(p.defaultValue);
        }
      }

      // Evaluate template-level derived variables in topological order
      for (const v of orderedVars) {
        scope[v.name] = evaluateNumericExpression(v.compiled, scope);
      }

      // Resolve Revit derived visibility parameters
      const visBoolMap = new Map<string, boolean>();
      for (const p of normalized.params) {
        if (p.revitBinding === 'visibility_yesno') {
          visBoolMap.set(p.id, Boolean(scope[p.id]));
        }
      }

      const derivedList: ModelIR['derivedParams'] = [];
      for (const dp of orderedDerived) {
        if (dp.op === 'and') {
          const sourceIds = dp.sourceParamIds ?? [];
          const sourceRevitNames = sourceIds.map((sid) => revitNameByParamId.get(sid) ?? sid);
          const resolvedValue = sourceIds.every((sid) => visBoolMap.get(sid) ?? false);
          visBoolMap.set(dp.id, resolvedValue);
          derivedList.push({
            id: dp.id,
            revitName: dp.revitName,
            op: 'and',
            sourceRevitName: sourceRevitNames[0],
            sourceRevitNames,
            resolvedValue,
          });
        } else {
          const sourceId = dp.sourceParamId!;
          const sourceRevitName = revitNameByParamId.get(sourceId) ?? sourceId;
          const resolvedValue = !(visBoolMap.get(sourceId) ?? false);
          visBoolMap.set(dp.id, resolvedValue);
          derivedList.push({
            id: dp.id,
            revitName: dp.revitName,
            op: 'not',
            sourceRevitName,
            resolvedValue,
          });
        }
      }

      // Expand geometric primitives
      const primitives: SolidPrimitive[] = [];
      const seenPrimIds = new Set<string>();
      expandPartNodes(compiledParts, scope, [], primitives, seenPrimIds);

      // Expand symbolic lines
      const symbolicLines: SymbolicLine2D[] = [];
      const seenSymIds = new Set<string>();
      if (compiledSymbolic.length > 0) {
        expandSymbolicNodes(compiledSymbolic, scope, [], symbolicLines, seenSymIds);
      }

      // Expand MEP connectors
      const connectors: MepConnectorSpec[] = [];
      for (const c of compiledConnectors) {
        if (c.when !== undefined && !evaluateBooleanExpression(c.when, scope)) {
          continue;
        }
        connectors.push({
          id: evaluateTemplateString(c.idTemplate, scope).trim(),
          kind: c.spec.kind,
          ...(c.labelTemplate
            ? { label: evaluateTemplateString(c.labelTemplate, scope).trim() }
            : {}),
          position: evalVec3(c.position, scope),
          normal: evalVec3(c.normal, scope),
          ...(c.diameterMeters !== undefined
            ? { diameterMeters: evaluateNumericExpression(c.diameterMeters, scope) }
            : {}),
          ...(c.voltage !== undefined
            ? { voltage: evaluateNumericExpression(c.voltage, scope) }
            : {}),
          ...(c.apparentLoadVA !== undefined
            ? { apparentLoadVA: evaluateNumericExpression(c.apparentLoadVA, scope) }
            : {}),
          ...(c.spec.visibilityParamId ? { visibilityParamId: c.spec.visibilityParamId } : {}),
        });
      }

      const materials = normalized.materials.map((def) => materialsMap[def.id] ?? cloneMaterialSpec(def));

      const infoParams = normalized.params
        .filter((p) => p.revitBinding === 'info_length')
        .map((p) => ({
          revitName: p.revitName ?? `Info_${p.id}`,
          meters: Number(scope[p.id]),
        }));

      const visibilityParams = normalized.params
        .filter((p) => p.revitBinding === 'visibility_yesno')
        .map((p) => ({
          id: p.id,
          revitName: p.revitName ?? p.id,
          defaultValue: Boolean(scope[p.id]),
        }));

      const resolvedTypeName = typeNameTemplate
        ? evaluateTemplateString(typeNameTemplate, scope).trim()
        : normalized.label.es;

      const resolvedDescription = descriptionTemplate
        ? evaluateTemplateString(descriptionTemplate, scope).trim()
        : normalized.description.es;

      const resolvedTypeComments = typeCommentsTemplate
        ? evaluateTemplateString(typeCommentsTemplate, scope).trim()
        : 'Generado por KubicBIM CustomTemplateSpecV1 para Revit 2024–2027';

      const identity: ModelIdentity = {
        description: resolvedDescription,
        typeComments: resolvedTypeComments,
        ...(normalized.identity?.manufacturer
          ? { manufacturer: normalized.identity.manufacturer }
          : {}),
        ...(normalized.identity?.modelCode ? { modelCode: normalized.identity.modelCode } : {}),
        ...(normalized.identity?.keynote ? { keynote: normalized.identity.keynote } : {}),
        ...(normalized.identity?.classificationCode
          ? { classificationCode: normalized.identity.classificationCode }
          : {}),
        ...(normalized.identity?.unitCost !== undefined
          ? { unitCost: normalized.identity.unitCost }
          : {}),
        ...(normalized.identity?.url ? { url: normalized.identity.url } : {}),
      };

      const model: ModelIR = {
        templateId: normalized.id,
        typeName: resolvedTypeName || normalized.label.es,
        category: categoryOverride ?? normalized.defaultCategory,
        frontSideLabel: viewportHint.frontSideLabel,
        primitives,
        ...(symbolicLines.length > 0 ? { symbolicLines } : {}),
        ...(connectors.length > 0 ? { connectors } : {}),
        materials,
        infoParams,
        visibilityParams,
        derivedParams: derivedList,
        identity,
        fullBounds: computeBounds(primitives),
        activeBounds: computeBounds(primitives, (p) =>
          evalVisibilityParam(p.visibilityParamId, scope as Record<string, ParamValue>, derivedList)
        ),
      };

      return validateModelIR(model);
    },
  };

  return template;
}

export type SafeCompileCustomTemplateResult =
  | { ok: true; spec: CustomTemplateSpecV1; template: TemplateDefinition }
  | { ok: false; error: CustomTemplateValidationError };

/**
 * Validates and compiles an arbitrary unknown input into a `TemplateDefinition` without throwing.
 */
export function safeCompileCustomTemplate(input: unknown): SafeCompileCustomTemplateResult {
  try {
    const spec = validateCustomTemplateSpec(input);
    const template = compileCustomTemplate(spec);
    return { ok: true, spec, template };
  } catch (err) {
    if (err instanceof CustomTemplateValidationError) {
      return { ok: false, error: err };
    }
    return {
      ok: false,
      error: new CustomTemplateValidationError(
        'INVALID_SCHEMA',
        '$',
        err instanceof Error ? err.message : String(err),
        err instanceof Error ? err : undefined
      ),
    };
  }
}
