import { describe, expect, it } from 'vitest';
import { compileRevit2027, utf8ToBase64 } from '../compiler/compileRevit2027';
import { validateModelIR } from '../geometry/sanitizer';
import { LodVisibility, ModelIR, TemplateDefinition } from '../types';

const LOD_ALL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };

const syntheticDummyTemplate: TemplateDefinition = {
  id: 'dummy_bench',
  version: 1,
  label: { es: 'Banco Dummy', en: 'Dummy Bench' },
  description: { es: 'Plantilla sintética', en: 'Synthetic template' },
  defaultCategory: 'OST_GenericModel',
  viewportHint: { usageDirection: [0, -1, 0.5], frontSideLabel: '-Y' },
  params: [
    {
      id: 'width',
      kind: 'number',
      label: { es: 'Ancho', en: 'Width' },
      group: { es: 'Dim', en: 'Dim' },
      revitBinding: 'info_length',
      revitName: 'Info_Width',
      defaultValue: 1.25,
    },
    {
      id: 'open_flag',
      kind: 'boolean',
      label: { es: 'Abrir', en: 'Open' },
      group: { es: 'Vis', en: 'Vis' },
      revitBinding: 'visibility_yesno',
      revitName: 'Open_Flag',
      defaultValue: false,
    },
  ],
  derivedParams: [
    {
      id: 'Closed_Flag',
      revitName: 'Closed_Flag',
      label: { es: 'Cerrado', en: 'Closed' },
      op: 'not',
      sourceParamId: 'open_flag',
    },
  ],
  defaultMaterials: [
    {
      id: 'wood',
      revitName: 'Madera Roble — Especial',
      label: { es: 'Madera', en: 'Wood' },
      rgb: [180, 140, 100],
      shininess: 50,
      smoothness: 60,
    },
  ],
  resolveParams(raw) {
    return {
      resolved: {
        width: typeof raw.width === 'number' ? raw.width : 1.25,
        open_flag: typeof raw.open_flag === 'boolean' ? raw.open_flag : false,
      },
      notices: [],
    };
  },
  buildModel(resolved, materials) {
    const w = Number(resolved.width);
    const open = Boolean(resolved.open_flag);
    const model: ModelIR = {
      templateId: 'dummy_bench',
      typeName: 'Dummy 1.25m',
      category: 'OST_GenericModel',
      materials: [materials.wood ?? this.defaultMaterials[0]],
      infoParams: [{ revitName: 'Info_Width', meters: w }],
      visibilityParams: [{ id: 'open_flag', revitName: 'Open_Flag', defaultValue: open }],
      derivedParams: [
        {
          id: 'Closed_Flag',
          revitName: 'Closed_Flag',
          op: 'not',
          sourceRevitName: 'Open_Flag',
          resolvedValue: !open,
        },
      ],
      identity: { description: 'Dummy', typeComments: 'Test' },
      fullBounds: [0, w, 0, 0.5, 0, 0.8],
      activeBounds: [0, w, 0, 0.5, 0, 0.8],
      primitives: [
        {
          kind: 'box',
          id: 'b1',
          x1: 0,
          y1: 0,
          x2: w,
          y2: 0.4,
          zIni: 0,
          zFin: 0.45,
          materialId: 'wood',
          lod: LOD_ALL,
          subcategory: 'Estructura',
        },
        {
          kind: 'cylinder',
          id: 'c1',
          cx: 0.2,
          cy: 0.2,
          radius: 0.05,
          zIni: 0.45,
          zFin: 0.5,
          materialId: 'wood',
          lod: LOD_ALL,
          visibilityParamId: 'open_flag',
          subcategory: 'Herrajes',
        },
        {
          kind: 'polygon',
          id: 'p1',
          outer: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          holes: [{ type: 'stadium', cx: 0.5, cy: 0.5, rMinor: 0.1, halfStraight: 0.05, orientation: 'H' }],
          zIni: 0.5,
          zFin: 0.55,
          materialId: 'wood',
          lod: LOD_ALL,
          visibilityParamId: 'Closed_Flag',
        },
        {
          kind: 'stadium',
          id: 's1',
          cx: 0.5,
          cy: 0.5,
          rMinor: 0.12,
          halfStraight: 0.05,
          orientation: 'V',
          innerHole: { rMinor: 0.09, halfStraight: 0.05 },
          zIni: 0.55,
          zFin: 0.6,
          materialId: 'wood',
          lod: LOD_ALL,
        },
        {
          kind: 'arc_band',
          id: 'a1',
          cx: 0.5,
          cy: -0.3,
          rInt: 0.18,
          rExt: 0.22,
          angIni: 0.1,
          angFin: 1.4 * Math.PI,
          zIni: 0.5,
          zFin: 0.8,
          materialId: 'wood',
          lod: LOD_ALL,
        },
      ],
      symbolicLines: [
        {
          kind: 'line',
          id: 'sym_l1',
          x1: 0,
          y1: 0,
          x2: 0,
          y2: -0.4,
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'open_flag',
        },
        {
          kind: 'arc',
          id: 'sym_a1',
          cx: 0,
          cy: 0,
          radius: 0.4,
          angIni: -Math.PI / 2,
          angFin: 0,
          z: 0,
          subcategory: 'Abatimiento_2D',
          visibilityParamId: 'open_flag',
        },
      ],
    };
    return validateModelIR(model);
  },
};

