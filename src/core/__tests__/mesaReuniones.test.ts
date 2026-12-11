import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { mesaReunionesTemplate } from '../templates/mesaReuniones';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  mesaReunionesTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('mesa_reuniones template & Revit 2027 compiler integration', () => {
  it('clamps pedestals, cable grommets, and capsule min length non-destructively', () => {
    const raw = {
      forma_cubierta: 'capsula',
      largo_total: 1.0,
      ancho_total: 1.5,
      altura_total: 0.75,
      espesor_cubierta: 0.035,
      num_pedestales: 5,
      num_pases_cables: 5,
    };

    const { resolved, notices } = mesaReunionesTemplate.resolveParams(raw);
    expect(raw.largo_total).toBe(1.0);
    expect(resolved.largo_total).toBe(1.5);
    expect(resolved.num_pedestales).toBe(2);
    expect(Number(resolved.num_pases_cables)).toBeLessThan(5);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['largo_total', 'num_pedestales', 'num_pases_cables'])
    );
  });

  it('builds rectangular and capsule tables with horizontal X stretcher, updates activeBounds, and compiles to Revit 2027', () => {
    for (const forma of ['rectangular', 'capsula'] as const) {
      for (const showGrommets of [true, false]) {
        const { resolved } = mesaReunionesTemplate.resolveParams({
          forma_cubierta: forma,
          largo_total: 3.4,
          ancho_total: 1.3,
          altura_total: 0.75,
          espesor_cubierta: 0.035,
          num_pedestales: 3,
          num_pases_cables: 3,
          Mostrar_Faldon: true,
          Mostrar_Pase_Cables: showGrommets,
        });

        const model = validateModelIR(mesaReunionesTemplate.buildModel(resolved, DEFAULT_MATS));
        expect(model.category).toBe('OST_Furniture');

        const top = model.primitives.find((p) => p.id === 'cubierta_mesa');
        expect(top?.kind).toBe(forma === 'capsula' ? 'stadium' : 'box');

        const rail = model.primitives.find((p) => p.id === 'travesano_central');
        expect(rail?.kind).toBe('cylinder');
        if (rail?.kind === 'cylinder') {
          expect(rail.axis).toBe('X');
        }

        if (showGrommets) {
          expect(model.activeBounds[5]).toBeCloseTo(0.76, 3);
        } else {
          expect(model.activeBounds[5]).toBeCloseTo(0.75, 3);
          expect(model.fullBounds[5]).toBeCloseTo(0.76, 3);
        }

        for (const p of model.primitives) {
          if ('zIni' in p) {
            expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
          }
        }

        const py = compileRevit2027(model);
        expect(py).toContain('# -*- coding: utf-8 -*-');
        expect(py).toContain('loop_circle_axis');
        expect(py).toContain('NewSymbolicCurve');
        expect(py).toContain('NewBlend');

        const legs = model.primitives.filter((p) => p.kind === 'blend');
        expect(legs).toHaveLength(6); // 3 pedestals x (south + north A-frame legs)
      }
    }
  });
});
