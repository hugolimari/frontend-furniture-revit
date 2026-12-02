// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lavamanosTemplate, mostradorCajaTemplate, TemplateDefinition } from '../../core';
import { exportModelGlb, exportModelObj, exportModelStl } from '../meshExporters';

function buildDefaultModel(tpl: TemplateDefinition) {
  const raw = Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]));
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats, tpl.defaultCategory);
}

describe('Three.js optional 3D mesh exporters (GLB, STL, OBJ)', () => {
  it('exports valid binary GLB, binary STL, and OBJ meshes for all primitive shapes', async () => {
    for (const tpl of [lavamanosTemplate, mostradorCajaTemplate]) {
      const model = buildDefaultModel(tpl);

      const stl = exportModelStl(model);
      expect(stl.byteLength).toBeGreaterThan(84);
      const triCount = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true);
      expect(triCount).toBeGreaterThan(0);

      const obj = exportModelObj(model);
      expect(obj).toContain('v ');
      expect(obj).toContain('f ');

      const glb = await exportModelGlb(model);
      expect(glb.byteLength).toBeGreaterThan(20);
      const magic = new TextDecoder().decode(new Uint8Array(glb, 0, 4));
      expect(magic).toBe('glTF');
    }
  });
});
