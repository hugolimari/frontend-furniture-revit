import { deflateSync, inflateSync } from 'fflate';
import {
  ClampNotice,
  compileCustomTemplate,
  CustomTemplateSpecV1,
  IdentityOverride,
  Language,
  MaterialFinishOverride,
  OriginMode,
  ParamValue,
  RevitCategoryId,
  TemplateDefinition,
  TypeVariantSpec,
  UnitMode,
  validateCustomTemplateSpec,
  WorkspacePresetV1,
} from '../core';
import {
  getActiveCustomTemplateSpec,
  isNativeTemplateId,
  resolveTemplateById,
} from './customTemplates';
import { parseImportedPresetJson } from './presets';
import {
  buildDefaultMaterialsMap,
  buildDefaultParams,
  createDefaultWorkspaceState,
} from './storage';

export const SHARE_HASH_PARAM = 's';
export const MAX_SHARE_HASH_LENGTH = 16_384;
export const MAX_SHARE_DECOMPRESSED_BYTES = 65_536;

export interface SharePayloadV1 {
  v: 1;
  t: string;
  l: Language;
  u: UnitMode;
  o?: OriginMode;
  c?: RevitCategoryId;
  p?: Record<string, ParamValue>;
  m?: Record<string, [number, number, number]>;
  f?: Record<string, MaterialFinishOverride>;
  i?: IdentityOverride;
  tv?: TypeVariantSpec[];
  /** Embedded CustomTemplateSpecV1 when sharing a user-created template across browsers. */
  cs?: CustomTemplateSpecV1;
}

export type ShareHydrationErrorKey =
  | 'share.invalidLink'
  | 'share.unknownTemplate'
  | 'share.tooLarge';

export type ShareHydrationResult =
  | { status: 'none' }
  | {
      status: 'ok';
      preset: WorkspacePresetV1;
      notices: ClampNotice[];
      customTemplateSpec?: CustomTemplateSpecV1;
    }
  | { status: 'error'; errorKey: ShareHydrationErrorKey };

