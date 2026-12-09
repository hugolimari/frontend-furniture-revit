import {
  clampShininess,
  clampSmoothness,
  getTemplateById,
  IdentityOverride,
  listTemplates,
  MaterialFinishOverride,
  OriginMode,
  ParamValue,
  RevitCategoryId,
  TemplateDefinition,
  WorkspacePresetV1,
} from '../core';

export const WORKSPACE_STORAGE_KEY = 'mueblegen:workspace:v1';

const VALID_ORIGIN_MODES = new Set<OriginMode>(['corner', 'back-center', 'center']);

const VALID_CATEGORIES = new Set<RevitCategoryId>([
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
]);

export function buildDefaultParams(tpl: TemplateDefinition): Record<string, ParamValue> {
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  return raw;
}

export function buildDefaultMaterialsMap(
  tpl: TemplateDefinition
): Record<string, [number, number, number]> {
  const map: Record<string, [number, number, number]> = {};
  for (const m of tpl.defaultMaterials) {
    map[m.id] = [...m.rgb] as [number, number, number];
  }
  return map;
}

export function createDefaultWorkspaceState(): WorkspacePresetV1 {
  const templates = listTemplates();
  const first = templates[0];
  const paramsByTemplate: Record<string, Record<string, ParamValue>> = {};
  const materialsByTemplate: Record<string, Record<string, [number, number, number]>> = {};

  for (const tpl of templates) {
    paramsByTemplate[tpl.id] = buildDefaultParams(tpl);
    materialsByTemplate[tpl.id] = buildDefaultMaterialsMap(tpl);
  }

  return {
    schemaVersion: 1,
    language: 'es',
    unitMode: 'm',
    originMode: 'corner',
    activeTemplateId: first.id,
    categoryOverrides: {},
    identityOverrides: {},
    paramsByTemplate,
    materialsByTemplate,
    materialFinishesByTemplate: {},
  };
}

function isValidRgbTuple(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((c) => typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 255)
  );
}

