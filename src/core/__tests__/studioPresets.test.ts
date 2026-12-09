import { describe, expect, it } from 'vitest';
import {
  applyIdentityOverride,
  compileRevit2027,
  exportDrawingSvg,
  getStudioPresetsForTemplate,
  getTemplateById,
  listTemplates,
} from '..';

function decodePayloadFromPy(pySource: string): Record<string, unknown> {
  const match = pySource.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
  expect(match).not.toBeNull();
  const b64 = match![1].replace(/["\s]/g, '');
  const json = Buffer.from(b64, 'base64').toString('utf-8');
  return JSON.parse(json) as Record<string, unknown>;
}

describe('studioPresets and BIM identity overrides', () => {
  it('provides 2-3 valid studio presets per registered template with zero clamping notices', () => {
    const templates = listTemplates();
    for (const tpl of templates) {
      const presets = getStudioPresetsForTemplate(tpl.id);
      expect(presets.length).toBeGreaterThanOrEqual(2);
      expect(presets.length).toBeLessThanOrEqual(3);

      const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
      for (const preset of presets) {
        expect(preset.templateId).toBe(tpl.id);
        const { resolved, notices } = tpl.resolveParams(preset.params);
        expect(notices, `Preset ${preset.id} caused unexpected clamp`).toEqual([]);
        const model = tpl.buildModel(resolved, mats, preset.category);
        const py = compileRevit2027(model);
        expect(py).toContain('PAYLOAD_B64');
      }
    }
  });

  it('applies custom typeName, description, and typeComments to ModelIR, Revit PAYLOAD_B64, and SVG export', () => {
    const tpl = getTemplateById('estanteria')!;
    const { resolved } = tpl.resolveParams(
      Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]))
    );
    const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
    const base = tpl.buildModel(resolved, mats);

    const overridden = applyIdentityOverride(base, {
      typeName: 'Estante Archivo Estudio 240',
      description: 'Estantería corporativa personalizada',
      typeComments: 'Especificación BIM 2027 - Revisión A',
    });

    expect(overridden.typeName).toBe('Estante Archivo Estudio 240');
    expect(overridden.identity).toEqual({
      description: 'Estantería corporativa personalizada',
      typeComments: 'Especificación BIM 2027 - Revisión A',
    });

    const py = compileRevit2027(overridden);
    expect(py).toContain('Transaction(doc, u"MuebleGen: %s" % payload["typeName"])');
    const payload = decodePayloadFromPy(py);
    expect(payload.typeName).toBe('Estante Archivo Estudio 240');
    expect(payload.identity).toEqual({
      description: 'Estantería corporativa personalizada',
      typeComments: 'Especificación BIM 2027 - Revisión A',
    });

    const svg = exportDrawingSvg(overridden);
    expect(svg).toContain('Estante Archivo Estudio 240');
    expect(svg).toContain('Estantería corporativa personalizada');
  });
});
