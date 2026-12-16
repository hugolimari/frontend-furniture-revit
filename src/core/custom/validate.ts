import {
  buildMaterialParamName,
  DerivedParam,
  EdgeBandSpec,
  EdgeBandThickness,
  Language,
  LodVisibility,
  MaterialSpec,
  MepConnectorKind,
  ParamDescriptor,
  ParamValue,
  PartRole,
  REVIT_NAME_REGEX,
  RevitCategoryId,
  SweepProfilePlaneLocation,
  TemplateEnvironment,
  Vec3,
} from '../types';
import {
  CustomTemplateValidationError,
  CustomTemplateValidationErrorCode,
  ExpressionError,
} from './errors';
import {
  compileExpression,
  compileOrderedExpressions,
  compileTemplateString,
  detectExpressionCycle,
  RESERVED_IDENTIFIERS,
} from './expression';
import {
  ConditionExpr,
  CUSTOM_TEMPLATE_SCHEMA_VERSION,
  CustomClampRule,
  CustomLoop2D,
  CustomMepConnectorSpec,
  CustomPartItem,
  CustomPartSpec,
  CustomRepeatSpec,
  CustomSweepPathSegment,
  CustomSymbolicLineItem,
  CustomSymbolicLineSpec,
  CustomTemplateIdentitySpec,
  CustomTemplateSpecV1,
  ExprVec2,
  ExprVec3,
  MAX_REPEAT_ITERATIONS,
  MAX_REPEAT_NESTING_DEPTH,
  NumericExpr,
} from './schema';
import {
  ModularCabinetSpecV1,
  validateModularCabinetSpec,
} from './modular/schema';

const TEMPLATE_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

const VALID_CATEGORIES = new Set<RevitCategoryId>([
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
]);

const VALID_ENVIRONMENTS = new Set<TemplateEnvironment>([
  'cocina',
  'bano',
  'oficina',
  'comercio',
  'hogar',
]);

const VALID_FRONT_SIDES = new Set<'+Y' | '-Y' | '+X' | '-X'>(['+Y', '-Y', '+X', '-X']);

const VALID_PART_ROLES = new Set<PartRole>(['panel', 'trim', 'hardware', 'fixture']);

const VALID_EDGE_THICKNESS = new Set<EdgeBandThickness>(['0.45mm', '2mm']);

const VALID_SWEEP_PLANE_LOCATIONS = new Set<SweepProfilePlaneLocation>(['start', 'mid', 'end']);

const VALID_MEP_KINDS = new Set<MepConnectorKind>([
  'cold_water',
  'hot_water',
  'sanitary',
  'electrical',
  'data',
]);

const VALID_REVIT_BINDINGS = new Set(['structural', 'info_length', 'visibility_yesno']);

const DEFAULT_VIEWPORT_HINT: {
  usageDirection: Vec3;
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
} = {
  usageDirection: [-0.65, -1.0, 0.55],
  frontSideLabel: '-Y',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(
  code: CustomTemplateValidationErrorCode,
  path: string,
  message: string,
  causeError?: Error
): never {
  throw new CustomTemplateValidationError(code, path, message, causeError);
}

function requireNonEmptyString(
  value: unknown,
  path: string,
  code: CustomTemplateValidationErrorCode = 'INVALID_SCHEMA'
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(code, path, `Expected non-empty string at "${path}"`);
  }
  return value.trim();
}

function validateBilingualText(
  value: unknown,
  path: string,
  code: CustomTemplateValidationErrorCode = 'INVALID_SCHEMA'
): Record<Language, string> {
  if (!isRecord(value)) {
    fail(code, path, `Expected bilingual object { es, en } at "${path}"`);
  }
  const es = requireNonEmptyString(value.es, `${path}.es`, code);
  const en = requireNonEmptyString(value.en, `${path}.en`, code);
  return { es, en };
}

function validateFiniteNumber(
  value: unknown,
  path: string,
  code: CustomTemplateValidationErrorCode = 'INVALID_SCHEMA'
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(code, path, `Expected finite number at "${path}"`);
  }
  return value;
}

function wrapExprCheck<T>(path: string, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof ExpressionError) {
      if (err.code === 'CIRCULAR_REFERENCE') {
        fail('CIRCULAR_DEPENDENCY', path, `${path}: ${err.message}`, err);
      }
      fail('EXPRESSION_ERROR', path, `${path}: ${err.message}`, err);
    }
    throw err;
  }
}

function validateNumericExpr(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): NumericExpr {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      fail('EXPRESSION_ERROR', path, `Non-finite numeric literal at "${path}"`);
    }
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    wrapExprCheck(path, () => compileExpression(trimmed, scopeIds));
    return trimmed;
  }
  fail('EXPRESSION_ERROR', path, `Expected number or expression string at "${path}"`);
}

function validateConditionExpr(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): ConditionExpr {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    wrapExprCheck(path, () => compileExpression(trimmed, scopeIds));
    return trimmed;
  }
  fail('EXPRESSION_ERROR', path, `Expected boolean or condition expression at "${path}"`);
}

function validateTemplateStr(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>,
  code: CustomTemplateValidationErrorCode = 'INVALID_SCHEMA'
): string {
  const str = requireNonEmptyString(value, path, code);
  wrapExprCheck(path, () => compileTemplateString(str, scopeIds));
  return str;
}

function validateExprVec2(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): ExprVec2 {
  if (!Array.isArray(value) || value.length !== 2) {
    fail('INVALID_PART', path, `Expected 2-element [x, y] tuple at "${path}"`);
  }
  return [
    validateNumericExpr(value[0], `${path}[0]`, scopeIds),
    validateNumericExpr(value[1], `${path}[1]`, scopeIds),
  ];
}

function validateExprVec3(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): ExprVec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    fail('INVALID_PART', path, `Expected 3-element [x, y, z] tuple at "${path}"`);
  }
  return [
    validateNumericExpr(value[0], `${path}[0]`, scopeIds),
    validateNumericExpr(value[1], `${path}[1]`, scopeIds),
    validateNumericExpr(value[2], `${path}[2]`, scopeIds),
  ];
}

function validateLoop2D(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): CustomLoop2D {
  if (!isRecord(value)) {
    fail('INVALID_PART', path, `Expected Loop2D object at "${path}"`);
  }
  if (value.type === 'points') {
    if (!Array.isArray(value.points) || value.points.length < 3) {
      fail('INVALID_PART', `${path}.points`, `Polygon loop at "${path}" requires at least 3 points`);
    }
    return {
      type: 'points',
      points: value.points.map((pt, i) => validateExprVec2(pt, `${path}.points[${i}]`, scopeIds)),
    };
  }
  if (value.type === 'circle') {
    return {
      type: 'circle',
      cx: validateNumericExpr(value.cx, `${path}.cx`, scopeIds),
      cy: validateNumericExpr(value.cy, `${path}.cy`, scopeIds),
      radius: validateNumericExpr(value.radius, `${path}.radius`, scopeIds),
    };
  }
  if (value.type === 'stadium') {
    if (value.orientation !== 'H' && value.orientation !== 'V') {
      fail(
        'INVALID_PART',
        `${path}.orientation`,
        `Stadium orientation at "${path}" must be "H" or "V"`
      );
    }
    return {
      type: 'stadium',
      cx: validateNumericExpr(value.cx, `${path}.cx`, scopeIds),
      cy: validateNumericExpr(value.cy, `${path}.cy`, scopeIds),
      rMinor: validateNumericExpr(value.rMinor, `${path}.rMinor`, scopeIds),
      halfStraight: validateNumericExpr(value.halfStraight, `${path}.halfStraight`, scopeIds),
      orientation: value.orientation,
    };
  }
  fail('INVALID_PART', `${path}.type`, `Unsupported Loop2D type "${String(value.type)}" at "${path}"`);
}

function validateSweepPathSegment(
  value: unknown,
  path: string,
  scopeIds: ReadonlySet<string>
): CustomSweepPathSegment {
  if (!isRecord(value)) {
    fail('INVALID_PART', path, `Expected sweep path segment object at "${path}"`);
  }
  if (value.kind === 'line') {
    return {
      kind: 'line',
      start: validateExprVec3(value.start, `${path}.start`, scopeIds),
      end: validateExprVec3(value.end, `${path}.end`, scopeIds),
    };
  }
  if (value.kind === 'arc') {
    return {
      kind: 'arc',
      start: validateExprVec3(value.start, `${path}.start`, scopeIds),
      end: validateExprVec3(value.end, `${path}.end`, scopeIds),
      mid: validateExprVec3(value.mid, `${path}.mid`, scopeIds),
    };
  }
  fail(
    'INVALID_PART',
    `${path}.kind`,
    `Sweep path segment kind must be "line" or "arc" at "${path}"`
  );
}

