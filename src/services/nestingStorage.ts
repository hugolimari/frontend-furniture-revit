import {
  clampKerfMm,
  clampSheetDimMm,
  clampTrimMm,
  clampWastePct,
  cloneDefaultCommercialSheets,
  CommercialSheetSpec,
  createDefaultNestingConfig,
  createDefaultPricingConfig,
  HardwareItemKind,
  NestingConfig,
  PricingConfig,
  sanitizeAlgorithm,
  sanitizeOverheadPct,
  sanitizeUnitPrice,
  SUPPORTED_CURRENCIES,
} from '../core';

export const NESTING_SETTINGS_STORAGE_KEY = 'mueblegen:nesting-pricing:v1';

export interface StoredCuttingStudioState {
  schemaVersion: 1;
  nesting: NestingConfig;
  pricing: PricingConfig;
}

const VALID_CURRENCIES = new Set<string>(SUPPORTED_CURRENCIES);
const HARDWARE_KINDS: HardwareItemKind[] = [
  'pulls',
  'hinges',
  'drawer_slides',
  'hanging_rods',
  'leveling_feet',
  'other_hardware',
];

export function createDefaultCuttingStudioState(): StoredCuttingStudioState {
  return {
    schemaVersion: 1,
    nesting: createDefaultNestingConfig(),
    pricing: createDefaultPricingConfig(),
  };
}

function sanitizeSheetCatalog(raw: unknown): CommercialSheetSpec[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return cloneDefaultCommercialSheets();
  }

  const seenIds = new Set<string>();
  const cleaned: CommercialSheetSpec[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const rawId = typeof rec.id === 'string' ? rec.id.trim() : '';
    if (!rawId || seenIds.has(rawId)) continue;

    const lengthMm = clampSheetDimMm(Number(rec.lengthMm), 2440);
    const widthMm = clampSheetDimMm(Number(rec.widthMm), 1220);

    const rawName = rec.name;
    let nameEs = `${lengthMm} × ${widthMm} mm`;
    let nameEn = `${lengthMm} × ${widthMm} mm`;
    if (rawName && typeof rawName === 'object' && !Array.isArray(rawName)) {
      const nObj = rawName as Record<string, unknown>;
      if (typeof nObj.es === 'string' && nObj.es.trim()) nameEs = nObj.es.trim();
      if (typeof nObj.en === 'string' && nObj.en.trim()) nameEn = nObj.en.trim();
    } else if (typeof rawName === 'string' && rawName.trim()) {
      nameEs = rawName.trim();
      nameEn = rawName.trim();
    }

    seenIds.add(rawId);
    cleaned.push({
      id: rawId,
      name: { es: nameEs, en: nameEn },
      lengthMm,
      widthMm,
      ...(rec.isCustom === true ? { isCustom: true } : {}),
    });
  }

  return cleaned.length > 0 ? cleaned : cloneDefaultCommercialSheets();
}

