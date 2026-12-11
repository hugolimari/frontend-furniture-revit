import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { closetVestidorTemplate } from '../templates/closetVestidor';
import { MaterialSpec, MIN_CURVE_METERS } from '../types';

const DEFAULT_MATS: Record<string, MaterialSpec> = Object.fromEntries(
  closetVestidorTemplate.defaultMaterials.map((m) => [m.id, m])
);

describe('closet_vestidor template & Revit 2027 compiler integration', () => {
  it('clamps num_cuerpos, repisas_por_cuerpo, and num_cajones non-destructively when envelope shrinks', () => {
    const raw = {
      ancho_total: 0.9,
      alto_total: 1.4,
      profundidad: 0.45,
      espesor_tablero: 0.025,
      num_cuerpos: 6,
      repisas_por_cuerpo: 6,
      num_cajones: 5,
    };

    const { resolved, notices } = closetVestidorTemplate.resolveParams(raw);
    expect(raw.num_cuerpos).toBe(6);
    expect(raw.num_cajones).toBe(5);
    expect(resolved.num_cuerpos).toBe(2);
    expect(resolved.repisas_por_cuerpo).toBe(2);
    expect(resolved.num_cajones).toBe(4);
    expect(notices.map((n) => n.paramId)).toEqual(
      expect.arrayContaining(['num_cuerpos', 'repisas_por_cuerpo', 'num_cajones'])
    );
  });

  it('toggles Abrir_Cajonera with Vis_Cajonera_Cerrada not(...) formula, includes cylinder hardware, and updates activeBounds', () => {
    const closedResolved = closetVestidorTemplate.resolveParams({
      ancho_total: 2.1,
      alto_total: 2.2,
      profundidad: 0.6,
      espesor_tablero: 0.02,
      num_cuerpos: 3,
      repisas_por_cuerpo: 3,
      num_cajones: 3,
      Abrir_Cajonera: false,
      Mostrar_Puertas: false,
      Mostrar_Zocalo: true,
      Mostrar_Panel_Trasero: true,
    }).resolved;
    const closedModel = closetVestidorTemplate.buildModel(closedResolved, DEFAULT_MATS);

    const openResolved = closetVestidorTemplate.resolveParams({
      ...closedResolved,
      Abrir_Cajonera: true,
    }).resolved;
    const openModel = closetVestidorTemplate.buildModel(openResolved, DEFAULT_MATS);

    expect(closedModel.derivedParams[0]?.resolvedValue).toBe(true);
    expect(openModel.derivedParams[0]?.resolvedValue).toBe(false);

    // Closed without doors stays at Y >= 0; open drawers extend into negative Y
    expect(closedModel.activeBounds[2]).toBeGreaterThanOrEqual(0);
    expect(openModel.activeBounds[2]).toBeLessThan(-0.2);
    expect(closedModel.fullBounds[2]).toBeLessThan(-0.2);

    // Must contain cylinder primitives (rod brackets / door handles)
    expect(openModel.primitives.some((p) => p.kind === 'cylinder')).toBe(true);

    const py = compileRevit2027(openModel);
    expect(py).toContain('fm.SetFormula(p_der, "not(%s)" % dp["sourceRevitName"])');
    expect(py).not.toContain('fm.Set(p_der');
    const match = py.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
    expect(match).not.toBeNull();
    const payload = JSON.parse(
      Buffer.from(match![1].replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf8')
    );
    expect(payload.category).toBe('OST_Casework');
  });

  it('validates geometry & compiles across single/double door widths and visibility toggles', () => {
    for (const cuerpos of [1, 2, 4]) {
      for (const puertas of [false, true]) {
        const { resolved } = closetVestidorTemplate.resolveParams({
          ancho_total: 2.2,
          alto_total: 2.2,
          profundidad: 0.6,
          espesor_tablero: 0.02,
          num_cuerpos: cuerpos,
          repisas_por_cuerpo: 3,
          num_cajones: 3,
          Abrir_Cajonera: false,
          Mostrar_Puertas: puertas,
          Mostrar_Zocalo: true,
          Mostrar_Panel_Trasero: true,
        });
        const model = validateModelIR(closetVestidorTemplate.buildModel(resolved, DEFAULT_MATS));

        for (const p of model.primitives) {
          if ('zIni' in p) {
            expect(p.zFin - p.zIni).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
          }
          if (p.kind === 'box') {
            expect(p.x2 - p.x1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
            expect(p.y2 - p.y1).toBeGreaterThanOrEqual(MIN_CURVE_METERS);
          }
        }

        if (puertas) {
          expect(model.activeBounds[2]).toBeLessThan(0);
          expect(model.symbolicLines?.some((s) => s.visibilityParamId === 'Mostrar_Puertas')).toBe(true);
        }

        const py = compileRevit2027(model);
        expect(py).toContain('# -*- coding: utf-8 -*-');
        expect(py).toContain('NewSymbolicCurve');
      }
    }
  });
});
