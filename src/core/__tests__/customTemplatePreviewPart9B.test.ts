import { describe, expect, it } from 'vitest';
import {
  CUSTOM_EXAMPLE_SPECS,
  customCredenzaAlistonadaSpec,
  evaluateCustomTemplatePreview,
} from '../custom';

describe('Part 9B — Resilient Custom Template Preview & Per-Part B-Rep Diagnostics', () => {
  it('evaluates both CUSTOM_EXAMPLE_SPECS cleanly with bidirectional primitive-to-part mapping', () => {
    for (const spec of CUSTOM_EXAMPLE_SPECS) {
      const res = evaluateCustomTemplatePreview(spec);
      expect(res.isValid).toBe(true);
      expect(res.diagnostics).toEqual([]);
      expect(res.errorPrimitiveIds).toEqual([]);
      expect(res.previewModel.primitives.length).toBeGreaterThan(3);

      // Every generated primitive maps back to an originating partPath key
      for (const prim of res.previewModel.primitives) {
        const pathKey = res.primitiveToPartPath[prim.id];
        expect(pathKey).toBeTruthy();
        expect(res.partPathToPrimitives[pathKey]).toContain(prim.id);
      }
    }

    // Verify repeat-expanded parts map cleanly back to the repeat child part path
    const credenza = evaluateCustomTemplatePreview(customCredenzaAlistonadaSpec);
    expect(credenza.primitiveToPartPath['repisa_1']).toBe('6.0');
    expect(credenza.primitiveToPartPath['repisa_2']).toBe('6.0');
    expect(credenza.partPathToPrimitives['6.0']).toEqual(['repisa_1', 'repisa_2']);
  });

  it('isolates ONLY the part with a B-Rep geometry error into errorPrimitiveIds while preserving all valid solids', () => {
    const broken = structuredClone(customCredenzaAlistonadaSpec);
    // Corrupt ONLY cubierta_superior (parts[3]) so zFin - zIni = 0.001 m (< 0.003 m B-Rep minimum)
    const topDeck = broken.parts[3];
    if (topDeck.kind !== 'box') throw new Error('Expected box at parts[3]');
    topDeck.zFin = 'z_techo_int + 0.001';

    const res = evaluateCustomTemplatePreview(broken);
    expect(res.isValid).toBe(false);
    expect(res.errorPrimitiveIds).toEqual(['cubierta_superior']);

    // The failing part diagnostic reports a geometry error on cubierta_superior
    const geomDiag = res.diagnostics.find((d) => d.category === 'geometry');
    expect(geomDiag).toBeDefined();
    expect(geomDiag?.primitiveId).toBe('cubierta_superior');
    expect(geomDiag?.partPath).toEqual([3]);

    // All other valid solids remain present and valid in previewModel
    expect(res.previewModel.primitives.length).toBeGreaterThan(20);
    expect(res.previewModel.primitives.some((p) => p.id === 'costado_izq')).toBe(true);
    expect(res.previewModel.primitives.some((p) => p.id === 'costado_der')).toBe(true);
    expect(res.previewModel.primitives.some((p) => p.id === 'repisa_1')).toBe(true);

    // Safe error proxy exists for cubierta_superior so Three.js can highlight it in red without crashing
    const proxy = res.previewModel.primitives.find((p) => p.id === 'cubierta_superior');
    expect(proxy).toBeDefined();
    expect(proxy?.kind).toBe('box');
    if (proxy?.kind === 'box') {
      expect(proxy.zFin - proxy.zIni).toBeGreaterThanOrEqual(0.003);
    }
  });

  it('flags void cutTargetIds referencing a non-existent solid in errorPrimitiveIds without breaking solids', () => {
    const broken = structuredClone(customCredenzaAlistonadaSpec);
    const voidPart = broken.parts[4];
    if (voidPart.kind !== 'box') throw new Error('Expected void box at parts[4]');
    voidPart.cutTargetIds = ['pieza_que_no_existe'];

    const res = evaluateCustomTemplatePreview(broken);
    expect(res.isValid).toBe(false);
    expect(res.errorPrimitiveIds).toContain('void_pasacables_cubierta');
    expect(res.diagnostics.some((d) => d.code === 'UNKNOWN_CUT_TARGET')).toBe(true);
    expect(res.previewModel.primitives.some((p) => p.id === 'cubierta_superior')).toBe(true);
  });

  it('collects ExpressionError diagnostics for syntax/unknown-identifier/circular variable formulas without crashing preview', () => {
    const broken = structuredClone(customCredenzaAlistonadaSpec);
    broken.variables = {
      ...(broken.variables ?? {}),
      var_ciclo_a: 'var_ciclo_b + 1',
      var_ciclo_b: 'var_ciclo_a + 1',
    };
    const leftSide = broken.parts[0];
    if (leftSide.kind === 'box') {
      leftSide.x2 = 'identificador_desconocido * 2';
    }

    const res = evaluateCustomTemplatePreview(broken);
    expect(res.isValid).toBe(false);
    expect(res.diagnostics.some((d) => d.code === 'CIRCULAR_REFERENCE')).toBe(true);
    expect(res.diagnostics.some((d) => d.code === 'UNKNOWN_IDENTIFIER')).toBe(true);
    // Preview still returns a safe ModelIR with valid bounds
    expect(res.previewModel.fullBounds).toHaveLength(6);
  });
});
