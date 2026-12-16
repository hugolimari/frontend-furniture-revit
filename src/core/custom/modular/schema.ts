import {
  Language,
  RevitCategoryId,
  TemplateEnvironment,
} from '../../types';
import { CustomTemplateValidationError } from '../errors';

export const MODULAR_CABINET_SCHEMA_VERSION = 1 as const;
export const MAX_MODULAR_BAY_DEPTH = 4;
export const MIN_SPLIT_CHILDREN = 2;
export const MAX_SPLIT_CHILDREN = 6;
export const MAX_SHELVES_PER_BAY = 10;
export const MIN_DRAWERS_PER_BAY = 1;
export const MAX_DRAWERS_PER_BAY = 6;
export const MIN_BAY_CLEAR_METERS = 0.08;

export type ModularCabinetArchetype =
  | 'base_cabinet'
  | 'wall_cabinet'
  | 'tall_cabinet'
  | 'bookcase'
  | 'credenza'
  | 'desk';

export type ModularBaseType = 'floor' | 'plinth' | 'legs' | 'wall_hung';
export type ModularTopType = 'inset' | 'overlay' | 'open';
export type ModularBackPanelType = 'none' | 'inset' | 'full';
export type ModularSplitAxis = 'horizontal' | 'vertical';
export type ModularDoorStyle = 'Overlay' | 'Inset';
export type ModularDoorHinge = 'left' | 'right';

export interface ModularDimensionRange {
  default: number;
  min: number;
  max: number;
  step?: number;
}

export type ModularBaySizing =
  | { mode: 'flex'; weight: number }
  | { mode: 'fixed'; meters: number };

export type ModularBayFront =
  | { type: 'open' }
  | {
      type: 'doors';
      count: 1 | 2;
      hinge?: ModularDoorHinge;
      style?: ModularDoorStyle;
      hasHandles: boolean;
    }
  | {
      type: 'drawers';
      count: 1 | 2 | 3 | 4 | 5 | 6;
      hasHandles: boolean;
    };

export interface ModularBayNodeBase {
  id: string;
  /** Required on child bays inside a split; ignored/optional on rootBay. */
  sizing?: ModularBaySizing;
}

export interface ModularBaySplitNode extends ModularBayNodeBase {
  kind: 'split';
  /** 'horizontal' = columns left -> right; 'vertical' = tiers bottom -> top. */
  axis: ModularSplitAxis;
  children: ModularBayNode[];
}

export interface ModularBayLeafNode extends ModularBayNodeBase {
  kind: 'leaf';
  /** 0..10 evenly distributed interior shelves (recessed 20 mm from front). */
  shelvesCount: number;
  /** Upper cylindrical hanging rail (closet rod) with drop supports. */
  hangingRail: boolean;
  front: ModularBayFront;
}

export type ModularBayNode = ModularBaySplitNode | ModularBayLeafNode;

export interface ModularShellSpec {
  baseType: ModularBaseType;
  /** Height of plinth or legs in meters (applicable when baseType is 'plinth' or 'legs'). */
  baseHeight?: number;
  /** Front setback of recessed plinth in meters (applicable when baseType === 'plinth'). */
  plinthSetback?: number;
  topType: ModularTopType;
  /** Optional explicit top/countertop thickness in meters when topType === 'overlay'. */
  topThickness?: number;
  /** Optional front overhang (-Y) in meters when topType === 'overlay'. */
  topOverhangFront?: number;
  /** Optional left/right side overhang (±X) in meters when topType === 'overlay'. */
  topOverhangSides?: number;
  /** Whether a full-width structural bottom panel exists (defaults to true; set false for desk knee-space). */
  hasBottomPanel?: boolean;
  backPanel: ModularBackPanelType;
}

export interface ModularMaterialRoleSpec {
  revitName: string;
  label: Record<Language, string>;
  rgb: [number, number, number];
  shininess: number;
  smoothness: number;
}

export interface ModularMaterialPalette {
  carcassMaterial: ModularMaterialRoleSpec;
  frontMaterial: ModularMaterialRoleSpec;
  countertopMaterial?: ModularMaterialRoleSpec;
  hardwareMaterial: ModularMaterialRoleSpec;
}