function validateLod(
  value: unknown,
  path: string,
  code: CustomTemplateValidationErrorCode
): Partial<LodVisibility> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    fail(code, path, `Expected LOD object at "${path}"`);
  }
  const out: Partial<LodVisibility> = {};
  for (const key of ['coarse', 'medium', 'fine', 'plan'] as const) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== 'boolean') {
        fail(code, `${path}.${key}`, `Expected boolean at "${path}.${key}"`);
      }
      out[key] = value[key];
    }
  }
  return out;
}

function validateSymbolicLod(
  value: unknown,
  path: string
): Partial<Pick<LodVisibility, 'coarse' | 'medium' | 'fine'>> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    fail('INVALID_SYMBOLIC_LINE', path, `Expected symbolic LOD object at "${path}"`);
  }
  const out: Partial<Pick<LodVisibility, 'coarse' | 'medium' | 'fine'>> = {};
  for (const key of ['coarse', 'medium', 'fine'] as const) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== 'boolean') {
        fail('INVALID_SYMBOLIC_LINE', `${path}.${key}`, `Expected boolean at "${path}.${key}"`);
      }
      out[key] = value[key];
    }
  }
  return out;
}

function validateEdgeBanding(
  value: unknown,
  path: string
): Partial<EdgeBandSpec> | undefined {
  if (value === undefined) return undefined;
  if (!isRecord(value)) {
    fail('INVALID_PART', path, `Expected edgeBanding object at "${path}"`);
  }
  const out: Partial<EdgeBandSpec> = {};
  for (const key of ['length1', 'length2', 'width1', 'width2'] as const) {
    if (value[key] !== undefined) {
      const entry = value[key];
      if (entry !== null && (typeof entry !== 'string' || !VALID_EDGE_THICKNESS.has(entry as EdgeBandThickness))) {
        fail(
          'INVALID_PART',
          `${path}.${key}`,
          `Invalid edgeBanding value "${String(entry)}" at "${path}.${key}" (expected "0.45mm", "2mm", or null)`
        );
      }
      out[key] = entry as EdgeBandThickness | null;
    }
  }
  return out;
}

function validateRepeatSpec(
  value: unknown,
  path: string,
  outerScope: ReadonlySet<string>
): { repeat: CustomRepeatSpec; innerScope: Set<string> } {
  if (!isRecord(value)) {
    fail('INVALID_REPEAT', path, `Expected repeat specification object at "${path}"`);
  }
  const varName = requireNonEmptyString(value.varName, `${path}.varName`, 'INVALID_REPEAT');
  if (!REVIT_NAME_REGEX.test(varName)) {
    fail(
      'INVALID_REPEAT',
      `${path}.varName`,
      `Invalid repeat varName "${varName}" (must match ${REVIT_NAME_REGEX.source})`
    );
  }
  if (RESERVED_IDENTIFIERS.has(varName)) {
    fail(
      'INVALID_REPEAT',
      `${path}.varName`,
      `Repeat varName "${varName}" cannot use reserved identifier`
    );
  }
  if (outerScope.has(varName)) {
    fail(
      'INVALID_REPEAT',
      `${path}.varName`,
      `Repeat varName "${varName}" shadows an existing parameter, variable, or outer loop variable`
    );
  }

  let indexVarName: string | undefined;
  if (value.indexVarName !== undefined) {
    indexVarName = requireNonEmptyString(
      value.indexVarName,
      `${path}.indexVarName`,
      'INVALID_REPEAT'
    );
    if (!REVIT_NAME_REGEX.test(indexVarName)) {
      fail(
        'INVALID_REPEAT',
        `${path}.indexVarName`,
        `Invalid repeat indexVarName "${indexVarName}"`
      );
    }
    if (RESERVED_IDENTIFIERS.has(indexVarName) || indexVarName === varName || outerScope.has(indexVarName)) {
      fail(
        'INVALID_REPEAT',
        `${path}.indexVarName`,
        `Repeat indexVarName "${indexVarName}" collides with an existing identifier`
      );
    }
  }

  const countExpr = validateNumericExpr(value.countExpr, `${path}.countExpr`, outerScope);
  const startExpr =
    value.startExpr !== undefined
      ? validateNumericExpr(value.startExpr, `${path}.startExpr`, outerScope)
      : undefined;
  const stepExpr =
    value.stepExpr !== undefined
      ? validateNumericExpr(value.stepExpr, `${path}.stepExpr`, outerScope)
      : undefined;

  let maxCount: number | undefined;
  if (value.maxCount !== undefined) {
    const rawCap = validateFiniteNumber(value.maxCount, `${path}.maxCount`, 'INVALID_REPEAT');
    if (!Number.isInteger(rawCap) || rawCap < 1 || rawCap > MAX_REPEAT_ITERATIONS) {
      fail(
        'INVALID_REPEAT',
        `${path}.maxCount`,
        `repeat.maxCount must be an integer between 1 and ${MAX_REPEAT_ITERATIONS}`
      );
    }
    maxCount = rawCap;
  }

  const innerScope = new Set<string>(outerScope);
  innerScope.add(varName);
  if (indexVarName) {
    innerScope.add(indexVarName);
  }

  return {
    repeat: {
      varName,
      countExpr,
      ...(startExpr !== undefined ? { startExpr } : {}),
      ...(stepExpr !== undefined ? { stepExpr } : {}),
      ...(indexVarName !== undefined ? { indexVarName } : {}),
      ...(maxCount !== undefined ? { maxCount } : {}),
    },
    innerScope,
  };
}

function validateVariablesMap(
  value: unknown,
  path: string,
  baseScope: ReadonlySet<string>
): { normalized: Record<string, NumericExpr>; extendedScope: Set<string> } {
  if (!isRecord(value)) {
    fail('INVALID_VARIABLE', path, `Expected variables object at "${path}"`);
  }
  const normalized: Record<string, NumericExpr> = {};
  const names = Object.keys(value);
  for (const name of names) {
    if (!REVIT_NAME_REGEX.test(name)) {
      fail(
        'INVALID_VARIABLE',
        `${path}.${name}`,
        `Invalid variable identifier "${name}" at "${path}"`
      );
    }
    if (RESERVED_IDENTIFIERS.has(name)) {
      fail(
        'INVALID_VARIABLE',
        `${path}.${name}`,
        `Variable "${name}" cannot use reserved identifier`
      );
    }
    if (baseScope.has(name)) {
      fail(
        'DUPLICATE_ID',
        `${path}.${name}`,
        `Variable "${name}" collides with an existing parameter or outer variable`
      );
    }
    const raw = value[name];
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        fail('INVALID_VARIABLE', `${path}.${name}`, `Variable "${name}" must be finite`);
      }
      normalized[name] = raw;
    } else if (typeof raw === 'string') {
      normalized[name] = raw.trim();
    } else {
      fail(
        'INVALID_VARIABLE',
        `${path}.${name}`,
        `Variable "${name}" must be a number or expression string`
      );
    }
  }

  // Validate syntax, identifiers, and acyclicity across all variables
  wrapExprCheck(path, () => compileOrderedExpressions(normalized, baseScope));

  const extendedScope = new Set<string>(baseScope);
  for (const name of names) {
    extendedScope.add(name);
  }
  return { normalized, extendedScope };
}

