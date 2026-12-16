import {
  BUILTIN_CONSTANTS,
  buildMaterialParamName,
  compileExpression,
  compileTemplateString,
  CustomClampRule,
  CustomLoop2D,
  CustomPartItem,
  CustomPartRepeatBlock,
  CustomPartSpec,
  CustomSymbolicLineRepeatBlock,
  CustomSymbolicLineSpec,
  CustomTemplateSpecV1,
  encodePartPathKey,
  evaluateBooleanExpression,
  evaluateNumericExpression,
  evaluateTemplateString,
  ExpressionError,
  ExprScope,
  ExprValue,
  MaterialSpec,
  NumericExpr,
  ParamDescriptor,
  SUPPORTED_EXPRESSION_FUNCTIONS,
  UnitMode,
} from '../../core';

export type PartPath = number[];

export interface ScopeSuggestionItem {
  name: string;
  insertText: string;
  category: 'param' | 'variable' | 'loop' | 'constant' | 'function';
  detail?: string;
}

export interface FormulaValidationResult {
  valid: boolean;
  code?: string;
  message?: string;
  position?: number;
  previewValue?: string;
  numericValue?: number;
}

export interface AutocompleteContext {
  prefix: string;
  replaceStart: number;
  replaceEnd: number;
}

const FUNCTION_SNIPPETS: Readonly<Record<string, { insert: string; detail: string }>> = {
  min: { insert: 'min(', detail: 'min(a, b, ...)' },
  max: { insert: 'max(', detail: 'max(a, b, ...)' },
  floor: { insert: 'floor(', detail: 'floor(x)' },
  ceil: { insert: 'ceil(', detail: 'ceil(x)' },
  round: { insert: 'round(', detail: 'round(x)' },
  clamp: { insert: 'clamp(', detail: 'clamp(x, min, max)' },
  if: { insert: 'if(', detail: 'if(cond, a, b)' },
  abs: { insert: 'abs(', detail: 'abs(x)' },
  sin: { insert: 'sin(', detail: 'sin(rad)' },
  cos: { insert: 'cos(', detail: 'cos(rad)' },
  tan: { insert: 'tan(', detail: 'tan(rad)' },
  sqrt: { insert: 'sqrt(', detail: 'sqrt(x)' },
  deg2rad: { insert: 'deg2rad(', detail: 'deg2rad(deg)' },
  rad2deg: { insert: 'rad2deg(', detail: 'rad2deg(rad)' },
};

