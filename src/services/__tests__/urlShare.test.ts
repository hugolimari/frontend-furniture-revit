import { deflateSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDefaultWorkspaceState } from '../storage';
import {
  buildActiveSharePayload,
  buildShareableUrl,
  bytesToBase64Url,
  encodeShareHash,
  extractShareTokenFromHash,
  hydrateWorkspaceFromShareHash,
  MAX_SHARE_HASH_LENGTH,
} from '../urlShare';

function compressObjectToHash(payload: unknown): string {
  const bytes = deflateSync(new TextEncoder().encode(JSON.stringify(payload)));
  return `#s=${bytesToBase64Url(bytes)}`;
}

describe('Serverless URL Share service (src/services/urlShare.ts)', () => {
  it('serializes only the active template configuration into compressed base64url #s=... and hydrates identically', () => {
    const state = createDefaultWorkspaceState();
    state.activeTemplateId = 'mostrador_caja';
    state.language = 'en';
    state.unitMode = 'mm';
    state.originMode = 'back-center';
    state.categoryOverrides.mostrador_caja = 'OST_Casework';
    state.paramsByTemplate.mostrador_caja = {
      ...state.paramsByTemplate.mostrador_caja,
      largo_total_x: 4.4,
      Abrir_Gaveta_Dinero: true,
      Mostrar_Silla_Cajero: false,
    };
    state.materialsByTemplate.mostrador_caja = {
      ...state.materialsByTemplate.mostrador_caja,
      nogal: [84, 52, 36],
    };
    state.materialFinishesByTemplate = {
      mostrador_caja: {
        nogal: { shininess: 44, smoothness: 68 },
      },
    };
    state.identityOverrides = {
      mostrador_caja: {
        typeName: 'Cash Counter Pro 4.4m',
        description: 'Custom retail counter with walnut slats',
        manufacturer: 'Estudio MuebleGen',
        modelCode: 'MC-440-PRO',
        keynote: '12 32 00',
        classificationCode: '23.40.20.11',
        unitCost: 2450.75,
        url: 'https://mueblegen.local/mc-440',
      },
    };
    state.typeVariantsByTemplate = {
      mostrador_caja: [
        {
          id: 'tv_oak',
          typeName: 'Cash Counter Oak',
          visibilityOverrides: { Mostrar_Silla_Cajero: true },
          materialOverrides: {
            nogal: { rgb: [188, 152, 108], shininess: 52, smoothness: 65 },
          },
          identity: { modelCode: 'MC-440-OAK' },
        },
      ],
    };

    // Unrelated edits on another template must NOT leak into active share payload
    state.paramsByTemplate.estanteria.ancho_total = 3.2;

    const payload = buildActiveSharePayload(state);
    expect(payload.v).toBe(1);
    expect(payload.t).toBe('mostrador_caja');
    expect(payload.p).toEqual({
      largo_total_x: 4.4,
      Abrir_Gaveta_Dinero: true,
      Mostrar_Silla_Cajero: false,
    });

    const hash = encodeShareHash(state);
    expect(hash.startsWith('#s=')).toBe(true);
    const token = extractShareTokenFromHash(hash)!;
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    // Compressed payload must be significantly smaller than full workspace JSON
    expect(token.length).toBeLessThan(JSON.stringify(state).length * 0.4);

    const url = buildShareableUrl(state, 'https://studio.example.com/app?mode=1#old');
    expect(url.startsWith('https://studio.example.com/app?mode=1#s=')).toBe(true);

    // Hydrate into a clean browser workspace (with a custom local edit on estanteria)
    const baseLocal = createDefaultWorkspaceState();
    baseLocal.paramsByTemplate.estanteria.ancho_total = 2.6;

    const hydrated = hydrateWorkspaceFromShareHash(url, baseLocal);
    expect(hydrated.status).toBe('ok');
    if (hydrated.status === 'ok') {
      expect(hydrated.notices).toHaveLength(0);
      expect(hydrated.preset.activeTemplateId).toBe('mostrador_caja');
      expect(hydrated.preset.language).toBe('en');
      expect(hydrated.preset.unitMode).toBe('mm');
      expect(hydrated.preset.originMode).toBe('back-center');
      expect(hydrated.preset.categoryOverrides.mostrador_caja).toBe('OST_Casework');
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.largo_total_x).toBe(4.4);
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.Abrir_Gaveta_Dinero).toBe(true);
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.Mostrar_Silla_Cajero).toBe(false);
      expect(hydrated.preset.materialsByTemplate.mostrador_caja.nogal).toEqual([84, 52, 36]);
      expect(hydrated.preset.materialFinishesByTemplate?.mostrador_caja?.nogal).toEqual({
        shininess: 44,
        smoothness: 68,
      });
      expect(hydrated.preset.identityOverrides?.mostrador_caja).toEqual(
        state.identityOverrides.mostrador_caja
      );
      expect(hydrated.preset.typeVariantsByTemplate?.mostrador_caja).toEqual(
        state.typeVariantsByTemplate.mostrador_caja
      );
      // Local edits on unrelated template are preserved
      expect(hydrated.preset.paramsByTemplate.estanteria.ancho_total).toBe(2.6);
    }
  });

  it('passes shared parameters through presets.ts and resolveParams(), clamping physical violations with notices', () => {
    const hash = compressObjectToHash({
      v: 1,
      t: 'mostrador_caja',
      l: 'es',
      u: 'm',
      p: {
        largo_total_x: 35.0,
        altura_atencion: 1.0,
        altura_trabajo: 1.0,
        altura_escritorio: 0.85,
      },
    });

    const hydrated = hydrateWorkspaceFromShareHash(hash);
    expect(hydrated.status).toBe('ok');
    if (hydrated.status === 'ok') {
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.largo_total_x).toBe(25.0);
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.altura_trabajo).toBe(0.9);
      expect(hydrated.preset.paramsByTemplate.mostrador_caja.altura_escritorio).toBe(0.79);
      expect(hydrated.notices.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('returns status "none" when no #s parameter is present', () => {
    expect(hydrateWorkspaceFromShareHash('')).toEqual({ status: 'none' });
    expect(hydrateWorkspaceFromShareHash('#')).toEqual({ status: 'none' });
    expect(hydrateWorkspaceFromShareHash('#section=2')).toEqual({ status: 'none' });
    expect(hydrateWorkspaceFromShareHash('https://mueblegen.local/')).toEqual({ status: 'none' });
  });

  it('safely rejects corrupted, tampered, unknown-template, and oversized hashes without throwing', () => {
    // Empty #s=
    expect(hydrateWorkspaceFromShareHash('#s=')).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Invalid base64url characters
    expect(hydrateWorkspaceFromShareHash('#s=!!!corrupt$$$')).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Truncated / non-deflate bytes
    expect(hydrateWorkspaceFromShareHash('#s=AAAA')).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Valid deflate stream containing invalid JSON
    const badJsonHash = `#s=${bytesToBase64Url(deflateSync(new TextEncoder().encode('{not-json')))}`;
    expect(hydrateWorkspaceFromShareHash(badJsonHash)).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Unsupported share schema version
    expect(hydrateWorkspaceFromShareHash(compressObjectToHash({ v: 2, t: 'estanteria' }))).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Unknown template id
    expect(
      hydrateWorkspaceFromShareHash(compressObjectToHash({ v: 1, t: 'unknown_chair_99' }))
    ).toEqual({
      status: 'error',
      errorKey: 'share.unknownTemplate',
    });

    // Corrupted nested types (array instead of object)
    expect(
      hydrateWorkspaceFromShareHash(compressObjectToHash({ v: 1, t: 'estanteria', p: [1, 2, 3] }))
    ).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });
    expect(
      hydrateWorkspaceFromShareHash(compressObjectToHash({ v: 1, t: 'estanteria', m: 'bad' }))
    ).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });
    expect(
      hydrateWorkspaceFromShareHash(compressObjectToHash({ v: 1, t: 'estanteria', i: [] }))
    ).toEqual({
      status: 'error',
      errorKey: 'share.invalidLink',
    });

    // Oversized hash token
    const hugeHash = `#s=${'A'.repeat(MAX_SHARE_HASH_LENGTH + 16)}`;
    expect(hydrateWorkspaceFromShareHash(hugeHash)).toEqual({
      status: 'error',
      errorKey: 'share.tooLarge',
    });
  });
});
