import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { recepcionCurvaTemplate } from '../templates/recepcionCurva';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  recepcionCurvaTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('recepcion_curva template & Revit 2027 compiler integration', () => {
  it('clamps profundidad_mostrador, altura_trabajo, angulo_barrido_deg, and num_pases_cables non-destructively', () => {
    const raw = {
      radio_exterior: 0.9,
      profundidad_mostrador: 0.85,
      angulo_barrido_deg: 20,
      altura_atencion: 1.0,
      altura_trabajo: 0.98,
      altura_zocalo: 0.1,
      num_pases_cables: 8,
    };

    const { resolved, notices } = recepcionCurvaTemplate.resolveParams(raw);
    expect(raw.profundidad_mostrador).toBe(0.85);
    expect(raw.angulo_barrido_deg).toBe(20);
    expect(resolved.profundidad_mostrador).toBe(0.6); // 0.90 - 0.30
    expect(resolved.angulo_barrido_deg).toBe(30);
    expect(resolved.altura_trabajo).toBe(0.88); // 1.00 - 0.12
    expect(Number(resolved.num_pases_cables)).toBeLessThan(8);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining([
        'profundidad_mostrador',
        'angulo_barrido_deg',
        'altura_trabajo',
        'num_pases_cables',
      ])
    );
  });

  it('builds valid concentric arc_bands across sweeps (<=180° and >180°), updates activeBounds, and compiles to Revit 2027', () => {
    for (const sweepDeg of [60, 120, 210]) {
      for (const showRepisa of [true, false]) {
        for (const showCables of [true, false]) {
          const { resolved } = recepcionCurvaTemplate.resolveParams({
            radio_exterior: 1.6,
            profundidad_mostrador: 0.75,
            angulo_barrido_deg: sweepDeg,
            altura_atencion: 1.12,
            altura_trabajo: 0.76,
            altura_zocalo: 0.1,
            num_pases_cables: 2,
            Mostrar_Repisa_Atencion: showRepisa,
            Mostrar_Zocalo: true,
            Mostrar_Pase_Cables: showCables,
          });

          const model = validateModelIR(
            recepcionCurvaTemplate.buildModel(resolved, DEFAULT_MATS)
          );
          expect(model.category).toBe('OST_Furniture');

          const arcBands = model.primitives.filter((p) => p.kind === 'arc_band');
          expect(arcBands.length).toBeGreaterThanOrEqual(4);
          for (const band of arcBands) {
            if (band.kind === 'arc_band') {
              expect(band.rExt - band.rInt).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
              expect(band.angFin - band.angIni).toBeGreaterThanOrEqual(0.05);
              expect(band.angFin - band.angIni).toBeLessThanOrEqual(1.95 * Math.PI);
            }
          }

          if (showRepisa) {
            expect(model.activeBounds[5]).toBeCloseTo(1.12, 3);
          } else {
            expect(model.activeBounds[5]).toBeCloseTo(showCables ? 0.772 : 0.76, 3);
            expect(model.fullBounds[5]).toBeCloseTo(1.12, 3);
          }

          const py = compileRevit2027(model);
          expect(py).toContain('# -*- coding: utf-8 -*-');
          expect(py).toContain('NewSymbolicCurve');
          const match = py.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
          expect(match).not.toBeNull();
          const payload = JSON.parse(
            Buffer.from(match![1].replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8')
          );
          expect(payload.category).toBe('OST_Furniture');
        }
      }
    }
  });
});
