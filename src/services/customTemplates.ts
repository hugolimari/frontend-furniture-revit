import {
  clearTemplateThumbnailCache,
  compileCustomTemplate,
  compileModularCabinetToCustomSpec,
  createModularArchetypePreset,
  CUSTOM_TEMPLATE_SCHEMA_VERSION,
  CustomTemplateSpecV1,
  CustomTemplateValidationError,
  getTemplateById,
  listTemplates,
  ModularCabinetArchetype,
  parseCustomTemplateJson,
  serializeCustomTemplateSpec,
  TemplateDefinition,
  validateCustomTemplateSpec,
} from '../core';

export const CUSTOM_TEMPLATES_STORAGE_KEY = 'mueblegen:custom-templates:v1';
export const CUSTOM_BUILDER_DRAFT_STORAGE_KEY = 'mueblegen:custom-builder-draft:v1';

interface StoredCustomTemplatesV1 {
  schemaVersion: 1;
  specs: CustomTemplateSpecV1[];
}

interface StoredCustomBuilderDraftV1 {
  schemaVersion: 1;
  spec: CustomTemplateSpecV1;
  updatedAt: number;
}

export interface CustomTemplateEntry {
  spec: CustomTemplateSpecV1;
  template: TemplateDefinition;
}

export type ImportCustomTemplateResult =
  | {
      ok: true;
      spec: CustomTemplateSpecV1;
      template: TemplateDefinition;
      renamedFrom?: string;
    }
  | {
      ok: false;
      error: CustomTemplateValidationError;
    };

let activeCustomEntries: CustomTemplateEntry[] = [];

export function isNativeTemplateId(id: string): boolean {
  return Boolean(getTemplateById(id));
}

export function generateUniqueCustomTemplateId(
  baseId: string,
  existingIds: ReadonlySet<string>
): string {
  const cleanedBase = baseId
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^[^A-Za-z]+/, 'custom_')
    .slice(0, 52);
  const safeBase = cleanedBase.length > 0 ? cleanedBase : 'custom_mueble';

  if (!existingIds.has(safeBase) && !isNativeTemplateId(safeBase)) {
    return safeBase;
  }

  for (let i = 2; i < 10_000; i++) {
    const candidate = `${safeBase}_${i}`.slice(0, 64);
    if (!existingIds.has(candidate) && !isNativeTemplateId(candidate)) {
      return candidate;
    }
  }
  return `custom_${Date.now().toString(36)}`;
}

/**
 * Creates a clean, B-Rep-valid starter modular custom template compiled from one of the
 * 6 architectural archetypes (default: `base_cabinet`) with `modularSpec` attached.
 */
export function createDefaultModularCustomSpec(
  existingIds: ReadonlySet<string> = new Set(),
  archetype: ModularCabinetArchetype = 'base_cabinet'
): CustomTemplateSpecV1 {
  const id = generateUniqueCustomTemplateId(`modular_${archetype}`, existingIds);
  const modular = createModularArchetypePreset(archetype, id);
  return compileModularCabinetToCustomSpec(modular);
}

/**
 * Creates a clean, B-Rep-valid starter custom template ("from scratch") with
 * width/depth/height/thickness parameters, a wooden material, and a simple cabinet/block.
 */
