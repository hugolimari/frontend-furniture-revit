import { buildMaterialParamName, REVIT_NAME_REGEX } from '../types';
import {
  replaceIdentifierInExpression,
  replaceIdentifierInTemplateString,
  RESERVED_IDENTIFIERS,
  SUPPORTED_EXPRESSION_FUNCTIONS,
} from './expression';
import {
  ConditionExpr,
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
  CustomTemplateIdentitySpec,
  CustomTemplateSpecV1,
  ExprVec2,
  ExprVec3,
  NumericExpr,
} from './schema';

const FUNCTION_NAME_SET: ReadonlySet<string> = new Set(SUPPORTED_EXPRESSION_FUNCTIONS);

/**
 * Converts a human-readable architectural label (including accented ES characters)
 * into a clean, Revit-safe snake_case identifier matching `REVIT_NAME_REGEX`.
 */
export function toSnakeCaseIdentifier(text: string, fallbackPrefix = 'item'): string {
  const safeFallback =
    REVIT_NAME_REGEX.test(fallbackPrefix) && !RESERVED_IDENTIFIERS.has(fallbackPrefix)
      ? fallbackPrefix
      : 'item';

  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!normalized) {
    return safeFallback;
  }

  let candidate = /^[0-9]/.test(normalized) ? `${safeFallback}_${normalized}` : normalized;
  candidate = candidate.slice(0, 48).replace(/_+$/g, '') || safeFallback;

  if (RESERVED_IDENTIFIERS.has(candidate) || FUNCTION_NAME_SET.has(candidate)) {
    candidate = `${candidate}_val`;
  }

  return REVIT_NAME_REGEX.test(candidate) ? candidate : safeFallback;
}

export type IdentifierRenameRejectionReason =
  | 'unchanged'
  | 'invalid_name'
  | 'reserved_name'
  | 'collision'
  | 'not_found';

export type IdentifierRenameValidation =
  | { ok: true; targetKind: 'param' | 'variable' }
  | { ok: false; reason: IdentifierRenameRejectionReason };

export function validateCustomIdentifierRename(
  spec: CustomTemplateSpecV1,
  oldName: string,
  newName: string
): IdentifierRenameValidation {
  const trimmedOld = oldName.trim();
  const trimmedNew = newName.trim();

  if (!trimmedOld || trimmedOld === trimmedNew) {
    return { ok: false, reason: 'unchanged' };
  }
  if (!REVIT_NAME_REGEX.test(trimmedNew)) {
    return { ok: false, reason: 'invalid_name' };
  }
  if (RESERVED_IDENTIFIERS.has(trimmedNew) || FUNCTION_NAME_SET.has(trimmedNew)) {
    return { ok: false, reason: 'reserved_name' };
  }

  const isParam = spec.params.some((p) => p.id === trimmedOld);
  const isVar = Boolean(
    spec.variables && Object.prototype.hasOwnProperty.call(spec.variables, trimmedOld)
  );
  if (!isParam && !isVar) {
    return { ok: false, reason: 'not_found' };
  }

  const collidesWithParam = spec.params.some((p) => p.id === trimmedNew);
  const collidesWithVar = Boolean(
    spec.variables && Object.prototype.hasOwnProperty.call(spec.variables, trimmedNew)
  );
  const collidesWithDerived = Boolean(spec.derivedParams?.some((d) => d.id === trimmedNew));

  if (collidesWithParam || collidesWithVar || collidesWithDerived) {
    return { ok: false, reason: 'collision' };
  }

  return { ok: true, targetKind: isParam ? 'param' : 'variable' };
}

function rewriteNumExpr(expr: NumericExpr, oldName: string, newName: string): NumericExpr {
  if (typeof expr !== 'string') return expr;
  return replaceIdentifierInExpression(expr, oldName, newName);
}

function rewriteOptionalNumExpr(
  expr: NumericExpr | undefined,
  oldName: string,
  newName: string
): NumericExpr | undefined {
  if (expr === undefined) return undefined;
  return rewriteNumExpr(expr, oldName, newName);
}