function validateParam(raw: unknown, index: number, seenIds: Set<string>): ParamDescriptor {
  const path = `params[${index}]`;
  if (!isRecord(raw)) {
    fail('INVALID_PARAM', path, `Expected parameter descriptor object at "${path}"`);
  }
  const id = requireNonEmptyString(raw.id, `${path}.id`, 'INVALID_PARAM');
  if (!REVIT_NAME_REGEX.test(id)) {
    fail(
      'INVALID_PARAM',
      `${path}.id`,
      `Invalid param id "${id}" (must match ${REVIT_NAME_REGEX.source})`
    );
  }
  if (RESERVED_IDENTIFIERS.has(id)) {
    fail('INVALID_PARAM', `${path}.id`, `Param id "${id}" cannot use reserved identifier`);
  }
  if (seenIds.has(id)) {
    fail('DUPLICATE_ID', `${path}.id`, `Duplicate param id "${id}"`);
  }
  seenIds.add(id);

  const kind = raw.kind;
  if (kind !== 'number' && kind !== 'boolean' && kind !== 'enum') {
    fail('INVALID_PARAM', `${path}.kind`, `Invalid param kind "${String(kind)}" at "${path}"`);
  }

  const label = validateBilingualText(raw.label, `${path}.label`, 'INVALID_PARAM');
  const group = validateBilingualText(raw.group, `${path}.group`, 'INVALID_PARAM');

  const revitBinding = raw.revitBinding;
  if (typeof revitBinding !== 'string' || !VALID_REVIT_BINDINGS.has(revitBinding)) {
    fail(
      'INVALID_PARAM',
      `${path}.revitBinding`,
      `Invalid revitBinding "${String(revitBinding)}" at "${path}"`
    );
  }
  if (revitBinding === 'info_length' && kind !== 'number') {
    fail(
      'INVALID_PARAM',
      `${path}.revitBinding`,
      `Parameter "${id}" with revitBinding "info_length" must have kind "number"`
    );
  }
  if (revitBinding === 'visibility_yesno' && kind !== 'boolean') {
    fail(
      'INVALID_PARAM',
      `${path}.revitBinding`,
      `Parameter "${id}" with revitBinding "visibility_yesno" must have kind "boolean"`
    );
  }

  let revitName: string | undefined;
  if (raw.revitName !== undefined) {
    revitName = requireNonEmptyString(raw.revitName, `${path}.revitName`, 'INVALID_PARAM');
    if (!REVIT_NAME_REGEX.test(revitName)) {
      fail('INVALID_PARAM', `${path}.revitName`, `Invalid revitName "${revitName}" on "${id}"`);
    }
  } else if (revitBinding === 'visibility_yesno') {
    revitName = id;
  } else if (revitBinding === 'info_length') {
    revitName = id.startsWith('Info_') ? id : `Info_${id}`;
  }

  let defaultValue: ParamValue;
  let min: number | undefined;
  let max: number | undefined;
  let step: number | undefined;
  let options: Array<{ value: string; label: Record<Language, string> }> | undefined;

  if (kind === 'number') {
    defaultValue = validateFiniteNumber(raw.defaultValue, `${path}.defaultValue`, 'INVALID_PARAM');
    if (raw.min !== undefined) {
      min = validateFiniteNumber(raw.min, `${path}.min`, 'INVALID_PARAM');
    }
    if (raw.max !== undefined) {
      max = validateFiniteNumber(raw.max, `${path}.max`, 'INVALID_PARAM');
    }
    if (min !== undefined && max !== undefined && min > max) {
      fail('INVALID_PARAM', path, `Parameter "${id}" has min (${min}) > max (${max})`);
    }
    if (raw.step !== undefined) {
      step = validateFiniteNumber(raw.step, `${path}.step`, 'INVALID_PARAM');
      if (step <= 0) {
        fail('INVALID_PARAM', `${path}.step`, `Parameter "${id}" step must be > 0`);
      }
    }
  } else if (kind === 'boolean') {
    if (typeof raw.defaultValue !== 'boolean') {
      fail(
        'INVALID_PARAM',
        `${path}.defaultValue`,
        `Boolean parameter "${id}" must have boolean defaultValue`
      );
    }
    defaultValue = raw.defaultValue;
  } else {
    if (!Array.isArray(raw.options) || raw.options.length === 0) {
      fail('INVALID_PARAM', `${path}.options`, `Enum parameter "${id}" requires non-empty options`);
    }
    const seenOptVals = new Set<string>();
    options = raw.options.map((opt, oi) => {
      const optPath = `${path}.options[${oi}]`;
      if (!isRecord(opt)) {
        fail('INVALID_PARAM', optPath, `Expected enum option object at "${optPath}"`);
      }
      const val = requireNonEmptyString(opt.value, `${optPath}.value`, 'INVALID_PARAM');
      if (seenOptVals.has(val)) {
        fail('DUPLICATE_ID', `${optPath}.value`, `Duplicate enum option "${val}" on "${id}"`);
      }
      seenOptVals.add(val);
      return {
        value: val,
        label: validateBilingualText(opt.label, `${optPath}.label`, 'INVALID_PARAM'),
      };
    });
    const defStr = requireNonEmptyString(raw.defaultValue, `${path}.defaultValue`, 'INVALID_PARAM');
    if (!seenOptVals.has(defStr)) {
      fail(
        'INVALID_PARAM',
        `${path}.defaultValue`,
        `Enum parameter "${id}" defaultValue "${defStr}" is not in options`
      );
    }
    defaultValue = defStr;
  }

  let visibleWhen: Record<string, ParamValue> | undefined;
  if (raw.visibleWhen !== undefined) {
    if (!isRecord(raw.visibleWhen)) {
      fail('INVALID_PARAM', `${path}.visibleWhen`, `Expected visibleWhen object at "${path}"`);
    }
    visibleWhen = {};
    for (const [k, v] of Object.entries(raw.visibleWhen)) {
      if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
        fail('INVALID_PARAM', `${path}.visibleWhen.${k}`, `Invalid visibleWhen value for "${k}"`);
      }
      visibleWhen[k] = v;
    }
  }

  return {
    id,
    kind,
    label,
    group,
    revitBinding: revitBinding as ParamDescriptor['revitBinding'],
    ...(revitName !== undefined ? { revitName } : {}),
    defaultValue,
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(step !== undefined ? { step } : {}),
    ...(options !== undefined ? { options } : {}),
    ...(visibleWhen !== undefined ? { visibleWhen } : {}),
  };
}

function validateMaterial(raw: unknown, index: number, seenIds: Set<string>): MaterialSpec {
  const path = `materials[${index}]`;
  if (!isRecord(raw)) {
    fail('INVALID_MATERIAL', path, `Expected material object at "${path}"`);
  }
  const id = requireNonEmptyString(raw.id, `${path}.id`, 'INVALID_MATERIAL');
  if (seenIds.has(id)) {
    fail('DUPLICATE_ID', `${path}.id`, `Duplicate material id "${id}"`);
  }
  seenIds.add(id);

  const revitName = requireNonEmptyString(raw.revitName, `${path}.revitName`, 'INVALID_MATERIAL');
  const label = validateBilingualText(raw.label, `${path}.label`, 'INVALID_MATERIAL');

  let paramName: string | undefined;
  if (raw.paramName !== undefined) {
    paramName = requireNonEmptyString(raw.paramName, `${path}.paramName`, 'INVALID_MATERIAL');
    if (!REVIT_NAME_REGEX.test(paramName)) {
      fail('INVALID_MATERIAL', `${path}.paramName`, `Invalid material paramName "${paramName}"`);
    }
  } else {
    paramName = buildMaterialParamName(id);
  }

  if (!Array.isArray(raw.rgb) || raw.rgb.length !== 3) {
    fail('INVALID_MATERIAL', `${path}.rgb`, `Material "${id}" rgb must be [r, g, b]`);
  }
  const rgb: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const ch = validateFiniteNumber(raw.rgb[c], `${path}.rgb[${c}]`, 'INVALID_MATERIAL');
    rgb[c] = Math.max(0, Math.min(255, Math.round(ch)));
  }

  const shininess = Math.max(
    0,
    Math.min(128, Math.round(validateFiniteNumber(raw.shininess, `${path}.shininess`, 'INVALID_MATERIAL')))
  );
  const smoothness = Math.max(
    0,
    Math.min(100, Math.round(validateFiniteNumber(raw.smoothness, `${path}.smoothness`, 'INVALID_MATERIAL')))
  );

  return {
    id,
    revitName,
    paramName,
    label,
    rgb,
    shininess,
    smoothness,
  };
}

