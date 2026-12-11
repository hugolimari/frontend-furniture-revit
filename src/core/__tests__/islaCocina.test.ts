import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { islaCocinaTemplate } from '../templates/islaCocina';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  islaCocinaTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('isla_cocina template & Revit 2027 compiler integration', () => {
  it('clamps voladizo_barra non-destructively when ancho_total shrinks', () => {
    const raw = {
      largo_total: 2.2,
      ancho_total: 0.8,
      altura_cubierta: 0.92,
      voladizo_barra: 0.45,
      equipamiento: 'parrilla',
    };

    const { resolved, notices } = islaCocinaTemplate.resolveParams(raw);
    expect(raw.voladizo_barra).toBe(0.45);
    expect(resolved.voladizo_barra).toBe(0.25); // 0.80 - 0.55
    expect(notices.map((n) => n.paramId)).toEqual(['voladizo_barra']);
  });

  it('supports lisa/parrilla/tarja equipment, horizontal footrest cylinder, bar stools activeBounds, and Revit 2027 compilation', () => {
    for (const equipo of ['lisa', 'parrilla', 'tarja'] as const) {
      for (const showStools of [true, false]) {
        const { resolved } = islaCocinaTemplate.resolveParams({
          largo_total: 2.6,
          ancho_total: 1.05,
          altura_cubierta: 0.92,
          voladizo_barra: 0.3,
          equipamiento: equipo,
          Mostrar_Taburetes: showStools,
          Mostrar_Reposapies: true,
          Mostrar_Zocalo: true,
        });

        const model = validateModelIR(islaCocinaTemplate.buildModel(resolved, DEFAULT_MATS));
        expect(model.category).toBe('OST_Casework');

        const rail = model.primitives.find((p) => p.id === 'reposapies_barra');
        expect(rail?.kind).toBe('cylinder');
        if (rail?.kind === 'cylinder') {
          expect(rail.axis).toBe('X');
        }

        if (equipo === 'tarja') {
          const deck = model.primitives.find((p) => p.id === 'cubierta_isla');
          expect(deck?.kind).toBe('polygon');
          if (deck?.kind === 'polygon') {
            expect(deck.holes?.length).toBe(1);
          }
        }

        if (showStools) {
          expect(model.activeBounds[2]).toBeLessThan(-0.3);
        } else {
          expect(model.activeBounds[2]).toBeGreaterThanOrEqual(0);
          expect(model.fullBounds[2]).toBeLessThan(-0.3);
        }

        for (const p of model.primitives) {
          if ('zIni' in p) {
            expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
          }
        }

        const py = compileRevit2027(model);
        expect(py).toContain('# -*- coding: utf-8 -*-');
        expect(py).toContain('NewSymbolicCurve');
      }
    }
  });
});