export function makeUniqueIdentifier(base: string, existing: ReadonlySet<string>): string {
  const clean = base
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^[^A-Za-z]+/, 'item_');
  const root = clean.length > 0 ? clean : 'item';
  if (!existing.has(root)) return root;
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${root}_${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${root}_${Date.now().toString(36)}`;
}

export function getPartItemAtPath(
  parts: readonly CustomPartItem[],
  path: PartPath
): CustomPartItem | null {
  let currentList: readonly CustomPartItem[] = parts;
  let current: CustomPartItem | undefined;
  for (let i = 0; i < path.length; i++) {
    const idx = path[i];
    current = currentList[idx];
    if (!current) return null;
    if (i < path.length - 1) {
      if (current.kind !== 'repeat') return null;
      currentList = current.parts;
    }
  }
  return current ?? null;
}

export function updatePartItemAtPath(
  parts: readonly CustomPartItem[],
  path: PartPath,
  updater: (item: CustomPartItem) => CustomPartItem
): CustomPartItem[] {
  if (path.length === 0) return [...parts];
  const [head, ...rest] = path;
  return parts.map((item, idx) => {
    if (idx !== head) return item;
    if (rest.length === 0) {
      return updater(item);
    }
    if (item.kind !== 'repeat') return item;
    return {
      ...item,
      parts: updatePartItemAtPath(item.parts, rest, updater),
    };
  });
}

export function removePartItemAtPath(
  parts: readonly CustomPartItem[],
  path: PartPath
): CustomPartItem[] {
  if (path.length === 0) return [...parts];
  const [head, ...rest] = path;
  if (rest.length === 0) {
    return parts.filter((_, idx) => idx !== head);
  }
  return parts.map((item, idx) => {
    if (idx !== head || item.kind !== 'repeat') return item;
    return {
      ...item,
      parts: removePartItemAtPath(item.parts, rest),
    };
  });
}

export function appendPartItemAtParent(
  parts: readonly CustomPartItem[],
  parentPath: PartPath,
  newItem: CustomPartItem
): { parts: CustomPartItem[]; newPath: PartPath } {
  if (parentPath.length === 0) {
    const next = [...parts, newItem];
    return { parts: next, newPath: [next.length - 1] };
  }
  let addedIndex = 0;
  const next = updatePartItemAtPath(parts, parentPath, (item) => {
    if (item.kind !== 'repeat') return item;
    addedIndex = item.parts.length;
    return {
      ...item,
      parts: [...item.parts, newItem],
    };
  });
  return { parts: next, newPath: [...parentPath, addedIndex] };
}

export interface FlattenedPartNode {
  path: PartPath;
  pathKey: string;
  depth: number;
  item: CustomPartItem;
}

export function flattenPartTree(
  parts: readonly CustomPartItem[],
  parentPath: PartPath = [],
  depth = 0
): FlattenedPartNode[] {
  const rows: FlattenedPartNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    const item = parts[i];
    const path = [...parentPath, i];
    rows.push({
      path,
      pathKey: encodePartPathKey(path),
      depth,
      item,
    });
    if (item.kind === 'repeat') {
      rows.push(...flattenPartTree(item.parts, path, depth + 1));
    }
  }
  return rows;
}

export function collectAllPartIds(parts: readonly CustomPartItem[]): Set<string> {
  const ids = new Set<string>();
  for (const node of flattenPartTree(parts)) {
    if (node.item.kind === 'repeat') {
      if (node.item.id) ids.add(node.item.id);
    } else {
      ids.add(node.item.id);
    }
  }
  return ids;
}

export function collectSolidPartIdSuggestions(parts: readonly CustomPartItem[]): string[] {
  const ids: string[] = [];
  for (const node of flattenPartTree(parts)) {
    if (node.item.kind !== 'repeat' && !node.item.isVoid && node.item.id) {
      ids.push(node.item.id);
    }
  }
  return Array.from(new Set(ids));
}

export function collectLoopVarsForPath(
  parts: readonly CustomPartItem[],
  targetPath: PartPath
): Array<{ name: string; source: 'loop' | 'variable' }> {
  const collected: Array<{ name: string; source: 'loop' | 'variable' }> = [];
  let currentList: readonly CustomPartItem[] = parts;

  for (let i = 0; i < targetPath.length; i++) {
    const idx = targetPath[i];
    const item = currentList[idx];
    if (!item) break;
    const isAncestor = i < targetPath.length - 1;
    if (item.kind === 'repeat') {
      if (isAncestor) {
        if (item.repeat.varName) {
          collected.push({ name: item.repeat.varName, source: 'loop' });
        }
        if (item.repeat.indexVarName) {
          collected.push({ name: item.repeat.indexVarName, source: 'loop' });
        }
        if (item.variables) {
          for (const vName of Object.keys(item.variables)) {
            collected.push({ name: vName, source: 'variable' });
          }
        }
        currentList = item.parts;
      }
    } else if (!isAncestor && item.repeat) {
      if (item.repeat.varName) {
        collected.push({ name: item.repeat.varName, source: 'loop' });
      }
      if (item.repeat.indexVarName) {
        collected.push({ name: item.repeat.indexVarName, source: 'loop' });
      }
    }
  }
  return collected;
}

/**
 * Builds the exact list of autocomplete suggestions and valid scope IDs available at a given context.
 */
export function buildScopeSuggestions(
  spec: CustomTemplateSpecV1,
  options: {
    includeVariables?: boolean;
    excludeVariableName?: string;
    partPath?: PartPath;
    extraLoopVars?: ReadonlyArray<{ name: string; source: 'loop' | 'variable' }>;
    scopeValues?: ExprScope;
  } = {}
): { scopeIds: Set<string>; suggestions: ScopeSuggestionItem[] } {
  const {
    includeVariables = true,
    excludeVariableName,
    partPath,
    extraLoopVars,
    scopeValues,
  } = options;

  const scopeIds = new Set<string>();
  const suggestions: ScopeSuggestionItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: ScopeSuggestionItem, addToScope = true) => {
    if (!item.name || seen.has(item.name)) return;
    seen.add(item.name);
    if (addToScope) scopeIds.add(item.name);
    suggestions.push(item);
  };

  for (const p of spec.params) {
    if (!p.id) continue;
    const val = scopeValues?.[p.id] ?? p.defaultValue;
    pushUnique({
      name: p.id,
      insertText: p.id,
      category: 'param',
      detail: `${p.kind} = ${String(val)}`,
    });
  }

  if (includeVariables && spec.variables) {
    for (const vName of Object.keys(spec.variables)) {
      if (vName === excludeVariableName) continue;
      const val = scopeValues?.[vName];
      pushUnique({
        name: vName,
        insertText: vName,
        category: 'variable',
        detail: val !== undefined ? `= ${formatPreviewNumber(val)}` : String(spec.variables[vName]),
      });
    }
  }

  const loopVars = extraLoopVars ?? (partPath ? collectLoopVarsForPath(spec.parts, partPath) : []);
  for (const lv of loopVars) {
    pushUnique({
      name: lv.name,
      insertText: lv.name,
      category: lv.source,
      detail: lv.source === 'loop' ? 'repeat' : 'local var',
    });
  }

  for (const [cName, cVal] of Object.entries(BUILTIN_CONSTANTS)) {
    pushUnique(
      {
        name: cName,
        insertText: cName,
        category: 'constant',
        detail: cVal.toFixed(4),
      },
      false
    );
  }

  for (const fnName of SUPPORTED_EXPRESSION_FUNCTIONS) {
    const meta = FUNCTION_SNIPPETS[fnName];
    pushUnique(
      {
        name: fnName,
        insertText: meta?.insert ?? `${fnName}(`,
        category: 'function',
        detail: meta?.detail ?? `${fnName}(...)`,
      },
      false
    );
  }

  return { scopeIds, suggestions };
}

function formatPreviewNumber(val: ExprValue): string {
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : Number(val.toFixed(4)).toString();
  }
  return String(val);
}

/**
 * Validates a formula input string live against the pure `src/core/custom/expression.ts` parser,
 * optionally evaluating it with current scope values for immediate numeric/boolean feedback.
 */
export function validateFormulaInput(
  rawValue: string | number | boolean,
  scopeIds: ReadonlySet<string>,
  mode: 'numeric' | 'condition' | 'template',
  scopeValues?: ExprScope
): FormulaValidationResult {
  const str = String(rawValue ?? '').trim();
  if (!str) {
    return {
      valid: false,
      code: 'EMPTY_EXPRESSION',
      message: 'Expression cannot be empty',
    };
  }

  try {
    if (mode === 'template') {
      const compiled = compileTemplateString(str, scopeIds);
      if (scopeValues && compiled.hasInterpolation) {
        try {
          const rendered = evaluateTemplateString(compiled, scopeValues);
          return { valid: true, previewValue: rendered };
        } catch {
          return { valid: true };
        }
      }
      return { valid: true };
    }

    const compiled = compileExpression(str, scopeIds);
    if (scopeValues) {
      // Only attempt live evaluation if every referenced identifier is present in scopeValues
      const canEval = Array.from(compiled.identifiers).every((id) => id in scopeValues);
      if (canEval) {
        if (mode === 'condition') {
          const res = evaluateBooleanExpression(compiled, scopeValues);
          return { valid: true, previewValue: res ? 'true' : 'false' };
        }
        const res = evaluateNumericExpression(compiled, scopeValues);
        return { valid: true, previewValue: formatPreviewNumber(res), numericValue: res };
      }
    }
    return { valid: true };
  } catch (err) {
    if (err instanceof ExpressionError) {
      return {
        valid: false,
        code: err.code,
        message: err.message,
        position: err.position,
      };
    }
    return {
      valid: false,
      code: 'INVALID_EXPRESSION',
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Extracts the identifier prefix immediately preceding the cursor for autocomplete replacement.
 */
export function extractAutocompleteContext(
  value: string,
  cursorPos: number,
  mode: 'numeric' | 'condition' | 'template'
): AutocompleteContext | null {
  const safeCursor = Math.max(0, Math.min(value.length, cursorPos));
  const before = value.slice(0, safeCursor);

  if (mode === 'template') {
    const openIdx = before.lastIndexOf('${');
    const closeIdx = before.lastIndexOf('}');
    if (openIdx === -1 || closeIdx > openIdx) {
      return null;
    }
  }

  const match = before.match(/[A-Za-z_][A-Za-z0-9_]*$/);
  if (!match) {
    return { prefix: '', replaceStart: safeCursor, replaceEnd: safeCursor };
  }
  return {
    prefix: match[0],
    replaceStart: safeCursor - match[0].length,
    replaceEnd: safeCursor,
  };
}

export function filterSuggestions(
  suggestions: readonly ScopeSuggestionItem[],
  prefix: string
): ScopeSuggestionItem[] {
  const lower = prefix.trim().toLowerCase();
  if (!lower) return suggestions.slice(0, 12);
  const starts = suggestions.filter((s) => s.name.toLowerCase().startsWith(lower));
  const contains = suggestions.filter(
    (s) => !s.name.toLowerCase().startsWith(lower) && s.name.toLowerCase().includes(lower)
  );
  return [...starts, ...contains].slice(0, 12);
}

/**
 * Parses a formula text input into a clean `NumericExpr` (number literal when exact finite number, else expression string).
 */
export function parseNumericExprInput(raw: string): NumericExpr {
  const trimmed = raw.trim();
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return raw;
}

// ---------------------------------------------------------------------------
// Unit (mm / m) & Angle (deg / rad) Conversion Helpers
// ---------------------------------------------------------------------------

/**
 * Determines whether a numeric `ParamDescriptor` represents an integer count (e.g. number of shelves)
 * rather than a linear length in meters. Matches `InspectorPanel` (`step >= 1`) plus `clampRules[].integer`.
 */
export function isIntegerCountParam(
  param: ParamDescriptor,
  spec?: Pick<CustomTemplateSpecV1, 'clampRules'>
): boolean {
  if (param.kind !== 'number') return false;
  if ((param.step ?? 0.05) >= 1) return true;
  if (spec?.clampRules?.some((r) => r.paramId === param.id && Boolean(r.integer))) {
    return true;
  }
  return false;
}

export function metersToDisplayUnit(
  meters: number,
  unitMode: UnitMode,
  isCount: boolean
): number {
  if (!Number.isFinite(meters)) return 0;
  if (isCount || unitMode === 'm') {
    return Number(meters.toFixed(6));
  }
  return Number((meters * 1000).toFixed(3));
}

export function displayUnitToMeters(
  displayValue: number,
  unitMode: UnitMode,
  isCount: boolean
): number {
  if (!Number.isFinite(displayValue)) return 0;
  if (isCount || unitMode === 'm') {
    return displayValue;
  }
  return Number((displayValue / 1000).toFixed(6));
}

export function formatMmValue(meters: number): string {
  const mm = meters * 1000;
  if (Math.abs(mm - Math.round(mm)) < 1e-4) {
    return String(Math.round(mm));
  }
  return Number(mm.toFixed(2)).toString();
}

export function formatDimensionPreview(meters: number, unitMode: UnitMode): string {
  const mStr = formatPreviewNumber(meters);
  if (unitMode === 'mm') {
    return `${mStr} m (${formatMmValue(meters)} mm)`;
  }
  return mStr;
}

export function formatCleanDegrees(deg: number): string {
  if (!Number.isFinite(deg)) return '0';
  const rounded = Number(deg.toFixed(3));
  if (Object.is(rounded, -0)) return '0';
  return String(rounded);
}

/**
 * If `source` is a single top-level call `fnName(<inner>)`, returns `<inner>`; otherwise `null`.
 */
export function unwrapTopLevelCall(source: string, fnName: string): string | null {
  const trimmed = source.trim();
  const prefix = `${fnName}(`;
  if (!trimmed.startsWith(prefix) || !trimmed.endsWith(')')) {
    return null;
  }
  let depth = 0;
  let inQuote: "'" | '"' | null = null;
  for (let i = fnName.length; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (inQuote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      inQuote = ch;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0 && i < trimmed.length - 1) {
        return null;
      }
    }
  }
  if (depth !== 0) return null;
  return trimmed.slice(prefix.length, -1).trim();
}

/**
 * Converts a stored radian `NumericExpr` (number or expression string) into a user-friendly
 * degrees (`°`) text representation for editing.
 */
export function radianExprToDegreeInput(stored: NumericExpr | undefined): string {
  if (stored === undefined || stored === null) return '';
  if (typeof stored === 'number') {
    if (!Number.isFinite(stored)) return '';
    return formatCleanDegrees((stored * 180) / Math.PI);
  }
  const trimmed = stored.trim();
  if (!trimmed) return '';

  const unwrappedDeg = unwrapTopLevelCall(trimmed, 'deg2rad');
  if (unwrappedDeg !== null) {
    return unwrappedDeg;
  }

  // Evaluate constant radian expressions (like `TAU`, `-PI * 0.75`, `PI / 2`) into clean degrees
  try {
    const compiled = compileExpression(trimmed);
    if (compiled.identifiers.size === 0) {
      const rad = evaluateNumericExpression(compiled, {});
      return formatCleanDegrees((rad * 180) / Math.PI);
    }
  } catch {
    // Fall through for incomplete or identifier-based expressions
  }

  return `rad2deg(${trimmed})`;
}

/**
 * Converts a user degrees (`°`) input string into a stored radian `NumericExpr`:
 * - Pure finite numbers are converted cleanly to radians (0 stays 0).
 * - Formulas are wrapped cleanly in `deg2rad(...)` (or unwrapped if `rad2deg(...)`).
 */
export function degreeInputToRadianExpr(rawDegInput: string): NumericExpr {
  const trimmed = rawDegInput.trim();
  if (!trimmed) return '';

  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
    const deg = Number(trimmed);
    if (Number.isFinite(deg)) {
      if (deg === 0) return 0;
      return Number(((deg * Math.PI) / 180).toFixed(8));
    }
  }

  // If the user explicitly wrote `deg2rad(...)`, keep as-is
  if (unwrapTopLevelCall(trimmed, 'deg2rad') !== null) {
    return trimmed;
  }

  // If the user wrote `rad2deg(inner)`, unwrap back to raw radian expression `inner`
  const unwrappedRad = unwrapTopLevelCall(trimmed, 'rad2deg');
  if (unwrappedRad !== null) {
    return unwrappedRad;
  }

  return `deg2rad(${trimmed})`;
}

// ---------------------------------------------------------------------------
// Default Factories for All Supported Spec Items
// ---------------------------------------------------------------------------

export function createDefaultParam(
  kind: 'number' | 'boolean' | 'enum',
  existingIds: ReadonlySet<string>
): ParamDescriptor {
  if (kind === 'number') {
    const id = makeUniqueIdentifier('medida', existingIds);
    return {
      id,
      kind: 'number',
      label: { es: `Medida ${id}`, en: `Measure ${id}` },
      group: { es: 'Dimensiones', en: 'Dimensions' },
      revitBinding: 'structural',
      defaultValue: 0.5,
      min: 0.05,
      max: 2.0,
      step: 0.05,
    };
  }
  if (kind === 'boolean') {
    const id = makeUniqueIdentifier('Mostrar_Elemento', existingIds);
    return {
      id,
      kind: 'boolean',
      label: { es: `Mostrar ${id}`, en: `Show ${id}` },
      group: { es: 'Visibilidad Revit', en: 'Revit Visibility' },
      revitBinding: 'visibility_yesno',
      revitName: id,
      defaultValue: true,
    };
  }
  const id = makeUniqueIdentifier('estilo', existingIds);
  return {
    id,
    kind: 'enum',
    label: { es: `Estilo ${id}`, en: `Style ${id}` },
    group: { es: 'Diseño', en: 'Design' },
    revitBinding: 'structural',
    defaultValue: 'opcion_a',
    options: [
      { value: 'opcion_a', label: { es: 'Opción A', en: 'Option A' } },
      { value: 'opcion_b', label: { es: 'Opción B', en: 'Option B' } },
    ],
  };
}

export function createDefaultMaterial(existingIds: ReadonlySet<string>): MaterialSpec {
  const id = makeUniqueIdentifier('material', existingIds);
  return {
    id,
    revitName: `Acabado ${id}`,
    paramName: buildMaterialParamName(id),
    label: { es: `Material ${id}`, en: `Material ${id}` },
    rgb: [148, 163, 184],
    shininess: 48,
    smoothness: 60,
  };
}

export function createDefaultClampRule(paramId: string): CustomClampRule {
  return {
    paramId,
    minExpr: 0.1,
    maxExpr: 3.0,
    code: `CLAMP_${paramId.toUpperCase()}`,
  };
}

export function createDefaultLoop2D(type: CustomLoop2D['type']): CustomLoop2D {
  if (type === 'circle') {
    return { type: 'circle', cx: 0.3, cy: 0.25, radius: 0.12 };
  }
  if (type === 'stadium') {
    return {
      type: 'stadium',
      cx: 0.3,
      cy: 0.25,
      rMinor: 0.12,
      halfStraight: 0.15,
      orientation: 'H',
    };
  }
  return {
    type: 'points',
    points: [
      [0, 0],
      [0.4, 0],
      [0.4, 0.3],
      [0, 0.3],
    ],
  };
}

export function createDefaultPart(
  kind: CustomPartSpec['kind'],
  materialId: string,
  existingIds: ReadonlySet<string>
): CustomPartSpec {
  const id = makeUniqueIdentifier(kind, existingIds);
  const base = {
    id,
    materialId,
    partRole: 'panel' as const,
    subcategory: 'Estructura',
  };

  switch (kind) {
    case 'box':
      return {
        ...base,
        kind: 'box',
        x1: 0,
        y1: 0,
        x2: 0.4,
        y2: 0.3,
        zIni: 0,
        zFin: 0.03,
      };
    case 'cylinder':
      return {
        ...base,
        kind: 'cylinder',
        partRole: 'hardware',
        axis: 'Z',
        cx: 0.25,
        cy: 0.25,
        radius: 0.025,
        zIni: 0,
        zFin: 0.4,
      };
    case 'polygon':
      return {
        ...base,
        kind: 'polygon',
        outer: [
          [0, 0],
          [0.5, 0],
          [0.42, 0.35],
          [0.08, 0.35],
        ],
        zIni: 0,
        zFin: 0.03,
      };
    case 'stadium':
      return {
        ...base,
        kind: 'stadium',
        cx: 0.5,
        cy: 0.25,
        rMinor: 0.2,
        halfStraight: 0.25,
        orientation: 'H',
        zIni: 0.72,
        zFin: 0.76,
      };
    case 'arc_band':
      return {
        ...base,
        kind: 'arc_band',
        partRole: 'trim',
        cx: 0.5,
        cy: 0.25,
        rInt: 0.18,
        rExt: 0.22,
        angIni: '-PI * 0.75',
        angFin: '-PI * 0.25',
        zIni: 0.1,
        zFin: 0.6,
      };
    case 'revolve':
      return {
        ...base,
        kind: 'revolve',
        partRole: 'hardware',
        axisOrigin: [0.3, 0.25, 0],
        axisDirection: [0, 0, 1],
        angle: 'TAU',
        profile: [
          [0, 0],
          [0.04, 0],
          [0.025, 0.2],
          [0.05, 0.4],
          [0, 0.4],
        ],
      };
    case 'sweep':
      return {
        ...base,
        kind: 'sweep',
        partRole: 'hardware',
        profile: { type: 'circle', cx: 0, cy: 0, radius: 0.015 },
        path: [
          { kind: 'line', start: [0.1, 0.1, 0.2], end: [0.4, 0.1, 0.2] },
          { kind: 'arc', start: [0.4, 0.1, 0.2], mid: [0.5, 0.2, 0.2], end: [0.4, 0.3, 0.2] },
        ],
      };
    case 'blend':
      return {
        ...base,
        kind: 'blend',
        partRole: 'fixture',
        bottomProfile: { type: 'circle', cx: 0.4, cy: 0.25, radius: 0.18 },
        topProfile: { type: 'circle', cx: 0.4, cy: 0.25, radius: 0.1 },
        zIni: 0,
        zFin: 0.72,
      };
  }
}

export function createDefaultRepeatBlock(
  materialId: string,
  existingPartIds: ReadonlySet<string>,
  existingVarNames: ReadonlySet<string>
): CustomPartRepeatBlock {
  const varName = makeUniqueIdentifier('i', existingVarNames);
  const blockId = makeUniqueIdentifier('bloque_repeat', existingPartIds);
  const childId = makeUniqueIdentifier('repisa', existingPartIds);
  return {
    kind: 'repeat',
    id: blockId,
    repeat: {
      varName,
      countExpr: 3,
      startExpr: 0,
      stepExpr: 1,
    },
    parts: [
      {
        kind: 'box',
        id: `${childId}_\${${varName}}`,
        materialId,
        partRole: 'panel',
        subcategory: 'Repisas',
        x1: 0.04,
        y1: 0.04,
        x2: 0.5,
        y2: 0.32,
        zIni: `0.15 + ${varName} * 0.2`,
        zFin: `0.175 + ${varName} * 0.2`,
      },
    ],
  };
}

export function createDefaultSymbolicLine(
  kind: 'line' | 'arc',
  existingIds: ReadonlySet<string>
): CustomSymbolicLineSpec {
  const id = makeUniqueIdentifier(kind === 'line' ? 'sym_linea' : 'sym_arco', existingIds);
  if (kind === 'line') {
    return {
      kind: 'line',
      id,
      x1: 0,
      y1: -0.05,
      x2: 1.0,
      y2: -0.05,
      z: 0,
      subcategory: 'Simbologia_2D',
    };
  }
  return {
    kind: 'arc',
    id,
    cx: 0.5,
    cy: 0,
    radius: 0.3,
    angIni: '-PI * 0.5',
    angFin: 0,
    z: 0,
    subcategory: 'Simbologia_2D',
  };
}

export function createDefaultSymbolicRepeatBlock(
  existingIds: ReadonlySet<string>,
  existingVarNames: ReadonlySet<string>
): CustomSymbolicLineRepeatBlock {
  const varName = makeUniqueIdentifier('k', existingVarNames);
  const id = makeUniqueIdentifier('sym_repeat', existingIds);
  return {
    kind: 'repeat',
    id,
    repeat: {
      varName,
      countExpr: 2,
      startExpr: 0,
      stepExpr: 1,
    },
    lines: [
      {
        kind: 'line',
        id: `sym_item_\${${varName}}`,
        x1: `0.1 + ${varName} * 0.4`,
        y1: 0,
        x2: `0.1 + ${varName} * 0.4`,
        y2: -0.2,
        z: 0,
        subcategory: 'Simbologia_2D',
      },
    ],
  };
}
