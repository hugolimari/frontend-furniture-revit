// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARCHITECTURAL_FINISHES, MaterialSpec } from '../../core';
import {
  buildPresentationMaterialParams,
  classifyMaterialTextureKind,
  clearProceduralTextureCache,
  drawProceduralBumpTexture,
  drawProceduralDiffuseTexture,
  getProceduralMaterialTextures,
  ProceduralTextureKind,
} from '../proceduralTextures';

function makeMockCtx() {
  const calls: string[] = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    fillRect: vi.fn(() => calls.push('fillRect')),
    beginPath: vi.fn(() => calls.push('beginPath')),
    moveTo: vi.fn(() => calls.push('moveTo')),
    lineTo: vi.fn(() => calls.push('lineTo')),
    stroke: vi.fn(() => calls.push('stroke')),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('Part 7 — Offline Procedural PBR Textures & Material Classification', () => {
  afterEach(() => {
    clearProceduralTextureCache();
    vi.restoreAllMocks();
  });

  it('classifies architectural finishes into wood, marble, brushed_metal, textile, and solid', () => {
    const byId = Object.fromEntries(ARCHITECTURAL_FINISHES.map((f) => [f.id, f]));
    const asMat = (
      id: string,
      presetId: string,
      esLabel: string,
      enLabel: string
    ): MaterialSpec => {
      const f = byId[presetId];
      return {
        id,
        revitName: `Mat_${id}`,
        label: { es: esLabel, en: enLabel },
        rgb: f.rgb,
        shininess: f.shininess,
        smoothness: f.smoothness,
      };
    };

    expect(
      classifyMaterialTextureKind(asMat('roble', 'roble_natural', 'Roble Natural', 'Natural Oak'))
    ).toBe('wood');
    expect(
      classifyMaterialTextureKind(asMat('nogal', 'nogal', 'Nogal', 'Walnut'))
    ).toBe('wood');
    expect(
      classifyMaterialTextureKind(asMat('marmol', 'marmol_claro', 'Mármol Claro', 'Light Marble'))
    ).toBe('marble');
    expect(
      classifyMaterialTextureKind(asMat('acero', 'acero_cepillado', 'Acero Cepillado', 'Brushed Steel'))
    ).toBe('brushed_metal');
    expect(
      classifyMaterialTextureKind(asMat('ceramica', 'ceramico', 'Cerámico', 'Ceramic'))
    ).toBe('solid');

    const textileMat: MaterialSpec = {
      id: 'tapiz',
      revitName: 'Tapiz_Booth',
      label: { es: 'Tapizado textil', en: 'Fabric upholstery' },
      rgb: [72, 86, 102],
      shininess: 18,
      smoothness: 25,
    };
    expect(classifyMaterialTextureKind(textileMat)).toBe('textile');
  });

  it('derives realistic bounded PBR parameters per material family', () => {
    const metal: MaterialSpec = {
      id: 'acero',
      revitName: 'Acero_Cepillado',
      label: { es: 'Acero', en: 'Steel' },
      rgb: [196, 202, 208],
      shininess: 105,
      smoothness: 76,
    };
    const metalPbr = buildPresentationMaterialParams(metal);
    expect(metalPbr.kind).toBe('brushed_metal');
    expect(metalPbr.metalness).toBeGreaterThanOrEqual(0.75);
    expect(metalPbr.roughness).toBeGreaterThanOrEqual(0.15);
    expect(metalPbr.roughness).toBeLessThanOrEqual(0.45);

    const textile: MaterialSpec = {
      id: 'tela',
      revitName: 'Tela_Lino',
      label: { es: 'Tela', en: 'Fabric' },
      rgb: [130, 126, 118],
      shininess: 15,
      smoothness: 22,
    };
    const textilePbr = buildPresentationMaterialParams(textile);
    expect(textilePbr.kind).toBe('textile');
    expect(textilePbr.metalness).toBe(0);
    expect(textilePbr.roughness).toBeGreaterThanOrEqual(0.84);
  });

  it('draws deterministic diffuse and bump procedural patterns for every texture kind', () => {
    const kinds: ProceduralTextureKind[] = ['wood', 'marble', 'brushed_metal', 'textile', 'solid'];

    for (const kind of kinds) {
      const diff = makeMockCtx();
      const bump = makeMockCtx();
      drawProceduralDiffuseTexture(diff.ctx, kind, [180, 145, 110], 128);
      drawProceduralBumpTexture(bump.ctx, kind, 128);

      expect(diff.calls.length).toBeGreaterThan(5);
      expect(bump.calls.length).toBeGreaterThan(0);
    }
  });

  it('returns null gracefully when 2D canvas context is unavailable and caches textures when available', () => {
    const woodMat: MaterialSpec = {
      id: 'madera_roble',
      revitName: 'Madera_Roble',
      label: { es: 'Madera de roble', en: 'Oak wood' },
      rgb: [206, 174, 134],
      shininess: 42,
      smoothness: 52,
    };

    // jsdom without canvas returns null from getContext('2d') -> graceful null, zero throw
    const spyNull = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
    expect(getProceduralMaterialTextures(woodMat, 64)).toBeNull();
    spyNull.mockRestore();

    // With mocked 2D context -> generates & caches CanvasTexture bundle
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      (() => makeMockCtx().ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext
    );

    const first = getProceduralMaterialTextures(woodMat, 64);
    const second = getProceduralMaterialTextures(woodMat, 64);
    expect(first).not.toBeNull();
    expect(first?.kind).toBe('wood');
    expect(first).toBe(second);
    expect(first?.map.version).toBeGreaterThanOrEqual(1);
    expect(first?.bumpMap.version).toBeGreaterThanOrEqual(1);
  });
});
