export type Language = 'es' | 'en';
export type UnitMode = 'm' | 'mm';
export type OriginMode = 'corner' | 'back-center' | 'center';
export type TemplateEnvironment = 'cocina' | 'bano' | 'oficina' | 'comercio' | 'hogar';
export type RevitCategoryId =
  | 'OST_Furniture'
  | 'OST_Casework'
  | 'OST_PlumbingFixtures'
  | 'OST_GenericModel';

export type ParamValue = number | boolean | string;
export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type Bounds3D = [number, number, number, number, number, number]; // [minX, maxX, minY, maxY, minZ, maxZ]

export const MIN_CURVE_METERS = 0.003;
export const QUANTIZE_STEP = 1e-4;
export const M_TO_FT = 1.0 / 0.3048;
export const REVIT_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface LodVisibility {
  coarse: boolean;
  medium: boolean;
  fine: boolean;
  plan: boolean;
}

export type PartRole = 'panel' | 'trim' | 'hardware' | 'fixture';

export type EdgeBandThickness = '0.45mm' | '2mm';

export interface EdgeBandSpec {
  length1: EdgeBandThickness | null;
  length2: EdgeBandThickness | null;
  width1: EdgeBandThickness | null;
  width2: EdgeBandThickness | null;
}

export type Loop2D =
  | { type: 'points'; points: Array<[number, number]> }
  | { type: 'circle'; cx: number; cy: number; radius: number }
  | {
      type: 'stadium';
      cx: number;
      cy: number;
      rMinor: number;
      halfStraight: number;
      orientation: 'H' | 'V';
    };

export type SweepProfilePlaneLocation = 'start' | 'mid' | 'end';

export type SweepPathSegment =
  | {
      kind: 'line';
      start: Vec3;
      end: Vec3;
    }
  | {
      kind: 'arc';
      start: Vec3;
      end: Vec3;
      /** Any interior point on the 3D circular arc between `start` and `end`. */
      mid: Vec3;
    };

export interface PrimitiveBase {
  id: string;
  materialId: string;
  lod: LodVisibility;
  visibilityParamId?: string;
  partRole?: PartRole;
  subcategory?: string;
  edgeBanding?: Partial<EdgeBandSpec>;
  /**
   * Optional local 3D Euler rotation `[rx, ry, rz]` in radians applied sequentially
   * around world X -> Y -> Z (`M = Rz(rz) * Ry(ry) * Rx(rx)`) about `pivot`.
   */
  rotation?: Vec3;
  /**
   * Optional 3D rotation pivot `[x, y, z]` in meters (world space).
   * Defaults to the center of the primitive's unrotated bounding box when omitted.
   */
  pivot?: Vec3;
  /**
   * When true, generates a Revit Void form (`isSolid = false`) instead of a solid
   * and excludes this primitive from the positive furniture bounds envelope.
   */
  isVoid?: boolean;
  /**
   * Optional list of solid primitive IDs cut by this void primitive.
   * Only valid when `isVoid` is `true`. Must reference existing non-void primitives and never self.
   */
  cutTargetIds?: string[];
}

export interface BoxPrimitive extends PrimitiveBase {
  kind: 'box';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  zIni: number;
  zFin: number;
}

export interface CylinderPrimitive extends PrimitiveBase {
  kind: 'cylinder';
  cx: number;
  cy: number;
  radius: number;
  zIni: number;
  zFin: number;
  axis?: 'Z' | 'X' | 'Y';
  xIni?: number;
  xFin?: number;
  yIni?: number;
  yFin?: number;
  cz?: number;
}

export interface PolygonPrimitive extends PrimitiveBase {
  kind: 'polygon';
  outer: Array<[number, number]>;
  holes?: Loop2D[];
  zIni: number;
  zFin: number;
}

