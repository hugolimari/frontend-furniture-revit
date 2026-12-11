import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { estanteriaTemplate } from '../templates/estanteria';
import { getTemplateById, listTemplates } from '../templates/catalog';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('estanteriaTemplate & catalog', () => {
  it('registers estanteria in catalog', () => {
    expect(listTemplates().map((t) => t.id)).toContain('estanteria');
    expect(getTemplateById('estanteria')).toBe(estanteriaTemplate);
  });

  it('clamps columns and levels non-destructively when envelope shrinks', () => {
    const raw = {
      ancho_total: 0.6,
      alto_total: 0.8,
      profundidad: 0.25,
      espesor_tablero: 0.04,
      alto_zocalo: 0.15,
      columnas: 6,
      niveles: 8,
    };

    const { resolved, notices } = estanteriaTemplate.resolveParams(raw);
    // raw input untouched
    expect(raw.columnas).toBe(6);
    expect(raw.niveles).toBe(8);

    // clamped to valid clear bays
    expect(resolved.columnas).toBe(1);
    expect(resolved.niveles).toBe(2);
    expect(notices.map((n) => n.paramId)).toEqual(['columnas', 'niveles']);
  });

  it('validates B-Rep invariants across extreme dimensions and all 8 toggle combinations', () => {
    const dims = [
      { ancho_total: 0.6, alto_total: 0.8, profundidad: 0.25, espesor_tablero: 0.015, alto_zocalo: 0.05, columnas: 1, niveles: 2 },
      { ancho_total: 3.0, alto_total: 2.6, profundidad: 0.6, espesor_tablero: 0.04, alto_zocalo: 0.15, columnas: 6, niveles: 8 },
      { ancho_total: 1.6, alto_total: 2.0, profundidad: 0.35, espesor_tablero: 0.025, alto_zocalo: 0.08, columnas: 2, niveles: 5 }, // >0.55m bay -> double doors
    ];

    for (const d of dims) {
      for (const panel of [true, false]) {
        for (const zocalo of [true, false]) {
          for (const puertas of [true, false]) {
            const { resolved } = estanteriaTemplate.resolveParams({
              ...d,
              Mostrar_Panel_Trasero: panel,
              Mostrar_Zocalo: zocalo,
              Mostrar_Puertas_Inferiores: puertas,
            });
            const model = estanteriaTemplate.buildModel(resolved, DEFAULT_MATS);

            // Side panels always reach Z = 0
            const leftSide = model.primitives.find((p) => p.id === 'costado_izq');
            expect(leftSide && 'zIni' in leftSide ? leftSide.zIni : undefined).toBe(0);
            expect(leftSide && 'zFin' in leftSide ? leftSide.zFin : undefined).toBe(resolved.alto_total);

            // All primitives satisfy >= 0.003m
            for (const p of model.primitives) {
              if ('zIni' in p) {
                expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
              }
              if (p.kind === 'box') {
                expect(p.x2 - p.x1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
                expect(p.y2 - p.y1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
              }
            }

            // Active bounds include negative Y handles only when Mostrar_Puertas_Inferiores is true
            if (puertas) {
              expect(model.activeBounds[2]).toBeLessThan(0);
            } else {
              expect(model.activeBounds[2]).toBeGreaterThanOrEqual(0);
              expect(model.fullBounds[2]).toBeLessThan(0);
            }

            // Compiles cleanly to Revit 2027 Python
            const py = compileRevit2027(model);
            expect(py).toContain('# -*- coding: utf-8 -*-');
          }
        }
      }
    }
  });

  it('allows manual custom sizes above slider max when geometrically feasible and clamps physical impossibilities', () => {
    const custom = estanteriaTemplate.resolveParams({
      ancho_total: 5.5,
      alto_total: 3.4,
      profundidad: 0.8,
      espesor_tablero: 0.03,
      alto_zocalo: 0.1,
      columnas: 10,
      niveles: 10,
    });
    expect(custom.notices).toHaveLength(0);
    expect(custom.resolved.ancho_total).toBe(5.5);
    expect(custom.resolved.columnas).toBe(10);
    expect(custom.resolved.niveles).toBe(10);

    const tooSmall = estanteriaTemplate.resolveParams({
      ancho_total: 0.1,
      alto_total: 0.2,
      profundidad: 0.05,
      espesor_tablero: 0.025,
      alto_zocalo: 0.08,
      columnas: 1,
      niveles: 2,
    });
    expect(tooSmall.resolved.ancho_total).toBe(0.3);
    expect(tooSmall.resolved.alto_total).toBe(0.595);
    expect(tooSmall.resolved.profundidad).toBe(0.15);
    expect(tooSmall.notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['profundidad', 'ancho_total', 'alto_total'])
    );
  });
});
