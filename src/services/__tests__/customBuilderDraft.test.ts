import { describe, expect, it } from 'vitest';
import { evaluateCustomTemplatePreview } from '../../core';
import {
  clearCustomBuilderDraft,
  createBlankCustomTemplateSpec,
  CUSTOM_BUILDER_DRAFT_STORAGE_KEY,
  loadCustomBuilderDraft,
  saveCustomBuilderDraft,
} from '../customTemplates';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Part 2 Services — Resilient Custom Builder Draft Autosave', () => {
  it('persists and restores valid drafts under mueblegen:custom-builder-draft:v1', () => {
    const storage = createMemoryStorage();
    const blank = createBlankCustomTemplateSpec();
    blank.label = { es: 'Borrador Estudio', en: 'Borrador Estudio' };

    expect(saveCustomBuilderDraft(blank, storage)).toBe(true);
    expect(storage.getItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY)).not.toBeNull();

    const loaded = loadCustomBuilderDraft(storage);
    expect(loaded).not.toBeNull();
    expect(loaded?.id).toBe(blank.id);
    expect(loaded?.label.es).toBe('Borrador Estudio');

    expect(clearCustomBuilderDraft(storage)).toBe(true);
    expect(loadCustomBuilderDraft(storage)).toBeNull();
  });

  it('persists and restores invalid drafts (broken formulas / B-Rep errors) without data loss', () => {
    const storage = createMemoryStorage();
    const broken = createBlankCustomTemplateSpec();
    if (broken.parts[0].kind === 'box') {
      broken.parts[0].x2 = 'variable_no_existe * 2';
    }
    const preview = evaluateCustomTemplatePreview(broken);
    expect(preview.isValid).toBe(false);

    expect(saveCustomBuilderDraft(broken, storage)).toBe(true);
    const restored = loadCustomBuilderDraft(storage);
    expect(restored).not.toBeNull();
    expect(restored?.parts[0].kind === 'box' ? restored.parts[0].x2 : '').toBe(
      'variable_no_existe * 2'
    );
  });

  it('safely returns null on corrupt or incompatible localStorage payloads', () => {
    const storage = createMemoryStorage();
    storage.setItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY, '{broken json');
    expect(loadCustomBuilderDraft(storage)).toBeNull();

    storage.setItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY, JSON.stringify({ schemaVersion: 99, spec: {} }));
    expect(loadCustomBuilderDraft(storage)).toBeNull();
  });
});