export function createBlankCustomTemplateSpec(
  existingIds: ReadonlySet<string> = new Set()
): CustomTemplateSpecV1 {
  const id = generateUniqueCustomTemplateId('custom_mueble', existingIds);
  return validateCustomTemplateSpec({
    schemaVersion: CUSTOM_TEMPLATE_SCHEMA_VERSION,
    id,
    version: 1,
    label: {
      es: 'Mi Plantilla Paramétrica',
      en: 'My Parametric Template',
    },
    description: {
      es: 'Plantilla paramétrica personalizada creada en KubicBIM.',
      en: 'Custom parametric template created in KubicBIM.',
    },
    environment: 'hogar',
    tags: ['custom', 'propia'],
    defaultCategory: 'OST_Furniture',
    viewportHint: {
      usageDirection: [-0.65, -1.0, 0.55],
      frontSideLabel: '-Y',
    },
    params: [
      {
        id: 'ancho',
        kind: 'number',
        label: { es: 'Ancho', en: 'Width' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Ancho',
        defaultValue: 1.2,
        min: 0.4,
        max: 3.0,
        step: 0.05,
      },
      {
        id: 'profundidad',
        kind: 'number',
        label: { es: 'Profundidad', en: 'Depth' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Profundidad',
        defaultValue: 0.5,
        min: 0.25,
        max: 1.2,
        step: 0.05,
      },
      {
        id: 'alto',
        kind: 'number',
        label: { es: 'Alto', en: 'Height' },
        group: { es: 'Dimensiones', en: 'Dimensions' },
        revitBinding: 'info_length',
        revitName: 'Info_Alto',
        defaultValue: 0.78,
        min: 0.35,
        max: 2.4,
        step: 0.02,
      },
      {
        id: 'espesor',
        kind: 'number',
        label: { es: 'Espesor tablero', en: 'Board thickness' },
        group: { es: 'Construcción', en: 'Construction' },
        revitBinding: 'structural',
        defaultValue: 0.025,
        min: 0.015,
        max: 0.06,
        step: 0.005,
      },
    ],
    clampRules: [
      {
        paramId: 'ancho',
        minExpr: 'max(0.3, 2 * espesor + 0.1)',
        maxExpr: 5.0,
        code: 'CLAMP_WIDTH',
      },
      {
        paramId: 'alto',
        minExpr: 'max(0.2, 2 * espesor + 0.1)',
        maxExpr: 3.0,
        code: 'CLAMP_HEIGHT',
      },
    ],
    variables: {
      z_techo_int: 'alto - espesor',
    },
    materials: [
      {
        id: 'madera',
        revitName: 'Madera Roble - Estructura',
        label: { es: 'Estructura madera', en: 'Oak wood structure' },
        rgb: [176, 134, 92],
        shininess: 45,
        smoothness: 58,
      },
    ],
    parts: [
      {
        kind: 'box',
        id: 'costado_izq',
        materialId: 'madera',
        partRole: 'panel',
        subcategory: 'Estructura',
        x1: 0,
        y1: 0,
        x2: 'espesor',
        y2: 'profundidad',
        zIni: 0,
        zFin: 'z_techo_int',
      },
      {
        kind: 'box',
        id: 'costado_der',
        materialId: 'madera',
        partRole: 'panel',
        subcategory: 'Estructura',
        x1: 'ancho - espesor',
        y1: 0,
        x2: 'ancho',
        y2: 'profundidad',
        zIni: 0,
        zFin: 'z_techo_int',
      },
      {
        kind: 'box',
        id: 'cubierta_superior',
        materialId: 'madera',
        partRole: 'panel',
        subcategory: 'Cubierta',
        x1: 0,
        y1: 0,
        x2: 'ancho',
        y2: 'profundidad',
        zIni: 'z_techo_int',
        zFin: 'alto',
      },
    ],
    symbolicLines: [
      {
        kind: 'line',
        id: 'sym_frente',
        x1: 0,
        y1: -0.04,
        x2: 'ancho',
        y2: -0.04,
        z: 0,
        subcategory: 'Simbologia_2D',
      },
    ],
    identity: {
      typeName: 'Mueble Custom ${ancho}x${profundidad}x${alto}m',
      description: 'Plantilla paramétrica personalizada (${ancho}x${profundidad}x${alto}m)',
      typeComments: 'Generado por KubicBIM CustomTemplateSpecV1 para Revit 2024–2027',
    },
  });
}

export function duplicateCustomTemplateSpec(
  source: CustomTemplateSpecV1,
  existingIds: ReadonlySet<string> = new Set()
): CustomTemplateSpecV1 {
  const cloned = structuredClone(source);
  const newId = generateUniqueCustomTemplateId(`${source.id}_copia`, existingIds);
  cloned.id = newId;
  cloned.version = 1;
  cloned.label = {
    es: `${source.label.es} (Copia)`,
    en: `${source.label.en} (Copy)`,
  };
  if (cloned.modularSpec) {
    cloned.modularSpec = {
      ...cloned.modularSpec,
      id: newId,
      label: { ...cloned.label },
    };
  }
  return validateCustomTemplateSpec(cloned);
}

/**
 * Compiles and validates a list of specs, silently skipping corrupt/invalid or duplicate entries.
 */
export function compileCustomTemplateRegistry(
  rawSpecs: readonly unknown[]
): CustomTemplateEntry[] {
  const entries: CustomTemplateEntry[] = [];
  const seenIds = new Set<string>();

  for (const raw of rawSpecs) {
    try {
      const spec = validateCustomTemplateSpec(raw);
      if (isNativeTemplateId(spec.id) || seenIds.has(spec.id)) {
        continue;
      }
      const template = compileCustomTemplate(spec);
      // Verify default build succeeds so corrupt B-Rep templates never break catalog/thumbnails
      const defaults: Record<string, string | number | boolean> = {};
      for (const p of template.params) defaults[p.id] = p.defaultValue;
      const { resolved } = template.resolveParams(defaults);
      const mats = Object.fromEntries(template.defaultMaterials.map((m) => [m.id, m]));
      template.buildModel(resolved, mats, template.defaultCategory);

      seenIds.add(spec.id);
      entries.push({ spec, template });
    } catch {
      // Skip corrupt or B-Rep-invalid stored custom template without breaking the rest
    }
  }

  return entries;
}

export function loadCustomTemplateSpecs(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): CustomTemplateSpecV1[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(CUSTOM_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    let candidateList: unknown[] = [];
    if (Array.isArray(parsed)) {
      candidateList = parsed;
    } else if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).schemaVersion === 1 &&
      Array.isArray((parsed as Record<string, unknown>).specs)
    ) {
      candidateList = (parsed as StoredCustomTemplatesV1).specs;
    } else {
      return [];
    }
    return compileCustomTemplateRegistry(candidateList).map((e) => e.spec);
  } catch {
    return [];
  }
}

