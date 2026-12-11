import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { muebleTvAlistonadoTemplate } from '../templates/muebleTvAlistonado';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  muebleTvAlistonadoTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('mueble_tv_alistonado template & Revit 2027 compiler integration', () => {
  it('clamps alto_total, num_modulos, and cantidad_listones non-destructively', () => {
    const raw = {
      ancho_total: 1.1,
      alto_total: 0.9,
      profundidad_credenza: 0.4,
      alto_credenza: 0.6,
      num_modulos: 6,
      cantidad_listones: 45,
    };

    const { resolved, notices } = muebleTvAlistonadoTemplate.resolveParams(raw);
    expect(raw.alto_total).toBe(0.9);
    expect(resolved.alto_total).toBe(1.45); // 0.60 + 0.85
    expect(resolved.num_modulos).toBe(3);
    expect(Number(resolved.cantidad_listones)).toBeLessThan(45);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['alto_total', 'num_modulos', 'cantidad_listones'])
    );
  });

  it('updates activeBounds when toggling Mostrar_Panel_Alistonado and compiles to Revit 2027', () => {
    for (const showPanel of [true, false]) {
      for (const showTv of [true, false]) {
        const { resolved } = muebleTvAlistonadoTemplate.resolveParams({
          ancho_total: 2.4,
          alto_total: 2.2,
          profundidad_credenza: 0.42,
          alto_credenza: 0.48,
          num_modulos: 4,
          cantidad_listones: 24,
          Mostrar_Panel_Alistonado: showPanel,
          Mostrar_Repisa_Superior: false,
          Mostrar_Pantalla_TV: showTv,
          Mostrar_Zocalo: true,
        });

        const model = validateModelIR(
          muebleTvAlistonadoTemplate.buildModel(resolved, DEFAULT_MATS)
        );
        expect(model.category).toBe('OST_Furniture');

        if (showPanel) {
          expect(model.activeBounds[5]).toBeCloseTo(2.2, 3);
        } else {
          expect(model.activeBounds[5]).toBeLessThan(2.0);
          expect(model.fullBounds[5]).toBeCloseTo(2.2, 3);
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
