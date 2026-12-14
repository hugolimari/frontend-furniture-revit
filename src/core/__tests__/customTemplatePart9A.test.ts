import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  buildDefaultTemplateModel,
  compileCustomTemplate,
  compileRevit2027,
  computeBomSummary,
  computeNestingPlan,
  createDefaultPricingConfig,
  CUSTOM_EXAMPLE_SPECS,
  customCredenzaAlistonadaSpec,
  customMesaEsculturalSpec,
  CustomTemplateSpecV1,
  CustomTemplateValidationError,
  estimateNestingCost,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  exportTemplateThumbnailSvg,
  GeometryValidationError,
  getTemplateThumbnailData,
  listTemplates,
  MaterialSpec,
  ModelIR,
  ParamValue,
  parseCustomTemplateJson,
  safeCompileCustomTemplate,
  serializeCustomTemplateSpec,
  TemplateDefinition,
  validateCustomTemplateSpec,
} from '../index';
import { exportModelIfc } from '../../services/ifcExporter';
import { exportModelObj, exportModelStl } from '../../services/meshExporters';
import { exportModelUsdz } from '../../services/usdzExporter';

function buildModelWithOverrides(
  tpl: TemplateDefinition,
  paramOverrides: Record<string, ParamValue> = {}
): { model: ModelIR; resolved: Record<string, ParamValue>; notices: ReturnType<TemplateDefinition['resolveParams']>['notices'] } {
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  Object.assign(raw, paramOverrides);
  const { resolved, notices } = tpl.resolveParams(raw);
  const mats: Record<string, MaterialSpec> = {};
  for (const m of tpl.defaultMaterials) {
    mats[m.id] = m;
  }
  const model = tpl.buildModel(resolved, mats, tpl.defaultCategory);
  return { model, resolved, notices };
}

function decodeRevitPayload(pyCode: string): Record<string, unknown> {
  const match = pyCode.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
  expect(match, 'PAYLOAD_B64 block must exist in compiled Revit .py script').not.toBeNull();
  const b64 = Array.from(match![1].matchAll(/"([A-Za-z0-9+/=]+)"/g))
    .map((m) => m[1])
    .join('');
  expect(b64.length).toBeGreaterThan(20);
  const decoded = Buffer.from(b64, 'base64').toString('utf-8');
  return JSON.parse(decoded) as Record<string, unknown>;
}

function expectValidationError(
  fn: () => unknown,
  expectedCode: CustomTemplateValidationError['code']
): CustomTemplateValidationError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(CustomTemplateValidationError);
    const valErr = err as CustomTemplateValidationError;
    expect(valErr.code).toBe(expectedCode);
    return valErr;
  }
  throw new Error(`Expected CustomTemplateValidationError("${expectedCode}") to be thrown`);
}