export function saveCustomTemplateSpecs(
  specs: readonly CustomTemplateSpecV1[],
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    const valid = compileCustomTemplateRegistry(specs).map((e) => e.spec);
    const payload: StoredCustomTemplatesV1 = {
      schemaVersion: 1,
      specs: valid,
    };
    storage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function isMinimalDraftSpec(value: unknown): value is CustomTemplateSpecV1 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (obj.schemaVersion !== CUSTOM_TEMPLATE_SCHEMA_VERSION) return false;
  if (typeof obj.id !== 'string') return false;
  if (!obj.label || typeof obj.label !== 'object') return false;
  if (!obj.description || typeof obj.description !== 'object') return false;
  if (!Array.isArray(obj.params) || !Array.isArray(obj.materials) || !Array.isArray(obj.parts)) {
    return false;
  }
  return true;
}

/**
 * Loads the last in-progress builder draft from `localStorage`, intentionally skipping strict
 * schema/expression/B-Rep validation so unfinished drafts with errors are never lost on close/reload.
 */
export function loadCustomBuilderDraft(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): CustomTemplateSpecV1 | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as Partial<StoredCustomBuilderDraftV1>;
    if (record.schemaVersion === 1 && isMinimalDraftSpec(record.spec)) {
      return record.spec;
    }
    if (isMinimalDraftSpec(parsed)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Persists the active builder draft to `localStorage` even when `preview.isValid === false`.
 * Pass `null` to clear any stored draft.
 */
export function saveCustomBuilderDraft(
  spec: CustomTemplateSpecV1 | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    if (spec === null) {
      storage.removeItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY);
      return true;
    }
    const payload: StoredCustomBuilderDraftV1 = {
      schemaVersion: 1,
      spec,
      updatedAt: Date.now(),
    };
    storage.setItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearCustomBuilderDraft(
  storage: Pick<Storage, 'removeItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Synchronizes the in-memory active custom template registry used by storage, presets,
 * URL share hydration, and the unified catalog.
 */
export function setActiveCustomTemplates(
  specs: readonly CustomTemplateSpecV1[]
): CustomTemplateEntry[] {
  activeCustomEntries = compileCustomTemplateRegistry(specs);
  clearTemplateThumbnailCache();
  return [...activeCustomEntries];
}

export function getActiveCustomTemplates(): CustomTemplateEntry[] {
  return [...activeCustomEntries];
}

export function getActiveCustomTemplateSpec(id: string): CustomTemplateSpecV1 | undefined {
  return activeCustomEntries.find((e) => e.spec.id === id)?.spec;
}

export function isCustomTemplateId(id: string): boolean {
  return activeCustomEntries.some((e) => e.spec.id === id);
}

/**
 * Returns the 13 native templates followed by all active user custom templates.
 */
export function listAllTemplates(
  extraCustomTemplates?: readonly TemplateDefinition[]
): TemplateDefinition[] {
  const native = listTemplates();
  const customList = extraCustomTemplates
    ? [...extraCustomTemplates]
    : activeCustomEntries.map((e) => e.template);
  const seen = new Set(native.map((t) => t.id));
  const merged = [...native];
  for (const tpl of customList) {
    if (!seen.has(tpl.id)) {
      seen.add(tpl.id);
      merged.push(tpl);
    }
  }
  return merged;
}

/**
 * Resolves either a native template or an active user custom template by ID.
 */
export function resolveTemplateById(
  id: string,
  extraCustomTemplates?: readonly TemplateDefinition[]
): TemplateDefinition | undefined {
  const native = getTemplateById(id);
  if (native) return native;
  if (extraCustomTemplates) {
    return extraCustomTemplates.find((t) => t.id === id);
  }
  return activeCustomEntries.find((e) => e.template.id === id)?.template;
}

/**
 * Parses and strictly validates a `.json` `CustomTemplateSpecV1` file string for studio sharing.
 * Automatically avoids colliding with native template IDs (and optionally existing custom IDs).
 */
export function importCustomTemplateJsonText(
  rawJson: string,
  existingCustomIds?: ReadonlySet<string>
): ImportCustomTemplateResult {
  const parsed = parseCustomTemplateJson(rawJson);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  let spec = parsed.spec;
  let renamedFrom: string | undefined;

  if (isNativeTemplateId(spec.id) || existingCustomIds?.has(spec.id)) {
    renamedFrom = spec.id;
    const avoid = new Set<string>(existingCustomIds ?? []);
    const newId = generateUniqueCustomTemplateId(spec.id, avoid);
    spec = validateCustomTemplateSpec({
      ...spec,
      id: newId,
      ...(spec.modularSpec ? { modularSpec: { ...spec.modularSpec, id: newId } } : {}),
    });
  }

  try {
    const template = compileCustomTemplate(spec);
    const defaults: Record<string, string | number | boolean> = {};
    for (const p of template.params) defaults[p.id] = p.defaultValue;
    const { resolved } = template.resolveParams(defaults);
    const mats = Object.fromEntries(template.defaultMaterials.map((m) => [m.id, m]));
    template.buildModel(resolved, mats, template.defaultCategory);
    return {
      ok: true,
      spec,
      template,
      ...(renamedFrom ? { renamedFrom } : {}),
    };
  } catch (err) {
    if (err instanceof CustomTemplateValidationError) {
      return { ok: false, error: err };
    }
    return {
      ok: false,
      error: new CustomTemplateValidationError(
        'INVALID_PART',
        'parts',
        err instanceof Error ? err.message : String(err),
        err instanceof Error ? err : undefined
      ),
    };
  }
}

export function exportCustomTemplateJsonFile(spec: CustomTemplateSpecV1): void {
  const json = serializeCustomTemplateSpec(spec, true);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${spec.id}.custom-template.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    URL.revokeObjectURL(url);
  }
}
