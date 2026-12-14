// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  buildDefaultTemplateModel,
  compileCustomTemplate,
  CUSTOM_EXAMPLE_SPECS,
  customMesaEsculturalSpec,
  MaterialSpec,
  ParamValue,
} from '../index';
import { exportModelGlb } from '../../services/meshExporters';

describe('Part 9A — CustomTemplateSpecV1 Binary GLB Export', () => {
  it('exports valid binary GLB meshes for both example CustomTemplateSpecV1 templates and enum variants', async () => {
    for (const spec of CUSTOM_EXAMPLE_SPECS) {
      const tpl = compileCustomTemplate(spec);
      const model = buildDefaultTemplateModel(tpl);

      const glb = await exportModelGlb(model);
      expect(glb.byteLength).toBeGreaterThan(64);
      const magic = new TextDecoder().decode(new Uint8Array(glb, 0, 4));
      expect(magic).toBe('glTF');
    }

    // Also verify octagonal polygon-with-hole tabletop variant on customMesaEsculturalSpec
    const mesaTpl = compileCustomTemplate(customMesaEsculturalSpec);
    const raw: Record<string, ParamValue> = Object.fromEntries(
      mesaTpl.params.map((p) => [p.id, p.defaultValue])
    );
    raw.forma_cubierta = 'octagonal';
    const { resolved } = mesaTpl.resolveParams(raw);
    const mats: Record<string, MaterialSpec> = Object.fromEntries(
      mesaTpl.defaultMaterials.map((m) => [m.id, m])
    );
    const octModel = mesaTpl.buildModel(resolved, mats, mesaTpl.defaultCategory);

    const octGlb = await exportModelGlb(octModel);
    expect(octGlb.byteLength).toBeGreaterThan(64);
    expect(new TextDecoder().decode(new Uint8Array(octGlb, 0, 4))).toBe('glTF');
  });
});