export interface StadiumPrimitive extends PrimitiveBase {
  kind: 'stadium';
  cx: number;
  cy: number;
  rMinor: number;
  halfStraight: number;
  orientation: 'H' | 'V';
  innerHole?: { rMinor: number; halfStraight: number };
  zIni: number;
  zFin: number;
}

export interface ArcBandPrimitive extends PrimitiveBase {
  kind: 'arc_band';
  cx: number;
  cy: number;
  rInt: number;
  rExt: number;
  angIni: number;
  angFin: number;
  zIni: number;
  zFin: number;
}

export interface RevolvePrimitive extends PrimitiveBase {
  kind: 'revolve';
  /** Closed 2D profile polygon in `(radius >= 0, heightAlongAxis)` coordinates in meters. */
  profile: Vec2[];
  /** 3D point on the revolution axis in meters. */
  axisOrigin: Vec3;
  /** Revolution axis direction vector (defaults to `[0, 0, 1]`, normalized by sanitizer). */
  axisDirection?: Vec3;
  /** Revolution sweep angle in radians, in `[0.05, 2*PI]`. */
  angle: number;
  /** Optional start angle offset in radians (defaults to `0`). */
  startAngle?: number;
}

export interface SweepPrimitive extends PrimitiveBase {
  kind: 'sweep';
  /** Closed 2D cross-section profile in local normal plane `(u, v)` in meters. */
  profile: Loop2D;
  /** Ordered, contiguous 3D trajectory composed of lines and 3-point circular arcs. */
  path: SweepPathSegment[];
  /** Location along the first path curve where the profile plane sits (defaults to `'start'`). */
  profilePlaneLocation?: SweepProfilePlaneLocation;
}

export interface BlendPrimitive extends PrimitiveBase {
  kind: 'blend';
  /** Closed 2D bottom profile loop at `zIni`. */
  bottomProfile: Loop2D;
  /** Closed 2D top profile loop at `zFin`. */
  topProfile: Loop2D;
  zIni: number;
  zFin: number;
  /** Optional relative XY offset `[dx, dy]` in meters applied to `topProfile`. */
  topOffset?: Vec2;
}

export type SolidPrimitive =
  | BoxPrimitive
  | CylinderPrimitive
  | PolygonPrimitive
  | StadiumPrimitive
  | ArcBandPrimitive
  | RevolvePrimitive
  | SweepPrimitive
  | BlendPrimitive;

export type SymbolicLine2D =
  | {
      kind: 'line';
      id: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      z?: number;
      subcategory?: string;
      visibilityParamId?: string;
      lod?: Partial<Pick<LodVisibility, 'coarse' | 'medium' | 'fine'>>;
    }
  | {
      kind: 'arc';
      id: string;
      cx: number;
      cy: number;
      radius: number;
      angIni: number;
      angFin: number;
      z?: number;
      subcategory?: string;
      visibilityParamId?: string;
      lod?: Partial<Pick<LodVisibility, 'coarse' | 'medium' | 'fine'>>;
    };

export interface MaterialSpec {
  id: string;
  revitName: string;
  paramName?: string;
  label: Record<Language, string>;
  rgb: [number, number, number];
  shininess: number;
  smoothness: number;
}

export interface MaterialFinishOverride {
  shininess?: number;
  smoothness?: number;
}

export interface ArchitecturalFinishPreset {
  id: string;
  label: Record<Language, string>;
  rgb: [number, number, number];
  shininess: number;
  smoothness: number;
}

export interface ParamDescriptor {
  id: string;
  kind: 'number' | 'boolean' | 'enum';
  label: Record<Language, string>;
  group: Record<Language, string>;
  revitBinding: 'structural' | 'info_length' | 'visibility_yesno';
  revitName?: string;
  defaultValue: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ value: string; label: Record<Language, string> }>;
  visibleWhen?: Record<string, ParamValue>;
}

export interface DerivedParam {
  id: string;
  revitName: string;
  label: Record<Language, string>;
  op: 'not' | 'and';
  sourceParamId?: string;
  sourceParamIds?: string[];
}

