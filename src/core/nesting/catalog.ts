import { MaterialSpec } from '../types';
import { CommercialSheetSpec, NestingAlgorithm, NestingConfig } from './types';

export const DEFAULT_KERF_MM = 4;
export const DEFAULT_TRIM_MM = 10;
export const DEFAULT_EDGE_BAND_WASTE_PCT = 10;

export const MIN_SHEET_DIM_MM = 300;
export const MAX_SHEET_DIM_MM = 6000;

export const DEFAULT_COMMERCIAL_SHEETS: ReadonlyArray<CommercialSheetSpec> = [
  {
    id: 'sheet_2440x1220',
    name: {
      es: 'Estándar 2440 × 1220 mm (8×4 ft)',
      en: 'Standard 2440 × 1220 mm (8×4 ft)',
    },
    lengthMm: 2440,
    widthMm: 1220,
  },
  {
    id: 'sheet_2750x1830',
    name: {
      es: 'Gran Formato 2750 × 1830 mm',
      en: 'Large Format 2750 × 1830 mm',
    },
    lengthMm: 2750,
    widthMm: 1830,
  },
  {
    id: 'sheet_2150x2440',
    name: {
      es: 'Formato Melamina 2150 × 2440 mm',
      en: 'Melamine Format 2150 × 2440 mm',
    },
    lengthMm: 2150,
    widthMm: 2440,
  },
];

export function cloneDefaultCommercialSheets(): CommercialSheetSpec[] {
  return DEFAULT_COMMERCIAL_SHEETS.map((s) => ({
    ...s,
    name: { ...s.name },
  }));
}

export function createDefaultNestingConfig(): NestingConfig {
  return {
    sheetCatalog: cloneDefaultCommercialSheets(),
    defaultSheetId: DEFAULT_COMMERCIAL_SHEETS[0].id,
    sheetIdByGroupKey: {},
    kerfMm: DEFAULT_KERF_MM,
    trimMm: DEFAULT_TRIM_MM,
    algorithm: 'maxrects',
    respectGrainByMaterial: {},
    edgeBandWastePct: DEFAULT_EDGE_BAND_WASTE_PCT,
  };
}

export function clampSheetDimMm(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.round(Math.min(MAX_SHEET_DIM_MM, Math.max(MIN_SHEET_DIM_MM, value)));
}

export function clampKerfMm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_KERF_MM;
  return Math.round(Math.min(20, Math.max(0, value)) * 10) / 10;
}

export function clampTrimMm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TRIM_MM;
  return Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
}

export function clampWastePct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EDGE_BAND_WASTE_PCT;
  return Math.round(Math.min(50, Math.max(0, value)) * 10) / 10;
}

export function sanitizeAlgorithm(value: unknown): NestingAlgorithm {
  return value === 'guillotine' ? 'guillotine' : 'maxrects';
}

const WOOD_GRAIN_REGEX =
  /\b(madera|roble|nogal|teca|cumaru|cumarú|encino|fresno|pino|cedro|parota|haya|cerezo|caoba|chapa|veta|alistonado|oak|walnut|wood|teak|veneer|timber|birch|ash|maple)\b/i;

/**
 * Infers whether a material has directional wood grain that should lock piece rotation by default.
 */
export function inferMaterialHasGrain(material?: Pick<MaterialSpec, 'id' | 'revitName'>): boolean {
  if (!material) return false;
  return WOOD_GRAIN_REGEX.test(`${material.id} ${material.revitName}`);
}

export function resolveSheetFromCatalog(
  catalog: ReadonlyArray<CommercialSheetSpec>,
  preferredId: string | undefined,
  fallbackId: string
): CommercialSheetSpec {
  const safeCatalog = catalog.length > 0 ? catalog : DEFAULT_COMMERCIAL_SHEETS;
  if (preferredId) {
    const exact = safeCatalog.find((s) => s.id === preferredId);
    if (exact) return exact;
  }
  const byFallback = safeCatalog.find((s) => s.id === fallbackId);
  return byFallback ?? safeCatalog[0];
}
