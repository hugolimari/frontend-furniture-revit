import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { camaCabeceraTemplate } from '../templates/camaCabecera';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  camaCabeceraTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('cama_cabecera template & Revit 2027 compiler integration', () => {
  it('clamps mattress & nightstand dimensions non-destructively', () => {
    const raw = {
      ancho_colchon: 0.4,
      largo_colchon: 1.2,
      alto_cabecera: 0.5,
      ancho_buro: 0.1,
    };

    const { resolved, notices } = camaCabeceraTemplate.resolveParams(raw);
    expect(raw.ancho_colchon).toBe(0.4);
    expect(resolved.ancho_colchon).toBe(0.8);
    expect(resolved.largo_colchon).toBe(1.6);
    expect(resolved.alto_cabecera).toBe(0.75);
    expect(resolved.ancho_buro).toBe(0.3);
    expect(notices).toHaveLength(4);
  });

  it('updates activeBounds X when toggling Mostrar_Buros and compiles cleanly to Revit 2027', () => {
    for (const showBuros of [true, false]) {
      for (const showAlmohadas of [true, false]) {
        const { resolved } = camaCabeceraTemplate.resolveParams({
          ancho_colchon: 1.6,
          largo_colchon: 2.0,
          alto_cabecera: 1.2,
          ancho_buro: 0.5,
          Mostrar_Buros: showBuros,
          Mostrar_Almohadas: showAlmohadas,
        });

        const model = validateModelIR(
          camaCabeceraTemplate.buildModel(resolved, DEFAULT_MATS)
        );
        expect(model.category).toBe('OST_Furniture');

        if (showBuros) {
          expect(model.activeBounds[0]).toBe(0);
          expect(model.activeBounds[1]).toBeCloseTo(2.76, 3);
        } else {
          expect(model.activeBounds[0]).toBeCloseTo(0.54, 3);
          expect(model.activeBounds[1]).toBeCloseTo(2.22, 3);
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