export interface ClampNotice {
  code: string;
  paramId: string;
  requested: number;
  applied: number;
  reasonKey: string;
  vars: Record<string, string | number>;
}

export interface ModelIdentity {
  description: string;
  typeComments: string;
  manufacturer?: string;
  modelCode?: string;
  keynote?: string;
  classificationCode?: string;
  unitCost?: number;
  url?: string;
}

export type MepConnectorKind =
  | 'cold_water'
  | 'hot_water'
  | 'sanitary'
  | 'electrical'
  | 'data';

export interface MepConnectorSpec {
  id: string;
  kind: MepConnectorKind;
  label?: string;
  position: [number, number, number];
  normal: [number, number, number];
  diameterMeters?: number;
  voltage?: number;
  apparentLoadVA?: number;
  visibilityParamId?: string;
}

export interface TypeVariantMaterialOverride {
  revitName?: string;
  rgb: [number, number, number];
  shininess?: number;
  smoothness?: number;
}

export interface TypeVariantSpec {
  id: string;
  typeName: string;
  visibilityOverrides?: Record<string, boolean>;
  materialOverrides?: Record<string, TypeVariantMaterialOverride>;
  identity?: Omit<IdentityOverride, 'typeName'>;
}

export interface SharedParametersConfig {
  filePath?: string;
  bindInfoParams?: boolean;
}

export interface ModelIR {
  templateId: string;
  typeName: string;
  category: RevitCategoryId;
  originMode?: OriginMode;
  frontSideLabel?: '+Y' | '-Y' | '+X' | '-X';
  primitives: SolidPrimitive[];
  symbolicLines?: SymbolicLine2D[];
  connectors?: MepConnectorSpec[];
  materials: MaterialSpec[];
  infoParams: Array<{ revitName: string; meters: number }>;
  visibilityParams: Array<{ id: string; revitName: string; defaultValue: boolean }>;
  derivedParams: Array<{
    id: string;
    revitName: string;
    op: 'not' | 'and';
    sourceRevitName: string;
    sourceRevitNames?: string[];
    resolvedValue: boolean;
  }>;
  identity: ModelIdentity;
  typeVariants?: TypeVariantSpec[];
  sharedParameters?: SharedParametersConfig;
  fullBounds: Bounds3D;
  activeBounds: Bounds3D;
}

export interface TemplateDefinition {
  id: string;
  version: number;
  label: Record<Language, string>;
  description: Record<Language, string>;
  environment?: TemplateEnvironment;
  tags?: string[];
  defaultCategory: RevitCategoryId;
  viewportHint: {
    usageDirection: [number, number, number];
    frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  };
  params: ParamDescriptor[];
  derivedParams: DerivedParam[];
  defaultMaterials: MaterialSpec[];
  resolveParams(raw: Record<string, ParamValue>): {
    resolved: Record<string, ParamValue>;
    notices: ClampNotice[];
  };
  buildModel(
    resolved: Record<string, ParamValue>,
    materials: Record<string, MaterialSpec>,
    categoryOverride?: RevitCategoryId
  ): ModelIR;
}

export interface IdentityOverride {
  typeName?: string;
  description?: string;
  typeComments?: string;
  manufacturer?: string;
  modelCode?: string;
  keynote?: string;
  classificationCode?: string;
  unitCost?: number;
  url?: string;
}

export interface StudioPreset {
  id: string;
  templateId: string;
  label: Record<Language, string>;
  description: Record<Language, string>;
  params: Record<string, ParamValue>;
  category?: RevitCategoryId;
  identity?: IdentityOverride;
}

