import {
  DerivedParam,
  EdgeBandSpec,
  Language,
  LodVisibility,
  MaterialSpec,
  MepConnectorKind,
  ParamDescriptor,
  PartRole,
  RevitCategoryId,
  SweepProfilePlaneLocation,
  TemplateEnvironment,
  Vec3,
} from '../types';
import type { ModularCabinetSpecV1 } from './modular/schema';

export const CUSTOM_TEMPLATE_SCHEMA_VERSION = 1 as const;
export const MAX_REPEAT_ITERATIONS = 500;
export const MAX_TOTAL_CUSTOM_PRIMITIVES = 2000;
export const MAX_TOTAL_CUSTOM_SYMBOLIC_LINES = 4000;
export const MAX_REPEAT_NESTING_DEPTH = 6;

/** Either a literal finite number or an arithmetic/conditional expression string. */
export type NumericExpr = number | string;

/** Either a literal boolean or a boolean/conditional expression string. */
export type ConditionExpr = boolean | string;

export type ExprVec2 = [NumericExpr, NumericExpr];
export type ExprVec3 = [NumericExpr, NumericExpr, NumericExpr];

export interface CustomClampRule {
  paramId: string;
  minExpr?: NumericExpr;
  maxExpr?: NumericExpr;
  /** When true, resolves as integer (Math.round, upper bound Math.floor). */
  integer?: boolean;
  /** Optional ClampNotice code (defaults to `CLAMP_<PARAM_ID>`). */
  code?: string;
  /** Optional i18n reason key (defaults to `'clamp.generic'`). */
  reasonKey?: string;
  /** Optional interpolation vars attached to ClampNotice. */
  vars?: Record<string, string | number>;
}

export interface CustomRepeatSpec {
  /** Loop variable bound on each iteration `k`: `start + k * step`. */
  varName: string;
  /** Number of iterations (floored to integer; `<= 0` emits zero items). */
  countExpr: NumericExpr;
  /** Starting value for `varName` (defaults to `0`). */
  startExpr?: NumericExpr;
  /** Step increment per iteration (defaults to `1`). */
  stepExpr?: NumericExpr;
  /** Optional zero-based integer index variable name (`0, 1, ..., count - 1`). */
  indexVarName?: string;
  /** Optional explicit per-block cap (clamped to `MAX_REPEAT_ITERATIONS`). */
  maxCount?: number;
}

export type CustomLoop2D =
  | { type: 'points'; points: ExprVec2[] }
  | { type: 'circle'; cx: NumericExpr; cy: NumericExpr; radius: NumericExpr }
  | {
      type: 'stadium';
      cx: NumericExpr;
      cy: NumericExpr;
      rMinor: NumericExpr;
      halfStraight: NumericExpr;
      orientation: 'H' | 'V';
    };

export type CustomSweepPathSegment =
  | {
      kind: 'line';
      start: ExprVec3;
      end: ExprVec3;
    }
  | {
      kind: 'arc';
      start: ExprVec3;
      end: ExprVec3;
      mid: ExprVec3;
    };

export interface CustomPartBase {
  /** Supports `${expr}` interpolation (e.g. `"repisa_${i}"`). */
  id: string;
  materialId: string;
  lod?: Partial<LodVisibility>;
  visibilityParamId?: string;
  partRole?: PartRole;
  subcategory?: string;
  edgeBanding?: Partial<EdgeBandSpec>;
  rotation?: ExprVec3;
  pivot?: ExprVec3;
  isVoid?: boolean;
  /** Each target ID supports `${expr}` interpolation. Only valid when `isVoid: true`. */
  cutTargetIds?: string[];
  /** Optional guard expression; when false, this part is skipped structurally. */
  when?: ConditionExpr;
  /** Optional shorthand repeat applied directly to this single part. */
  repeat?: CustomRepeatSpec;
}

export interface CustomBoxPartSpec extends CustomPartBase {
  kind: 'box';
  x1: NumericExpr;
  y1: NumericExpr;
  x2: NumericExpr;
  y2: NumericExpr;
  zIni: NumericExpr;
  zFin: NumericExpr;
}

export interface CustomCylinderPartSpec extends CustomPartBase {
  kind: 'cylinder';
  cx: NumericExpr;
  cy: NumericExpr;
  radius: NumericExpr;
  zIni: NumericExpr;
  zFin: NumericExpr;
  axis?: 'Z' | 'X' | 'Y';
  xIni?: NumericExpr;
  xFin?: NumericExpr;
  yIni?: NumericExpr;
  yFin?: NumericExpr;
  cz?: NumericExpr;
}

export interface CustomPolygonPartSpec extends CustomPartBase {
  kind: 'polygon';
  outer: ExprVec2[];
  holes?: CustomLoop2D[];
  zIni: NumericExpr;
  zFin: NumericExpr;
}