export interface ModularCabinetSpecV1 {
  schemaVersion: typeof MODULAR_CABINET_SCHEMA_VERSION;
  id: string;
  label: Record<Language, string>;
  description: Record<Language, string>;
  archetype: ModularCabinetArchetype;
  environment?: TemplateEnvironment;
  defaultCategory: RevitCategoryId;
  tags?: string[];
  width: ModularDimensionRange;
  depth: ModularDimensionRange;
  height: ModularDimensionRange;
  boardThickness: number;
  backThickness: number;
  shell: ModularShellSpec;
  rootBay: ModularBayNode;
  materials: ModularMaterialPalette;
}

export interface ModularBayLayoutRect {
  bayId: string;
  kind: 'split' | 'leaf';
  depthLevel: number;
  x1: number;
  x2: number;
  z1: number;
  z2: number;
  width: number;
  height: number;
  node: ModularBayNode;
}

const TEMPLATE_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const BAY_ID_REGEX = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/;

const VALID_ARCHETYPES = new Set<ModularCabinetArchetype>([
  'base_cabinet',
  'wall_cabinet',
  'tall_cabinet',
  'bookcase',
  'credenza',
  'desk',
]);

const VALID_BASE_TYPES = new Set<ModularBaseType>(['floor', 'plinth', 'legs', 'wall_hung']);
const VALID_TOP_TYPES = new Set<ModularTopType>(['inset', 'overlay', 'open']);
const VALID_BACK_TYPES = new Set<ModularBackPanelType>(['none', 'inset', 'full']);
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(path: string, message: string): never {
  throw new CustomTemplateValidationError('INVALID_SCHEMA', path, message);
}

function requireNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(path, `Expected non-empty string at "${path}"`);
  }
  return value.trim();
}

function requireBilingualText(value: unknown, path: string): Record<Language, string> {
  if (!isRecord(value)) {
    fail(path, `Expected bilingual object { es, en } at "${path}"`);
  }
  return {
    es: requireNonEmptyString(value.es, `${path}.es`),
    en: requireNonEmptyString(value.en, `${path}.en`),
  };
}

function requireFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(path, `Expected finite number at "${path}"`);
  }
  return value;
}

function validateDimensionRange(value: unknown, path: string): ModularDimensionRange {
  if (!isRecord(value)) {
    fail(path, `Expected dimension range object at "${path}"`);
  }
  const defVal = requireFiniteNumber(value.default, `${path}.default`);
  const minVal = requireFiniteNumber(value.min, `${path}.min`);
  const maxVal = requireFiniteNumber(value.max, `${path}.max`);
  if (minVal <= 0 || maxVal <= 0 || defVal <= 0) {
    fail(path, `Dimension range "${path}" values must be > 0`);
  }
  if (minVal > maxVal) {
    fail(path, `Dimension range "${path}" has min (${minVal}) > max (${maxVal})`);
  }
  if (defVal < minVal || defVal > maxVal) {
    fail(
      path,
      `Dimension range "${path}" default (${defVal}) must lie within [${minVal}, ${maxVal}]`
    );
  }
  let step: number | undefined;
  if (value.step !== undefined) {
    step = requireFiniteNumber(value.step, `${path}.step`);
    if (step <= 0) {
      fail(`${path}.step`, `Dimension range step at "${path}" must be > 0`);
    }
  }
  return {
    default: defVal,
    min: minVal,
    max: maxVal,
    ...(step !== undefined ? { step } : {}),
  };
}

function validateMaterialRole(value: unknown, path: string): ModularMaterialRoleSpec {
  if (!isRecord(value)) {
    fail(path, `Expected material role object at "${path}"`);
  }
  const revitName = requireNonEmptyString(value.revitName, `${path}.revitName`);
  const label = requireBilingualText(value.label, `${path}.label`);
  if (!Array.isArray(value.rgb) || value.rgb.length !== 3) {
    fail(`${path}.rgb`, `Material "${path}" rgb must be [r, g, b]`);
  }
  const rgb: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const ch = requireFiniteNumber(value.rgb[i], `${path}.rgb[${i}]`);
    rgb[i] = Math.max(0, Math.min(255, Math.round(ch)));
  }
  const shininess = Math.max(
    0,
    Math.min(128, Math.round(requireFiniteNumber(value.shininess, `${path}.shininess`)))
  );
  const smoothness = Math.max(
    0,
    Math.min(100, Math.round(requireFiniteNumber(value.smoothness, `${path}.smoothness`)))
  );
  return { revitName, label, rgb, shininess, smoothness };
}