function validateDerivedParams(
  rawList: unknown,
  visParamIds: ReadonlySet<string>
): DerivedParam[] {
  if (rawList === undefined) return [];
  if (!Array.isArray(rawList)) {
    fail('INVALID_PARAM', 'derivedParams', 'derivedParams must be an array');
  }

  const seenIds = new Set<string>();
  const list: DerivedParam[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    const path = `derivedParams[${i}]`;
    if (!isRecord(raw)) {
      fail('INVALID_PARAM', path, `Expected derivedParam object at "${path}"`);
    }
    const id = requireNonEmptyString(raw.id, `${path}.id`, 'INVALID_PARAM');
    if (!REVIT_NAME_REGEX.test(id)) {
      fail('INVALID_PARAM', `${path}.id`, `Invalid derivedParam id "${id}"`);
    }
    if (seenIds.has(id) || visParamIds.has(id)) {
      fail('DUPLICATE_ID', `${path}.id`, `Derived param id "${id}" duplicates an existing param`);
    }
    seenIds.add(id);

    const revitName = requireNonEmptyString(raw.revitName, `${path}.revitName`, 'INVALID_PARAM');
    if (!REVIT_NAME_REGEX.test(revitName)) {
      fail('INVALID_PARAM', `${path}.revitName`, `Invalid derivedParam revitName "${revitName}"`);
    }
    const label = validateBilingualText(raw.label, `${path}.label`, 'INVALID_PARAM');

    if (raw.op !== 'not' && raw.op !== 'and') {
      fail('INVALID_PARAM', `${path}.op`, `DerivedParam op must be "not" or "and" at "${path}"`);
    }

    if (raw.op === 'not') {
      const sourceParamId = requireNonEmptyString(
        raw.sourceParamId,
        `${path}.sourceParamId`,
        'INVALID_PARAM'
      );
      list.push({ id, revitName, label, op: 'not', sourceParamId });
    } else {
      if (!Array.isArray(raw.sourceParamIds) || raw.sourceParamIds.length < 2) {
        fail(
          'INVALID_PARAM',
          `${path}.sourceParamIds`,
          `DerivedParam "${id}" with op "and" requires at least 2 sourceParamIds`
        );
      }
      const sourceParamIds = raw.sourceParamIds.map((s, si) =>
        requireNonEmptyString(s, `${path}.sourceParamIds[${si}]`, 'INVALID_PARAM')
      );
      list.push({ id, revitName, label, op: 'and', sourceParamIds });
    }
  }

  // Verify references exist and form a DAG
  const validSources = new Set<string>([...visParamIds, ...seenIds]);
  const depGraph = new Map<string, Set<string>>();
  for (const dp of list) {
    const sources = dp.op === 'and' ? dp.sourceParamIds ?? [] : dp.sourceParamId ? [dp.sourceParamId] : [];
    const deps = new Set<string>();
    for (const src of sources) {
      if (!validSources.has(src)) {
        fail(
          'UNKNOWN_REFERENCE',
          `derivedParams.${dp.id}`,
          `DerivedParam "${dp.id}" references unknown visibility parameter "${src}"`
        );
      }
      if (seenIds.has(src)) {
        deps.add(src);
      }
    }
    depGraph.set(dp.id, deps);
  }

  const cycle = detectExpressionCycle(depGraph);
  if (cycle) {
    fail(
      'CIRCULAR_DEPENDENCY',
      'derivedParams',
      `Circular derivedParams dependency detected: ${cycle.join(' -> ')}`
    );
  }

  return list;
}

function validateClampRules(
  rawRules: unknown,
  paramsById: ReadonlyMap<string, ParamDescriptor>,
  paramIds: ReadonlySet<string>
): CustomClampRule[] {
  if (rawRules === undefined) return [];
  if (!Array.isArray(rawRules)) {
    fail('INVALID_CLAMP_RULE', 'clampRules', 'clampRules must be an array');
  }

  const seenParams = new Set<string>();
  const normalized: CustomClampRule[] = [];
  const depGraph = new Map<string, Set<string>>();

  for (let i = 0; i < rawRules.length; i++) {
    const raw = rawRules[i];
    const path = `clampRules[${i}]`;
    if (!isRecord(raw)) {
      fail('INVALID_CLAMP_RULE', path, `Expected clampRule object at "${path}"`);
    }
    const paramId = requireNonEmptyString(raw.paramId, `${path}.paramId`, 'INVALID_CLAMP_RULE');
    const param = paramsById.get(paramId);
    if (!param) {
      fail(
        'UNKNOWN_REFERENCE',
        `${path}.paramId`,
        `ClampRule references unknown param "${paramId}"`
      );
    }
    if (param.kind !== 'number') {
      fail(
        'INVALID_CLAMP_RULE',
        `${path}.paramId`,
        `ClampRule can only target numeric parameters, but "${paramId}" is "${param.kind}"`
      );
    }
    if (seenParams.has(paramId)) {
      fail('DUPLICATE_ID', `${path}.paramId`, `Duplicate clampRule for parameter "${paramId}"`);
    }
    seenParams.add(paramId);

    const deps = new Set<string>();
    let minExpr: NumericExpr | undefined;
    let maxExpr: NumericExpr | undefined;

    if (raw.minExpr !== undefined) {
      minExpr = validateNumericExpr(raw.minExpr, `${path}.minExpr`, paramIds);
      if (typeof minExpr === 'string') {
        const c = compileExpression(minExpr, paramIds);
        for (const id of c.identifiers) deps.add(id);
      }
    }
    if (raw.maxExpr !== undefined) {
      maxExpr = validateNumericExpr(raw.maxExpr, `${path}.maxExpr`, paramIds);
      if (typeof maxExpr === 'string') {
        const c = compileExpression(maxExpr, paramIds);
        for (const id of c.identifiers) deps.add(id);
      }
    }
    if (minExpr === undefined && maxExpr === undefined) {
      fail(
        'INVALID_CLAMP_RULE',
        path,
        `ClampRule for "${paramId}" must declare at least minExpr or maxExpr`
      );
    }

    if (raw.integer !== undefined && typeof raw.integer !== 'boolean') {
      fail('INVALID_CLAMP_RULE', `${path}.integer`, `clampRule.integer must be boolean`);
    }

    const code =
      raw.code !== undefined
        ? requireNonEmptyString(raw.code, `${path}.code`, 'INVALID_CLAMP_RULE')
        : undefined;
    const reasonKey =
      raw.reasonKey !== undefined
        ? requireNonEmptyString(raw.reasonKey, `${path}.reasonKey`, 'INVALID_CLAMP_RULE')
        : undefined;

    let vars: Record<string, string | number> | undefined;
    if (raw.vars !== undefined) {
      if (!isRecord(raw.vars)) {
        fail('INVALID_CLAMP_RULE', `${path}.vars`, `clampRule.vars must be an object`);
      }
      vars = {};
      for (const [k, v] of Object.entries(raw.vars)) {
        if (typeof v !== 'string' && (typeof v !== 'number' || !Number.isFinite(v))) {
          fail(
            'INVALID_CLAMP_RULE',
            `${path}.vars.${k}`,
            `clampRule.vars.${k} must be a string or finite number`
          );
        }
        vars[k] = v;
      }
    }

    depGraph.set(paramId, deps);
    normalized.push({
      paramId,
      ...(minExpr !== undefined ? { minExpr } : {}),
      ...(maxExpr !== undefined ? { maxExpr } : {}),
      ...(raw.integer !== undefined ? { integer: raw.integer } : {}),
      ...(code !== undefined ? { code } : {}),
      ...(reasonKey !== undefined ? { reasonKey } : {}),
      ...(vars !== undefined ? { vars } : {}),
    });
  }

  // Detect cycles across numeric clamp dependencies (including self-references!)
  for (const [paramId, deps] of depGraph.entries()) {
    if (deps.has(paramId)) {
      const cycle = [paramId, paramId];
      fail(
        'CIRCULAR_DEPENDENCY',
        `clampRules.${paramId}`,
        `Circular clampRule self-reference detected: ${cycle.join(' -> ')}`,
        new ExpressionError(
          'CIRCULAR_REFERENCE',
          cycle.join(' -> '),
          `Circular clampRule self-reference on "${paramId}"`,
          { cycle }
        )
      );
    }
  }
  const cycle = detectExpressionCycle(depGraph);
  if (cycle) {
    fail(
      'CIRCULAR_DEPENDENCY',
      'clampRules',
      `Circular clampRules dependency detected: ${cycle.join(' -> ')}`,
      new ExpressionError(
        'CIRCULAR_REFERENCE',
        cycle.join(' -> '),
        `Circular clampRules dependency: ${cycle.join(' -> ')}`,
        { cycle }
      )
    );
  }

  return normalized;
}

