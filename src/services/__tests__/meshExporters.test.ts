// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { lavamanosTemplate, ModelIR, mostradorCajaTemplate, TemplateDefinition, validateModelIR } from '../../core';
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

  it('exports valid binary GLB with Part 8B 3D primitives and excludes void volumes', async () => {
    const base = buildDefaultModel(lavamanosTemplate);
    const withVoid: ModelIR = validateModelIR({
      ...base,
      primitives: [
        ...base.primitives,
        {
          kind: 'box',
          id: 'test_void_cut',
          x1: 0.1,
          y1: 0.1,
          x2: 0.3,
          y2: 0.3,
          zIni: 0.3,
          zFin: 0.5,
          isVoid: true,
          cutTargetIds: ['encimera'],
          materialId: base.materials[0].id,
          lod: { coarse: true, medium: true, fine: true, plan: true },
        },
      ],
    });

    const glbBase = await exportModelGlb(base);
    const glbWithVoid = await exportModelGlb(withVoid);
    expect(glbWithVoid.byteLength).toBe(glbBase.byteLength);
  });
});