export interface WorkspacePresetV1 {
  schemaVersion: 1;
  language: Language;
  unitMode: UnitMode;
  originMode?: OriginMode;
  activeTemplateId: string;
  categoryOverrides: Partial<Record<string, RevitCategoryId>>;
  identityOverrides?: Partial<Record<string, IdentityOverride>>;
  paramsByTemplate: Record<string, Record<string, ParamValue>>;
  materialsByTemplate: Record<string, Record<string, [number, number, number]>>;
  materialFinishesByTemplate?: Partial<Record<string, Record<string, MaterialFinishOverride>>>;
  typeVariantsByTemplate?: Partial<Record<string, TypeVariantSpec[]>>;
  sharedParametersPath?: string;
}

/**
 * Derives a deterministic, Revit-safe FamilyParameter name (GroupTypeId.Materials)
 * from a material's internal identifier (e.g. "frente_curvo" -> "Mat_Frente_Curvo").
 */
export function buildMaterialParamName(materialId: string): string {
  const tokens = materialId
    .trim()
    .replace(/[^A-Za-z0-9]+/g, '_')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  const suffix = tokens.join('_') || 'Default';
  return `Mat_${suffix}`;
}

/**
 * Applies optional BIM type identity overrides (including manufacturer, modelCode,
 * keynote, classificationCode, unitCost, and url) to a compiled ModelIR without mutating the source.
 */
export function applyIdentityOverride(
  model: ModelIR,
  override?: IdentityOverride
): ModelIR {
  if (!override) {
    return model;
  }
  const typeName = override.typeName?.trim();
  const description = override.description?.trim();
  const typeComments = override.typeComments?.trim();
  const manufacturer = override.manufacturer?.trim();
  const modelCode = override.modelCode?.trim();
  const keynote = override.keynote?.trim();
  const classificationCode = override.classificationCode?.trim();
  const url = override.url?.trim();
  const unitCost =
    typeof override.unitCost === 'number' &&
    Number.isFinite(override.unitCost) &&
    override.unitCost >= 0
      ? Math.round(override.unitCost * 100) / 100
      : undefined;

  if (
    !typeName &&
    !description &&
    !typeComments &&
    !manufacturer &&
    !modelCode &&
    !keynote &&
    !classificationCode &&
    !url &&
    unitCost === undefined
  ) {
    return model;
  }

  const nextIdentity: ModelIdentity = {
    ...model.identity,
    description: description || model.identity.description,
    typeComments: typeComments || model.identity.typeComments,
    ...(manufacturer ? { manufacturer } : {}),
    ...(modelCode ? { modelCode } : {}),
    ...(keynote ? { keynote } : {}),
    ...(classificationCode ? { classificationCode } : {}),
    ...(unitCost !== undefined ? { unitCost } : {}),
    ...(url ? { url } : {}),
  };

  return {
    ...model,
    typeName: typeName || model.typeName,
    identity: nextIdentity,
  };
}

/**
 * Evaluates whether a primitive tagged with `visibilityParamId` is visible
 * under the current resolved parameter values and derived parameters.
 */
export function evalVisibilityParam(
  visibilityParamId: string | undefined,
  resolvedParams: Record<string, ParamValue>,
  derivedParams: Array<{
    id: string;
    op: 'not' | 'and';
    sourceParamId?: string;
    sourceParamIds?: string[];
    sourceRevitName?: string;
    sourceRevitNames?: string[];
    resolvedValue?: boolean;
  }>
): boolean {
  if (!visibilityParamId) {
    return true;
  }
  const derived = derivedParams.find((d) => d.id === visibilityParamId);
  if (derived) {
    if (typeof derived.resolvedValue === 'boolean') {
      return derived.resolvedValue;
    }
    if (derived.op === 'and' && derived.sourceParamIds && derived.sourceParamIds.length > 0) {
      return derived.sourceParamIds.every((id) => evalVisibilityParam(id, resolvedParams, derivedParams));
    }
    if (derived.sourceParamId !== undefined) {
      return !Boolean(resolvedParams[derived.sourceParamId]);
    }
  }
  if (visibilityParamId in resolvedParams) {
    return Boolean(resolvedParams[visibilityParamId]);
  }
  return true;
}