function validateBaySizing(value: unknown, path: string): ModularBaySizing {
  if (!isRecord(value)) {
    fail(path, `Expected bay sizing object at "${path}"`);
  }
  if (value.mode === 'flex') {
    const weight = requireFiniteNumber(value.weight, `${path}.weight`);
    if (weight <= 0) {
      fail(`${path}.weight`, `Flex sizing weight at "${path}" must be > 0`);
    }
    return { mode: 'flex', weight };
  }
  if (value.mode === 'fixed') {
    const meters = requireFiniteNumber(value.meters, `${path}.meters`);
    if (meters < MIN_BAY_CLEAR_METERS) {
      fail(
        `${path}.meters`,
        `Fixed bay sizing "${path}" (${meters}m) must be >= ${MIN_BAY_CLEAR_METERS}m`
      );
    }
    return { mode: 'fixed', meters };
  }
  fail(`${path}.mode`, `Invalid bay sizing mode "${String(value.mode)}" at "${path}"`);
}

function validateBayFront(value: unknown, path: string): ModularBayFront {
  if (!isRecord(value)) {
    fail(path, `Expected bay front object at "${path}"`);
  }
  if (value.type === 'open') {
    return { type: 'open' };
  }
  if (value.type === 'doors') {
    if (value.count !== 1 && value.count !== 2) {
      fail(`${path}.count`, `Door count at "${path}" must be 1 or 2`);
    }
    let hinge: ModularDoorHinge | undefined;
    if (value.hinge !== undefined) {
      if (value.hinge !== 'left' && value.hinge !== 'right') {
        fail(`${path}.hinge`, `Door hinge at "${path}" must be "left" or "right"`);
      }
      hinge = value.hinge;
    }
    let style: ModularDoorStyle | undefined;
    if (value.style !== undefined) {
      if (value.style !== 'Overlay' && value.style !== 'Inset') {
        fail(`${path}.style`, `Door style at "${path}" must be "Overlay" or "Inset"`);
      }
      style = value.style;
    }
    if (typeof value.hasHandles !== 'boolean') {
      fail(`${path}.hasHandles`, `Door hasHandles at "${path}" must be a boolean`);
    }
    return {
      type: 'doors',
      count: value.count,
      ...(hinge !== undefined ? { hinge } : {}),
      ...(style !== undefined ? { style } : {}),
      hasHandles: value.hasHandles,
    };
  }
  if (value.type === 'drawers') {
    const count = requireFiniteNumber(value.count, `${path}.count`);
    if (
      !Number.isInteger(count) ||
      count < MIN_DRAWERS_PER_BAY ||
      count > MAX_DRAWERS_PER_BAY
    ) {
      fail(
        `${path}.count`,
        `Drawer count at "${path}" must be an integer between ${MIN_DRAWERS_PER_BAY} and ${MAX_DRAWERS_PER_BAY}`
      );
    }
    if (typeof value.hasHandles !== 'boolean') {
      fail(`${path}.hasHandles`, `Drawer hasHandles at "${path}" must be a boolean`);
    }
    return {
      type: 'drawers',
      count: count as 1 | 2 | 3 | 4 | 5 | 6,
      hasHandles: value.hasHandles,
    };
  }
  fail(`${path}.type`, `Unsupported bay front type "${String(value.type)}" at "${path}"`);
}

