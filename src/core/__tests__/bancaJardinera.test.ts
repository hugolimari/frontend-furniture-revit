import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { bancaJardineraTemplate } from '../templates/bancaJardinera';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  bancaJardineraTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('banca_jardinera template & Revit 2027 compiler integration', () => {
  it('clamps planter width and slat count non-destructively when bench shrinks', () => {
    const raw = {
      largo_total: 1.3,
      profundidad_total: 0.45,
      altura_asiento: 0.45,
      ancho_jardinera: 1.1,
      cantidad_listones: 10,
    };

    const { resolved, notices } = bancaJardineraTemplate.resolveParams(raw);
    expect(raw.ancho_jardinera).toBe(1.1);
    expect(resolved.ancho_jardinera).toBe(0.6); // 1.30 - 0.70
    expect(Number(resolved.cantidad_listones)).toBeLessThan(10);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['ancho_jardinera', 'cantidad_listones'])
    );
  });

  it('builds planter polygon cavity, toggles Mostrar_Respaldo and Mostrar_Jardinera on activeBounds, and compiles to Revit 2027', () => {
    for (const showBack of [true, false]) {
      for (const showPlanter of [true, false]) {
        const { resolved } = bancaJardineraTemplate.resolveParams({
          largo_total: 2.4,
          profundidad_total: 0.65,
          altura_asiento: 0.45,
          ancho_jardinera: 0.7,
          cantidad_listones: 6,
          Mostrar_Respaldo: showBack,
          Mostrar_Jardinera: showPlanter,
        });

        const model = validateModelIR(bancaJardineraTemplate.buildModel(resolved, DEFAULT_MATS));
        expect(model.category).toBe('OST_Furniture');

        const planter = model.primitives.find((p) => p.id === 'cuerpo_jardinera');
        expect(planter?.kind).toBe('polygon');
        if (planter?.kind === 'polygon') {
          expect(planter.holes?.length).toBe(1);
        }

        if (showPlanter) {
          expect(model.activeBounds[1]).toBeCloseTo(2.4, 3);
        } else {
          expect(model.activeBounds[1]).toBeCloseTo(1.7, 3);
          expect(model.fullBounds[1]).toBeCloseTo(2.4, 3);
        }

        if (!showPlanter && !showBack) {
          expect(model.activeBounds[5]).toBeCloseTo(0.45, 3);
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
