import { describe, expect, it } from 'vitest';
import {
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  listTemplates,
  mostradorCajaTemplate,
  ParamValue,
} from '../index';

function buildModelForTemplate(tplId: string, paramOverrides: Record<string, ParamValue> = {}) {
  const tpl = listTemplates().find((t) => t.id === tplId)!;
  const raw = {
    ...Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue])),
    ...paramOverrides,
  };
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats, tpl.defaultCategory);
}

describe('Core optional CAD / BOM exporters (CSV, SVG, DXF)', () => {
  it('generates valid BOM CSV, 2D SVG, and R12 DXF for all registered templates', () => {
    for (const tpl of listTemplates()) {
      const model = buildModelForTemplate(tpl.id);

      const csv = exportBomCsv(model);
      expect(csv.startsWith('\uFEFFid,kind,material,length_x_mm,depth_y_mm,height_z_mm')).toBe(true);
      const dataRows = csv.trim().split('\n').slice(1);
      expect(dataRows.length).toBeGreaterThan(0);

      const svg = exportDrawingSvg(model);
      expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
      expect(svg).toContain('PLANTA (XY)');
      expect(svg).toContain('ELEVACIÓN FRENTE (XZ)');
      expect(svg).toContain('</svg>');

      const dxf = exportCadDxf(model);
      expect(dxf).toContain('$ACADVER\n1\nAC1009');
      expect(dxf).toContain('SECTION\n2\nENTITIES');
      expect(dxf).toContain('3DFACE');
      expect(dxf.trimEnd().endsWith('0\nEOF')).toBe(true);
    }
  });

  it('respects visibilityParamId and derivedParams toggles in optional exports', () => {
    const mats = Object.fromEntries(mostradorCajaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const baseRaw = Object.fromEntries(
      mostradorCajaTemplate.params.map((p) => [p.id, p.defaultValue])
    );

    const closedModel = mostradorCajaTemplate.buildModel(
      mostradorCajaTemplate.resolveParams({ ...baseRaw, Abrir_Gaveta_Dinero: false }).resolved,
      mats
    );
    const closedCsv = exportBomCsv(closedModel);
    expect(closedCsv).toContain('gaveta_frente_cerrada');
    expect(closedCsv).not.toContain('gaveta_bandeja_abierta');

    const openModel = mostradorCajaTemplate.buildModel(
      mostradorCajaTemplate.resolveParams({ ...baseRaw, Abrir_Gaveta_Dinero: true }).resolved,
      mats
    );
    const openCsv = exportBomCsv(openModel);
    expect(openCsv).not.toContain('gaveta_frente_cerrada');
    expect(openCsv).toContain('gaveta_bandeja_abierta');
  });
});