function validatePartSpec(
  raw: Record<string, unknown>,
  path: string,
  outerScope: ReadonlySet<string>,
  materialIds: ReadonlySet<string>,
  visIds: ReadonlySet<string>,
  repeatDepth: number
): CustomPartSpec {
  let activeScope = outerScope;
  let repeat: CustomRepeatSpec | undefined;

  if (raw.repeat !== undefined) {
    if (repeatDepth >= MAX_REPEAT_NESTING_DEPTH) {
      fail(
        'INVALID_REPEAT',
        `${path}.repeat`,
        `Repeat nesting exceeds maximum depth (${MAX_REPEAT_NESTING_DEPTH})`
      );
    }
    const validated = validateRepeatSpec(raw.repeat, `${path}.repeat`, outerScope);
    repeat = validated.repeat;
    activeScope = validated.innerScope;
  }

  const id = validateTemplateStr(raw.id, `${path}.id`, activeScope, 'INVALID_PART');
  const materialId = requireNonEmptyString(raw.materialId, `${path}.materialId`, 'INVALID_PART');
  if (!materialIds.has(materialId)) {
    fail(
      'UNKNOWN_REFERENCE',
      `${path}.materialId`,
      `Part "${id}" references unknown material "${materialId}"`
    );
  }

  let visibilityParamId: string | undefined;
  if (raw.visibilityParamId !== undefined) {
    visibilityParamId = requireNonEmptyString(
      raw.visibilityParamId,
      `${path}.visibilityParamId`,
      'INVALID_PART'
    );
    if (!visIds.has(visibilityParamId)) {
      fail(
        'UNKNOWN_REFERENCE',
        `${path}.visibilityParamId`,
        `Part "${id}" references unknown visibilityParamId "${visibilityParamId}"`
      );
    }
  }

  let partRole: PartRole | undefined;
  if (raw.partRole !== undefined) {
    if (typeof raw.partRole !== 'string' || !VALID_PART_ROLES.has(raw.partRole as PartRole)) {
      fail('INVALID_PART', `${path}.partRole`, `Invalid partRole "${String(raw.partRole)}"`);
    }
    partRole = raw.partRole as PartRole;
  }

  const subcategory =
    raw.subcategory !== undefined
      ? requireNonEmptyString(raw.subcategory, `${path}.subcategory`, 'INVALID_PART')
      : undefined;

  const lod = validateLod(raw.lod, `${path}.lod`, 'INVALID_PART');
  const edgeBanding = validateEdgeBanding(raw.edgeBanding, `${path}.edgeBanding`);
  const rotation =
    raw.rotation !== undefined
      ? validateExprVec3(raw.rotation, `${path}.rotation`, activeScope)
      : undefined;
  const pivot =
    raw.pivot !== undefined
      ? validateExprVec3(raw.pivot, `${path}.pivot`, activeScope)
      : undefined;

  let isVoid: boolean | undefined;
  if (raw.isVoid !== undefined) {
    if (typeof raw.isVoid !== 'boolean') {
      fail('INVALID_PART', `${path}.isVoid`, `Expected boolean at "${path}.isVoid"`);
    }
    isVoid = raw.isVoid;
  }

  let cutTargetIds: string[] | undefined;
  if (raw.cutTargetIds !== undefined) {
    if (!Array.isArray(raw.cutTargetIds)) {
      fail('INVALID_PART', `${path}.cutTargetIds`, `Expected string array at "${path}.cutTargetIds"`);
    }
    if (!isVoid && raw.cutTargetIds.length > 0) {
      fail(
        'INVALID_PART',
        `${path}.cutTargetIds`,
        `Non-void part "${id}" cannot declare cutTargetIds`
      );
    }
    cutTargetIds = raw.cutTargetIds.map((t, ti) =>
      validateTemplateStr(t, `${path}.cutTargetIds[${ti}]`, activeScope, 'INVALID_PART')
    );
  }

  const when =
    raw.when !== undefined
      ? validateConditionExpr(raw.when, `${path}.when`, activeScope)
      : undefined;

  const base = {
    id,
    materialId,
    ...(lod !== undefined ? { lod } : {}),
    ...(visibilityParamId !== undefined ? { visibilityParamId } : {}),
    ...(partRole !== undefined ? { partRole } : {}),
    ...(subcategory !== undefined ? { subcategory } : {}),
    ...(edgeBanding !== undefined ? { edgeBanding } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
    ...(pivot !== undefined ? { pivot } : {}),
    ...(isVoid !== undefined ? { isVoid } : {}),
    ...(cutTargetIds !== undefined ? { cutTargetIds } : {}),
    ...(when !== undefined ? { when } : {}),
    ...(repeat !== undefined ? { repeat } : {}),
  };

  switch (raw.kind) {
    case 'box':
      return {
        ...base,
        kind: 'box',
        x1: validateNumericExpr(raw.x1, `${path}.x1`, activeScope),
        y1: validateNumericExpr(raw.y1, `${path}.y1`, activeScope),
        x2: validateNumericExpr(raw.x2, `${path}.x2`, activeScope),
        y2: validateNumericExpr(raw.y2, `${path}.y2`, activeScope),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
      };

    case 'cylinder': {
      let axis: 'Z' | 'X' | 'Y' | undefined;
      if (raw.axis !== undefined) {
        if (raw.axis !== 'Z' && raw.axis !== 'X' && raw.axis !== 'Y') {
          fail('INVALID_PART', `${path}.axis`, `Cylinder axis must be "X", "Y", or "Z"`);
        }
        axis = raw.axis;
      }
      return {
        ...base,
        kind: 'cylinder',
        cx: validateNumericExpr(raw.cx, `${path}.cx`, activeScope),
        cy: validateNumericExpr(raw.cy, `${path}.cy`, activeScope),
        radius: validateNumericExpr(raw.radius, `${path}.radius`, activeScope),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
        ...(axis !== undefined ? { axis } : {}),
        ...(raw.xIni !== undefined
          ? { xIni: validateNumericExpr(raw.xIni, `${path}.xIni`, activeScope) }
          : {}),
        ...(raw.xFin !== undefined
          ? { xFin: validateNumericExpr(raw.xFin, `${path}.xFin`, activeScope) }
          : {}),
        ...(raw.yIni !== undefined
          ? { yIni: validateNumericExpr(raw.yIni, `${path}.yIni`, activeScope) }
          : {}),
        ...(raw.yFin !== undefined
          ? { yFin: validateNumericExpr(raw.yFin, `${path}.yFin`, activeScope) }
          : {}),
        ...(raw.cz !== undefined
          ? { cz: validateNumericExpr(raw.cz, `${path}.cz`, activeScope) }
          : {}),
      };
    }

    case 'polygon': {
      if (!Array.isArray(raw.outer) || raw.outer.length < 3) {
        fail('INVALID_PART', `${path}.outer`, `Polygon part "${id}" requires at least 3 outer vertices`);
      }
      const outer = raw.outer.map((pt, pi) =>
        validateExprVec2(pt, `${path}.outer[${pi}]`, activeScope)
      );
      let holes: CustomLoop2D[] | undefined;
      if (raw.holes !== undefined) {
        if (!Array.isArray(raw.holes)) {
          fail('INVALID_PART', `${path}.holes`, `Polygon holes must be an array`);
        }
        holes = raw.holes.map((h, hi) => validateLoop2D(h, `${path}.holes[${hi}]`, activeScope));
      }
      return {
        ...base,
        kind: 'polygon',
        outer,
        ...(holes !== undefined ? { holes } : {}),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
      };
    }

    case 'stadium': {
      if (raw.orientation !== 'H' && raw.orientation !== 'V') {
        fail('INVALID_PART', `${path}.orientation`, `Stadium orientation must be "H" or "V"`);
      }
      let innerHole: { rMinor: NumericExpr; halfStraight: NumericExpr } | undefined;
      if (raw.innerHole !== undefined) {
        if (!isRecord(raw.innerHole)) {
          fail('INVALID_PART', `${path}.innerHole`, `Expected stadium innerHole object`);
        }
        innerHole = {
          rMinor: validateNumericExpr(raw.innerHole.rMinor, `${path}.innerHole.rMinor`, activeScope),
          halfStraight: validateNumericExpr(
            raw.innerHole.halfStraight,
            `${path}.innerHole.halfStraight`,
            activeScope
          ),
        };
      }
      return {
        ...base,
        kind: 'stadium',
        cx: validateNumericExpr(raw.cx, `${path}.cx`, activeScope),
        cy: validateNumericExpr(raw.cy, `${path}.cy`, activeScope),
        rMinor: validateNumericExpr(raw.rMinor, `${path}.rMinor`, activeScope),
        halfStraight: validateNumericExpr(raw.halfStraight, `${path}.halfStraight`, activeScope),
        orientation: raw.orientation,
        ...(innerHole !== undefined ? { innerHole } : {}),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
      };
    }

    case 'arc_band':
      return {
        ...base,
        kind: 'arc_band',
        cx: validateNumericExpr(raw.cx, `${path}.cx`, activeScope),
        cy: validateNumericExpr(raw.cy, `${path}.cy`, activeScope),
        rInt: validateNumericExpr(raw.rInt, `${path}.rInt`, activeScope),
        rExt: validateNumericExpr(raw.rExt, `${path}.rExt`, activeScope),
        angIni: validateNumericExpr(raw.angIni, `${path}.angIni`, activeScope),
        angFin: validateNumericExpr(raw.angFin, `${path}.angFin`, activeScope),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
      };

    case 'revolve': {
      if (!Array.isArray(raw.profile) || raw.profile.length < 3) {
        fail('INVALID_PART', `${path}.profile`, `Revolve part "${id}" requires at least 3 profile points`);
      }
      const profile = raw.profile.map((pt, pi) =>
        validateExprVec2(pt, `${path}.profile[${pi}]`, activeScope)
      );
      return {
        ...base,
        kind: 'revolve',
        profile,
        axisOrigin: validateExprVec3(raw.axisOrigin, `${path}.axisOrigin`, activeScope),
        ...(raw.axisDirection !== undefined
          ? { axisDirection: validateExprVec3(raw.axisDirection, `${path}.axisDirection`, activeScope) }
          : {}),
        angle: validateNumericExpr(raw.angle, `${path}.angle`, activeScope),
        ...(raw.startAngle !== undefined
          ? { startAngle: validateNumericExpr(raw.startAngle, `${path}.startAngle`, activeScope) }
          : {}),
      };
    }

    case 'sweep': {
      const profile = validateLoop2D(raw.profile, `${path}.profile`, activeScope);
      if (!Array.isArray(raw.path) || raw.path.length === 0) {
        fail('INVALID_PART', `${path}.path`, `Sweep part "${id}" requires at least 1 path segment`);
      }
      const segments = raw.path.map((seg, si) =>
        validateSweepPathSegment(seg, `${path}.path[${si}]`, activeScope)
      );
      let profilePlaneLocation: SweepProfilePlaneLocation | undefined;
      if (raw.profilePlaneLocation !== undefined) {
        if (
          typeof raw.profilePlaneLocation !== 'string' ||
          !VALID_SWEEP_PLANE_LOCATIONS.has(raw.profilePlaneLocation as SweepProfilePlaneLocation)
        ) {
          fail(
            'INVALID_PART',
            `${path}.profilePlaneLocation`,
            `Invalid profilePlaneLocation "${String(raw.profilePlaneLocation)}"`
          );
        }
        profilePlaneLocation = raw.profilePlaneLocation as SweepProfilePlaneLocation;
      }
      return {
        ...base,
        kind: 'sweep',
        profile,
        path: segments,
        ...(profilePlaneLocation !== undefined ? { profilePlaneLocation } : {}),
      };
    }

    case 'blend':
      return {
        ...base,
        kind: 'blend',
        bottomProfile: validateLoop2D(raw.bottomProfile, `${path}.bottomProfile`, activeScope),
        topProfile: validateLoop2D(raw.topProfile, `${path}.topProfile`, activeScope),
        zIni: validateNumericExpr(raw.zIni, `${path}.zIni`, activeScope),
        zFin: validateNumericExpr(raw.zFin, `${path}.zFin`, activeScope),
        ...(raw.topOffset !== undefined
          ? { topOffset: validateExprVec2(raw.topOffset, `${path}.topOffset`, activeScope) }
          : {}),
      };

    default:
      fail('INVALID_PART', `${path}.kind`, `Unsupported part kind "${String(raw.kind)}" at "${path}"`);
  }
}

function validatePartItems(
  rawItems: unknown,
  path: string,
  scope: ReadonlySet<string>,
  materialIds: ReadonlySet<string>,
  visIds: ReadonlySet<string>,
  repeatDepth: number
): CustomPartItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    fail('INVALID_PART', path, `Expected non-empty parts array at "${path}"`);
  }
  const items: CustomPartItem[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const itemPath = `${path}[${i}]`;
    if (!isRecord(raw)) {
      fail('INVALID_PART', itemPath, `Expected part or repeat block object at "${itemPath}"`);
    }
    if (raw.kind === 'repeat') {
      if (repeatDepth >= MAX_REPEAT_NESTING_DEPTH) {
        fail(
          'INVALID_REPEAT',
          itemPath,
          `Repeat nesting exceeds maximum depth (${MAX_REPEAT_NESTING_DEPTH})`
        );
      }
      const when =
        raw.when !== undefined
          ? validateConditionExpr(raw.when, `${itemPath}.when`, scope)
          : undefined;
      const { repeat, innerScope } = validateRepeatSpec(raw.repeat, `${itemPath}.repeat`, scope);

      let localVars: Record<string, NumericExpr> | undefined;
      let childScope = innerScope;
      if (raw.variables !== undefined) {
        const validatedVars = validateVariablesMap(raw.variables, `${itemPath}.variables`, innerScope);
        localVars = validatedVars.normalized;
        childScope = validatedVars.extendedScope;
      }

      const id =
        raw.id !== undefined
          ? requireNonEmptyString(raw.id, `${itemPath}.id`, 'INVALID_REPEAT')
          : undefined;
      const parts = validatePartItems(
        raw.parts,
        `${itemPath}.parts`,
        childScope,
        materialIds,
        visIds,
        repeatDepth + 1
      );

      items.push({
        kind: 'repeat',
        ...(id !== undefined ? { id } : {}),
        ...(when !== undefined ? { when } : {}),
        repeat,
        ...(localVars !== undefined ? { variables: localVars } : {}),
        parts,
      });
    } else {
      items.push(validatePartSpec(raw, itemPath, scope, materialIds, visIds, repeatDepth));
    }
  }
  return items;
}

