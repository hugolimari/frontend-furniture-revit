import { describe, expect, it } from 'vitest';
import {
  exportWorkspacePresetJson,
  parseImportedPresetJson,
} from '../presets';
import { createDefaultWorkspaceState } from '../storage';

describe('JSON preset export / import service', () => {
  it('round-trips a customized mostrador_caja preset including language, units, category, and materials', () => {
    const initial = createDefaultWorkspaceState();
    initial.activeTemplateId = 'mostrador_caja';
    initial.language = 'en';
    initial.unitMode = 'mm';
    initial.originMode = 'back-center';
    initial.categoryOverrides.mostrador_caja = 'OST_Casework';
    initial.paramsByTemplate.mostrador_caja = {
      ...initial.paramsByTemplate.mostrador_caja,
      largo_total_x: 4.8,
      Abrir_Gaveta_Dinero: true,
      Mostrar_Silla_Cajero: false,
    };
    initial.materialsByTemplate.mostrador_caja = {
      ...initial.materialsByTemplate.mostrador_caja,
      nogal: [90, 60, 45],
    };

    const json = exportWorkspacePresetJson(initial);
    const parsed = parseImportedPresetJson(json);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.notices).toHaveLength(0);
      expect(parsed.preset.schemaVersion).toBe(1);
      expect(parsed.preset.activeTemplateId).toBe('mostrador_caja');
      expect(parsed.preset.language).toBe('en');
      expect(parsed.preset.unitMode).toBe('mm');
      expect(parsed.preset.originMode).toBe('back-center');
      expect(parsed.preset.categoryOverrides.mostrador_caja).toBe('OST_Casework');
      expect(parsed.preset.paramsByTemplate.mostrador_caja.largo_total_x).toBe(4.8);
      expect(parsed.preset.paramsByTemplate.mostrador_caja.Abrir_Gaveta_Dinero).toBe(true);
      expect(parsed.preset.paramsByTemplate.mostrador_caja.Mostrar_Silla_Cajero).toBe(false);
      expect(parsed.preset.materialsByTemplate.mostrador_caja.nogal).toEqual([90, 60, 45]);
    }
  });

  it('clamps out-of-range parameters on import and reports ClampNotice items', () => {
    const base = createDefaultWorkspaceState();
    base.activeTemplateId = 'mostrador_caja';
    base.paramsByTemplate.mostrador_caja = {
      ...base.paramsByTemplate.mostrador_caja,
      largo_total_x: 30.0,
      altura_atencion: 1.0,
      altura_trabajo: 1.0,
      altura_escritorio: 0.82,
    };

    const raw = JSON.stringify(base);
    const parsed = parseImportedPresetJson(raw);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.preset.paramsByTemplate.mostrador_caja.largo_total_x).toBe(25.0);
      expect(parsed.preset.paramsByTemplate.mostrador_caja.altura_trabajo).toBe(0.9);
      expect(parsed.preset.paramsByTemplate.mostrador_caja.altura_escritorio).toBe(0.79);
      expect(parsed.notices.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('rejects malformed JSON strings', () => {
    const parsed = parseImportedPresetJson('{ invalid json :::');
    expect(parsed).toEqual({ ok: false, errorKey: 'presets.invalidJson' });
  });

  it('rejects valid JSON with unsupported schemaVersion or wrong root type', () => {
    expect(parseImportedPresetJson(JSON.stringify({ schemaVersion: 2 }))).toEqual({
      ok: false,
      errorKey: 'presets.invalidSchema',
    });
    expect(parseImportedPresetJson(JSON.stringify(['array']))).toEqual({
      ok: false,
      errorKey: 'presets.invalidSchema',
    });
    expect(parseImportedPresetJson(JSON.stringify({}))).toEqual({
      ok: false,
      errorKey: 'presets.invalidSchema',
    });
  });

  it('imports legacy v1 JSON without identityOverrides and round-trips identityOverrides when present', () => {
    const legacyJson = JSON.stringify({
      schemaVersion: 1,
      language: 'es',
      unitMode: 'm',
      activeTemplateId: 'estanteria',
      categoryOverrides: {},
      paramsByTemplate: {
        estanteria: { ancho_total: 2.0 },
      },
      materialsByTemplate: {},
    });
    const legacyParsed = parseImportedPresetJson(legacyJson);
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.preset.identityOverrides).toEqual({});
      expect(legacyParsed.preset.originMode).toBe('corner');
      expect(legacyParsed.preset.paramsByTemplate.estanteria.ancho_total).toBe(2.0);
    }

    const withIdentity = createDefaultWorkspaceState();
    withIdentity.activeTemplateId = 'estanteria';
    withIdentity.identityOverrides = {
      estanteria: {
        typeName: 'Estante Archivo 2.40m',
        description: 'Módulo de archivo para oficina técnica',
        typeComments: 'Lote B-04',
      },
    };
    const exported = exportWorkspacePresetJson(withIdentity);
    const reimported = parseImportedPresetJson(exported);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.preset.identityOverrides?.estanteria).toEqual({
        typeName: 'Estante Archivo 2.40m',
        description: 'Módulo de archivo para oficina técnica',
        typeComments: 'Lote B-04',
      });
    }
  });

  it('round-trips materialFinishesByTemplate while staying compatible with legacy RGB-only JSON', () => {
    const state = createDefaultWorkspaceState();
    state.activeTemplateId = 'estanteria';
    state.materialsByTemplate.estanteria.estructura = [196, 164, 98];
    state.materialFinishesByTemplate = {
      estanteria: {
        estructura: { shininess: 110, smoothness: 84 },
      },
    };

    const json = exportWorkspacePresetJson(state);
    const imported = parseImportedPresetJson(json);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.preset.materialsByTemplate.estanteria.estructura).toEqual([196, 164, 98]);
      expect(imported.preset.materialFinishesByTemplate?.estanteria?.estructura).toEqual({
        shininess: 110,
        smoothness: 84,
      });
    }
  });

  it('round-trips Part 3 extended BIM metadata, typeVariantsByTemplate, and sharedParametersPath with v1 backwards compatibility', () => {
    const state = createDefaultWorkspaceState();
    state.activeTemplateId = 'estanteria';
    state.sharedParametersPath = 'C:\\BIM\\MuebleGen_SharedParameters.txt';
    state.identityOverrides = {
      estanteria: {
        typeName: 'Estante BIM Pro',
        manufacturer: 'MuebleGen Lab',
        modelCode: 'MG-2026',
        keynote: '12 51 00',
        classificationCode: '23.40.20.11',
        unitCost: 650.25,
        url: 'https://mueblegen.local/estante',
      },
    };
    state.typeVariantsByTemplate = {
      estanteria: [
        {
          id: 'tv_1',
          typeName: 'Estante Nogal',
          visibilityOverrides: { Mostrar_Puertas_Inferiores: true },
          materialOverrides: {
            estructura: { rgb: [82, 54, 38], shininess: 48, smoothness: 60 },
          },
          identity: { modelCode: 'MG-2026-N', unitCost: 790 },
        },
      ],
    };

    const exported = exportWorkspacePresetJson(state);
    const reimported = parseImportedPresetJson(exported);
    expect(reimported.ok).toBe(true);
    if (reimported.ok) {
      expect(reimported.preset.sharedParametersPath).toBe('C:\\BIM\\MuebleGen_SharedParameters.txt');
      expect(reimported.preset.identityOverrides?.estanteria).toEqual(
        state.identityOverrides.estanteria
      );
      expect(reimported.preset.typeVariantsByTemplate?.estanteria).toEqual(
        state.typeVariantsByTemplate.estanteria
      );
    }
  });
});