function assertStaticIronPython27(pySource: string): void {
  const lines = pySource.split('\n');
  expect(lines[0]).toBe('# -*- coding: utf-8 -*-');
  expect(lines[1]).toBe('#! python2');
  expect(lines[2]).toBe('from __future__ import division');
  expect(pySource).not.toContain('\r\n');

  // No Python 3 f-strings or annotations
  expect(pySource).not.toMatch(/\bf["']/);
  expect(pySource).not.toMatch(/\bdef\s+\w+\([^)]*:\s*[A-Za-z_]/);
  expect(pySource).not.toMatch(/\)\s*->\s*[A-Za-z_]/);

  // Exclusive Revit 2024–2027 64-bit API (no legacy 2018-2023 tokens or SubTransaction/ViewPlan)
  expect(pySource).not.toContain('ParameterType');
  expect(pySource).not.toContain('BuiltInParameterGroup');
  expect(pySource).not.toContain('DisplayUnitType');
  expect(pySource).not.toContain('.IntegerValue');
  expect(pySource).not.toContain('SubTransaction');
  expect(pySource).not.toContain('ViewPlan');

  // Must not reject .NETStandard / .NET Core IronPython 2.7 builds where sys.version omits "IronPython"
  expect(pySource).not.toContain('"IronPython" not in sys.version');
  expect(pySource).toContain('sys.version_info[0] != 2');

  // Official Revit 2024–2027 version check & messages
  expect(pySource).toContain('Revit 2024-2027');
  expect(pySource).toContain('uiapp.Application.VersionNumber');
  expect(pySource).toContain('revit_ver < 2024');

  // Must invoke main() unconditionally so interactive RevitPythonShell / pyRevit consoles run it
  expect(pySource).not.toContain('if __name__ == "__main__":');
  expect(pySource.trimEnd().endsWith('main()')).toBe(true);

  // Required Revit 2024–2027 API & safety guards
  expect(pySource).toContain('SpecTypeId');
  expect(pySource).toContain('SpecTypeId.Reference.Material');
  expect(pySource).toContain('GroupTypeId');
  expect(pySource).toContain('GroupTypeId.Materials');
  expect(pySource).toContain('Category.GetCategory');
  expect(pySource).toContain('GenericForm');
  expect(pySource).toContain('M_TO_FT = 1.0 / 0.3048');
  expect(pySource).toContain('FamilyElementVisibility');
  expect(pySource).toContain('FamilyElementVisibilityType.ViewSpecific');
  expect(pySource).toContain('GraphicsStyleType.Projection');
  expect(pySource).toContain('NewSubcategory');
  expect(pySource).toContain('NewSymbolicCurve');
  expect(pySource).toContain('AssociateElementParameterToFamilyParameter');
  expect(pySource).toContain('"%d mm" % mm_int');

  // Strong perimeter Reference Planes without duplication on re-execution
  expect(pySource).toContain('ReferencePlane');
  expect(pySource).toContain('NewReferencePlane');
  expect(pySource).toContain('RP_IS_REFERENCE_STRONG = 13');
  expect(pySource).toContain('BuiltInParameter.ELEM_REFERENCE_NAME');
  expect(pySource).toContain('"MG_Ref_Izquierda"');
  expect(pySource).toContain('"MG_Ref_Derecha"');
  expect(pySource).toContain('"MG_Ref_Frente"');
  expect(pySource).toContain('"MG_Ref_Fondo"');
  expect(pySource).toContain('"MG_Ref_Superior"');
  expect(pySource).toContain('doc.Delete(eid)');
}

describe('compileRevit2027 & IronPython 2.7 kernel', () => {
  it('compiles a synthetic template with all 5 primitives without modifying the compiler', () => {
    const { resolved } = syntheticDummyTemplate.resolveParams({});
    const matMap = Object.fromEntries(
      syntheticDummyTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const ir = syntheticDummyTemplate.buildModel(resolved, matMap);
    const py = compileRevit2027(ir);

    assertStaticIronPython27(py);

    // Must resolve __revit__ across builtins/globals & wrap PAYLOAD_B64 lines under 90 chars
    expect(py).toContain('uiapp = __revit__');
    const match = py.match(/^PAYLOAD_B64 = \(([\s\S]*?)\)$/m);
    expect(match).not.toBeNull();
    const b64Clean = match![1].replace(/[^A-Za-z0-9+/=]/g, '');
    const decodedJson = Buffer.from(b64Clean, 'base64').toString('utf-8');
    expect(utf8ToBase64(decodedJson)).toBe(b64Clean);

    const parsed = JSON.parse(decodedJson) as ModelIR;
    expect(parsed.templateId).toBe('dummy_bench');
    expect(parsed.primitives).toHaveLength(5);
    expect(parsed.primitives[0].subcategory).toBe('Estructura');
    expect(parsed.symbolicLines).toHaveLength(2);
    expect(parsed.symbolicLines?.[0].subcategory).toBe('Abatimiento_2D');
    expect(parsed.materials[0].revitName).toBe('Madera Roble — Especial');
    expect(parsed.materials[0].paramName).toBe('Mat_Wood');
    expect(parsed.originMode).toBe('corner');
    expect(parsed.infoParams[0]).toEqual({ revitName: 'Info_Width', meters: 1.25 });
    expect(parsed.derivedParams[0]).toMatchObject({
      revitName: 'Closed_Flag',
      sourceRevitName: 'Open_Flag',
      op: 'not',
    });
  });

  it('emits Revit 2027 subcategory and symbolic curve bindings without Model-only flags on ViewSpecific', () => {
    const { resolved } = syntheticDummyTemplate.resolveParams({ open_flag: true });
    const matMap = Object.fromEntries(
      syntheticDummyTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const py = compileRevit2027(syntheticDummyTemplate.buildModel(resolved, matMap));

    expect(py).toContain('doc.OwnerFamily.FamilyCategory');
    expect(py).toContain('doc.Settings.Categories.NewSubcategory(parent_cat, name)');
    expect(py).toContain('ext.Subcategory = subcat');
    expect(py).toContain('doc.FamilyCreate.NewSymbolicCurve(geom_curve, sp)');
    expect(py).toContain('sym_curve.LineStyle = gs');

    const symVisMatch = py.match(/def configure_symbolic_visibility[\s\S]*?(?=\ndef\s|\nPAYLOAD_B64)/);
    expect(symVisMatch).not.toBeNull();
    expect(symVisMatch![0]).toContain('FamilyElementVisibilityType.ViewSpecific');
    expect(symVisMatch![0]).not.toContain('IsShownInTopBottom');
    expect(symVisMatch![0]).not.toContain('IsShownInFrontBack');
    expect(symVisMatch![0]).not.toContain('IsShownInLeftRight');
  });

  it('rejects Revit-forbidden characters in typeName and supports updating existing types/materials', () => {
    const { resolved } = syntheticDummyTemplate.resolveParams({});
    const matMap = Object.fromEntries(
      syntheticDummyTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const ir = syntheticDummyTemplate.buildModel(resolved, matMap);

    expect(() => compileRevit2027({ ...ir, typeName: 'Mesa: VIP {1}' })).toThrow();

    const py = compileRevit2027(ir);
    expect(py).toContain('fm.RenameCurrentType(desired_type_name)');
    expect(py).toContain('if m.Name.lower() == name.lower():');
    expect(py).toContain('if dp.get("op") == "and" and dp.get("sourceRevitNames"):');
  });

  it('creates editable Type Material FamilyParameters and binds every extrusion MATERIAL_ID_PARAM', () => {
    const { resolved } = syntheticDummyTemplate.resolveParams({});
    const matMap = Object.fromEntries(
      syntheticDummyTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const ir = syntheticDummyTemplate.buildModel(resolved, matMap);
    const py = compileRevit2027(ir);

    // Type parameter creation (is_instance = False) under GroupTypeId.Materials + SpecTypeId.Reference.Material
    expect(py).toMatch(
      /ensure_parameter\(\s*fm,\s*mat_param_name,\s*GroupTypeId\.Materials,\s*SpecTypeId\.Reference\.Material,\s*False,\s*\)/
    );
    expect(py).toContain('fm.Set(p_mat_fam, mat_map[mspec["id"]])');
    expect(py).toContain('p_mat = ext.get_Parameter(BuiltInParameter.MATERIAL_ID_PARAM)');
    expect(py).toContain('fm.AssociateElementParameterToFamilyParameter(p_mat, mat_fp)');

    // Rejects colliding or invalid material paramName
    expect(() =>
      validateModelIR({
        ...ir,
        materials: [{ ...ir.materials[0], paramName: 'Info_Width' }],
      })
    ).toThrow(/Duplicate/);
    expect(() =>
      validateModelIR({
        ...ir,
        materials: [{ ...ir.materials[0], paramName: '123 Bad Name' }],
      })
    ).toThrow(/Invalid material paramName/);
  });

  it('emits StrongReference envelope ReferencePlanes with idempotent cleanup and frontSideLabel support', () => {
    const { resolved } = syntheticDummyTemplate.resolveParams({});
    const matMap = Object.fromEntries(
      syntheticDummyTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const ir = syntheticDummyTemplate.buildModel(resolved, matMap);
    const py = compileRevit2027(ir);

    const syncMatch = py.match(/def sync_envelope_reference_planes[\s\S]*?(?=\ndef\s)/);
    expect(syncMatch).not.toBeNull();
    const syncFn = syncMatch![0];
    // Deletes old MG_Ref_* planes before recreating to avoid duplicates on re-run
    expect(syncFn).toContain('FilteredElementCollector(doc).OfClass(ReferencePlane)');
    expect(syncFn).toContain('doc.Delete(eid)');
    // Uses activeBounds & respects frontSideLabel
    expect(syncFn).toContain('payload.get("activeBounds")');
    expect(syncFn).toContain('payload.get("frontSideLabel", "-Y")');
    // Creates all 5 strong reference planes
    for (const name of [
      'MG_Ref_Izquierda',
      'MG_Ref_Derecha',
      'MG_Ref_Frente',
      'MG_Ref_Fondo',
      'MG_Ref_Superior',
    ]) {
      expect(syncFn).toContain(`"${name}"`);
    }
    expect(py).toContain('p_ref.Set(RP_IS_REFERENCE_STRONG)');
  });
});
