// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  WORKSPACE_STORAGE_KEY,
  createDefaultWorkspaceState,
  loadWorkspaceState,
  sanitizeWorkspacePreset,
  saveWorkspaceState,
} from '../storage';

describe('workspace localStorage persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('creates valid default state and roundtrips through localStorage', () => {
    const def = createDefaultWorkspaceState();
    expect(def.schemaVersion).toBe(1);
    expect(def.activeTemplateId).toBe('estanteria');

    const modified = {
      ...def,
      language: 'en' as const,
      unitMode: 'mm' as const,
      originMode: 'center' as const,
      paramsByTemplate: {
        ...def.paramsByTemplate,
        estanteria: {
          ...def.paramsByTemplate.estanteria,
          ancho_total: 2.2,
          Mostrar_Puertas_Inferiores: true,
        },
      },
    };

    expect(saveWorkspaceState(modified)).toBe(true);
    const loaded = loadWorkspaceState();
    expect(loaded.language).toBe('en');
    expect(loaded.unitMode).toBe('mm');
    expect(loaded.originMode).toBe('center');
    expect(loaded.paramsByTemplate.estanteria.ancho_total).toBe(2.2);
    expect(loaded.paramsByTemplate.estanteria.Mostrar_Puertas_Inferiores).toBe(true);
  });

  it('falls back cleanly on corrupted JSON or mismatched schemaVersion', () => {
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, '{bad json');
    expect(loadWorkspaceState()).toEqual(createDefaultWorkspaceState());

    window.localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 99, activeTemplateId: 'unknown' })
    );
    expect(loadWorkspaceState()).toEqual(createDefaultWorkspaceState());
  });

  it('sanitizes unknown templates, invalid categories, non-finite numbers, and invalid RGB', () => {
    const sanitized = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'fr',
      unitMode: 'in',
      originMode: 'floating-mars',
      activeTemplateId: 'does_not_exist',
      categoryOverrides: { estanteria: 'OST_Walls', bad: 'OST_Furniture' },
      paramsByTemplate: {
        estanteria: {
          ancho_total: Number.NaN,
          columnas: 4,
          Mostrar_Zocalo: 'invalid',
        },
      },
      materialsByTemplate: {
        estanteria: {
          estructura: [300, -5, 120],
          fondo: [10, 20, 30],
        },
      },
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized!.language).toBe('es');
    expect(sanitized!.unitMode).toBe('m');
    expect(sanitized!.originMode).toBe('corner');
    expect(sanitized!.activeTemplateId).toBe('estanteria');
    expect(sanitized!.categoryOverrides).toEqual({});
    expect(sanitized!.paramsByTemplate.estanteria.ancho_total).toBe(1.6);
    expect(sanitized!.paramsByTemplate.estanteria.columnas).toBe(4);
    expect(sanitized!.paramsByTemplate.estanteria.Mostrar_Zocalo).toBe(true);
    expect(sanitized!.materialsByTemplate.estanteria.estructura).toEqual([206, 174, 134]);
    expect(sanitized!.materialsByTemplate.estanteria.fondo).toEqual([10, 20, 30]);
  });

  it('returns false gracefully when storage throws QuotaExceededError', () => {
    const throwingStorage = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveWorkspaceState(createDefaultWorkspaceState(), throwingStorage)).toBe(false);
  });

  it('maintains backwards compatibility for v1 presets without identityOverrides and sanitizes valid/invalid overrides', () => {
    const legacy = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'es',
      unitMode: 'm',
      activeTemplateId: 'estanteria',
      categoryOverrides: {},
      paramsByTemplate: {},
      materialsByTemplate: {},
    });
    expect(legacy).not.toBeNull();
    expect(legacy!.identityOverrides).toEqual({});

    const withOverrides = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'en',
      unitMode: 'mm',
      activeTemplateId: 'lavamanos',
      categoryOverrides: {},
      identityOverrides: {
        estanteria: {
          typeName: '  Estante Archivo PB-01  ',
          description: 'Archivo oficina',
          typeComments: '   ',
        },
        unknown_tpl: {
          typeName: 'Should be dropped',
        },
        lavamanos: {
          typeName: 123,
        },
      },
      paramsByTemplate: {},
      materialsByTemplate: {},
    });
    expect(withOverrides).not.toBeNull();
    expect(withOverrides!.identityOverrides).toEqual({
      estanteria: {
        typeName: 'Estante Archivo PB-01',
        description: 'Archivo oficina',
      },
    });
  });

  it('maintains backwards compatibility with rgb-only presets and sanitizes materialFinishesByTemplate', () => {
    const rgbOnly = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'es',
      unitMode: 'm',
      activeTemplateId: 'estanteria',
      categoryOverrides: {},
      paramsByTemplate: {},
      materialsByTemplate: {
        estanteria: {
          estructura: [100, 110, 120],
        },
      },
    });
    expect(rgbOnly).not.toBeNull();
    expect(rgbOnly!.materialsByTemplate.estanteria.estructura).toEqual([100, 110, 120]);
    expect(rgbOnly!.materialFinishesByTemplate).toEqual({});

    const withFinishes = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'en',
      unitMode: 'mm',
      activeTemplateId: 'estanteria',
      categoryOverrides: {},
      paramsByTemplate: {},
      materialsByTemplate: {},
      materialFinishesByTemplate: {
        estanteria: {
          estructura: { shininess: 200, smoothness: -10 },
          fondo: { shininess: 88.4, smoothness: 90 },
          unknown_mat: { shininess: 50, smoothness: 50 },
        },
        unknown_tpl: {
          estructura: { shininess: 60 },
        },
      },
    });

    expect(withFinishes).not.toBeNull();
    expect(withFinishes!.materialFinishesByTemplate).toEqual({
      estanteria: {
        estructura: { shininess: 128, smoothness: 0 },
        fondo: { shininess: 88, smoothness: 90 },
      },
    });
  });

  it('sanitizes Part 3 extended identityOverrides, typeVariantsByTemplate, and sharedParametersPath while staying v1 compatible', () => {
    const sanitized = sanitizeWorkspacePreset({
      schemaVersion: 1,
      language: 'es',
      unitMode: 'm',
      activeTemplateId: 'estanteria',
      sharedParametersPath: '  C:\\BIM\\MuebleGen_SharedParameters.txt  ',
      categoryOverrides: {},
      identityOverrides: {
        estanteria: {
          manufacturer: '  Taller Norte ',
          modelCode: 'TN-01',
          keynote: '12 50 00',
          classificationCode: 'Pr_40_30_78',
          unitCost: 420.456,
          url: 'https://example.org/tn-01',
        },
        lavamanos: {
          unitCost: -99,
        },
      },
      typeVariantsByTemplate: {
        estanteria: [
          {
            id: 'v1',
            typeName: '  Nogal Con Puertas ',
            visibilityOverrides: { Mostrar_Puertas_Inferiores: true, UnknownParam: true },
            materialOverrides: {
              estructura: { rgb: [82, 54, 38], shininess: 200, smoothness: -5 },
              ghost: { rgb: [0, 0, 0] },
            },
            identity: { modelCode: 'TN-01-N', unitCost: 510 },
          },
          {
            id: 'v_dup',
            typeName: 'nogal con puertas',
          },
          {
            id: 'v_bad',
            typeName: 'Bad:Chars{1}',
          },
        ],
      },
      paramsByTemplate: {},
      materialsByTemplate: {},
    });

    expect(sanitized).not.toBeNull();
    expect(sanitized!.sharedParametersPath).toBe('C:\\BIM\\MuebleGen_SharedParameters.txt');
    expect(sanitized!.identityOverrides).toEqual({
      estanteria: {
        manufacturer: 'Taller Norte',
        modelCode: 'TN-01',
        keynote: '12 50 00',
        classificationCode: 'Pr_40_30_78',
        unitCost: 420.46,
        url: 'https://example.org/tn-01',
      },
    });
    expect(sanitized!.typeVariantsByTemplate).toEqual({
      estanteria: [
        {
          id: 'v1',
          typeName: 'Nogal Con Puertas',
          visibilityOverrides: { Mostrar_Puertas_Inferiores: true },
          materialOverrides: {
            estructura: { rgb: [82, 54, 38], shininess: 128, smoothness: 0 },
          },
          identity: { modelCode: 'TN-01-N', unitCost: 510 },
        },
      ],
    });
  });
});