function validateBayNode(
  value: unknown,
  path: string,
  depthLevel: number,
  isRoot: boolean,
  seenBayIds: Set<string>
): ModularBayNode {
  if (depthLevel > MAX_MODULAR_BAY_DEPTH) {
    fail(path, `Modular bay tree exceeds maximum depth of ${MAX_MODULAR_BAY_DEPTH} at "${path}"`);
  }
  if (!isRecord(value)) {
    fail(path, `Expected bay node object at "${path}"`);
  }
  const id = requireNonEmptyString(value.id, `${path}.id`);
  if (!BAY_ID_REGEX.test(id)) {
    fail(
      `${path}.id`,
      `Invalid bay id "${id}" (must start with a letter and contain only A-Z, a-z, 0-9, _, -)`
    );
  }
  if (seenBayIds.has(id)) {
    fail(`${path}.id`, `Duplicate modular bay id "${id}"`);
  }
  seenBayIds.add(id);

  let sizing: ModularBaySizing | undefined;
  if (value.sizing !== undefined) {
    sizing = validateBaySizing(value.sizing, `${path}.sizing`);
  } else if (!isRoot) {
    sizing = { mode: 'flex', weight: 1 };
  }

  if (value.kind === 'split') {
    if (value.axis !== 'horizontal' && value.axis !== 'vertical') {
      fail(`${path}.axis`, `Split axis at "${path}" must be "horizontal" or "vertical"`);
    }
    if (
      !Array.isArray(value.children) ||
      value.children.length < MIN_SPLIT_CHILDREN ||
      value.children.length > MAX_SPLIT_CHILDREN
    ) {
      fail(
        `${path}.children`,
        `Split bay at "${path}" must have between ${MIN_SPLIT_CHILDREN} and ${MAX_SPLIT_CHILDREN} children`
      );
    }
    const children = value.children.map((child, idx) =>
      validateBayNode(child, `${path}.children[${idx}]`, depthLevel + 1, false, seenBayIds)
    );
    return {
      kind: 'split',
      id,
      ...(sizing !== undefined ? { sizing } : {}),
      axis: value.axis,
      children,
    };
  }

  if (value.kind === 'leaf') {
    const shelvesCount = requireFiniteNumber(value.shelvesCount, `${path}.shelvesCount`);
    if (
      !Number.isInteger(shelvesCount) ||
      shelvesCount < 0 ||
      shelvesCount > MAX_SHELVES_PER_BAY
    ) {
      fail(
        `${path}.shelvesCount`,
        `shelvesCount at "${path}" must be an integer between 0 and ${MAX_SHELVES_PER_BAY}`
      );
    }
    if (typeof value.hangingRail !== 'boolean') {
      fail(`${path}.hangingRail`, `hangingRail at "${path}" must be a boolean`);
    }
    const front = validateBayFront(value.front, `${path}.front`);
    return {
      kind: 'leaf',
      id,
      ...(sizing !== undefined ? { sizing } : {}),
      shelvesCount,
      hangingRail: value.hangingRail,
      front,
    };
  }

  fail(`${path}.kind`, `Bay node kind at "${path}" must be "split" or "leaf"`);
}

