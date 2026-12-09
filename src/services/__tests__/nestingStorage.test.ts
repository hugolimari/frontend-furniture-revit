import { describe, expect, it } from 'vitest';
import {
  createDefaultCuttingStudioState,
  loadCuttingStudioState,
  NESTING_SETTINGS_STORAGE_KEY,
  sanitizeCuttingStudioState,
  saveCuttingStudioState,
} from '../nestingStorage';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('nestingStorage localStorage persistence & sanitization', () => {
  it('saves and reloads editable commercial sheets, nesting params, and unit prices', () => {
    const storage = createMemoryStorage();
    const state = createDefaultCuttingStudioState();
    state.nesting.kerfMm = 3.5;
    state.nesting.trimMm = 15;
    state.nesting.algorithm = 'guillotine';
    state.nesting.edgeBandWastePct = 12;
    state.nesting.respectGrainByMaterial = { estructura: false };
    state.nesting.sheetCatalog.push({
      id: 'sheet_custom_2500x1250',
      name: { es: 'MDF 2500×1250', en: 'MDF 2500×1250' },
      lengthMm: 2500,
      widthMm: 1250,
      isCustom: true,
    });
    state.nesting.defaultSheetId = 'sheet_custom_2500x1250';
    state.pricing.currency = 'EUR';
    state.pricing.defaultSheetPrice = 72.5;
    state.pricing.sheetPriceByGroupKey['estructura::25'] = 89.9;
    state.pricing.edgeBand20PricePerM = 1.95;
    state.pricing.hardwareUnitPrices.hinges = 4.25;
    state.pricing.laborAndOverheadPct = 18;

    expect(saveCuttingStudioState(state, storage)).toBe(true);
    const loaded = loadCuttingStudioState(storage);
    expect(loaded).toEqual(state);
  });

  it('safely recovers from corrupt JSON, negative prices, and out-of-range dimensions', () => {
    const storage = createMemoryStorage();
    storage.setItem(NESTING_SETTINGS_STORAGE_KEY, '{corrupt json!!!');
    expect(loadCuttingStudioState(storage)).toEqual(createDefaultCuttingStudioState());

    const sanitized = sanitizeCuttingStudioState({
      schemaVersion: 1,
      nesting: {
        sheetCatalog: [
          { id: 'tiny', name: 'Tiny', lengthMm: 50, widthMm: 99999, isCustom: true },
        ],
        defaultSheetId: 'nonexistent',
        kerfMm: -5,
        trimMm: 500,
        algorithm: 'unknown_alg',
        edgeBandWastePct: -10,
      },
      pricing: {
        currency: 'INVALID',
        defaultSheetPrice: -100,
        edgeBand045PricePerM: Number.NaN,
        hardwareUnitPrices: { pulls: -4, hinges: 5.5 },
        laborAndOverheadPct: 999,
      },
    });

    expect(sanitized.nesting.sheetCatalog[0].lengthMm).toBe(300);
    expect(sanitized.nesting.sheetCatalog[0].widthMm).toBe(6000);
    expect(sanitized.nesting.defaultSheetId).toBe('tiny');
    expect(sanitized.nesting.kerfMm).toBe(0);
    expect(sanitized.nesting.trimMm).toBe(100);
    expect(sanitized.nesting.algorithm).toBe('maxrects');
    expect(sanitized.nesting.edgeBandWastePct).toBe(0);
    expect(sanitized.pricing.currency).toBe('USD');
    expect(sanitized.pricing.defaultSheetPrice).toBe(55);
    expect(sanitized.pricing.hardwareUnitPrices.pulls).toBe(3.5);
    expect(sanitized.pricing.hardwareUnitPrices.hinges).toBe(5.5);
    expect(sanitized.pricing.laborAndOverheadPct).toBe(200);
  });
});