const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const VALID_ORIGIN_MODES = new Set<OriginMode>(['corner', 'back-center', 'center']);
const VALID_CATEGORIES = new Set<RevitCategoryId>([
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function rgbEqual(a: [number, number, number], b: [number, number, number]): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(token: string): Uint8Array | null {
  if (!token || !BASE64URL_REGEX.test(token)) {
    return null;
  }
  const mod = token.length % 4;
  if (mod === 1) {
    return null;
  }
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + (mod === 0 ? '' : '='.repeat(4 - mod));
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Extracts only the active template configuration from the full workspace into a compact
 * versioned share payload (omitting unchanged defaults to keep URLs short).
 */
export function buildActiveSharePayload(
  workspace: WorkspacePresetV1,
  customSpecOverride?: CustomTemplateSpecV1
): SharePayloadV1 {
  const customSpec = customSpecOverride ?? getActiveCustomTemplateSpec(workspace.activeTemplateId);
  const tpl =
    resolveTemplateById(workspace.activeTemplateId) ??
    (customSpec ? compileCustomTemplate(customSpec) : undefined);
  if (!tpl) {
    return {
      v: 1,
      t: workspace.activeTemplateId,
      l: workspace.language,
      u: workspace.unitMode,
    };
  }

  const defaultsParams = buildDefaultParams(tpl);
  const currentParams = workspace.paramsByTemplate[tpl.id] ?? defaultsParams;
  const changedParams: Record<string, ParamValue> = {};
  for (const desc of tpl.params) {
    const val = currentParams[desc.id];
    if (val !== undefined && val !== defaultsParams[desc.id]) {
      changedParams[desc.id] = val;
    }
  }

  const defaultsMats = buildDefaultMaterialsMap(tpl);
  const currentMats = workspace.materialsByTemplate[tpl.id] ?? defaultsMats;
  const changedMats: Record<string, [number, number, number]> = {};
  for (const mat of tpl.defaultMaterials) {
    const rgb = currentMats[mat.id];
    const defRgb = defaultsMats[mat.id];
    if (rgb && defRgb && !rgbEqual(rgb, defRgb)) {
      changedMats[mat.id] = [rgb[0], rgb[1], rgb[2]];
    }
  }

  const finishes = workspace.materialFinishesByTemplate?.[tpl.id];
  const changedFinishes: Record<string, MaterialFinishOverride> = {};
  if (finishes) {
    for (const mat of tpl.defaultMaterials) {
      const fin = finishes[mat.id];
      if (!fin) continue;
      const entry: MaterialFinishOverride = {};
      if (fin.shininess !== undefined && fin.shininess !== mat.shininess) {
        entry.shininess = fin.shininess;
      }
      if (fin.smoothness !== undefined && fin.smoothness !== mat.smoothness) {
        entry.smoothness = fin.smoothness;
      }
      if (entry.shininess !== undefined || entry.smoothness !== undefined) {
        changedFinishes[mat.id] = entry;
      }
    }
  }

  const category = workspace.categoryOverrides[tpl.id];
  const identity = workspace.identityOverrides?.[tpl.id];
  const typeVariants = workspace.typeVariantsByTemplate?.[tpl.id];
  const originMode = workspace.originMode ?? 'corner';

  return {
    v: 1,
    t: tpl.id,
    l: workspace.language === 'en' ? 'en' : 'es',
    u: workspace.unitMode === 'mm' ? 'mm' : 'm',
    ...(originMode !== 'corner' ? { o: originMode } : {}),
    ...(category && category !== tpl.defaultCategory ? { c: category } : {}),
    ...(Object.keys(changedParams).length > 0 ? { p: changedParams } : {}),
    ...(Object.keys(changedMats).length > 0 ? { m: changedMats } : {}),
    ...(Object.keys(changedFinishes).length > 0 ? { f: changedFinishes } : {}),
    ...(identity && Object.keys(identity).length > 0 ? { i: { ...identity } } : {}),
    ...(typeVariants && typeVariants.length > 0 ? { tv: structuredClone(typeVariants) } : {}),
    ...(customSpec ? { cs: validateCustomTemplateSpec(customSpec) } : {}),
  };
}

/**
 * Serializes and compresses the active configuration into a URL hash fragment (`#s=...`).
 */
export function encodeShareHash(workspace: WorkspacePresetV1): string {
  const payload = buildActiveSharePayload(workspace);
  const utf8 = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = deflateSync(utf8, { level: 9 });
  const encoded = bytesToBase64Url(compressed);
  return `#${SHARE_HASH_PARAM}=${encoded}`;
}

/**
 * Builds a complete shareable URL pointing to the current origin/path with `#s=...`.
 */
export function buildShareableUrl(
  workspace: WorkspacePresetV1,
  currentHref: string = typeof window !== 'undefined' ? window.location.href : 'https://mueblegen.local/'
): string {
  const hash = encodeShareHash(workspace);
  try {
    const url = new URL(currentHref);
    url.hash = hash;
    return url.toString();
  } catch {
    const base = currentHref.split('#')[0];
    return `${base}${hash}`;
  }
}

/**
 * Extracts the raw `#s=...` token from a hash string or full URL.
 * Returns `null` when no `s` hash parameter is present.
 */
export function extractShareTokenFromHash(hashOrUrl: string): string | null {
  if (!hashOrUrl) return null;
  let fragment = hashOrUrl;
  const hashIdx = hashOrUrl.indexOf('#');
  if (hashIdx >= 0) {
    fragment = hashOrUrl.slice(hashIdx + 1);
  } else if (!hashOrUrl.includes('=')) {
    return null;
  }

  if (!fragment) return null;
  const params = new URLSearchParams(fragment);
  if (!params.has(SHARE_HASH_PARAM)) {
    return null;
  }
  return params.get(SHARE_HASH_PARAM) ?? '';
}

/**
 * Safely decodes, decompresses, validates (via `presets.ts` + `resolveParams()`), and
 * hydrates a shared URL hash (`#s=...`) without crashing on corrupted or tampered hashes.
 */
export function hydrateWorkspaceFromShareHash(
  hashOrUrl: string,
  baseWorkspace?: WorkspacePresetV1
): ShareHydrationResult {
  const token = extractShareTokenFromHash(hashOrUrl);
  if (token === null) {
    return { status: 'none' };
  }
  if (token.length === 0) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (token.length > MAX_SHARE_HASH_LENGTH) {
    return { status: 'error', errorKey: 'share.tooLarge' };
  }

  const compressed = base64UrlToBytes(token);
  if (!compressed || compressed.length === 0) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  let jsonStr: string;
  try {
    const inflated = inflateSync(compressed);
    if (inflated.byteLength === 0 || inflated.byteLength > MAX_SHARE_DECOMPRESSED_BYTES) {
      return { status: 'error', errorKey: 'share.tooLarge' };
    }
    jsonStr = new TextDecoder('utf-8', { fatal: true }).decode(inflated);
  } catch {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(jsonStr);
  } catch {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  if (!isPlainObject(raw) || raw.v !== 1 || typeof raw.t !== 'string') {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  let embeddedCustomSpec: CustomTemplateSpecV1 | undefined;
  let extraCustomTemplates: TemplateDefinition[] | undefined;

  if (raw.cs !== undefined) {
    if (!isPlainObject(raw.cs)) {
      return { status: 'error', errorKey: 'share.invalidLink' };
    }
    try {
      const validated = validateCustomTemplateSpec(raw.cs);
      if (isNativeTemplateId(validated.id) || validated.id !== raw.t) {
        return { status: 'error', errorKey: 'share.invalidLink' };
      }
      const compiled = compileCustomTemplate(validated);
      embeddedCustomSpec = validated;
      extraCustomTemplates = [compiled];
    } catch {
      return { status: 'error', errorKey: 'share.invalidLink' };
    }
  }

  const tpl = resolveTemplateById(raw.t, extraCustomTemplates);
  if (!tpl) {
    return { status: 'error', errorKey: 'share.unknownTemplate' };
  }

  // Reject structurally corrupted optional fields instead of silently swallowing junk
  if (raw.l !== undefined && raw.l !== 'es' && raw.l !== 'en') {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.u !== undefined && raw.u !== 'm' && raw.u !== 'mm') {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.o !== undefined && (typeof raw.o !== 'string' || !VALID_ORIGIN_MODES.has(raw.o as OriginMode))) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.c !== undefined && (typeof raw.c !== 'string' || !VALID_CATEGORIES.has(raw.c as RevitCategoryId))) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.p !== undefined && !isPlainObject(raw.p)) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.m !== undefined && !isPlainObject(raw.m)) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.f !== undefined && !isPlainObject(raw.f)) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.i !== undefined && !isPlainObject(raw.i)) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }
  if (raw.tv !== undefined && !Array.isArray(raw.tv)) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  // Validate active template slice through the exact presets.ts + resolveParams() pipeline
  const cleanCandidate = createDefaultWorkspaceState(extraCustomTemplates);
  cleanCandidate.activeTemplateId = tpl.id;
  cleanCandidate.language = raw.l === 'en' ? 'en' : 'es';
  cleanCandidate.unitMode = raw.u === 'mm' ? 'mm' : 'm';
  cleanCandidate.originMode = (raw.o as OriginMode | undefined) ?? 'corner';

  if (raw.c) {
    cleanCandidate.categoryOverrides[tpl.id] = raw.c as RevitCategoryId;
  }
  if (raw.p) {
    cleanCandidate.paramsByTemplate[tpl.id] = {
      ...buildDefaultParams(tpl),
      ...(raw.p as Record<string, ParamValue>),
    };
  }
  if (raw.m) {
    cleanCandidate.materialsByTemplate[tpl.id] = {
      ...buildDefaultMaterialsMap(tpl),
      ...(raw.m as Record<string, [number, number, number]>),
    };
  }
  if (raw.f) {
    cleanCandidate.materialFinishesByTemplate = {
      [tpl.id]: raw.f as Record<string, MaterialFinishOverride>,
    };
  }
  if (raw.i) {
    cleanCandidate.identityOverrides = {
      [tpl.id]: raw.i as IdentityOverride,
    };
  }
  if (raw.tv) {
    cleanCandidate.typeVariantsByTemplate = {
      [tpl.id]: raw.tv as TypeVariantSpec[],
    };
  }

  const parsed = parseImportedPresetJson(JSON.stringify(cleanCandidate), extraCustomTemplates);
  if (!parsed.ok) {
    return { status: 'error', errorKey: 'share.invalidLink' };
  }

  if (!baseWorkspace) {
    return {
      status: 'ok',
      preset: parsed.preset,
      notices: parsed.notices,
      ...(embeddedCustomSpec ? { customTemplateSpec: embeddedCustomSpec } : {}),
    };
  }

  // Merge validated active template config onto the user's base workspace
  const mergedCategoryOverrides = { ...baseWorkspace.categoryOverrides };
  if (parsed.preset.categoryOverrides[tpl.id]) {
    mergedCategoryOverrides[tpl.id] = parsed.preset.categoryOverrides[tpl.id];
  } else {
    delete mergedCategoryOverrides[tpl.id];
  }

  const mergedIdentityOverrides = { ...(baseWorkspace.identityOverrides ?? {}) };
  if (parsed.preset.identityOverrides?.[tpl.id]) {
    mergedIdentityOverrides[tpl.id] = parsed.preset.identityOverrides[tpl.id];
  } else {
    delete mergedIdentityOverrides[tpl.id];
  }

  const mergedFinishes = { ...(baseWorkspace.materialFinishesByTemplate ?? {}) };
  if (parsed.preset.materialFinishesByTemplate?.[tpl.id]) {
    mergedFinishes[tpl.id] = parsed.preset.materialFinishesByTemplate[tpl.id];
  } else {
    delete mergedFinishes[tpl.id];
  }

  const mergedTypeVariants = { ...(baseWorkspace.typeVariantsByTemplate ?? {}) };
  if (parsed.preset.typeVariantsByTemplate?.[tpl.id]) {
    mergedTypeVariants[tpl.id] = parsed.preset.typeVariantsByTemplate[tpl.id];
  } else {
    delete mergedTypeVariants[tpl.id];
  }

  const mergedWorkspace: WorkspacePresetV1 = {
    ...baseWorkspace,
    schemaVersion: 1,
    activeTemplateId: tpl.id,
    language: parsed.preset.language,
    unitMode: parsed.preset.unitMode,
    originMode: parsed.preset.originMode,
    categoryOverrides: mergedCategoryOverrides,
    identityOverrides: mergedIdentityOverrides,
    paramsByTemplate: {
      ...baseWorkspace.paramsByTemplate,
      [tpl.id]: parsed.preset.paramsByTemplate[tpl.id],
    },
    materialsByTemplate: {
      ...baseWorkspace.materialsByTemplate,
      [tpl.id]: parsed.preset.materialsByTemplate[tpl.id],
    },
    materialFinishesByTemplate: mergedFinishes,
    typeVariantsByTemplate: mergedTypeVariants,
  };

  return {
    status: 'ok',
    preset: mergedWorkspace,
    notices: parsed.notices,
    ...(embeddedCustomSpec ? { customTemplateSpec: embeddedCustomSpec } : {}),
  };
}