function rewriteCondExpr(
  expr: ConditionExpr | undefined,
  oldName: string,
  newName: string
): ConditionExpr | undefined {
  if (expr === undefined || typeof expr !== 'string') return expr;
  return replaceIdentifierInExpression(expr, oldName, newName);
}

function rewriteVec2(v: ExprVec2, oldName: string, newName: string): ExprVec2 {
  return [rewriteNumExpr(v[0], oldName, newName), rewriteNumExpr(v[1], oldName, newName)];
}

function rewriteVec3(v: ExprVec3, oldName: string, newName: string): ExprVec3 {
  return [
    rewriteNumExpr(v[0], oldName, newName),
    rewriteNumExpr(v[1], oldName, newName),
    rewriteNumExpr(v[2], oldName, newName),
  ];
}

function rewriteLoop2D(loop: CustomLoop2D, oldName: string, newName: string): CustomLoop2D {
  if (loop.type === 'points') {
    return {
      ...loop,
      points: loop.points.map((pt) => rewriteVec2(pt, oldName, newName)),
    };
  }
  if (loop.type === 'circle') {
    return {
      ...loop,
      cx: rewriteNumExpr(loop.cx, oldName, newName),
      cy: rewriteNumExpr(loop.cy, oldName, newName),
      radius: rewriteNumExpr(loop.radius, oldName, newName),
    };
  }
  return {
    ...loop,
    cx: rewriteNumExpr(loop.cx, oldName, newName),
    cy: rewriteNumExpr(loop.cy, oldName, newName),
    rMinor: rewriteNumExpr(loop.rMinor, oldName, newName),
    halfStraight: rewriteNumExpr(loop.halfStraight, oldName, newName),
  };
}

function rewriteSweepSegment(
  seg: CustomSweepPathSegment,
  oldName: string,
  newName: string
): CustomSweepPathSegment {
  if (seg.kind === 'line') {
    return {
      ...seg,
      start: rewriteVec3(seg.start, oldName, newName),
      end: rewriteVec3(seg.end, oldName, newName),
    };
  }
  return {
    ...seg,
    start: rewriteVec3(seg.start, oldName, newName),
    end: rewriteVec3(seg.end, oldName, newName),
    mid: rewriteVec3(seg.mid, oldName, newName),
  };
}

function rewriteRepeatSpec(
  repeat: CustomRepeatSpec,
  oldName: string,
  newName: string
): CustomRepeatSpec {
  return {
    ...repeat,
    countExpr: rewriteNumExpr(repeat.countExpr, oldName, newName),
    ...(repeat.startExpr !== undefined
      ? { startExpr: rewriteNumExpr(repeat.startExpr, oldName, newName) }
      : {}),
    ...(repeat.stepExpr !== undefined
      ? { stepExpr: rewriteNumExpr(repeat.stepExpr, oldName, newName) }
      : {}),
  };
}

function repeatShadowsName(repeat: CustomRepeatSpec, name: string): boolean {
  return repeat.varName === name || repeat.indexVarName === name;
}