describe('Part 9A — CustomTemplateSpecV1 Declarative Engine, Validation, Repeat & Full Pipeline', () => {
  it('preserves 100% retrocompatibility with the 13 native templates', () => {
    const natives = listTemplates();
    expect(natives).toHaveLength(13);
    expect(natives.map((t) => t.id)).toContain('estanteria');
    expect(natives.map((t) => t.id)).toContain('lavamanos');
    expect(natives.map((t) => t.id)).toContain('booth_restaurante');
  });

  it('round-trips CustomTemplateSpecV1 through JSON serialize/parse without crashing or losing fidelity', () => {
    for (const spec of CUSTOM_EXAMPLE_SPECS) {
      const json = serializeCustomTemplateSpec(spec, true);
      const parsed = parseCustomTemplateJson(json);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;

      const tplA = compileCustomTemplate(spec);
      const tplB = compileCustomTemplate(parsed.spec);
      const modelA = buildDefaultTemplateModel(tplA);
      const modelB = buildDefaultTemplateModel(tplB);
      expect(modelB).toEqual(modelA);
    }

    // Malformed / invalid JSON must never throw unhandled exceptions
    const badJson = parseCustomTemplateJson('{ broken json');
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) {
      expect(badJson.error.code).toBe('INVALID_JSON');
    }

    const emptyJson = parseCustomTemplateJson('   ');
    expect(emptyJson.ok).toBe(false);
    if (!emptyJson.ok) {
      expect(emptyJson.error.code).toBe('INVALID_JSON');
    }

    const wrongVersion = parseCustomTemplateJson(JSON.stringify({ schemaVersion: 99 }));
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) {
      expect(wrongVersion.error.code).toBe('UNSUPPORTED_SCHEMA_VERSION');
    }

    const safeFail = safeCompileCustomTemplate({ schemaVersion: 1, id: 'bad id with spaces' });
    expect(safeFail.ok).toBe(false);
    if (!safeFail.ok) {
      expect(safeFail.error.code).toBe('INVALID_ID');
    }
  });

  it('strictly rejects invalid schemas, unknown references, cycles, and repeat violations', () => {
    // Unknown materialId on part
    const badMat: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      parts: [
        {
          kind: 'box',
          id: 'p1',
          materialId: 'material_inexistente',
          x1: 0,
          y1: 0,
          x2: 1,
          y2: 0.5,
          zIni: 0,
          zFin: 0.5,
        },
      ],
    };
    expectValidationError(() => validateCustomTemplateSpec(badMat), 'UNKNOWN_REFERENCE');

    // cutTargetIds declared on non-void solid
    const badCutTarget: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      parts: [
        {
          kind: 'box',
          id: 'p1',
          materialId: 'nogal',
          isVoid: false,
          cutTargetIds: ['other'],
          x1: 0,
          y1: 0,
          x2: 1,
          y2: 0.5,
          zIni: 0,
          zFin: 0.5,
        },
      ],
    };
    expectValidationError(() => validateCustomTemplateSpec(badCutTarget), 'INVALID_PART');

    // Circular variables
    const circularVars: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      variables: {
        ...customCredenzaAlistonadaSpec.variables,
        v_a: 'v_b + 0.1',
        v_b: 'v_a * 2',
      },
    };
    expectValidationError(() => validateCustomTemplateSpec(circularVars), 'CIRCULAR_DEPENDENCY');

    // Circular clampRules (mutual dependency)
    const circularClamps: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      clampRules: [
        { paramId: 'ancho_total', minExpr: 'profundidad + 0.1', maxExpr: 4 },
        { paramId: 'profundidad', minExpr: 'ancho_total * 0.2', maxExpr: 2 },
      ],
    };
    expectValidationError(() => validateCustomTemplateSpec(circularClamps), 'CIRCULAR_DEPENDENCY');

    // Self-referential clampRule
    const selfClamp: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      clampRules: [{ paramId: 'ancho_total', minExpr: 'ancho_total * 0.5', maxExpr: 4 }],
    };
    expectValidationError(() => validateCustomTemplateSpec(selfClamp), 'CIRCULAR_DEPENDENCY');

    // Unknown identifier inside a part expression
    const unknownExprVar: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      parts: [
        {
          kind: 'box',
          id: 'p1',
          materialId: 'nogal',
          x1: 0,
          y1: 0,
          x2: 'variable_que_no_existe',
          y2: 0.5,
          zIni: 0,
          zFin: 0.5,
        },
      ],
    };
    expectValidationError(() => validateCustomTemplateSpec(unknownExprVar), 'EXPRESSION_ERROR');

    // Repeat variable shadowing an existing parameter
    const shadowRepeat: CustomTemplateSpecV1 = {
      ...customCredenzaAlistonadaSpec,
      parts: [
        {
          kind: 'repeat',
          repeat: { varName: 'ancho_total', countExpr: 2 },
          parts: [
            {
              kind: 'box',
              id: 'b_${ancho_total}',
              materialId: 'nogal',
              x1: 0,
              y1: 0,
              x2: 0.2,
              y2: 0.2,
              zIni: 0,
              zFin: 0.2,
            },
          ],
        },
      ],
    };
    expectValidationError(() => validateCustomTemplateSpec(shadowRepeat), 'INVALID_REPEAT');
  });

  it('applies dependent clampRules in topological order and emits ClampNotices', () => {
    const tpl = compileCustomTemplate(customCredenzaAlistonadaSpec);

    // Out-of-bounds width, height, shelves, slats, and invalid enum value
    const { resolved, notices } = tpl.resolveParams({
      ancho_total: 0.2, // below min (0.6)
      alto_total: 0.1, // below min dependent on alto_base + espesor_tablero
      profundidad: 0.05, // below min dependent on espesor_tablero
      espesor_tablero: 0.025,
      alto_base: 0.15,
      num_repisas: 99, // integer clamped dynamically by resolved alto_total
      num_listones: 999, // integer clamped dynamically by resolved ancho_total
      estilo_base: 'opcion_invalida',
      Mostrar_Fondo: true,
      Mostrar_Listones: false,
    });

    expect(resolved.ancho_total).toBeCloseTo(0.6, 4);
    expect(resolved.profundidad).toBeCloseTo(0.24, 4);
    expect(resolved.alto_total).toBeCloseTo(0.45, 4); // 0.15 + 2*0.025 + 0.25
    expect(resolved.num_repisas).toBe(1);
    expect(resolved.num_listones).toBe(Math.floor((0.6 - 0.05) / 0.045));
    expect(resolved.estilo_base).toBe('torneadas'); // fallback to default enum
    expect(notices.length).toBeGreaterThanOrEqual(5);
    expect(notices.some((n) => n.paramId === 'num_repisas' && n.code === 'CLAMP_SHELVES')).toBe(
      true
    );
    expect(notices.some((n) => n.paramId === 'ancho_total' && n.code === 'CLAMP_WIDTH')).toBe(
      true
    );
  });

  it('expands repeat blocks (countExpr, startExpr, stepExpr, nested, shorthand, zero-count, and auto-suffix)', () => {
    const repeatTestSpec: CustomTemplateSpecV1 = {
      schemaVersion: 1,
      id: 'custom_repeat_lab',
      version: 1,
      label: { es: 'Lab Repeat', en: 'Repeat Lab' },
      description: { es: 'Prueba de bloques repeat', en: 'Repeat blocks test' },
      defaultCategory: 'OST_Furniture',
      params: [
        {
          id: 'n_slats',
          kind: 'number',
          label: { es: 'Listones', en: 'Slats' },
          group: { es: 'Modulación', en: 'Modulation' },
          revitBinding: 'structural',
          defaultValue: 4,
          min: 0,
          max: 1000,
          step: 1,
        },
      ],
      clampRules: [{ paramId: 'n_slats', minExpr: 0, maxExpr: 1000, integer: true }],
      materials: [
        {
          id: 'madera',
          revitName: 'Madera Test',
          label: { es: 'Madera', en: 'Wood' },
          rgb: [180, 140, 100],
          shininess: 40,
          smoothness: 50,
        },
      ],
      parts: [
        // Base solid always present so bounds remain valid even when n_slats == 0
        {
          kind: 'box',
          id: 'base',
          materialId: 'madera',
          x1: 0,
          y1: 0,
          x2: 1.0,
          y2: 0.4,
          zIni: 0,
          zFin: 0.04,
        },
        // Shorthand part.repeat without ${...} in ID -> auto-suffixed _0, _1, ...
        {
          kind: 'box',
          id: 'liston_auto',
          materialId: 'madera',
          repeat: {
            varName: 'x_pos',
            countExpr: 'n_slats',
            startExpr: 0.05,
            stepExpr: 0.12,
            maxCount: 50,
          },
          x1: 'x_pos',
          y1: 0.05,
          x2: 'x_pos + 0.04',
          y2: 0.35,
          zIni: 0.04,
          zFin: 0.6,
        },
      ],
    };

    const tpl = compileCustomTemplate(repeatTestSpec);

    // Count = 4 -> base + 4 slats at x = 0.05, 0.17, 0.29, 0.41
    const { model: m4 } = buildModelWithOverrides(tpl, { n_slats: 4 });
    const slats = m4.primitives.filter((p) => p.id.startsWith('liston_auto_'));
    expect(slats).toHaveLength(4);
    expect(slats.map((s) => s.id)).toEqual([
      'liston_auto_0',
      'liston_auto_1',
      'liston_auto_2',
      'liston_auto_3',
    ]);
    expect(slats[0].kind === 'box' && slats[0].x1).toBeCloseTo(0.05, 4);
    expect(slats[3].kind === 'box' && slats[3].x1).toBeCloseTo(0.41, 4);

    // Count = 0 -> emits 0 slats cleanly
    const { model: m0 } = buildModelWithOverrides(tpl, { n_slats: 0 });
    expect(m0.primitives).toHaveLength(1);
    expect(m0.primitives[0].id).toBe('base');

    // Count > maxCount -> throws REPEAT_LIMIT_EXCEEDED
    expectValidationError(
      () => buildModelWithOverrides(tpl, { n_slats: 80 }),
      'REPEAT_LIMIT_EXCEEDED'
    );
  });

  it('catches B-Rep geometry violations via validateModelIR() when expressions produce degenerate solids or invalid voids', () => {
    const degenerateSpec: CustomTemplateSpecV1 = {
      schemaVersion: 1,
      id: 'custom_brep_invalid',
      version: 1,
      label: { es: 'Inválida B-Rep', en: 'Invalid B-Rep' },
      description: { es: 'Prueba B-Rep', en: 'B-Rep test' },
      defaultCategory: 'OST_Furniture',
      params: [
        {
          id: 'espesor',
          kind: 'number',
          label: { es: 'Espesor', en: 'Thickness' },
          group: { es: 'Dims', en: 'Dims' },
          revitBinding: 'structural',
          defaultValue: 0.001, // < MIN_CURVE_METERS (0.003m)
        },
      ],
      materials: [
        {
          id: 'm1',
          revitName: 'Mat Test',
          label: { es: 'Mat', en: 'Mat' },
          rgb: [150, 150, 150],
          shininess: 30,
          smoothness: 30,
        },
      ],
      parts: [
        {
          kind: 'box',
          id: 'thin_box',
          materialId: 'm1',
          x1: 0,
          y1: 0,
          x2: 'espesor',
          y2: 0.5,
          zIni: 0,
          zFin: 0.5,
        },
      ],
    };

    const tpl = compileCustomTemplate(degenerateSpec);
    expect(() => buildDefaultTemplateModel(tpl)).toThrow(GeometryValidationError);

    // Void targeting a non-existent solid ID must be rejected by validateModelIR
    const badVoidSpec: CustomTemplateSpecV1 = {
      ...degenerateSpec,
      id: 'custom_void_invalid',
      params: [
        {
          id: 'ancho',
          kind: 'number',
          label: { es: 'Ancho', en: 'Width' },
          group: { es: 'Dims', en: 'Dims' },
          revitBinding: 'structural',
          defaultValue: 1.0,
        },
      ],
      parts: [
        {
          kind: 'box',
          id: 'solid_a',
          materialId: 'm1',
          x1: 0,
          y1: 0,
          x2: 'ancho',
          y2: 0.5,
          zIni: 0,
          zFin: 0.5,
        },
        {
          kind: 'box',
          id: 'void_bad_target',
          materialId: 'm1',
          isVoid: true,
          cutTargetIds: ['nonexistent_solid'],
          x1: 0.1,
          y1: 0.1,
          x2: 0.3,
          y2: 0.3,
          zIni: 0.1,
          zFin: 0.4,
        },
      ],
    };
    const badVoidTpl = compileCustomTemplate(badVoidSpec);
    expect(() => buildDefaultTemplateModel(badVoidTpl)).toThrow(GeometryValidationError);
  });

  it('runs the full KubicBIM export pipeline (.py, .csv, .dxf, .svg, thumbnails, nesting, .ifc, .glb, .stl, .obj, .usdz) on both example custom templates and enum variants', async () => {
    const scenarios: Array<{
      spec: CustomTemplateSpecV1;
      overrides: Record<string, ParamValue>;
      expectedKinds: string[];
    }> = [
      {
        spec: customCredenzaAlistonadaSpec,
        overrides: { estilo_base: 'torneadas', num_repisas: 3, num_listones: 14 },
        expectedKinds: ['box', 'cylinder', 'revolve'],
      },
      {
        spec: customCredenzaAlistonadaSpec,
        overrides: { estilo_base: 'zocalo', Mostrar_Listones: false },
        expectedKinds: ['box', 'cylinder'],
      },
      {
        spec: customMesaEsculturalSpec,
        overrides: { forma_cubierta: 'capsula' },
        expectedKinds: ['stadium', 'blend', 'revolve', 'arc_band', 'sweep', 'box'],
      },
      {
        spec: customMesaEsculturalSpec,
        overrides: { forma_cubierta: 'octagonal' },
        expectedKinds: ['polygon', 'blend', 'revolve', 'arc_band', 'sweep', 'box'],
      },
    ];

    for (const { spec, overrides, expectedKinds } of scenarios) {
      const tpl = compileCustomTemplate(spec);
      const { model, resolved } = buildModelWithOverrides(tpl, overrides);

      // 1. Structural & B-Rep checks
      expect(model.templateId).toBe(spec.id);
      expect(model.primitives.length).toBeGreaterThanOrEqual(4);
      const presentKinds = new Set(model.primitives.map((p) => p.kind));
      for (const k of expectedKinds) {
        expect(presentKinds.has(k as ModelIR['primitives'][number]['kind'])).toBe(true);
      }
      expect(model.primitives.some((p) => p.isVoid === true)).toBe(true);
      expect(model.fullBounds[1]).toBeGreaterThan(model.fullBounds[0]);
      expect(model.fullBounds[5]).toBeGreaterThan(model.fullBounds[4]);

      // 2. Revit 2024–2027 Python compiler (.py)
      const pyScript = compileRevit2027(model);
      expect(pyScript).toContain('PAYLOAD_B64');
      expect(pyScript).toContain('NewRevolution');
      expect(pyScript).toContain('NewSweep');
      expect(pyScript).toContain('NewBlend');
      const payload = decodeRevitPayload(pyScript);
      expect(payload.templateId).toBe(spec.id);
      expect(Array.isArray(payload.primitives)).toBe(true);
      expect((payload.primitives as unknown[]).length).toBe(model.primitives.length);

      // 3. BOM CSV export
      const bomSummary = computeBomSummary(model);
      expect(bomSummary.totalPieces).toBeGreaterThan(0);
      const csv = exportBomCsv(model);
      expect(csv).toContain('role,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3');
      expect(csv).not.toContain('void_');
      expect(csv.split('\n').length).toBeGreaterThan(3);

      // 4. CAD DXF export
      const dxf = exportCadDxf(model);
      expect(dxf).toContain('SECTION');
      expect(dxf).toContain('ENTITIES');
      expect(dxf.trimEnd().endsWith('EOF')).toBe(true);

      // 5. Architectural SVG drawing export
      const svg = exportDrawingSvg(model, { language: 'es', unitMode: 'mm' });
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');

      // 6. Automatic SVG Thumbnails
      const thumbData = getTemplateThumbnailData(tpl);
      expect(thumbData.templateId).toBe(spec.id);
      expect(thumbData.polygons.length).toBeGreaterThan(0);
      const thumbSvg = exportTemplateThumbnailSvg(tpl);
      expect(thumbSvg).toContain('<svg');
      expect(thumbSvg).toContain('<polygon');

      // 7. 2D Board Nesting & Costing
      const nestingPlan = computeNestingPlan(model, undefined, resolved);
      expect(nestingPlan.templateId).toBe(spec.id);
      const cost = estimateNestingCost(nestingPlan, createDefaultPricingConfig());
      expect(cost.grandTotal).toBeGreaterThanOrEqual(0);

      // 8. OpenBIM IFC4 export (.ifc)
      const ifc = exportModelIfc(model, {
        filename: `${spec.id}.ifc`,
        timestampIso: '2026-12-14T12:00:00Z',
      });
      expect(ifc.startsWith('ISO-10303-21;\nHEADER;\n')).toBe(true);
      expect(ifc).toContain("FILE_SCHEMA(('IFC4'));");
      expect(ifc).toContain('IFCFURNITURE(');
      expect(ifc).toContain("'Pset_MuebleGen_Dimensions'");
      expect(ifc).toContain("'Pset_MuebleGen_Identity'");
      expect(ifc.trimEnd().endsWith('ENDSEC;\nEND-ISO-10303-21;')).toBe(true);

      // 9. 3D Mesh exporters (.stl, .obj — .glb is verified in customTemplateGlb.test.ts under jsdom)
      const stl = exportModelStl(model);
      expect(stl.byteLength).toBeGreaterThan(84);
      const triCount = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true);
      expect(triCount).toBeGreaterThan(0);

      const obj = exportModelObj(model);
      expect(obj).toContain('v ');
      expect(obj).toContain('f ');

      // 10. Apple AR 1:1 USDZ export (.usdz)
      const usdz = await exportModelUsdz(model);
      expect(usdz[0]).toBe(0x50);
      expect(usdz[1]).toBe(0x4b);
      const entries = unzipSync(usdz);
      expect(entries['model.usda']).toBeDefined();
      expect(strFromU8(entries['model.usda'])).toContain('#usda 1.0');
    }
  });

  it('verifies credenza repeat geometry count, derivedParam visibility, and mesa rotated braces + MEP connectors', () => {
    const credTpl = compileCustomTemplate(customCredenzaAlistonadaSpec);
    const { model: credModel } = buildModelWithOverrides(credTpl, {
      alto_total: 1.05,
      num_repisas: 3,
      num_listones: 12,
      Mostrar_Listones: false,
      estilo_base: 'torneadas',
    });

    // 3 shelves + 12 slats + 2 knobs + 4 turned legs + 5 carcass panels + 1 void = 27 primitives
    expect(credModel.primitives.filter((p) => p.id.startsWith('repisa_'))).toHaveLength(3);
    expect(credModel.primitives.filter((p) => p.id.startsWith('liston_'))).toHaveLength(12);
    expect(credModel.primitives.filter((p) => p.id.startsWith('pata_torneada_'))).toHaveLength(4);
    expect(credModel.derivedParams).toHaveLength(1);
    expect(credModel.derivedParams[0].id).toBe('Vis_Sin_Listones');
    expect(credModel.derivedParams[0].resolvedValue).toBe(true);
    expect(credModel.symbolicLines?.length).toBe(5); // 1 front axis + 2*(line+arc)

    const mesaTpl = compileCustomTemplate(customMesaEsculturalSpec);
    const { model: mesaModel } = buildModelWithOverrides(mesaTpl, { forma_cubierta: 'capsula' });
    const braces = mesaModel.primitives.filter((p) => p.id.startsWith('riostra_inclinada_'));
    expect(braces).toHaveLength(2);
    expect(braces[0].rotation).toBeDefined();
    expect(braces[0].pivot).toBeDefined();
    expect(mesaModel.connectors).toHaveLength(1);
    expect(mesaModel.connectors?.[0].kind).toBe('electrical');
  });
});