export interface CustomStadiumPartSpec extends CustomPartBase {
  kind: 'stadium';
  cx: NumericExpr;
  cy: NumericExpr;
  rMinor: NumericExpr;
  halfStraight: NumericExpr;
  orientation: 'H' | 'V';
  innerHole?: { rMinor: NumericExpr; halfStraight: NumericExpr };
  zIni: NumericExpr;
  zFin: NumericExpr;
}

export interface CustomArcBandPartSpec extends CustomPartBase {
  kind: 'arc_band';
  cx: NumericExpr;
  cy: NumericExpr;
  rInt: NumericExpr;
  rExt: NumericExpr;
  angIni: NumericExpr;
  angFin: NumericExpr;
  zIni: NumericExpr;
  zFin: NumericExpr;
}

export interface CustomRevolvePartSpec extends CustomPartBase {
  kind: 'revolve';
  profile: ExprVec2[];
  axisOrigin: ExprVec3;
  axisDirection?: ExprVec3;
  angle: NumericExpr;
  startAngle?: NumericExpr;
}

export interface CustomSweepPartSpec extends CustomPartBase {
  kind: 'sweep';
  profile: CustomLoop2D;
  path: CustomSweepPathSegment[];
  profilePlaneLocation?: SweepProfilePlaneLocation;
}

export interface CustomBlendPartSpec extends CustomPartBase {
  kind: 'blend';
  bottomProfile: CustomLoop2D;
  topProfile: CustomLoop2D;
  zIni: NumericExpr;
  zFin: NumericExpr;
  topOffset?: ExprVec2;
}

export type CustomPartSpec =
  | CustomBoxPartSpec
  | CustomCylinderPartSpec
  | CustomPolygonPartSpec
  | CustomStadiumPartSpec
  | CustomArcBandPartSpec
  | CustomRevolvePartSpec
  | CustomSweepPartSpec
  | CustomBlendPartSpec;

export interface CustomPartRepeatBlock {
  kind: 'repeat';
  id?: string;
  when?: ConditionExpr;
  repeat: CustomRepeatSpec;
  variables?: Record<string, NumericExpr>;
  parts: CustomPartItem[];
}

export type CustomPartItem = CustomPartSpec | CustomPartRepeatBlock;

export interface CustomSymbolicLineBase {
  id: string;
  z?: NumericExpr;
  subcategory?: string;
  visibilityParamId?: string;
  lod?: Partial<Pick<LodVisibility, 'coarse' | 'medium' | 'fine'>>;
  when?: ConditionExpr;
  repeat?: CustomRepeatSpec;
}

export type CustomSymbolicLineSpec =
  | (CustomSymbolicLineBase & {
      kind: 'line';
      x1: NumericExpr;
      y1: NumericExpr;
      x2: NumericExpr;
      y2: NumericExpr;
    })
  | (CustomSymbolicLineBase & {
      kind: 'arc';
      cx: NumericExpr;
      cy: NumericExpr;
      radius: NumericExpr;
      angIni: NumericExpr;
      angFin: NumericExpr;
    });

export interface CustomSymbolicLineRepeatBlock {
  kind: 'repeat';
  id?: string;
  when?: ConditionExpr;
  repeat: CustomRepeatSpec;
  variables?: Record<string, NumericExpr>;
  lines: CustomSymbolicLineItem[];
}

export type CustomSymbolicLineItem = CustomSymbolicLineSpec | CustomSymbolicLineRepeatBlock;

export interface CustomMepConnectorSpec {
  id: string;
  kind: MepConnectorKind;
  label?: string;
  position: ExprVec3;
  normal: ExprVec3;
  diameterMeters?: NumericExpr;
  voltage?: NumericExpr;
  apparentLoadVA?: NumericExpr;
  visibilityParamId?: string;
  when?: ConditionExpr;
}

export interface CustomTemplateIdentitySpec {
  /** Supports `${expr}` interpolation. */
  typeName?: string;
  /** Supports `${expr}` interpolation. */
  description?: string;
  /** Supports `${expr}` interpolation. */
  typeComments?: string;
  manufacturer?: string;
  modelCode?: string;
  keynote?: string;
  classificationCode?: string;
  unitCost?: number;
  url?: string;
}

export interface CustomTemplateSpecV1 {
  schemaVersion: typeof CUSTOM_TEMPLATE_SCHEMA_VERSION;
  id: string;
  version: number;
  label: Record<Language, string>;
  description: Record<Language, string>;
  environment?: TemplateEnvironment;
  tags?: string[];
  defaultCategory: RevitCategoryId;
  viewportHint?: {
    usageDirection: Vec3;
    frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  };
  params: ParamDescriptor[];
  derivedParams?: DerivedParam[];
  clampRules?: CustomClampRule[];
  variables?: Record<string, NumericExpr>;
  materials: MaterialSpec[];
  parts: CustomPartItem[];
  symbolicLines?: CustomSymbolicLineItem[];
  connectors?: CustomMepConnectorSpec[];
  identity?: CustomTemplateIdentitySpec;
  /** Optional declarative modular bay source so templates built with the Modular Builder reopen visually. */
  modularSpec?: ModularCabinetSpecV1;
}
