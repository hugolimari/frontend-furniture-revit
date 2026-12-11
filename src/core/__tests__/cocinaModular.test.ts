import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { cocinaModularTemplate } from '../templates/cocinaModular';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  cocinaModularTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('cocina_modular template & Revit 2027 compiler integration', () => {
  it('clamps dependent L-arm and straight widths non-destructively for simple and double sinks', () => {
    const raw = {
      modo: 'L',
      ancho_total_x: 0.8,
      largo_total_y: 0.9,
      profundidad_bajo: 0.7,
      altura_cubierta: 0.9,
      altura_alacena: 0.72,
      tipo_tarja: 'doble',
    };

    const { resolved, notices } = cocinaModularTemplate.resolveParams(raw);
    expect(raw.ancho_total_x).toBe(0.8);
    expect(resolved.ancho_total_x).toBe(1.65); // 0.70 + 0.95
    expect(resolved.largo_total_y).toBe(1.45); // 0.70 + 0.75
    expect(notices.map((n) => n.paramId)).toEqual(['ancho_total_x', 'largo_total_y']);
  });

  it('builds valid polygon sink cutouts (1 or 2 holes), updates activeBounds on Mostrar_Alacena_Superior, and compiles to Revit 2027', () => {
    const configs = [
      { modo: 'straight', tipo_tarja: 'simple', ancho_total_x: 2.4, largo_total_y: 1.8, profundidad_bajo: 0.62 },
      { modo: 'straight', tipo_tarja: 'doble', ancho_total_x: 3.0, largo_total_y: 1.8, profundidad_bajo: 0.65 },
      { modo: 'L', tipo_tarja: 'simple', ancho_total_x: 2.6, largo_total_y: 2.1, profundidad_bajo: 0.62 },
      { modo: 'L', tipo_tarja: 'doble', ancho_total_x: 2.8, largo_total_y: 2.2, profundidad_bajo: 0.65 },
    ];

    for (const cfg of configs) {
      for (const showAlacena of [true, false]) {
        for (const showZocalo of [true, false]) {
          const { resolved } = cocinaModularTemplate.resolveParams({
            ...cfg,
            altura_cubierta: 0.9,
            altura_alacena: 0.72,
            Mostrar_Alacena_Superior: showAlacena,
            Mostrar_Zocalo: showZocalo,
            Mostrar_Salpicadero: true,
          });
          const model = cocinaModularTemplate.buildModel(resolved, DEFAULT_MATS);
          const validated = validateModelIR(model);
          expect(validated.category).toBe('OST_Casework');

          const cubierta = model.primitives.find((p) => p.id === 'cubierta_cocina');
          expect(cubierta?.kind).toBe('polygon');
          if (cubierta?.kind === 'polygon') {
            expect(cubierta.holes?.length).toBe(cfg.tipo_tarja === 'doble' ? 2 : 1);
          }

          // Active Z bound drops from upper wall cabinet top to gooseneck faucet top when Mostrar_Alacena_Superior=false
          if (showAlacena) {
            expect(model.activeBounds[5]).toBeCloseTo(0.9 + 0.55 + 0.72, 3);
          } else {
            expect(model.activeBounds[5]).toBeCloseTo(0.9 + 0.28, 3);
            expect(model.fullBounds[5]).toBeCloseTo(0.9 + 0.55 + 0.72, 3);
          }

          // Minimum extrusion & box dims invariant
          for (const p of model.primitives) {
            if ('zIni' in p) {
              expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
            }
            if (p.kind === 'box') {
              expect(p.x2 - p.x1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
              expect(p.y2 - p.y1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
            }
          }

          const py = compileRevit2027(model);
          expect(py).toContain('# -*- coding: utf-8 -*-');
          expect(py).toContain('NewSymbolicCurve');
          expect(py).toContain('NewSweep');
          expect(py).toContain('NewRevolution');
          const faucet = model.primitives.find((p) => p.id === 'grifo_cuello');
          expect(faucet?.kind).toBe('sweep');
          const match = py.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
          expect(match).not.toBeNull();
          const payload = JSON.parse(
            Buffer.from(match![1].replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8')
          );
          expect(payload.category).toBe('OST_Casework');
        }
      }
    }
  });
});
