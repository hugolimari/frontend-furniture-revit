import { describe, expect, it } from 'vitest';
import {
  applyIdentityOverride,
  applyOriginMode,
  closetVestidorTemplate,
  computeBomSummary,
  estanteriaTemplate,
  exportDrawingSvg,
  exportSingleViewSvg,
  lavamanosTemplate,
} from '../../core';
import { createDefaultCuttingStudioState } from '../nestingStorage';
import { generatePdfDossier, pdfSafeText } from '../pdfDossier';
import {
  createDefaultPdfTitleBlock,
  loadPdfTitleBlockConfig,
  PDF_DOSSIER_STORAGE_KEY,
  sanitizePdfTitleBlockConfig,
  savePdfTitleBlockConfig,
} from '../pdfDossierStorage';
import { buildDefaultParams } from '../storage';

// Valid 1x1 PNG pixel data URL for testing 3D snapshot embedding without WebGL
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function buildSampleModel() {
  const raw = {
    ...buildDefaultParams(closetVestidorTemplate),
    Mostrar_Puertas: true,
  };
  const { resolved } = closetVestidorTemplate.resolveParams(raw);
  const mats = Object.fromEntries(closetVestidorTemplate.defaultMaterials.map((m) => [m.id, m]));
  const base = closetVestidorTemplate.buildModel(resolved, mats);
  const withIdentity = applyIdentityOverride(base, {
    typeName: 'Closet Vestidor Estudio 2.40m',
    manufacturer: 'Taller Norte BIM',
    modelCode: 'CV-240-PRO',
    keynote: '12 35 50',
    classificationCode: '23.40.20.11',
    unitCost: 1980.5,
    url: 'https://mueblegen.local/cv-240',
  });
  return {
    resolved,
    model: applyOriginMode(
      withIdentity,
      'back-center',
      closetVestidorTemplate.viewportHint.frontSideLabel
    ),
  };
}