function rewritePartSpec(
  part: CustomPartSpec,
  oldName: string,
  newName: string,
  renameVisibilityParam: boolean
): CustomPartSpec {
  const nextRepeat = part.repeat ? rewriteRepeatSpec(part.repeat, oldName, newName) : undefined;
  const nextWhen = rewriteCondExpr(part.when, oldName, newName);
  const nextVis =
    renameVisibilityParam && part.visibilityParamId === oldName ? newName : part.visibilityParamId;

  // If the part's shorthand repeat shadows `oldName`, only outer fields (`when`, `repeat.*`, `visibilityParamId`) change.
  if (part.repeat && repeatShadowsName(part.repeat, oldName)) {
    return {
      ...part,
      ...(nextWhen !== undefined ? { when: nextWhen } : {}),
      ...(nextVis !== undefined ? { visibilityParamId: nextVis } : {}),
      repeat: nextRepeat,
    };
  }

  const baseUpdated = {
    ...part,
    id: replaceIdentifierInTemplateString(part.id, oldName, newName),
    ...(nextWhen !== undefined ? { when: nextWhen } : {}),
    ...(nextVis !== undefined ? { visibilityParamId: nextVis } : {}),
    ...(nextRepeat ? { repeat: nextRepeat } : {}),
    ...(part.rotation ? { rotation: rewriteVec3(part.rotation, oldName, newName) } : {}),
    ...(part.pivot ? { pivot: rewriteVec3(part.pivot, oldName, newName) } : {}),
    ...(part.cutTargetIds
      ? {
          cutTargetIds: part.cutTargetIds.map((t) =>
            replaceIdentifierInTemplateString(t, oldName, newName)
          ),
        }
      : {}),
  };

  switch (baseUpdated.kind) {
    case 'box':
      return {
        ...baseUpdated,
        x1: rewriteNumExpr(baseUpdated.x1, oldName, newName),
        y1: rewriteNumExpr(baseUpdated.y1, oldName, newName),
        x2: rewriteNumExpr(baseUpdated.x2, oldName, newName),
        y2: rewriteNumExpr(baseUpdated.y2, oldName, newName),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
      };
    case 'cylinder':
      return {
        ...baseUpdated,
        cx: rewriteNumExpr(baseUpdated.cx, oldName, newName),
        cy: rewriteNumExpr(baseUpdated.cy, oldName, newName),
        radius: rewriteNumExpr(baseUpdated.radius, oldName, newName),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
        ...(baseUpdated.xIni !== undefined
          ? { xIni: rewriteNumExpr(baseUpdated.xIni, oldName, newName) }
          : {}),
        ...(baseUpdated.xFin !== undefined
          ? { xFin: rewriteNumExpr(baseUpdated.xFin, oldName, newName) }
          : {}),
        ...(baseUpdated.yIni !== undefined
          ? { yIni: rewriteNumExpr(baseUpdated.yIni, oldName, newName) }
          : {}),
        ...(baseUpdated.yFin !== undefined
          ? { yFin: rewriteNumExpr(baseUpdated.yFin, oldName, newName) }
          : {}),
        ...(baseUpdated.cz !== undefined
          ? { cz: rewriteNumExpr(baseUpdated.cz, oldName, newName) }
          : {}),
      };
    case 'polygon':
      return {
        ...baseUpdated,
        outer: baseUpdated.outer.map((pt) => rewriteVec2(pt, oldName, newName)),
        ...(baseUpdated.holes
          ? { holes: baseUpdated.holes.map((h) => rewriteLoop2D(h, oldName, newName)) }
          : {}),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
      };
    case 'stadium':
      return {
        ...baseUpdated,
        cx: rewriteNumExpr(baseUpdated.cx, oldName, newName),
        cy: rewriteNumExpr(baseUpdated.cy, oldName, newName),
        rMinor: rewriteNumExpr(baseUpdated.rMinor, oldName, newName),
        halfStraight: rewriteNumExpr(baseUpdated.halfStraight, oldName, newName),
        ...(baseUpdated.innerHole
          ? {
              innerHole: {
                rMinor: rewriteNumExpr(baseUpdated.innerHole.rMinor, oldName, newName),
                halfStraight: rewriteNumExpr(baseUpdated.innerHole.halfStraight, oldName, newName),
              },
            }
          : {}),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
      };
    case 'arc_band':
      return {
        ...baseUpdated,
        cx: rewriteNumExpr(baseUpdated.cx, oldName, newName),
        cy: rewriteNumExpr(baseUpdated.cy, oldName, newName),
        rInt: rewriteNumExpr(baseUpdated.rInt, oldName, newName),
        rExt: rewriteNumExpr(baseUpdated.rExt, oldName, newName),
        angIni: rewriteNumExpr(baseUpdated.angIni, oldName, newName),
        angFin: rewriteNumExpr(baseUpdated.angFin, oldName, newName),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
      };
    case 'revolve':
      return {
        ...baseUpdated,
        profile: baseUpdated.profile.map((pt) => rewriteVec2(pt, oldName, newName)),
        axisOrigin: rewriteVec3(baseUpdated.axisOrigin, oldName, newName),
        ...(baseUpdated.axisDirection
          ? { axisDirection: rewriteVec3(baseUpdated.axisDirection, oldName, newName) }
          : {}),
        angle: rewriteNumExpr(baseUpdated.angle, oldName, newName),
        ...(baseUpdated.startAngle !== undefined
          ? { startAngle: rewriteNumExpr(baseUpdated.startAngle, oldName, newName) }
          : {}),
      };
    case 'sweep':
      return {
        ...baseUpdated,
        profile: rewriteLoop2D(baseUpdated.profile, oldName, newName),
        path: baseUpdated.path.map((seg) => rewriteSweepSegment(seg, oldName, newName)),
      };
    case 'blend':
      return {
        ...baseUpdated,
        bottomProfile: rewriteLoop2D(baseUpdated.bottomProfile, oldName, newName),
        topProfile: rewriteLoop2D(baseUpdated.topProfile, oldName, newName),
        zIni: rewriteNumExpr(baseUpdated.zIni, oldName, newName),
        zFin: rewriteNumExpr(baseUpdated.zFin, oldName, newName),
        ...(baseUpdated.topOffset
          ? { topOffset: rewriteVec2(baseUpdated.topOffset, oldName, newName) }
          : {}),
      };
  }
}