function validateSymbolicLineSpec(
  raw: Record<string, unknown>,
  path: string,
  outerScope: ReadonlySet<string>,
  visIds: ReadonlySet<string>,
  repeatDepth: number
): CustomSymbolicLineSpec {
  let activeScope = outerScope;
  let repeat: CustomRepeatSpec | undefined;

  if (raw.repeat !== undefined) {
    if (repeatDepth >= MAX_REPEAT_NESTING_DEPTH) {
      fail(
        'INVALID_REPEAT',
        `${path}.repeat`,
        `Repeat nesting exceeds maximum depth (${MAX_REPEAT_NESTING_DEPTH})`
      );
    }
    const validated = validateRepeatSpec(raw.repeat, `${path}.repeat`, outerScope);
    repeat = validated.repeat;
    activeScope = validated.innerScope;
  }

  const id = validateTemplateStr(raw.id, `${path}.id`, activeScope, 'INVALID_SYMBOLIC_LINE');
  let visibilityParamId: string | undefined;
  if (raw.visibilityParamId !== undefined) {
    visibilityParamId = requireNonEmptyString(
      raw.visibilityParamId,
      `${path}.visibilityParamId`,
      'INVALID_SYMBOLIC_LINE'
    );
    if (!visIds.has(visibilityParamId)) {
      fail(
        'UNKNOWN_REFERENCE',
        `${path}.visibilityParamId`,
        `Symbolic line "${id}" references unknown visibilityParamId "${visibilityParamId}"`
      );
    }
  }

  const z =
    raw.z !== undefined ? validateNumericExpr(raw.z, `${path}.z`, activeScope) : undefined;
  const subcategory =
    raw.subcategory !== undefined
      ? requireNonEmptyString(raw.subcategory, `${path}.subcategory`, 'INVALID_SYMBOLIC_LINE')
      : undefined;
  const lod = validateSymbolicLod(raw.lod, `${path}.lod`);
  const when =
    raw.when !== undefined
      ? validateConditionExpr(raw.when, `${path}.when`, activeScope)
      : undefined;

  const base = {
    id,
    ...(z !== undefined ? { z } : {}),
    ...(subcategory !== undefined ? { subcategory } : {}),
    ...(visibilityParamId !== undefined ? { visibilityParamId } : {}),
    ...(lod !== undefined ? { lod } : {}),
    ...(when !== undefined ? { when } : {}),
    ...(repeat !== undefined ? { repeat } : {}),
  };

  if (raw.kind === 'line') {
    return {
      ...base,
      kind: 'line',
      x1: validateNumericExpr(raw.x1, `${path}.x1`, activeScope),
      y1: validateNumericExpr(raw.y1, `${path}.y1`, activeScope),
      x2: validateNumericExpr(raw.x2, `${path}.x2`, activeScope),
      y2: validateNumericExpr(raw.y2, `${path}.y2`, activeScope),
    };
  }
  if (raw.kind === 'arc') {
    return {
      ...base,
      kind: 'arc',
      cx: validateNumericExpr(raw.cx, `${path}.cx`, activeScope),
      cy: validateNumericExpr(raw.cy, `${path}.cy`, activeScope),
      radius: validateNumericExpr(raw.radius, `${path}.radius`, activeScope),
      angIni: validateNumericExpr(raw.angIni, `${path}.angIni`, activeScope),
      angFin: validateNumericExpr(raw.angFin, `${path}.angFin`, activeScope),
    };
  }
  fail(
    'INVALID_SYMBOLIC_LINE',
    `${path}.kind`,
    `Symbolic line kind must be "line" or "arc" at "${path}"`
  );
}

