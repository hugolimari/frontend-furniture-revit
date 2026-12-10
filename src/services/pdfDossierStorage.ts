export const PDF_DOSSIER_STORAGE_KEY = 'mueblegen:pdf-dossier:v1';

export interface PdfTitleBlockConfig {
  studioName: string;
  projectName: string;
  furnitureCode: string;
  date: string;
  notes: string;
  includeNestingSummary: boolean;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultPdfTitleBlock(): PdfTitleBlockConfig {
  return {
    studioName: 'MuebleGen Studio',
    projectName: '',
    furnitureCode: '',
    date: getTodayIsoDate(),
    notes: '',
    includeNestingSummary: true,
  };
}

export function sanitizePdfTitleBlockConfig(raw: unknown): PdfTitleBlockConfig {
  const defaults = createDefaultPdfTitleBlock();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const clampText = (val: unknown, fallback: string, maxLen: number): string => {
    if (typeof val !== 'string') return fallback;
    return val.slice(0, maxLen);
  };

  return {
    studioName: clampText(obj.studioName, defaults.studioName, 120),
    projectName: clampText(obj.projectName, defaults.projectName, 120),
    furnitureCode: clampText(obj.furnitureCode, defaults.furnitureCode, 64),
    date: clampText(obj.date, defaults.date, 32) || defaults.date,
    notes: clampText(obj.notes, defaults.notes, 800),
    includeNestingSummary:
      typeof obj.includeNestingSummary === 'boolean'
        ? obj.includeNestingSummary
        : defaults.includeNestingSummary,
  };
}

export function loadPdfTitleBlockConfig(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): PdfTitleBlockConfig {
  if (!storage) return createDefaultPdfTitleBlock();
  try {
    const raw = storage.getItem(PDF_DOSSIER_STORAGE_KEY);
    if (!raw) return createDefaultPdfTitleBlock();
    return sanitizePdfTitleBlockConfig(JSON.parse(raw));
  } catch {
    return createDefaultPdfTitleBlock();
  }
}

export function savePdfTitleBlockConfig(
  config: PdfTitleBlockConfig,
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PDF_DOSSIER_STORAGE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}
