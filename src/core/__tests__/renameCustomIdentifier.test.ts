import { describe, expect, it } from 'vitest';
import {
  compileCustomTemplate,
  customCredenzaAlistonadaSpec,
  CustomPartRepeatBlock,
  CustomTemplateSpecV1,
  renameCustomIdentifier,
  renameCustomMaterialId,
  renameRepeatLocalVariable,
  replaceIdentifierInExpression,
  replaceIdentifierInTemplateString,
  toSnakeCaseIdentifier,
  validateCustomIdentifierRename,
  validateCustomTemplateSpec,
} from '..';

describe('Part 2 Core — Pure identifier renaming & token rewriting', () => {
  it('rewrites exact identifier tokens without corrupting partial matches, strings, or function names', () => {
    expect(
      replaceIdentifierInExpression("ancho - espesor + ancho_total + min(ancho, 2)", 'ancho', 'largo')
    ).toBe("largo - espesor + ancho_total + min(largo, 2)");

    // String literals containing the identifier name must stay untouched
    expect(
      replaceIdentifierInExpression("if(estilo == 'estilo', ancho, 0)", 'estilo', 'modo')
    ).toBe("if(modo == 'estilo', ancho, 0)");

    // Template strings rewrite only inside ${...}
    expect(
      replaceIdentifierInTemplateString(
        'Mueble ancho=${ancho}x${profundidad} (${ancho_total})',
        'ancho',
        'largo'
      )
    ).toBe('Mueble ancho=${largo}x${profundidad} (${ancho_total})');

    // Fallback handles temporarily incomplete expression drafts without throwing
    expect(replaceIdentifierInExpression('ancho + @@@ + ancho_2', 'ancho', 'largo')).toBe(
      'largo + @@@ + ancho_2'
    );
  });

  it('converts Spanish/English human labels to valid Revit snake_case identifiers', () => {
    expect(toSnakeCaseIdentifier('Ancho Cajón')).toBe('ancho_cajon');
    expect(toSnakeCaseIdentifier('Espesor Tablero (mm)')).toBe('espesor_tablero_mm');
    expect(toSnakeCaseIdentifier('Melamina Blanca')).toBe('melamina_blanca');
    expect(toSnakeCaseIdentifier('3D Panel')).toBe('item_3d_panel');
    expect(toSnakeCaseIdentifier('min')).toBe('min_val');
    expect(toSnakeCaseIdentifier('   ', 'medida')).toBe('medida');
  });

  it('renames a parameter across params, clampRules, variables, parts, symbolicLines, connectors, and identity cleanly', () => {
    const spec: CustomTemplateSpecV1 = {
      ...structuredClone(customCredenzaAlistonadaSpec),
      connectors: [
        {
          id: 'conn_${ancho_total}',
          kind: 'electrical',
          position: ['ancho_total * 0.5', 'profundidad', 0.3],
          normal: [0, 1, 0],
          voltage: 120,
          when: 'ancho_total > 0.5',
        },
      ],
    };

    const renamed = renameCustomIdentifier(spec, 'ancho_total', 'largo_mueble');
    expect(renamed).not.toBe(spec);

    // Original spec is completely untouched (pure/immutable)
    expect(spec.params.some((p) => p.id === 'ancho_total')).toBe(true);

    // Parameter & clamp rule updated
    const renamedParam = renamed.params.find((p) => p.id === 'largo_mueble');
    expect(renamedParam).toBeDefined();
    expect(renamed.params.some((p) => p.id === 'ancho_total')).toBe(false);
    expect(renamed.clampRules?.some((r) => r.paramId === 'largo_mueble')).toBe(true);

    // Variables, parts, symbolic lines, connectors, and identity updated
    expect(String(renamed.variables?.ancho_int)).toContain('largo_mueble');
    expect(JSON.stringify(renamed.parts)).not.toContain('ancho_total');
    expect(JSON.stringify(renamed.symbolicLines)).not.toContain('ancho_total');
    expect(renamed.connectors?.[0].id).toBe('conn_${largo_mueble}');
    expect(renamed.connectors?.[0].position[0]).toBe('largo_mueble * 0.5');
    expect(renamed.connectors?.[0].when).toBe('largo_mueble > 0.5');
    expect(renamed.identity?.typeName).toContain('${largo_mueble}');
    expect(renamed.identity?.typeName).not.toContain('ancho_total');

    // Resulting spec strictly validates and compiles to a valid B-Rep model
    const validated = validateCustomTemplateSpec(renamed);
    const compiled = compileCustomTemplate(validated);
    const defaults = Object.fromEntries(compiled.params.map((p) => [p.id, p.defaultValue]));
    const { resolved } = compiled.resolveParams(defaults);
    const mats = Object.fromEntries(compiled.defaultMaterials.map((m) => [m.id, m]));
    const model = compiled.buildModel(resolved, mats);
    expect(model.primitives.length).toBeGreaterThan(10);
  });

  it('renames a global variable preserving key order and updating dependent variables and parts', () => {
    const spec = structuredClone(customCredenzaAlistonadaSpec);
    const originalKeys = Object.keys(spec.variables ?? {});
    const targetIdx = originalKeys.indexOf('z_base_int');
    expect(targetIdx).toBeGreaterThanOrEqual(0);

    const renamed = renameCustomIdentifier(spec, 'z_base_int', 'cota_piso_int');
    const nextKeys = Object.keys(renamed.variables ?? {});
    expect(nextKeys[targetIdx]).toBe('cota_piso_int');
    expect(nextKeys.includes('z_base_int')).toBe(false);

    // Dependent variable `alto_libre` must reference `cota_piso_int`
    expect(String(renamed.variables?.alto_libre)).toContain('cota_piso_int');
    expect(String(renamed.variables?.alto_libre)).not.toContain('z_base_int');

    // Validated & compiled cleanly
    const validated = validateCustomTemplateSpec(renamed);
    expect(() => compileCustomTemplate(validated)).not.toThrow();
  });

  it('respects lexical shadowing inside repeat blocks and rejects invalid or colliding renames', () => {
    const spec: CustomTemplateSpecV1 = {
      ...structuredClone(customCredenzaAlistonadaSpec),
      variables: {
        ...(customCredenzaAlistonadaSpec.variables ?? {}),
        offset_test: 0.05,
      },
      parts: [
        {
          kind: 'repeat',
          id: 'rep_shadow',
          repeat: {
            varName: 'offset_test',
            countExpr: 'if(offset_test > 0, 2, 1)',
            startExpr: 'offset_test',
            stepExpr: 0.1,
          },
          parts: [
            {
              kind: 'box',
              id: 'p_${offset_test}',
              materialId: 'madera_roble',
              x1: 'offset_test',
              y1: 0,
              x2: 'offset_test + 0.02',
              y2: 0.1,
              zIni: 0,
              zFin: 0.1,
            },
          ],
        },
      ],
    };

    const renamed = renameCustomIdentifier(spec, 'offset_test', 'desfase_global');
    const block = renamed.parts[0] as CustomPartRepeatBlock;
    // Outer scope expressions on the repeat header ARE renamed
    expect(block.repeat.countExpr).toBe('if(desfase_global > 0, 2, 1)');
    expect(block.repeat.startExpr).toBe('desfase_global');
    // Inner shadowed references stay `offset_test`
    expect(block.parts[0].kind).toBe('box');
    if (block.parts[0].kind === 'box') {
      expect(block.parts[0].x1).toBe('offset_test');
      expect(block.parts[0].id).toBe('p_${offset_test}');
    }

    // Rejection cases
    expect(validateCustomIdentifierRename(spec, 'ancho_total', '123bad')).toEqual({
      ok: false,
      reason: 'invalid_name',
    });
    expect(validateCustomIdentifierRename(spec, 'ancho_total', 'PI')).toEqual({
      ok: false,
      reason: 'reserved_name',
    });
    expect(validateCustomIdentifierRename(spec, 'ancho_total', 'profundidad')).toEqual({
      ok: false,
      reason: 'collision',
    });
    expect(renameCustomIdentifier(spec, 'ancho_total', 'profundidad')).toBe(spec);
  });

  it('renames repeat local variables and material IDs across nested parts', () => {
    const repeatBlock = structuredClone(
      customCredenzaAlistonadaSpec.parts.find((p) => p.kind === 'repeat') as CustomPartRepeatBlock
    );
    expect(repeatBlock.variables?.z_rep).toBeDefined();

    const updatedBlock = renameRepeatLocalVariable(repeatBlock, 'z_rep', 'cota_repisa');
    expect(updatedBlock.variables?.cota_repisa).toBeDefined();
    expect(updatedBlock.variables?.z_rep).toBeUndefined();
    expect(JSON.stringify(updatedBlock.parts)).toContain('cota_repisa');
    expect(JSON.stringify(updatedBlock.parts)).not.toContain('z_rep');

    const matRenamed = renameCustomMaterialId(
      customCredenzaAlistonadaSpec,
      'nogal',
      'roble_natural'
    );
    expect(matRenamed.materials.some((m) => m.id === 'roble_natural')).toBe(true);
    expect(matRenamed.materials.find((m) => m.id === 'roble_natural')?.paramName).toBe(
      'Mat_Roble_Natural'
    );
    expect(JSON.stringify(matRenamed.parts)).not.toContain('"nogal"');
    expect(() => validateCustomTemplateSpec(matRenamed)).not.toThrow();
  });
});