describe('Multi-Page Technical Dossier PDF service (src/services/pdfDossier.ts)', () => {
  it('generates a valid multi-page PDF in ES with 3D snapshot, 2D dimensioned SVGs, BIM identity, finishes, BOM, and Part 5 nesting/costs', async () => {
    const { model, resolved } = buildSampleModel();
    const cutting = createDefaultCuttingStudioState();

    const result = await generatePdfDossier({
      model,
      resolvedParams: resolved,
      language: 'es',
      unitMode: 'm',
      titleBlock: {
        studioName: 'Estudio Patito Arquitectura',
        projectName: 'Residencia Sur',
        furnitureCode: 'MOB-CL-01',
        date: '2026-12-10',
        notes: 'Verificar nivelación de piso y paso de instalaciones antes de montaje.',
        includeNestingSummary: true,
      },
      viewportSnapshot: {
        dataUrl: TINY_PNG_DATA_URL,
        width: 1200,
        height: 800,
      },
      nestingConfig: cutting.nesting,
      pricingConfig: cutting.pricing,
    });

    expect(result.filename).toBe('closet_vestidor_ficha_tecnica.pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(3);
    expect(result.sections).toEqual([
      'cover_3d_bim_finishes',
      'orthographic_drawings_2d',
      'bom_summary',
      'nesting_and_costs',
    ]);
    expect(result.used3DSnapshot).toBe(true);
    expect(result.bomRowCount).toBe(computeBomSummary(model).rows.length);
    expect(result.totalSheets).toBeGreaterThan(0);
    expect(result.estimatedGrandTotal).not.toBeNull();
    expect(result.estimatedGrandTotal!).toBeGreaterThan(0);

    // Dimensioned Plan, Front, and Side SVGs generated from exportDrawingSvg.ts
    expect(result.planSvg).toContain('id="dimensions-plan"');
    expect(result.frontSvg).toContain('id="dimensions-front"');
    expect(result.sideSvg).toContain('id="dimensions-side"');

    // Valid binary PDF signature (%PDF- ... %%EOF)
    const header = new TextDecoder('latin1').decode(result.bytes.subarray(0, 8));
    const tail = new TextDecoder('latin1').decode(result.bytes.subarray(result.bytes.length - 32));
    expect(header.startsWith('%PDF-')).toBe(true);
    expect(tail).toContain('%%EOF');
    expect(result.bytes.byteLength).toBeGreaterThan(3000);
  });

  it('generates a bilingual EN PDF cleanly without 3D snapshot (vector fallback) and when nesting summary is disabled', async () => {
    const raw = buildDefaultParams(lavamanosTemplate);
    const { resolved } = lavamanosTemplate.resolveParams(raw);
    const mats = Object.fromEntries(lavamanosTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = lavamanosTemplate.buildModel(resolved, mats);

    const result = await generatePdfDossier({
      model,
      resolvedParams: resolved,
      language: 'en',
      unitMode: 'mm',
      titleBlock: {
        ...createDefaultPdfTitleBlock(),
        studioName: 'North BIM Lab',
        projectName: 'Tower B Restrooms',
        includeNestingSummary: false,
      },
      viewportSnapshot: null,
    });

    expect(result.filename).toBe('lavamanos_technical_dossier.pdf');
    expect(result.pageCount).toBeGreaterThanOrEqual(3);
    expect(result.used3DSnapshot).toBe(false);
    expect(result.sections).toEqual([
      'cover_3d_bim_finishes',
      'orthographic_drawings_2d',
      'bom_summary',
    ]);
    expect(result.totalSheets).toBe(0);
    expect(result.estimatedGrandTotal).toBeNull();
    expect(result.planSvg).toContain('PLAN (XY)');
    expect(result.frontSvg).toContain('FRONT ELEVATION (XZ)');
    expect(result.sideSvg).toContain('SIDE ELEVATION (YZ)');

    const header = new TextDecoder('latin1').decode(result.bytes.subarray(0, 8));
    expect(header.startsWith('%PDF-')).toBe(true);
  });

  it('exports dimensioned Plan + Front + Side SVGs from exportDrawingSvg.ts and normalizes PDF-safe text', () => {
    const raw = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(raw);
    const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = estanteriaTemplate.buildModel(resolved, mats);

    const sheetSvg = exportDrawingSvg(model, { language: 'en', unitMode: 'mm' });
    expect(sheetSvg).toContain('PLAN (XY)');
    expect(sheetSvg).toContain('FRONT ELEVATION (XZ)');
    expect(sheetSvg).toContain('SIDE ELEVATION (YZ)');
    expect(sheetSvg).toContain('id="dimensions-plan"');
    expect(sheetSvg).toContain('id="dimensions-front"');
    expect(sheetSvg).toContain('id="dimensions-side"');

    const sideSvg = exportSingleViewSvg(model, 'side', { language: 'es', unitMode: 'm' });
    expect(sideSvg).toContain('ALZADO LATERAL (YZ)');
    expect(sideSvg).toContain('id="dimensions-side"');

    expect(pdfSafeText('Módulo → 1.60 m ≤ 2.00 m\nNota: 18 mm')).toBe(
      'Módulo -> 1.60 m <= 2.00 m Nota: 18 mm'
    );
  });

  it('persists and sanitizes configurable PDF title block settings cleanly', () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const custom = {
      studioName: 'Estudio Modular',
      projectName: 'Oficinas Reforma',
      furnitureCode: 'EST-09',
      date: '2026-12-10',
      notes: 'Entregar en 15 días hábiles.',
      includeNestingSummary: false,
    };
    expect(savePdfTitleBlockConfig(custom, fakeStorage)).toBe(true);
    expect(store.has(PDF_DOSSIER_STORAGE_KEY)).toBe(true);
    expect(loadPdfTitleBlockConfig(fakeStorage)).toEqual(custom);

    // Corrupted JSON falls back cleanly
    store.set(PDF_DOSSIER_STORAGE_KEY, '{corrupt');
    const fallback = loadPdfTitleBlockConfig(fakeStorage);
    expect(fallback.studioName).toBe('MuebleGen Studio');
    expect(fallback.includeNestingSummary).toBe(true);

    // Sanitization clamps long strings and rejects invalid booleans
    const sanitized = sanitizePdfTitleBlockConfig({
      studioName: 'X'.repeat(500),
      includeNestingSummary: 'yes',
    });
    expect(sanitized.studioName.length).toBe(120);
    expect(sanitized.includeNestingSummary).toBe(true);
  });
});