export function sanitizeWorkspacePreset(raw: unknown): WorkspacePresetV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return null;
  }

  const defaults = createDefaultWorkspaceState();
  const language = obj.language === 'en' ? 'en' : 'es';
  const unitMode = obj.unitMode === 'mm' ? 'mm' : 'm';
  const originMode: OriginMode =
    typeof obj.originMode === 'string' && VALID_ORIGIN_MODES.has(obj.originMode as OriginMode)
      ? (obj.originMode as OriginMode)
      : 'corner';

  const activeTemplateId =
    typeof obj.activeTemplateId === 'string' && getTemplateById(obj.activeTemplateId)
      ? obj.activeTemplateId
      : defaults.activeTemplateId;

  const categoryOverrides: Partial<Record<string, RevitCategoryId>> = {};
  if (obj.categoryOverrides && typeof obj.categoryOverrides === 'object' && !Array.isArray(obj.categoryOverrides)) {
    for (const [tid, cat] of Object.entries(obj.categoryOverrides as Record<string, unknown>)) {
      if (getTemplateById(tid) && typeof cat === 'string' && VALID_CATEGORIES.has(cat as RevitCategoryId)) {
        categoryOverrides[tid] = cat as RevitCategoryId;
      }
    }
  }

  const identityOverrides: Partial<Record<string, IdentityOverride>> = {};
  if (
    obj.identityOverrides &&
    typeof obj.identityOverrides === 'object' &&
    !Array.isArray(obj.identityOverrides)
  ) {
    for (const [tid, entry] of Object.entries(obj.identityOverrides as Record<string, unknown>)) {
      if (!getTemplateById(tid) || !entry || typeof entry !== 'object' || Array.isArray(entry)) {
        continue;
      }
      const rec = entry as Record<string, unknown>;
      const cleaned: IdentityOverride = {};
      if (typeof rec.typeName === 'string' && rec.typeName.trim().length > 0) {
        cleaned.typeName = rec.typeName.trim();
      }
      if (typeof rec.description === 'string' && rec.description.trim().length > 0) {
        cleaned.description = rec.description.trim();
      }
      if (typeof rec.typeComments === 'string' && rec.typeComments.trim().length > 0) {
        cleaned.typeComments = rec.typeComments.trim();
      }
      if (cleaned.typeName || cleaned.description || cleaned.typeComments) {
        identityOverrides[tid] = cleaned;
      }
    }
  }

  const paramsByTemplate = { ...defaults.paramsByTemplate };
  if (obj.paramsByTemplate && typeof obj.paramsByTemplate === 'object' && !Array.isArray(obj.paramsByTemplate)) {
    for (const [tid, pObj] of Object.entries(obj.paramsByTemplate as Record<string, unknown>)) {
      const tpl = getTemplateById(tid);
      if (!tpl || !pObj || typeof pObj !== 'object' || Array.isArray(pObj)) continue;

      const merged: Record<string, ParamValue> = { ...defaults.paramsByTemplate[tid] };
      for (const desc of tpl.params) {
        const candidate = (pObj as Record<string, unknown>)[desc.id];
        if (desc.kind === 'number' && typeof candidate === 'number' && Number.isFinite(candidate)) {
          merged[desc.id] = candidate;
        } else if (desc.kind === 'boolean' && typeof candidate === 'boolean') {
          merged[desc.id] = candidate;
        } else if (
          desc.kind === 'enum' &&
          typeof candidate === 'string' &&
          desc.options?.some((o) => o.value === candidate)
        ) {
          merged[desc.id] = candidate;
        }
      }
      // Run non-destructive validation/clamping check without overwriting raw valid requests
      tpl.resolveParams(merged);
      paramsByTemplate[tid] = merged;
    }
  }

  const materialFinishesByTemplate: Partial<
    Record<string, Record<string, MaterialFinishOverride>>
  > = {};
  const materialsByTemplate = { ...defaults.materialsByTemplate };
  if (
    obj.materialsByTemplate &&
    typeof obj.materialsByTemplate === 'object' &&
    !Array.isArray(obj.materialsByTemplate)
  ) {
    for (const [tid, mObj] of Object.entries(obj.materialsByTemplate as Record<string, unknown>)) {
      const tpl = getTemplateById(tid);
      if (!tpl || !mObj || typeof mObj !== 'object' || Array.isArray(mObj)) continue;
      const mergedMats: Record<string, [number, number, number]> = {
        ...defaults.materialsByTemplate[tid],
      };
      for (const mat of tpl.defaultMaterials) {
        const candidate = (mObj as Record<string, unknown>)[mat.id];
        if (isValidRgbTuple(candidate)) {
          mergedMats[mat.id] = [
            Math.round(candidate[0]),
            Math.round(candidate[1]),
            Math.round(candidate[2]),
          ];
        } else if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          const rec = candidate as Record<string, unknown>;
          if (isValidRgbTuple(rec.rgb)) {
            mergedMats[mat.id] = [
              Math.round(rec.rgb[0]),
              Math.round(rec.rgb[1]),
              Math.round(rec.rgb[2]),
            ];
          }
          const fin: MaterialFinishOverride = {};
          if (typeof rec.shininess === 'number' && Number.isFinite(rec.shininess)) {
            fin.shininess = clampShininess(rec.shininess);
          }
          if (typeof rec.smoothness === 'number' && Number.isFinite(rec.smoothness)) {
            fin.smoothness = clampSmoothness(rec.smoothness);
          }
          if (fin.shininess !== undefined || fin.smoothness !== undefined) {
            materialFinishesByTemplate[tid] = {
              ...(materialFinishesByTemplate[tid] ?? {}),
              [mat.id]: fin,
            };
          }
        }
      }
      materialsByTemplate[tid] = mergedMats;
    }
  }

  if (
    obj.materialFinishesByTemplate &&
    typeof obj.materialFinishesByTemplate === 'object' &&
    !Array.isArray(obj.materialFinishesByTemplate)
  ) {
    for (const [tid, fObj] of Object.entries(
      obj.materialFinishesByTemplate as Record<string, unknown>
    )) {
      const tpl = getTemplateById(tid);
      if (!tpl || !fObj || typeof fObj !== 'object' || Array.isArray(fObj)) continue;
      const cleanedForTpl: Record<string, MaterialFinishOverride> = {
        ...(materialFinishesByTemplate[tid] ?? {}),
      };
      for (const mat of tpl.defaultMaterials) {
        const entry = (fObj as Record<string, unknown>)[mat.id];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const rec = entry as Record<string, unknown>;
        const fin: MaterialFinishOverride = {};
        if (typeof rec.shininess === 'number' && Number.isFinite(rec.shininess)) {
          fin.shininess = clampShininess(rec.shininess);
        }
        if (typeof rec.smoothness === 'number' && Number.isFinite(rec.smoothness)) {
          fin.smoothness = clampSmoothness(rec.smoothness);
        }
        if (fin.shininess !== undefined || fin.smoothness !== undefined) {
          cleanedForTpl[mat.id] = fin;
        }
      }
      if (Object.keys(cleanedForTpl).length > 0) {
        materialFinishesByTemplate[tid] = cleanedForTpl;
      }
    }
  }

  return {
    schemaVersion: 1,
    language,
    unitMode,
    originMode,
    activeTemplateId,
    categoryOverrides,
    identityOverrides,
    paramsByTemplate,
    materialsByTemplate,
    materialFinishesByTemplate,
  };
}

export function loadWorkspaceState(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): WorkspacePresetV1 {
  if (!storage) return createDefaultWorkspaceState();
  try {
    const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return createDefaultWorkspaceState();
    const parsed = JSON.parse(raw);
    return sanitizeWorkspacePreset(parsed) ?? createDefaultWorkspaceState();
  } catch {
    return createDefaultWorkspaceState();
  }
}

export function saveWorkspaceState(
  state: WorkspacePresetV1,
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