function validateSymbolicLineItems(
  rawItems: unknown,
  path: string,
  scope: ReadonlySet<string>,
  visIds: ReadonlySet<string>,
  repeatDepth: number
): CustomSymbolicLineItem[] {
  if (!Array.isArray(rawItems)) {
    fail('INVALID_SYMBOLIC_LINE', path, `Expected symbolicLines array at "${path}"`);
  }
  const items: CustomSymbolicLineItem[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const raw = rawItems[i];
    const itemPath = `${path}[${i}]`;
    if (!isRecord(raw)) {
      fail('INVALID_SYMBOLIC_LINE', itemPath, `Expected symbolic line or repeat block at "${itemPath}"`);
    }
    if (raw.kind === 'repeat') {
      if (repeatDepth >= MAX_REPEAT_NESTING_DEPTH) {
        fail(
          'INVALID_REPEAT',
          itemPath,
          `Repeat nesting exceeds maximum depth (${MAX_REPEAT_NESTING_DEPTH})`
        );
      }
      const when =
        raw.when !== undefined
          ? validateConditionExpr(raw.when, `${itemPath}.when`, scope)
          : undefined;
      const { repeat, innerScope } = validateRepeatSpec(raw.repeat, `${itemPath}.repeat`, scope);

      let localVars: Record<string, NumericExpr> | undefined;
      let childScope = innerScope;
      if (raw.variables !== undefined) {
        const validatedVars = validateVariablesMap(raw.variables, `${itemPath}.variables`, innerScope);
        localVars = validatedVars.normalized;
        childScope = validatedVars.extendedScope;
      }

      const id =
        raw.id !== undefined
          ? requireNonEmptyString(raw.id, `${itemPath}.id`, 'INVALID_REPEAT')
          : undefined;
      const lines = validateSymbolicLineItems(
        raw.lines,
        `${itemPath}.lines`,
        childScope,
        visIds,
        repeatDepth + 1
      );
      items.push({
        kind: 'repeat',
        ...(id !== undefined ? { id } : {}),
        ...(when !== undefined ? { when } : {}),
        repeat,
        ...(localVars !== undefined ? { variables: localVars } : {}),
        lines,
      });
    } else {
      items.push(validateSymbolicLineSpec(raw, itemPath, scope, visIds, repeatDepth));
    }
  }
  return items;
}

function validateConnectors(
  rawList: unknown,
  scope: ReadonlySet<string>,
  visIds: ReadonlySet<string>
): CustomMepConnectorSpec[] {
  if (!Array.isArray(rawList)) {
    fail('INVALID_CONNECTOR', 'connectors', 'connectors must be an array');
  }
  return rawList.map((raw, i) => {
    const path = `connectors[${i}]`;
    if (!isRecord(raw)) {
      fail('INVALID_CONNECTOR', path, `Expected connector object at "${path}"`);
    }
    const id = validateTemplateStr(raw.id, `${path}.id`, scope, 'INVALID_CONNECTOR');
    if (typeof raw.kind !== 'string' || !VALID_MEP_KINDS.has(raw.kind as MepConnectorKind)) {
      fail('INVALID_CONNECTOR', `${path}.kind`, `Invalid MEP connector kind "${String(raw.kind)}"`);
    }
    let visibilityParamId: string | undefined;
    if (raw.visibilityParamId !== undefined) {
      visibilityParamId = requireNonEmptyString(
        raw.visibilityParamId,
        `${path}.visibilityParamId`,
        'INVALID_CONNECTOR'
      );
      if (!visIds.has(visibilityParamId)) {
        fail(
          'UNKNOWN_REFERENCE',
          `${path}.visibilityParamId`,
          `Connector "${id}" references unknown visibilityParamId "${visibilityParamId}"`
        );
      }
    }
    return {
      id,
      kind: raw.kind as MepConnectorKind,
      ...(raw.label !== undefined
        ? { label: validateTemplateStr(raw.label, `${path}.label`, scope, 'INVALID_CONNECTOR') }
        : {}),
      position: validateExprVec3(raw.position, `${path}.position`, scope),
      normal: validateExprVec3(raw.normal, `${path}.normal`, scope),
      ...(raw.diameterMeters !== undefined
        ? { diameterMeters: validateNumericExpr(raw.diameterMeters, `${path}.diameterMeters`, scope) }
        : {}),
      ...(raw.voltage !== undefined
        ? { voltage: validateNumericExpr(raw.voltage, `${path}.voltage`, scope) }
        : {}),
      ...(raw.apparentLoadVA !== undefined
        ? { apparentLoadVA: validateNumericExpr(raw.apparentLoadVA, `${path}.apparentLoadVA`, scope) }
        : {}),
      ...(visibilityParamId !== undefined ? { visibilityParamId } : {}),
      ...(raw.when !== undefined ? { when: validateConditionExpr(raw.when, `${path}.when`, scope) } : {}),
    };
  });
}

function validateIdentity(
  raw: unknown,
  scope: ReadonlySet<string>
): CustomTemplateIdentitySpec | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw)) {
    fail('INVALID_SCHEMA', 'identity', 'identity must be an object');
  }
  const out: CustomTemplateIdentitySpec = {};
  if (raw.typeName !== undefined) {
    out.typeName = validateTemplateStr(raw.typeName, 'identity.typeName', scope);
  }
  if (raw.description !== undefined) {
    out.description = validateTemplateStr(raw.description, 'identity.description', scope);
  }
  if (raw.typeComments !== undefined) {
    out.typeComments = validateTemplateStr(raw.typeComments, 'identity.typeComments', scope);
  }
  for (const field of ['manufacturer', 'modelCode', 'keynote', 'classificationCode', 'url'] as const) {
    if (raw[field] !== undefined) {
      out[field] = requireNonEmptyString(raw[field], `identity.${field}`);
    }
  }
  if (raw.unitCost !== undefined) {
    const cost = validateFiniteNumber(raw.unitCost, 'identity.unitCost');
    if (cost < 0) {
      fail('INVALID_SCHEMA', 'identity.unitCost', 'identity.unitCost must be >= 0');
    }
    out.unitCost = Math.round(cost * 100) / 100;
  }
  return out;
}

/**
 * Strictly validates and normalizes an unknown JSON structure into a canonical `CustomTemplateSpecV1`.
 * Rejects unsupported versions, invalid syntax, unknown identifiers, unknown references, and cycles
 * with typed `CustomTemplateValidationError` exceptions.
 */