function rewritePartItem(
  item: CustomPartItem,
  oldName: string,
  newName: string,
  renameVisibilityParam: boolean
): CustomPartItem {
  if (item.kind !== 'repeat') {
    return rewritePartSpec(item, oldName, newName, renameVisibilityParam);
  }

  const nextWhen = rewriteCondExpr(item.when, oldName, newName);
  const nextRepeat = rewriteRepeatSpec(item.repeat, oldName, newName);

  const shadowedByLoop = repeatShadowsName(item.repeat, oldName);
  const shadowedByLocalVar = Boolean(
    item.variables && Object.prototype.hasOwnProperty.call(item.variables, oldName)
  );

  if (shadowedByLoop || shadowedByLocalVar) {
    return {
      ...item,
      ...(nextWhen !== undefined ? { when: nextWhen } : {}),
      repeat: nextRepeat,
    };
  }

  let nextVariables = item.variables;
  if (item.variables) {
    const updatedVars: Record<string, NumericExpr> = {};
    for (const [k, v] of Object.entries(item.variables)) {
      updatedVars[k] = rewriteNumExpr(v, oldName, newName);
    }
    nextVariables = updatedVars;
  }

  return {
    ...item,
    ...(nextWhen !== undefined ? { when: nextWhen } : {}),
    repeat: nextRepeat,
    ...(nextVariables ? { variables: nextVariables } : {}),
    parts: item.parts.map((child) =>
      rewritePartItem(child, oldName, newName, renameVisibilityParam)
    ),
  };
}

function rewriteSymbolicSpec(
  sym: CustomSymbolicLineSpec,
  oldName: string,
  newName: string,
  renameVisibilityParam: boolean
): CustomSymbolicLineSpec {
  const nextRepeat = sym.repeat ? rewriteRepeatSpec(sym.repeat, oldName, newName) : undefined;
  const nextWhen = rewriteCondExpr(sym.when, oldName, newName);
  const nextVis =
    renameVisibilityParam && sym.visibilityParamId === oldName ? newName : sym.visibilityParamId;

  if (sym.repeat && repeatShadowsName(sym.repeat, oldName)) {
    return {
      ...sym,
      ...(nextWhen !== undefined ? { when: nextWhen } : {}),
      ...(nextVis !== undefined ? { visibilityParamId: nextVis } : {}),
      repeat: nextRepeat,
    };
  }

  const baseUpdated = {
    ...sym,
    id: replaceIdentifierInTemplateString(sym.id, oldName, newName),
    ...(nextWhen !== undefined ? { when: nextWhen } : {}),
    ...(nextVis !== undefined ? { visibilityParamId: nextVis } : {}),
    ...(nextRepeat ? { repeat: nextRepeat } : {}),
    ...(sym.z !== undefined ? { z: rewriteNumExpr(sym.z, oldName, newName) } : {}),
  };

  if (baseUpdated.kind === 'line') {
    return {
      ...baseUpdated,
      x1: rewriteNumExpr(baseUpdated.x1, oldName, newName),
      y1: rewriteNumExpr(baseUpdated.y1, oldName, newName),
      x2: rewriteNumExpr(baseUpdated.x2, oldName, newName),
      y2: rewriteNumExpr(baseUpdated.y2, oldName, newName),
    };
  }

  return {
    ...baseUpdated,
    cx: rewriteNumExpr(baseUpdated.cx, oldName, newName),
    cy: rewriteNumExpr(baseUpdated.cy, oldName, newName),
    radius: rewriteNumExpr(baseUpdated.radius, oldName, newName),
    angIni: rewriteNumExpr(baseUpdated.angIni, oldName, newName),
    angFin: rewriteNumExpr(baseUpdated.angFin, oldName, newName),
  };
}

