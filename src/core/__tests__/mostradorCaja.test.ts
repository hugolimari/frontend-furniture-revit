import { describe, expect, it } from 'vitest';
import { compileRevit2027 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { listTemplates } from '../templates/catalog';
import { mostradorCajaTemplate } from '../templates/mostradorCaja';
import { ParamValue } from '../types';

function defaultParams(): Record<string, ParamValue> {
  return Object.fromEntries(mostradorCajaTemplate.params.map((p) => [p.id, p.defaultValue]));
}

describe('mostrador_caja template & Revit 2027 compiler integration', () => {
  it('supports negative Y coordinates for cashier chair and side partition, plus valid arc_band', () => {
    const raw = defaultParams();
    const { resolved, notices } = mostradorCajaTemplate.resolveParams(raw);
    expect(notices).toHaveLength(0);

    const materials = Object.fromEntries(
      mostradorCajaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = mostradorCajaTemplate.buildModel(
      resolved,
      materials,
      mostradorCajaTemplate.defaultCategory
    );

    const validated = validateModelIR(model);
    expect(validated.primitives.length).toBe(model.primitives.length);

    // Must extend into negative Y (chair at Y = -0.32 m and side partition to Y = -0.45 m)
    expect(model.fullBounds[2]).toBeLessThan(0);
    expect(model.activeBounds[2]).toBeLessThan(0);

    // Must include arc_band chair backrest with tight ring geometry and enclosed bounds
    const arcBands = model.primitives.filter((p) => p.kind === 'arc_band');
    expect(arcBands.length).toBeGreaterThanOrEqual(1);
    for (const band of arcBands) {
      if (band.kind === 'arc_band') {
        expect(band.rExt - band.rInt).toBeGreaterThanOrEqual(0.003);
        expect(Math.abs(band.angFin - band.angIni)).toBeGreaterThan(0);
        expect(Math.abs(band.angFin - band.angIni)).toBeLessThan(2 * Math.PI);
        expect(band.cx - band.rExt).toBeGreaterThanOrEqual(model.fullBounds[0] - 0.001);
        expect(band.cx + band.rExt).toBeLessThanOrEqual(model.fullBounds[1] + 0.001);
        expect(band.cy - band.rExt).toBeGreaterThanOrEqual(model.fullBounds[2] - 0.001);
        expect(band.cy + band.rExt).toBeLessThanOrEqual(model.fullBounds[3] + 0.001);
      }
    }
  });

  it('clamps dependent dimensions non-destructively when requested values violate clearances', () => {
    const raw = {
      ...defaultParams(),
      largo_total_x: 2.2,
      largo_modulo_caja_x: 1.6,
      altura_atencion: 1.0,
      altura_trabajo: 1.0,
      altura_escritorio: 0.82,
      cantidad_listones: 40,
    };

    const { resolved, notices } = mostradorCajaTemplate.resolveParams(raw);
    expect(resolved.largo_modulo_caja_x).toBe(1.2);
    expect(resolved.altura_trabajo).toBe(0.9);
    expect(resolved.altura_escritorio).toBe(0.79);
    expect(Number(resolved.cantidad_listones)).toBeLessThan(40);
    expect(notices.map((n) => n.code)).toEqual(
      expect.arrayContaining([
        'CLAMP_CAJA_LEN',
        'CLAMP_WORK_HEIGHT',
        'CLAMP_DESK_HEIGHT',
        'CLAMP_SLATS',
      ])
    );
  });

  it('toggles Abrir_Gaveta_Dinero and compiles Vis_Gaveta_Cerrada with not(...) formula only', () => {
    const materials = Object.fromEntries(
      mostradorCajaTemplate.defaultMaterials.map((m) => [m.id, m])
    );

    const closedRaw = {
      ...defaultParams(),
      Abrir_Gaveta_Dinero: false,
    };
    const closedResolved = mostradorCajaTemplate.resolveParams(closedRaw).resolved;
    const closedModel = mostradorCajaTemplate.buildModel(
      closedResolved,
      materials,
      'OST_Furniture'
    );

    const openRaw = {
      ...closedRaw,
      Abrir_Gaveta_Dinero: true,
    };
    const openResolved = mostradorCajaTemplate.resolveParams(openRaw).resolved;
    const openModel = mostradorCajaTemplate.buildModel(
      openResolved,
      materials,
      'OST_Furniture'
    );

    const closedDerived = closedModel.derivedParams.find(
      (d) => d.revitName === 'Vis_Gaveta_Cerrada'
    );
    const openDerived = openModel.derivedParams.find(
      (d) => d.revitName === 'Vis_Gaveta_Cerrada'
    );

    expect(closedDerived?.resolvedValue).toBe(true);
    expect(openDerived?.resolvedValue).toBe(false);

    const openDrawerPrims = openModel.primitives.filter(
      (p) => p.visibilityParamId === 'Abrir_Gaveta_Dinero'
    );
    const closedDrawerPrims = openModel.primitives.filter(
      (p) => p.visibilityParamId === 'Vis_Gaveta_Cerrada'
    );
    expect(openDrawerPrims.length).toBeGreaterThan(0);
    expect(closedDrawerPrims.length).toBeGreaterThan(0);

    // Ensure fullBounds keeps negative Y coverage regardless of toggle
    expect(closedModel.fullBounds[2]).toBeLessThan(0);
    expect(openModel.fullBounds[2]).toBeLessThan(0);

    const pySource = compileRevit2027(openModel);
    expect(pySource).toContain('# -*- coding: utf-8 -*-');
    expect(pySource).toContain('#! python2');
    expect(pySource).toContain('PAYLOAD_B64');
    expect(pySource).toContain('SpecTypeId.Length');
    expect(pySource).toContain('SpecTypeId.Boolean.YesNo');
    expect(pySource).toContain('GroupTypeId.IdentityData');
    expect(pySource).toContain('FamilyElementVisibility');
    expect(pySource).toContain('fm.SetFormula(p_der, "not(%s)" % dp["sourceRevitName"])');
    expect(pySource).not.toContain('fm.Set(p_der');
    expect(pySource).toContain('t.Commit()');
    expect(pySource).toContain('t.RollBack()');

    // Decode PAYLOAD_B64 and verify derivedParams payload embeds Vis_Gaveta_Cerrada -> Abrir_Gaveta_Dinero
    const match = pySource.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(match).not.toBeNull();
    if (match) {
      const b64Clean = match[1].replace(/[^A-Za-z0-9+/=]/g, '');
      const jsonStr = Buffer.from(b64Clean, 'base64').toString('utf8');
      const payload = JSON.parse(jsonStr);
      expect(payload.templateId).toBe('mostrador_caja');
      expect(payload.derivedParams).toEqual([
        expect.objectContaining({
          revitName: 'Vis_Gaveta_Cerrada',
          sourceRevitName: 'Abrir_Gaveta_Dinero',
        }),
      ]);
    }
  });

  it('never throws when sweeping altura_trabajo across full range or testing all template extremes', () => {
    const materials = Object.fromEntries(
      mostradorCajaTemplate.defaultMaterials.map((m) => [m.id, m])
    );

    // Exact regression scenario: default params + altura_trabajo raised to max (1.0)
    for (const altAtencion of [1.0, 1.1, 1.25]) {
      for (let altTrab = 0.8; altTrab <= 1.001; altTrab += 0.02) {
        const raw = {
          ...defaultParams(),
          altura_atencion: altAtencion,
          altura_trabajo: Number(altTrab.toFixed(2)),
        };
        const { resolved } = mostradorCajaTemplate.resolveParams(raw);
        const model = mostradorCajaTemplate.buildModel(resolved, materials, 'OST_Furniture');
        expect(model.primitives.length).toBeGreaterThan(0);
      }
    }

    // Extreme min/max sweep on every numeric parameter of every registered template
    for (const tpl of listTemplates()) {
      const base = Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]));
      const tplMats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
      for (const p of tpl.params) {
        if (p.kind === 'number') {
          for (const edgeVal of [p.min ?? p.defaultValue, p.max ?? p.defaultValue]) {
            const { resolved } = tpl.resolveParams({ ...base, [p.id]: edgeVal });
            const built = tpl.buildModel(resolved, tplMats, tpl.defaultCategory);
            expect(built.primitives.length).toBeGreaterThan(0);
          }
        }
      }
      // All-min and all-max numeric corners combined
      const allMin = { ...base };
      const allMax = { ...base };
      for (const p of tpl.params) {
        if (p.kind === 'number') {
          if (p.min !== undefined) allMin[p.id] = p.min;
          if (p.max !== undefined) allMax[p.id] = p.max;
        }
      }
      expect(
        tpl.buildModel(tpl.resolveParams(allMin).resolved, tplMats, tpl.defaultCategory).primitives
          .length
      ).toBeGreaterThan(0);
      expect(
        tpl.buildModel(tpl.resolveParams(allMax).resolved, tplMats, tpl.defaultCategory).primitives
          .length
      ).toBeGreaterThan(0);
    }
    // Manual inputs beyond standard slider ranges are allowed when physically consistent
    const customRaw = {
      ...defaultParams(),
      largo_total_x: 10.5,
      largo_modulo_caja_x: 2.4,
      altura_atencion: 1.4,
      altura_trabajo: 1.2,
      altura_escritorio: 0.95,
      cantidad_listones: 80,
    };
    const customRes = mostradorCajaTemplate.resolveParams(customRaw);
    expect(customRes.notices).toHaveLength(0);
    expect(customRes.resolved.largo_total_x).toBe(10.5);
    expect(customRes.resolved.cantidad_listones).toBe(80);
    const customModel = mostradorCajaTemplate.buildModel(customRes.resolved, materials, 'OST_Furniture');
    expect(customModel.primitives.length).toBeGreaterThan(80);
  });
});
