import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { boothRestauranteTemplate } from '../templates/boothRestaurante';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  boothRestauranteTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('booth_restaurante template & Revit 2027 compiler integration', () => {
  it('clamps alto_respaldo relative to altura_asiento non-destructively', () => {
    const raw = {
      configuracion: 'doble_cara',
      ancho_booth: 0.5,
      profundidad_total: 1.0,
      altura_asiento: 0.5,
      alto_respaldo: 0.6,
    };

    const { resolved, notices } = boothRestauranteTemplate.resolveParams(raw);
    expect(raw.alto_respaldo).toBe(0.6);
    expect(resolved.ancho_booth).toBe(0.8);
    expect(resolved.profundidad_total).toBe(1.4);
    expect(resolved.alto_respaldo).toBe(0.85);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['ancho_booth', 'profundidad_total', 'alto_respaldo'])
    );
  });

  it('builds single and opposing double booths, updates activeBounds on acoustic canopy & side panel, and compiles to Revit 2027', () => {
    for (const cfg of ['cara_simple', 'doble_cara'] as const) {
      for (const showSide of [true, false]) {
        for (const showCanopy of [false, true]) {
          const { resolved } = boothRestauranteTemplate.resolveParams({
            configuracion: cfg,
            ancho_booth: 1.35,
            profundidad_total: 1.85,
            alto_respaldo: 1.15,
            altura_asiento: 0.46,
            Mostrar_Mesa: true,
            Mostrar_Panel_Lateral: showSide,
            Mostrar_Techo_Acustico: showCanopy,
          });

          const model = validateModelIR(
            boothRestauranteTemplate.buildModel(resolved, DEFAULT_MATS)
          );
          expect(model.category).toBe('OST_Furniture');

          if (showCanopy) {
            expect(model.activeBounds[5]).toBeGreaterThan(1.8);
          } else {
            expect(model.activeBounds[5]).toBeCloseTo(1.15, 3);
          }

          if (!showSide && !showCanopy) {
            expect(model.activeBounds[0]).toBeCloseTo(0.06, 3);
          }

          for (const p of model.primitives) {
            if ('zIni' in p) {
              expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
            }
          }

          const py = compileRevit2027(model);
          expect(py).toContain('# -*- coding: utf-8 -*-');
          expect(py).toContain('NewSymbolicCurve');
          expect(py).toContain('RotateElement');

          const backrests = model.primitives.filter((p) => p.id.endsWith('_respaldo'));
          expect(backrests.length).toBeGreaterThanOrEqual(1);
          for (const br of backrests) {
            expect(br.rotation).toBeDefined();
            expect(Math.abs(br.rotation![0])).toBeGreaterThan(0.05);
            expect(br.pivot).toBeDefined();
          }
          if (cfg === 'doble_cara') {
            expect(py).toContain('NewRevolution');
            const tableBase = model.primitives.find((p) => p.id === 'mesa_booth_base');
            expect(tableBase?.kind).toBe('revolve');
          }

          const post = model.primitives.find((p) => p.id === 'poste_techo_acustico');
          expect(post).toBeDefined();
          expect(post?.visibilityParamId).toBe('Vis_Poste_Techo_Acustico');
          const derivedPost = model.derivedParams.find(
            (d) => d.id === 'Vis_Poste_Techo_Acustico'
          );
          expect(derivedPost?.resolvedValue).toBe(!showSide && showCanopy);
        }
      }
    }
  });
});