export function sanitizeCuttingStudioState(raw: unknown): StoredCuttingStudioState {
  const defaults = createDefaultCuttingStudioState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const rawNesting =
    obj.nesting && typeof obj.nesting === 'object' && !Array.isArray(obj.nesting)
      ? (obj.nesting as Record<string, unknown>)
      : {};
  const rawPricing =
    obj.pricing && typeof obj.pricing === 'object' && !Array.isArray(obj.pricing)
      ? (obj.pricing as Record<string, unknown>)
      : {};

  const sheetCatalog = sanitizeSheetCatalog(rawNesting.sheetCatalog);
  const validSheetIds = new Set(sheetCatalog.map((s) => s.id));
  const defaultSheetId =
    typeof rawNesting.defaultSheetId === 'string' && validSheetIds.has(rawNesting.defaultSheetId)
      ? rawNesting.defaultSheetId
      : sheetCatalog[0].id;

  const sheetIdByGroupKey: Record<string, string> = {};
  if (
    rawNesting.sheetIdByGroupKey &&
    typeof rawNesting.sheetIdByGroupKey === 'object' &&
    !Array.isArray(rawNesting.sheetIdByGroupKey)
  ) {
    for (const [k, v] of Object.entries(rawNesting.sheetIdByGroupKey as Record<string, unknown>)) {
      if (typeof v === 'string' && validSheetIds.has(v)) {
        sheetIdByGroupKey[k] = v;
      }
    }
  }

  const respectGrainByMaterial: Record<string, boolean> = {};
  if (
    rawNesting.respectGrainByMaterial &&
    typeof rawNesting.respectGrainByMaterial === 'object' &&
    !Array.isArray(rawNesting.respectGrainByMaterial)
  ) {
    for (const [k, v] of Object.entries(
      rawNesting.respectGrainByMaterial as Record<string, unknown>
    )) {
      if (typeof v === 'boolean') {
        respectGrainByMaterial[k] = v;
      }
    }
  }

  const nesting: NestingConfig = {
    sheetCatalog,
    defaultSheetId,
    sheetIdByGroupKey,
    kerfMm: clampKerfMm(Number(rawNesting.kerfMm)),
    trimMm: clampTrimMm(Number(rawNesting.trimMm)),
    algorithm: sanitizeAlgorithm(rawNesting.algorithm),
    respectGrainByMaterial,
    edgeBandWastePct: clampWastePct(Number(rawNesting.edgeBandWastePct)),
  };

  const currency =
    typeof rawPricing.currency === 'string' && VALID_CURRENCIES.has(rawPricing.currency)
      ? rawPricing.currency
      : defaults.pricing.currency;

  const sheetPriceByGroupKey: Record<string, number> = {};
  if (
    rawPricing.sheetPriceByGroupKey &&
    typeof rawPricing.sheetPriceByGroupKey === 'object' &&
    !Array.isArray(rawPricing.sheetPriceByGroupKey)
  ) {
    for (const [k, v] of Object.entries(
      rawPricing.sheetPriceByGroupKey as Record<string, unknown>
    )) {
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        sheetPriceByGroupKey[k] = sanitizeUnitPrice(v, defaults.pricing.defaultSheetPrice);
      }
    }
  }

  const hardwareUnitPrices = { ...defaults.pricing.hardwareUnitPrices };
  if (
    rawPricing.hardwareUnitPrices &&
    typeof rawPricing.hardwareUnitPrices === 'object' &&
    !Array.isArray(rawPricing.hardwareUnitPrices)
  ) {
    const rawHw = rawPricing.hardwareUnitPrices as Record<string, unknown>;
    for (const kind of HARDWARE_KINDS) {
      if (typeof rawHw[kind] === 'number' && Number.isFinite(rawHw[kind] as number)) {
        hardwareUnitPrices[kind] = sanitizeUnitPrice(
          rawHw[kind] as number,
          defaults.pricing.hardwareUnitPrices[kind]
        );
      }
    }
  }

  const pricing: PricingConfig = {
    currency,
    defaultSheetPrice: sanitizeUnitPrice(
      Number(rawPricing.defaultSheetPrice),
      defaults.pricing.defaultSheetPrice
    ),
    sheetPriceByGroupKey,
    edgeBand045PricePerM: sanitizeUnitPrice(
      Number(rawPricing.edgeBand045PricePerM),
      defaults.pricing.edgeBand045PricePerM
    ),
    edgeBand20PricePerM: sanitizeUnitPrice(
      Number(rawPricing.edgeBand20PricePerM),
      defaults.pricing.edgeBand20PricePerM
    ),
    hardwareUnitPrices,
    laborAndOverheadPct: sanitizeOverheadPct(
      Number(rawPricing.laborAndOverheadPct),
      defaults.pricing.laborAndOverheadPct
    ),
  };

  return {
    schemaVersion: 1,
    nesting,
    pricing,
  };
}

export function loadCuttingStudioState(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): StoredCuttingStudioState {
  if (!storage) return createDefaultCuttingStudioState();
  try {
    const raw = storage.getItem(NESTING_SETTINGS_STORAGE_KEY);
    if (!raw) return createDefaultCuttingStudioState();
    return sanitizeCuttingStudioState(JSON.parse(raw));
  } catch {
    return createDefaultCuttingStudioState();
  }
}

export function saveCuttingStudioState(
  state: StoredCuttingStudioState,
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(NESTING_SETTINGS_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}