function validateShell(value: unknown, path: string): ModularShellSpec {
  if (!isRecord(value)) {
    fail(path, `Expected shell configuration object at "${path}"`);
  }
  if (typeof value.baseType !== 'string' || !VALID_BASE_TYPES.has(value.baseType as ModularBaseType)) {
    fail(`${path}.baseType`, `Invalid baseType "${String(value.baseType)}"`);
  }
  const baseType = value.baseType as ModularBaseType;

  if (typeof value.topType !== 'string' || !VALID_TOP_TYPES.has(value.topType as ModularTopType)) {
    fail(`${path}.topType`, `Invalid topType "${String(value.topType)}"`);
  }
  const topType = value.topType as ModularTopType;

  if (
    typeof value.backPanel !== 'string' ||
    !VALID_BACK_TYPES.has(value.backPanel as ModularBackPanelType)
  ) {
    fail(`${path}.backPanel`, `Invalid backPanel "${String(value.backPanel)}"`);
  }
  const backPanel = value.backPanel as ModularBackPanelType;

  let baseHeight: number | undefined;
  if (value.baseHeight !== undefined) {
    baseHeight = requireFiniteNumber(value.baseHeight, `${path}.baseHeight`);
    if (baseHeight < 0.04 || baseHeight > 0.45) {
      fail(`${path}.baseHeight`, `baseHeight (${baseHeight}m) must lie in [0.04, 0.45]`);
    }
  } else if (baseType === 'plinth') {
    baseHeight = 0.1;
  } else if (baseType === 'legs') {
    baseHeight = 0.14;
  }

  let plinthSetback: number | undefined;
  if (value.plinthSetback !== undefined) {
    plinthSetback = requireFiniteNumber(value.plinthSetback, `${path}.plinthSetback`);
    if (plinthSetback < 0 || plinthSetback > 0.25) {
      fail(`${path}.plinthSetback`, `plinthSetback (${plinthSetback}m) must lie in [0, 0.25]`);
    }
  } else if (baseType === 'plinth') {
    plinthSetback = 0.05;
  }

  let topThickness: number | undefined;
  if (value.topThickness !== undefined) {
    topThickness = requireFiniteNumber(value.topThickness, `${path}.topThickness`);
    if (topThickness < 0.012 || topThickness > 0.1) {
      fail(`${path}.topThickness`, `topThickness (${topThickness}m) must lie in [0.012, 0.10]`);
    }
  }

  let topOverhangFront: number | undefined;
  if (value.topOverhangFront !== undefined) {
    topOverhangFront = requireFiniteNumber(value.topOverhangFront, `${path}.topOverhangFront`);
    if (topOverhangFront < 0 || topOverhangFront > 0.35) {
      fail(
        `${path}.topOverhangFront`,
        `topOverhangFront (${topOverhangFront}m) must lie in [0, 0.35]`
      );
    }
  }

  let topOverhangSides: number | undefined;
  if (value.topOverhangSides !== undefined) {
    topOverhangSides = requireFiniteNumber(value.topOverhangSides, `${path}.topOverhangSides`);
    if (topOverhangSides < 0 || topOverhangSides > 0.35) {
      fail(
        `${path}.topOverhangSides`,
        `topOverhangSides (${topOverhangSides}m) must lie in [0, 0.35]`
      );
    }
  }

  let hasBottomPanel: boolean | undefined;
  if (value.hasBottomPanel !== undefined) {
    if (typeof value.hasBottomPanel !== 'boolean') {
      fail(`${path}.hasBottomPanel`, `hasBottomPanel must be a boolean`);
    }
    hasBottomPanel = value.hasBottomPanel;
  }

  return {
    baseType,
    ...(baseHeight !== undefined ? { baseHeight } : {}),
    ...(plinthSetback !== undefined ? { plinthSetback } : {}),
    topType,
    ...(topThickness !== undefined ? { topThickness } : {}),
    ...(topOverhangFront !== undefined ? { topOverhangFront } : {}),
    ...(topOverhangSides !== undefined ? { topOverhangSides } : {}),
    ...(hasBottomPanel !== undefined ? { hasBottomPanel } : {}),
    backPanel,
  };
}

/**
 * Strictly validates and normalizes a `ModularCabinetSpecV1` object.
 * Throws `CustomTemplateValidationError` on invalid schema, bounds, or bay nesting.
 */
