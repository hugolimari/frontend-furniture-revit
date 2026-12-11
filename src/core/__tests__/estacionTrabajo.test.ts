import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { filterActivePrimitives, filterActiveSymbolicLines } from '../export/shared';
import { validateModelIR } from '../geometry/sanitizer';
import { estacionTrabajoTemplate } from '../templates/estacionTrabajo';
import { evalVisibilityParam, MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  estacionTrabajoTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('estacion_trabajo template & Revit 2027 compiler integration', () => {
  it('clamps station count and desk dimensions non-destructively', () => {
    const raw = {
      modo: 'simple',
      num_puestos: 12,
      ancho_puesto: 0.5,
      profundidad_puesto: 0.3,
      altura_cubierta: 0.75,
      altura_mampara: 0.4,
    };

    const { resolved, notices } = estacionTrabajoTemplate.resolveParams(raw);
    expect(raw.num_puestos).toBe(12);
    expect(resolved.num_puestos).toBe(8);
    expect(resolved.ancho_puesto).toBe(0.9);
    expect(resolved.profundidad_puesto).toBe(0.55);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['num_puestos', 'ancho_puesto', 'profundidad_puesto'])
    );
  });

  it('builds single and double workstations, toggles Abrir_Cajon (not formula) & Mostrar_Mampara, and compiles to Revit 2027', () => {
    for (const modo of ['simple', 'doble'] as const) {
      for (const showMampara of [true, false]) {
        for (const openDrawer of [false, true]) {
          const { resolved } = estacionTrabajoTemplate.resolveParams({
            modo,
            num_puestos: 2,
            ancho_puesto: 1.4,
            profundidad_puesto: 0.75,
            altura_cubierta: 0.75,
            altura_mampara: 0.4,
            Mostrar_Mampara: showMampara,
            Mostrar_Cajonera: true,
            Abrir_Cajon: openDrawer,
          });

          const model = validateModelIR(
            estacionTrabajoTemplate.buildModel(resolved, DEFAULT_MATS)
          );
          expect(model.category).toBe('OST_Furniture');
          expect(model.derivedParams[0]?.resolvedValue).toBe(!openDrawer);

          if (showMampara) {
            expect(model.activeBounds[5]).toBeCloseTo(1.15, 3);
          } else {
            expect(model.activeBounds[5]).toBeCloseTo(0.756, 3);
          }

          if (openDrawer) {
            expect(model.activeBounds[2]).toBeLessThan(-0.2);
          } else {
            expect(model.activeBounds[2]).toBeGreaterThanOrEqual(0);
          }

          for (const p of model.primitives) {
            if ('zIni' in p) {
              expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
            }
          }

          const py = compileRevit2027(model);
          expect(py).toContain('# -*- coding: utf-8 -*-');
          expect(py).toContain('fm.SetFormula(p_der, "not(%s)" % dp["sourceRevitName"])');
        }
      }
    }
  });

  it('hides top pedestal drawer and handle everywhere when Mostrar_Cajonera is false', () => {
    for (const openDrawer of [false, true]) {
      const { resolved } = estacionTrabajoTemplate.resolveParams({
        modo: 'simple',
        num_puestos: 1,
        ancho_puesto: 1.4,
        profundidad_puesto: 0.75,
        altura_cubierta: 0.75,
        altura_mampara: 0.4,
        Mostrar_Mampara: false,
        Mostrar_Cajonera: false,
        Abrir_Cajon: openDrawer,
      });

      const model = estacionTrabajoTemplate.buildModel(resolved, DEFAULT_MATS);
      const activeIds = filterActivePrimitives(model).map((p) => p.id);
      const activeSymIds = filterActiveSymbolicLines(model).map((s) => s.id);

      expect(activeIds.some((id) => id.includes('cajon'))).toBe(false);
      expect(activeIds.some((id) => id.includes('tirador_sup'))).toBe(false);
      expect(activeSymIds).toHaveLength(0);
      expect(model.activeBounds[2]).toBeGreaterThanOrEqual(0);

      for (const prim of model.primitives) {
        if (prim.id.includes('cajon') || prim.id.includes('tirador_sup')) {
          expect(evalVisibilityParam(prim.visibilityParamId, resolved, model.derivedParams)).toBe(
            false
          );
        }
      }
    }
  });
});
