import { afterEach, describe, expect, it } from 'vitest';
import {
  customCredenzaAlistonadaSpec,
  customMesaEsculturalSpec,
  listTemplates,
  serializeCustomTemplateSpec,
} from '../../core';
import {
  createBlankCustomTemplateSpec,
  CUSTOM_TEMPLATES_STORAGE_KEY,
  duplicateCustomTemplateSpec,
  importCustomTemplateJsonText,
  listAllTemplates,
  loadCustomTemplateSpecs,
  resolveTemplateById,
  saveCustomTemplateSpecs,
  setActiveCustomTemplates,
} from '../customTemplates';
import { parseImportedPresetJson } from '../presets';
import { buildDefaultParams, createDefaultWorkspaceState, sanitizeWorkspacePreset } from '../storage';
import { buildShareableUrl, hydrateWorkspaceFromShareHash } from '../urlShare';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

describe('Part 9B — Custom Templates Storage, Registry, Presets & Shareable URL Service', () => {
  afterEach(() => {
    setActiveCustomTemplates([]);
  });

  it('persists custom templates in localStorage, tolerates corrupt JSON/entries, and keeps native listTemplates() at 13', () => {
    const storage = new MemoryStorage();

    // Corrupt raw JSON returns [] safely
    storage.setItem(CUSTOM_TEMPLATES_STORAGE_KEY, '{corrupt-json');
    expect(loadCustomTemplateSpecs(storage)).toEqual([]);

    // Mixed array containing valid spec, corrupt spec, and native ID collision
    const nativeCollision = structuredClone(customCredenzaAlistonadaSpec);
    nativeCollision.id = 'estanteria';
    const brokenBrep = structuredClone(customCredenzaAlistonadaSpec);
    brokenBrep.id = 'custom_broken_brep';
    if (brokenBrep.parts[0].kind === 'box') {
      brokenBrep.parts[0].x2 = 0; // 0m width -> B-Rep invalid
    }

    storage.setItem(
      CUSTOM_TEMPLATES_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        specs: [
          customCredenzaAlistonadaSpec,
          { bad: true },
          nativeCollision,
          brokenBrep,
          customMesaEsculturalSpec,
        ],
      })
    );

    const loaded = loadCustomTemplateSpecs(storage);
    expect(loaded.map((s) => s.id)).toEqual([
      'custom_credenza_alistonada',
      'custom_mesa_escultural',
    ]);

    // Save & reload round-trip
    expect(saveCustomTemplateSpecs(loaded, storage)).toBe(true);
    expect(loadCustomTemplateSpecs(storage).map((s) => s.id)).toEqual([
      'custom_credenza_alistonada',
      'custom_mesa_escultural',
    ]);

    // Register in active runtime registry -> listAllTemplates includes 13 native + 2 custom = 15
    setActiveCustomTemplates(loaded);
    expect(listTemplates()).toHaveLength(13);
    expect(listAllTemplates()).toHaveLength(15);
    expect(resolveTemplateById('custom_credenza_alistonada')?.label.es).toContain('Credenza');
    expect(resolveTemplateById('estanteria')?.id).toBe('estanteria');
  });

  it('creates blank starter templates, duplicates examples cleanly, and imports/validates .json with auto-rename on collision', () => {
    const blank = createBlankCustomTemplateSpec(new Set());
    expect(blank.id).toBe('custom_mueble');
    expect(blank.parts.length).toBeGreaterThanOrEqual(3);

    const dup = duplicateCustomTemplateSpec(customCredenzaAlistonadaSpec, new Set([blank.id]));
    expect(dup.id).toBe('custom_credenza_alistonada_copia');
    expect(dup.label.en).toContain('(Copy)');

    // Export -> Import round-trip
    const json = serializeCustomTemplateSpec(dup, true);
    const importedFresh = importCustomTemplateJsonText(json, new Set());
    expect(importedFresh.ok).toBe(true);
    if (importedFresh.ok) {
      expect(importedFresh.spec.id).toBe(dup.id);
      expect(importedFresh.renamedFrom).toBeUndefined();
    }

    // Re-importing with existing ID auto-renames without overwriting
    const importedCollision = importCustomTemplateJsonText(json, new Set([dup.id]));
    expect(importedCollision.ok).toBe(true);
    if (importedCollision.ok) {
      expect(importedCollision.renamedFrom).toBe(dup.id);
      expect(importedCollision.spec.id).toBe(`${dup.id}_2`);
    }

    // Invalid JSON rejected with typed CustomTemplateValidationError
    const bad = importCustomTemplateJsonText('{"schemaVersion": 99}');
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe('UNSUPPORTED_SCHEMA_VERSION');
    }
  });

  it('integrates custom templates seamlessly into workspace storage, JSON presets, and cross-browser #s=... shareable URLs', () => {
    setActiveCustomTemplates([customCredenzaAlistonadaSpec]);
    const customTpl = resolveTemplateById(customCredenzaAlistonadaSpec.id)!;

    const ws = createDefaultWorkspaceState();
    ws.activeTemplateId = customTpl.id;
    ws.language = 'en';
    ws.paramsByTemplate[customTpl.id] = {
      ...buildDefaultParams(customTpl),
      ancho_total: 2.2,
      alto_total: 1.05,
      num_repisas: 3,
      Mostrar_Fondo: false,
    };
    ws.materialsByTemplate[customTpl.id] = {
      ...ws.materialsByTemplate[customTpl.id],
      nogal: [90, 60, 40],
    };

    // 1. Storage sanitizer preserves active custom template & parameters
    const sanitized = sanitizeWorkspacePreset(ws);
    expect(sanitized?.activeTemplateId).toBe(customTpl.id);
    expect(sanitized?.paramsByTemplate[customTpl.id].ancho_total).toBe(2.2);
    expect(sanitized?.paramsByTemplate[customTpl.id].num_repisas).toBe(3);

    // 2. Presets import preserves custom template
    const presetRes = parseImportedPresetJson(JSON.stringify(ws));
    expect(presetRes.ok).toBe(true);
    if (presetRes.ok) {
      expect(presetRes.preset.activeTemplateId).toBe(customTpl.id);
      expect(presetRes.preset.paramsByTemplate[customTpl.id].Mostrar_Fondo).toBe(false);
    }

    // 3. Shareable URL embeds custom spec and hydrates even into a clean browser with EMPTY custom registry!
    const shareUrl = buildShareableUrl(ws, 'https://kubicbim.local/');
    setActiveCustomTemplates([]); // simulate brand-new browser with zero saved custom templates

    const hydrated = hydrateWorkspaceFromShareHash(shareUrl);
    expect(hydrated.status).toBe('ok');
    if (hydrated.status === 'ok') {
      expect(hydrated.customTemplateSpec?.id).toBe(customTpl.id);
      expect(hydrated.preset.activeTemplateId).toBe(customTpl.id);
      expect(hydrated.preset.language).toBe('en');
      expect(hydrated.preset.paramsByTemplate[customTpl.id].ancho_total).toBe(2.2);
      expect(hydrated.preset.paramsByTemplate[customTpl.id].num_repisas).toBe(3);
      expect(hydrated.preset.materialsByTemplate[customTpl.id].nogal).toEqual([90, 60, 40]);
    }
  });
});