function rewriteSymbolicItem(
  item: CustomSymbolicLineItem,
  oldName: string,
  newName: string,
  renameVisibilityParam: boolean
): CustomSymbolicLineItem {
  if (item.kind !== 'repeat') {
    return rewriteSymbolicSpec(item, oldName, newName, renameVisibilityParam);
  }

  const block: CustomSymbolicLineRepeatBlock = item;
  const nextWhen = rewriteCondExpr(block.when, oldName, newName);
  const nextRepeat = rewriteRepeatSpec(block.repeat, oldName, newName);

  const shadowedByLoop = repeatShadowsName(block.repeat, oldName);
  const shadowedByLocalVar = Boolean(
    block.variables && Object.prototype.hasOwnProperty.call(block.variables, oldName)
  );

  if (shadowedByLoop || shadowedByLocalVar) {
    return {
      ...block,
      ...(nextWhen !== undefined ? { when: nextWhen } : {}),
      repeat: nextRepeat,
    };
  }

  let nextVariables = block.variables;
  if (block.variables) {
    const updatedVars: Record<string, NumericExpr> = {};
    for (const [k, v] of Object.entries(block.variables)) {
      updatedVars[k] = rewriteNumExpr(v, oldName, newName);
    }
    nextVariables = updatedVars;
  }

  return {
    ...block,
    ...(nextWhen !== undefined ? { when: nextWhen } : {}),
    repeat: nextRepeat,
    ...(nextVariables ? { variables: nextVariables } : {}),
    lines: block.lines.map((line) =>
      rewriteSymbolicItem(line, oldName, newName, renameVisibilityParam)
    ),
  };
}

function rewriteConnector(
  conn: CustomMepConnectorSpec,
  oldName: string,
  newName: string,
  renameVisibilityParam: boolean
): CustomMepConnectorSpec {
  const nextWhen = rewriteCondExpr(conn.when, oldName, newName);
  const nextVis =
    renameVisibilityParam && conn.visibilityParamId === oldName
      ? newName
      : conn.visibilityParamId;
  const diameterMeters = rewriteOptionalNumExpr(conn.diameterMeters, oldName, newName);
  const voltage = rewriteOptionalNumExpr(conn.voltage, oldName, newName);
  const apparentLoadVA = rewriteOptionalNumExpr(conn.apparentLoadVA, oldName, newName);

  return {
    ...conn,
    id: replaceIdentifierInTemplateString(conn.id, oldName, newName),
    position: rewriteVec3(conn.position, oldName, newName),
    normal: rewriteVec3(conn.normal, oldName, newName),
    ...(nextWhen !== undefined ? { when: nextWhen } : {}),
    ...(nextVis !== undefined ? { visibilityParamId: nextVis } : {}),
    ...(diameterMeters !== undefined ? { diameterMeters } : {}),
    ...(voltage !== undefined ? { voltage } : {}),
    ...(apparentLoadVA !== undefined ? { apparentLoadVA } : {}),
  };
}

function rewriteIdentity(
  identity: CustomTemplateIdentitySpec,
  oldName: string,
  newName: string
): CustomTemplateIdentitySpec {
  return {
    ...identity,
    ...(identity.typeName !== undefined
      ? { typeName: replaceIdentifierInTemplateString(identity.typeName, oldName, newName) }
      : {}),
    ...(identity.description !== undefined
      ? { description: replaceIdentifierInTemplateString(identity.description, oldName, newName) }
      : {}),
    ...(identity.typeComments !== undefined
      ? { typeComments: replaceIdentifierInTemplateString(identity.typeComments, oldName, newName) }
      : {}),
  };
}