export function validateCustomTemplateSpec(input: unknown): CustomTemplateSpecV1 {
  if (!isRecord(input)) {
    fail('INVALID_SCHEMA', '$', 'Custom template specification must be a JSON object');
  }

  if (input.schemaVersion !== CUSTOM_TEMPLATE_SCHEMA_VERSION) {
    fail(
      'UNSUPPORTED_SCHEMA_VERSION',
      'schemaVersion',
      `Unsupported schemaVersion "${String(input.schemaVersion)}" (expected ${CUSTOM_TEMPLATE_SCHEMA_VERSION})`
    );
  }

  const id = requireNonEmptyString(input.id, 'id', 'INVALID_ID');
  if (!TEMPLATE_ID_REGEX.test(id)) {
    fail(
      'INVALID_ID',
      'id',
      `Invalid template id "${id}" (must start with a letter and contain only A-Z, a-z, 0-9, _, -)`
    );
  }

  let version = 1;
  if (input.version !== undefined) {
    const v = validateFiniteNumber(input.version, 'version', 'INVALID_SCHEMA');
    if (!Number.isInteger(v) || v < 1) {
      fail('INVALID_SCHEMA', 'version', `Template version must be a positive integer`);
    }
    version = v;
  }

  const label = validateBilingualText(input.label, 'label');
  const description = validateBilingualText(input.description, 'description');

  let environment: TemplateEnvironment | undefined;
  if (input.environment !== undefined) {
    if (
      typeof input.environment !== 'string' ||
      !VALID_ENVIRONMENTS.has(input.environment as TemplateEnvironment)
    ) {
      fail(
        'INVALID_SCHEMA',
        'environment',
        `Invalid environment "${String(input.environment)}"`
      );
    }
    environment = input.environment as TemplateEnvironment;
  }

  let tags: string[] | undefined;
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags)) {
      fail('INVALID_SCHEMA', 'tags', 'tags must be an array of strings');
    }
    tags = Array.from(
      new Set(
        input.tags.map((t, i) => requireNonEmptyString(t, `tags[${i}]`))
      )
    );
  }

  if (
    typeof input.defaultCategory !== 'string' ||
    !VALID_CATEGORIES.has(input.defaultCategory as RevitCategoryId)
  ) {
    fail(
      'INVALID_SCHEMA',
      'defaultCategory',
      `Invalid defaultCategory "${String(input.defaultCategory)}"`
    );
  }
  const defaultCategory = input.defaultCategory as RevitCategoryId;

  let viewportHint = { ...DEFAULT_VIEWPORT_HINT, usageDirection: [...DEFAULT_VIEWPORT_HINT.usageDirection] as Vec3 };
  if (input.viewportHint !== undefined) {
    if (!isRecord(input.viewportHint)) {
      fail('INVALID_SCHEMA', 'viewportHint', 'viewportHint must be an object');
    }
    if (
      !Array.isArray(input.viewportHint.usageDirection) ||
      input.viewportHint.usageDirection.length !== 3
    ) {
      fail(
        'INVALID_SCHEMA',
        'viewportHint.usageDirection',
        'viewportHint.usageDirection must be a 3-element numeric vector'
      );
    }
    const usageDirection: Vec3 = [
      validateFiniteNumber(input.viewportHint.usageDirection[0], 'viewportHint.usageDirection[0]'),
      validateFiniteNumber(input.viewportHint.usageDirection[1], 'viewportHint.usageDirection[1]'),
      validateFiniteNumber(input.viewportHint.usageDirection[2], 'viewportHint.usageDirection[2]'),
    ];
    if (
      typeof input.viewportHint.frontSideLabel !== 'string' ||
      !VALID_FRONT_SIDES.has(input.viewportHint.frontSideLabel as '+Y' | '-Y' | '+X' | '-X')
    ) {
      fail(
        'INVALID_SCHEMA',
        'viewportHint.frontSideLabel',
        `Invalid frontSideLabel "${String(input.viewportHint.frontSideLabel)}"`
      );
    }
    viewportHint = {
      usageDirection,
      frontSideLabel: input.viewportHint.frontSideLabel as '+Y' | '-Y' | '+X' | '-X',
    };
  }

  // Params
  if (!Array.isArray(input.params)) {
    fail('INVALID_PARAM', 'params', 'params must be an array');
  }
  const seenParamIds = new Set<string>();
  const params = input.params.map((p, i) => validateParam(p, i, seenParamIds));
  const paramsById = new Map(params.map((p) => [p.id, p]));
  const visParamIds = new Set(
    params.filter((p) => p.revitBinding === 'visibility_yesno').map((p) => p.id)
  );

  // Derived params
  const derivedParams = validateDerivedParams(input.derivedParams, visParamIds);
  const allVisIds = new Set<string>([...visParamIds, ...derivedParams.map((d) => d.id)]);

  // Materials
  if (!Array.isArray(input.materials) || input.materials.length === 0) {
    fail('INVALID_MATERIAL', 'materials', 'Template must declare at least 1 material');
  }
  const seenMatIds = new Set<string>();
  const materials = input.materials.map((m, i) => validateMaterial(m, i, seenMatIds));

  // Verify no duplicate Revit parameter names across materials, infoParams, visibilityParams, derivedParams
  const usedRevitNames = new Set<string>();
  for (const m of materials) {
    const name = m.paramName ?? buildMaterialParamName(m.id);
    if (usedRevitNames.has(name)) {
      fail('DUPLICATE_ID', `materials.${m.id}`, `Duplicate Revit material paramName "${name}"`);
    }
    usedRevitNames.add(name);
  }
  for (const p of params) {
    if (p.revitBinding === 'info_length' || p.revitBinding === 'visibility_yesno') {
      const rn = p.revitName ?? p.id;
      if (usedRevitNames.has(rn)) {
        fail('DUPLICATE_ID', `params.${p.id}`, `Duplicate Revit parameter name "${rn}"`);
      }
      usedRevitNames.add(rn);
    }
  }
  for (const dp of derivedParams) {
    if (usedRevitNames.has(dp.revitName)) {
      fail('DUPLICATE_ID', `derivedParams.${dp.id}`, `Duplicate Revit parameter name "${dp.revitName}"`);
    }
    usedRevitNames.add(dp.revitName);
  }

  // Clamp rules (scope = params)
  const clampRules = validateClampRules(input.clampRules, paramsById, seenParamIds);

  // Template-level variables (scope = params + variables, DAG checked)
  let variables: Record<string, NumericExpr> | undefined;
  let buildScope = new Set<string>(seenParamIds);
  if (input.variables !== undefined) {
    const validatedVars = validateVariablesMap(input.variables, 'variables', seenParamIds);
    variables = validatedVars.normalized;
    buildScope = validatedVars.extendedScope;
  }

  // Parts (with repeat scopes)
  const parts = validatePartItems(input.parts, 'parts', buildScope, seenMatIds, allVisIds, 0);

  // Symbolic lines
  const symbolicLines =
    input.symbolicLines !== undefined
      ? validateSymbolicLineItems(input.symbolicLines, 'symbolicLines', buildScope, allVisIds, 0)
      : undefined;

  // Connectors
  const connectors =
    input.connectors !== undefined
      ? validateConnectors(input.connectors, buildScope, allVisIds)
      : undefined;

  // Identity
  const identity = validateIdentity(input.identity, buildScope);

  // Optional modular bay source (retrocompatible)
  let modularSpec: ModularCabinetSpecV1 | undefined;
  if (input.modularSpec !== undefined) {
    modularSpec = validateModularCabinetSpec(input.modularSpec);
  }

  return {
    schemaVersion: CUSTOM_TEMPLATE_SCHEMA_VERSION,
    id,
    version,
    label,
    description,
    ...(environment !== undefined ? { environment } : {}),
    ...(tags !== undefined ? { tags } : {}),
    defaultCategory,
    viewportHint,
    params,
    ...(derivedParams.length > 0 ? { derivedParams } : {}),
    ...(clampRules.length > 0 ? { clampRules } : {}),
    ...(variables !== undefined && Object.keys(variables).length > 0 ? { variables } : {}),
    materials,
    parts,
    ...(symbolicLines !== undefined && symbolicLines.length > 0 ? { symbolicLines } : {}),
    ...(connectors !== undefined && connectors.length > 0 ? { connectors } : {}),
    ...(identity !== undefined ? { identity } : {}),
    ...(modularSpec !== undefined ? { modularSpec } : {}),
  };
}

export type ParseCustomTemplateResult =
  | { ok: true; spec: CustomTemplateSpecV1 }
  | { ok: false; error: CustomTemplateValidationError };

/**
 * Safely parses and validates a JSON string representing a `CustomTemplateSpecV1`.
 * Never throws unhandled exceptions — always returns a typed discriminated union.
 */
export function parseCustomTemplateJson(jsonText: string): ParseCustomTemplateResult {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    return {
      ok: false,
      error: new CustomTemplateValidationError(
        'INVALID_JSON',
        '$',
        'Custom template JSON input must be a non-empty string'
      ),
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: new CustomTemplateValidationError(
        'INVALID_JSON',
        '$',
        `Malformed JSON: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? err : undefined
      ),
    };
  }

  try {
    const spec = validateCustomTemplateSpec(parsed);
    return { ok: true, spec };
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

/**
 * Validates, normalizes, and serializes a `CustomTemplateSpecV1` to deterministic JSON.
 */
export function serializeCustomTemplateSpec(
  spec: CustomTemplateSpecV1,
  pretty = true
): string {
  const normalized = validateCustomTemplateSpec(spec);
  return JSON.stringify(normalized, null, pretty ? 2 : undefined);
}