export function validateModularCabinetSpec(input: unknown): ModularCabinetSpecV1 {
  if (!isRecord(input)) {
    fail('$', 'ModularCabinetSpecV1 must be a JSON object');
  }
  if (input.schemaVersion !== MODULAR_CABINET_SCHEMA_VERSION) {
    fail(
      'schemaVersion',
      `Unsupported modular cabinet schemaVersion "${String(input.schemaVersion)}" (expected ${MODULAR_CABINET_SCHEMA_VERSION})`
    );
  }

  const id = requireNonEmptyString(input.id, 'id');
  if (!TEMPLATE_ID_REGEX.test(id)) {
    fail(
      'id',
      `Invalid modular cabinet id "${id}" (must start with a letter and contain only A-Z, a-z, 0-9, _, -)`
    );
  }

  const label = requireBilingualText(input.label, 'label');
  const description = requireBilingualText(input.description, 'description');

  if (
    typeof input.archetype !== 'string' ||
    !VALID_ARCHETYPES.has(input.archetype as ModularCabinetArchetype)
  ) {
    fail('archetype', `Invalid archetype "${String(input.archetype)}"`);
  }
  const archetype = input.archetype as ModularCabinetArchetype;

  let environment: TemplateEnvironment | undefined;
  if (input.environment !== undefined) {
    if (
      typeof input.environment !== 'string' ||
      !VALID_ENVIRONMENTS.has(input.environment as TemplateEnvironment)
    ) {
      fail('environment', `Invalid environment "${String(input.environment)}"`);
    }
    environment = input.environment as TemplateEnvironment;
  }

  if (
    typeof input.defaultCategory !== 'string' ||
    !VALID_CATEGORIES.has(input.defaultCategory as RevitCategoryId)
  ) {
    fail('defaultCategory', `Invalid defaultCategory "${String(input.defaultCategory)}"`);
  }
  const defaultCategory = input.defaultCategory as RevitCategoryId;

  let tags: string[] | undefined;
  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags)) {
      fail('tags', 'tags must be an array of strings');
    }
    tags = Array.from(new Set(input.tags.map((t, i) => requireNonEmptyString(t, `tags[${i}]`))));
  }

  const width = validateDimensionRange(input.width, 'width');
  const depth = validateDimensionRange(input.depth, 'depth');
  const height = validateDimensionRange(input.height, 'height');

  const boardThickness =
    input.boardThickness !== undefined
      ? requireFiniteNumber(input.boardThickness, 'boardThickness')
      : 0.018;
  if (boardThickness < 0.012 || boardThickness > 0.05) {
    fail('boardThickness', `boardThickness (${boardThickness}m) must lie in [0.012, 0.05]`);
  }

  const backThickness =
    input.backThickness !== undefined
      ? requireFiniteNumber(input.backThickness, 'backThickness')
      : 0.006;
  if (backThickness < 0.004 || backThickness > 0.036) {
    fail('backThickness', `backThickness (${backThickness}m) must lie in [0.004, 0.036]`);
  }

  const shell = validateShell(input.shell, 'shell');

  const seenBayIds = new Set<string>();
  const rootBay = validateBayNode(input.rootBay, 'rootBay', 0, true, seenBayIds);

  if (!isRecord(input.materials)) {
    fail('materials', 'Expected materials palette object');
  }
  const carcassMaterial = validateMaterialRole(
    input.materials.carcassMaterial,
    'materials.carcassMaterial'
  );
  const frontMaterial = validateMaterialRole(
    input.materials.frontMaterial,
    'materials.frontMaterial'
  );
  const countertopMaterial =
    input.materials.countertopMaterial !== undefined
      ? validateMaterialRole(
          input.materials.countertopMaterial,
          'materials.countertopMaterial'
        )
      : undefined;
  const hardwareMaterial = validateMaterialRole(
    input.materials.hardwareMaterial,
    'materials.hardwareMaterial'
  );

  return {
    schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
    id,
    label,
    description,
    archetype,
    ...(environment !== undefined ? { environment } : {}),
    defaultCategory,
    ...(tags !== undefined ? { tags } : {}),
    width,
    depth,
    height,
    boardThickness,
    backThickness,
    shell,
    rootBay,
    materials: {
      carcassMaterial,
      frontMaterial,
      ...(countertopMaterial !== undefined ? { countertopMaterial } : {}),
      hardwareMaterial,
    },
  };
}

/** Checks whether any leaf bay in the modular tree contains hinged doors. */
export function hasModularDoors(node: ModularBayNode): boolean {
  if (node.kind === 'leaf') {
    return node.front.type === 'doors';
  }
  return node.children.some(hasModularDoors);
}

/** Counts leaf compartments in a modular bay tree. */
export function countModularLeaves(node: ModularBayNode): number {
  if (node.kind === 'leaf') return 1;
  return node.children.reduce((acc, child) => acc + countModularLeaves(child), 0);
}

/** Sanitizes a bay id into an identifier fragment safe for Revit primitive IDs (never contains "__"). */
export function sanitizeModularBayTag(bayId: string): string {
  const cleaned = bayId
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'bay';
}

