import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { getTemplateById, listTemplates } from '../templates/catalog';
import { lavamanosTemplate } from '../templates/lavamanos';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  lavamanosTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('lavamanosTemplate', () => {
  it('registers lavamanos in catalog', () => {
    expect(listTemplates().map((t) => t.id)).toContain('lavamanos');
    expect(getTemplateById('lavamanos')).toBe(lavamanosTemplate);
  });

  it('dynamically couples L-mode minimum arm lengths to profundidad_meson + 0.65 and clamps basins non-destructively', () => {
    const raw = {
      modo: 'L',
      ancho_total_x: 1.15,
      largo_total_y: 1.15,
      profundidad_meson: 0.8,
      altura_total: 0.9,
      cantidad_bachas: 6,
    };

    const { resolved, notices } = lavamanosTemplate.resolveParams(raw);
    expect(raw.ancho_total_x).toBe(1.15);
    expect(raw.cantidad_bachas).toBe(6);

    // At 0.80m depth, min arm = 0.80 + 0.65 = 1.45m
    expect(resolved.ancho_total_x).toBe(1.45);
    expect(resolved.largo_total_y).toBe(1.45);
    expect(resolved.cantidad_bachas).toBe(2);
    expect(notices.map((n) => n.paramId)).toEqual([
      'ancho_total_x',
      'largo_total_y',
      'cantidad_bachas',
    ]);
  });

  it('keeps all oval cutouts strictly inside valid arms with zero corner or neighbor overlap across matrix', () => {
    const configs = [
      { modo: 'L', ancho_total_x: 1.4, largo_total_y: 1.58, profundidad_meson: 0.6, altura_total: 0.9, cantidad_bachas: 3 },
      { modo: 'L', ancho_total_x: 1.15, largo_total_y: 1.15, profundidad_meson: 0.5, altura_total: 0.75, cantidad_bachas: 2 },
      { modo: 'L', ancho_total_x: 3.0, largo_total_y: 3.0, profundidad_meson: 0.8, altura_total: 1.0, cantidad_bachas: 6 },
      { modo: 'straight', ancho_total_x: 0.65, largo_total_y: 1.5, profundidad_meson: 0.5, altura_total: 0.75, cantidad_bachas: 4 },
      { modo: 'straight', ancho_total_x: 3.0, largo_total_y: 1.5, profundidad_meson: 0.8, altura_total: 1.0, cantidad_bachas: 6 },
    ];

    for (const cfg of configs) {
      for (const showGab of [true, false]) {
        for (const showZoc of [true, false]) {
          const { resolved } = lavamanosTemplate.resolveParams({
            ...cfg,
            Mostrar_Gabinete_Inferior: showGab,
            Mostrar_Zocalo_Superior_Muro: showZoc,
          });
          const model = lavamanosTemplate.buildModel(resolved, DEFAULT_MATS);
          const deck = model.primitives.find((p) => p.id === 'encimera');
          expect(deck?.kind).toBe('polygon');

          if (deck?.kind === 'polygon' && deck.holes) {
            const prof = Number(resolved.profundidad_meson);
            const anchoX = Number(resolved.ancho_total_x);
            const largoY = Number(resolved.largo_total_y);
            const xInt = anchoX - prof;

            const boxes: Array<[number, number, number, number]> = [];
            for (const hole of deck.holes) {
              expect(hole.type).toBe('stadium');
              if (hole.type === 'stadium') {
                const halfX = hole.orientation === 'H' ? hole.halfStraight + hole.rMinor : hole.rMinor;
                const halfY = hole.orientation === 'V' ? hole.halfStraight + hole.rMinor : hole.rMinor;
                const hx1 = hole.cx - halfX;
                const hx2 = hole.cx + halfX;
                const hy1 = hole.cy - halfY;
                const hy2 = hole.cy + halfY;

                expect(hx1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                expect(hy1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                expect(anchoX - hx2).toBeGreaterThanOrEqual(MIN_CURVE_METERS);

                if (cfg.modo === 'straight') {
                  expect(prof - hy2).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                } else {
                  if (hole.orientation === 'H') {
                    expect(xInt - hx2).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                    expect(prof - hy2).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                  } else {
                    expect(hx1 - xInt).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                    expect(hy1 - prof).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                    expect(largoY - hy2).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                  }
                }
                boxes.push([hx1, hx2, hy1, hy2]);
              }
            }

            // Pairwise non-overlap check (>= 0.003m clearance)
            for (let i = 0; i < boxes.length; i++) {
              for (let j = i + 1; j < boxes.length; j++) {
                const [ax1, ax2, ay1, ay2] = boxes[i];
                const [bx1, bx2, by1, by2] = boxes[j];
                const sepX = Math.max(bx1 - ax2, ax1 - bx2);
                const sepY = Math.max(by1 - ay2, ay1 - by2);
                expect(Math.max(sepX, sepY)).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
              }
            }
          }

          const py = compileRevit2027(model);
          expect(py).toContain('# -*- coding: utf-8 -*-');
          expect(py).toContain('NewSweep');
          expect(py).toContain('NewRevolution');

          const faucets = model.primitives.filter((p) => p.id.startsWith('grifo_cuello_'));
          expect(faucets).toHaveLength(Number(resolved.cantidad_bachas));
          for (const faucet of faucets) {
            expect(faucet.kind).toBe('sweep');
          }
        }
      }
    }
  });
});