/**
 * Pure, immutable refactoring utility that safely renames a parameter or global variable
 * inside a `CustomTemplateSpecV1`, updating exact identifier tokens across `params`,
 * `derivedParams`, `variables`, `clampRules`, `parts`, `symbolicLines`, `connectors`, and `identity`.
 *
 * Returns the original `spec` untouched if `newName` is invalid, reserved, unchanged,
 * colliding with an existing identifier, or if `oldName` does not exist.
 */
export function renameCustomIdentifier(
  spec: CustomTemplateSpecV1,
  oldName: string,
  newName: string
): CustomTemplateSpecV1 {
  const validation = validateCustomIdentifierRename(spec, oldName, newName);
  if (!validation.ok) {
    return spec;
  }

  const trimmedOld = oldName.trim();
  const trimmedNew = newName.trim();
  const isParam = validation.targetKind === 'param';

  // 1. Params (+ visibleWhen references + auto-derived revitName)
  const nextParams = spec.params.map((p) => {
    let updated = p;
    if (isParam && p.id === trimmedOld) {
      let nextRevitName = p.revitName;
      if (p.revitName === trimmedOld) {
        nextRevitName = trimmedNew;
      } else if (p.revitName === `Info_${trimmedOld}`) {
        nextRevitName = `Info_${trimmedNew}`;
      }
      updated = {
        ...updated,
        id: trimmedNew,
        ...(nextRevitName !== undefined ? { revitName: nextRevitName } : {}),
      };
    }
    if (isParam && updated.visibleWhen && Object.prototype.hasOwnProperty.call(updated.visibleWhen, trimmedOld)) {
      const nextVisibleWhen: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(updated.visibleWhen)) {
        nextVisibleWhen[k === trimmedOld ? trimmedNew : k] = v;
      }
      updated = { ...updated, visibleWhen: nextVisibleWhen };
    }
    return updated;
  });

  // 2. Derived params
  const nextDerivedParams = spec.derivedParams?.map((dp) => {
    if (!isParam) return dp;
    return {
      ...dp,
      ...(dp.sourceParamId === trimmedOld ? { sourceParamId: trimmedNew } : {}),
      ...(dp.sourceParamIds
        ? {
            sourceParamIds: dp.sourceParamIds.map((sid) => (sid === trimmedOld ? trimmedNew : sid)),
          }
        : {}),
    };
  });

  // 3. Clamp rules
  const nextClampRules = spec.clampRules?.map((rule) => {
    const nextParamId = isParam && rule.paramId === trimmedOld ? trimmedNew : rule.paramId;
    const expectedOldCode = `CLAMP_${trimmedOld.toUpperCase()}`;
    const nextCode =
      isParam && rule.paramId === trimmedOld && rule.code === expectedOldCode
        ? `CLAMP_${trimmedNew.toUpperCase()}`
        : rule.code;
    return {
      ...rule,
      paramId: nextParamId,
      ...(nextCode !== undefined ? { code: nextCode } : {}),
      ...(rule.minExpr !== undefined
        ? { minExpr: rewriteNumExpr(rule.minExpr, trimmedOld, trimmedNew) }
        : {}),
      ...(rule.maxExpr !== undefined
        ? { maxExpr: rewriteNumExpr(rule.maxExpr, trimmedOld, trimmedNew) }
        : {}),
    };
  });

  // 4. Global variables (preserving insertion order)
  let nextVariables = spec.variables;
  if (spec.variables) {
    const updatedVars: Record<string, NumericExpr> = {};
    for (const [k, v] of Object.entries(spec.variables)) {
      const targetKey = !isParam && k === trimmedOld ? trimmedNew : k;
      updatedVars[targetKey] = rewriteNumExpr(v, trimmedOld, trimmedNew);
    }
    nextVariables = updatedVars;
  }

  // 5. Parts
  const nextParts = spec.parts.map((item) =>
    rewritePartItem(item, trimmedOld, trimmedNew, isParam)
  );

  // 6. Symbolic lines
  const nextSymbolicLines = spec.symbolicLines?.map((item) =>
    rewriteSymbolicItem(item, trimmedOld, trimmedNew, isParam)
  );

  // 7. MEP connectors
  const nextConnectors = spec.connectors?.map((conn) =>
    rewriteConnector(conn, trimmedOld, trimmedNew, isParam)
  );

  // 8. Identity template strings
  const nextIdentity = spec.identity
    ? rewriteIdentity(spec.identity, trimmedOld, trimmedNew)
    : undefined;

  return {
    ...spec,
    params: nextParams,
    ...(nextDerivedParams ? { derivedParams: nextDerivedParams } : {}),
    ...(nextClampRules ? { clampRules: nextClampRules } : {}),
    ...(nextVariables ? { variables: nextVariables } : {}),
    parts: nextParts,
    ...(nextSymbolicLines ? { symbolicLines: nextSymbolicLines } : {}),
    ...(nextConnectors ? { connectors: nextConnectors } : {}),
    ...(nextIdentity ? { identity: nextIdentity } : {}),
  };
}