/**
 * Extracts the originating modular bay ID tag from a compiled primitive ID
 * (e.g. "puerta__puertas_inf__izq" -> "puertas_inf", "repisa__col_1__2" -> "col_1",
 * "puerta__puerta_izq" -> "puerta_izq").
 */
export function extractBayIdFromPrimitiveId(primitiveId: string): string | null {
  const segments = primitiveId.split('__');
  if (segments.length < 2) return null;
  const tag = segments[1]?.trim();
  return tag || null;
}

/**
 * Computes concrete 2D frontal elevation rectangles (in meters) for every bay node
 * in a `ModularCabinetSpecV1` at the given (or default) overall dimensions.
 * Useful for both testing layout geometry and rendering the interactive 2D bay diagram.
 */
export function computeModularBayLayoutRects(
  modular: ModularCabinetSpecV1,
  overrides?: {
    width?: number;
    height?: number;
    boardThickness?: number;
    baseHeight?: number;
  }
): ModularBayLayoutRect[] {
  const w = overrides?.width ?? modular.width.default;
  const h = overrides?.height ?? modular.height.default;
  const t = overrides?.boardThickness ?? modular.boardThickness;

  const hasBase = modular.shell.baseType === 'plinth' || modular.shell.baseType === 'legs';
  const baseH = hasBase
    ? (overrides?.baseHeight ?? modular.shell.baseHeight ?? (modular.shell.baseType === 'legs' ? 0.14 : 0.1))
    : 0;
  const hasBottom = modular.shell.hasBottomPanel !== false;
  const topT =
    modular.shell.topType === 'overlay'
      ? (modular.shell.topThickness ?? t)
      : modular.shell.topType === 'inset'
        ? t
        : 0;

  const rootX1 = t;
  const rootX2 = w - t;
  const rootZ1 = baseH + (hasBottom ? t : 0);
  const rootZ2 = h - topT;

  const rects: ModularBayLayoutRect[] = [];

  const visit = (
    node: ModularBayNode,
    x1: number,
    x2: number,
    z1: number,
    z2: number,
    depthLevel: number
  ): void => {
    rects.push({
      bayId: node.id,
      kind: node.kind,
      depthLevel,
      x1,
      x2,
      z1,
      z2,
      width: Math.max(0, x2 - x1),
      height: Math.max(0, z2 - z1),
      node,
    });

    if (node.kind === 'leaf') return;

    const n = node.children.length;
    const isH = node.axis === 'horizontal';
    const totalSpan = Math.max(0, (isH ? x2 - x1 : z2 - z1) - (n - 1) * t);

    let fixedSum = 0;
    let flexWeightSum = 0;
    for (const ch of node.children) {
      const sz = ch.sizing ?? { mode: 'flex', weight: 1 };
      if (sz.mode === 'fixed') fixedSum += sz.meters;
      else flexWeightSum += sz.weight;
    }

    const sizes = node.children.map((ch) => {
      const sz = ch.sizing ?? { mode: 'flex', weight: 1 };
      if (flexWeightSum > 0) {
        if (sz.mode === 'fixed') return sz.meters;
        const rem = Math.max(0, totalSpan - fixedSum);
        return rem * (sz.weight / flexWeightSum);
      }
      // All fixed -> proportional fallback
      const ratio = fixedSum > 0 ? (sz.mode === 'fixed' ? sz.meters : 0) / fixedSum : 1 / n;
      return totalSpan * ratio;
    });

    let cursor = isH ? x1 : z1;
    for (let i = 0; i < n; i++) {
      const child = node.children[i];
      const nextEnd = i === n - 1 ? (isH ? x2 : z2) : cursor + sizes[i];
      if (isH) {
        visit(child, cursor, nextEnd, z1, z2, depthLevel + 1);
      } else {
        visit(child, x1, x2, cursor, nextEnd, depthLevel + 1);
      }
      cursor = nextEnd + t;
    }
  };

  visit(modular.rootBay, rootX1, rootX2, rootZ1, rootZ2, 0);
  return rects;
}