/**
 * Pure helper that safely renames a local variable declared inside a `CustomPartRepeatBlock`,
 * updating references in sibling local variables and descendant parts (respecting inner shadowing).
 */
export function renameRepeatLocalVariable(
  block: CustomPartRepeatBlock,
  oldName: string,
  newName: string,
  outerOccupiedIds?: ReadonlySet<string>
): CustomPartRepeatBlock {
  const trimmedOld = oldName.trim();
  const trimmedNew = newName.trim();
  if (!block.variables || !Object.prototype.hasOwnProperty.call(block.variables, trimmedOld)) {
    return block;
  }
  if (
    !trimmedNew ||
    trimmedOld === trimmedNew ||
    !REVIT_NAME_REGEX.test(trimmedNew) ||
    RESERVED_IDENTIFIERS.has(trimmedNew) ||
    FUNCTION_NAME_SET.has(trimmedNew) ||
    block.repeat.varName === trimmedNew ||
    block.repeat.indexVarName === trimmedNew ||
    Object.prototype.hasOwnProperty.call(block.variables, trimmedNew) ||
    outerOccupiedIds?.has(trimmedNew)
  ) {
    return block;
  }

  const nextVariables: Record<string, NumericExpr> = {};
  for (const [k, v] of Object.entries(block.variables)) {
    const key = k === trimmedOld ? trimmedNew : k;
    nextVariables[key] = rewriteNumExpr(v, trimmedOld, trimmedNew);
  }

  return {
    ...block,
    variables: nextVariables,
    parts: block.parts.map((child) => rewritePartItem(child, trimmedOld, trimmedNew, false)),
  };
}

function updateMaterialIdInParts(
  parts: readonly CustomPartItem[],
  oldMatId: string,
  newMatId: string
): CustomPartItem[] {
  return parts.map((item) => {
    if (item.kind === 'repeat') {
      return {
        ...item,
        parts: updateMaterialIdInParts(item.parts, oldMatId, newMatId),
      };
    }
    if (item.materialId !== oldMatId) return item;
    return {
      ...item,
      materialId: newMatId,
    };
  });
}

/**
 * Pure helper that renames a material's internal ID (updating `paramName` and all `part.materialId`
 * references across the spec). Returns `spec` unchanged if invalid or colliding.
 */
export function renameCustomMaterialId(
  spec: CustomTemplateSpecV1,
  oldMaterialId: string,
  newMaterialId: string
): CustomTemplateSpecV1 {
  const trimmedOld = oldMaterialId.trim();
  const trimmedNew = newMaterialId.trim();
  if (
    !trimmedOld ||
    !trimmedNew ||
    trimmedOld === trimmedNew ||
    !REVIT_NAME_REGEX.test(trimmedNew) ||
    spec.materials.some((m) => m.id === trimmedNew) ||
    !spec.materials.some((m) => m.id === trimmedOld)
  ) {
    return spec;
  }

  return {
    ...spec,
    materials: spec.materials.map((m) =>
      m.id === trimmedOld
        ? {
            ...m,
            id: trimmedNew,
            paramName: buildMaterialParamName(trimmedNew),
          }
        : m
    ),
    parts: updateMaterialIdInParts(spec.parts, trimmedOld, trimmedNew),
  };
}
