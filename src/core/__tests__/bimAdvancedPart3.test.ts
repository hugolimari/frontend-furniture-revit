import { describe, expect, it } from 'vitest';
import {
  applyIdentityOverride,
  applyOriginMode,
  cocinaModularTemplate,
  collectSharedParameterEntries,
  compileRevit2027,
  computeOriginOffset,
  deterministicSharedParamGuid,
  estacionTrabajoTemplate,
  estanteriaTemplate,
  exportSharedParametersTxt,
  islaCocinaTemplate,
  lavamanosTemplate,
  ModelIR,
  SHARED_PARAMETERS_FILENAME,
  toSharedParameterName,
  validateModelIR,
} from '../index';

function buildTemplateModel(
  tpl: typeof lavamanosTemplate,
  rawOverrides: Record<string, number | boolean | string> = {}
): ModelIR {
  const raw = {
    ...Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue])),
    ...rawOverrides,
  };
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats, tpl.defaultCategory);
}

function decodeRevitPayload(pyScript: string): ModelIR {
  const match = pyScript.match(/^PAYLOAD_B64 = \(([\s\S]*?)\)$/m);
  expect(match).not.toBeNull();
  const b64Clean = match![1].replace(/[^A-Za-z0-9+/=]/g, '');
  return JSON.parse(Buffer.from(b64Clean, 'base64').toString('utf-8')) as ModelIR;
}

describe('Part 3 — Advanced BIM: Shared Parameters, Extended Metadata, Multi-Type & MEP Connectors', () => {
  describe('Deterministic Shared Parameters (.txt) generator', () => {
    it('generates deterministic RFC-4122 UUIDv5 GUIDs keyed by MuebleGen_* parameter name', () => {
      const uuidV5Regex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

      expect(toSharedParameterName('Info_Ancho_Total')).toBe('MuebleGen_Info_Ancho_Total');
      expect(toSharedParameterName('MuebleGen_ClassificationCode')).toBe(
        'MuebleGen_ClassificationCode'
      );

      const g1 = deterministicSharedParamGuid('Info_Ancho_Total');
      const g2 = deterministicSharedParamGuid('MuebleGen_Info_Ancho_Total');
      const g3 = deterministicSharedParamGuid('Info_Profundidad');

      expect(g1).toMatch(uuidV5Regex);
      expect(g1).toBe(g2);
      expect(g3).toMatch(uuidV5Regex);
      expect(g3).not.toBe(g1);
    });

    it('exports deterministic Revit-compliant MuebleGen_SharedParameters.txt with unique GUIDs', () => {
      expect(SHARED_PARAMETERS_FILENAME).toBe('MuebleGen_SharedParameters.txt');

      const txtA = exportSharedParametersTxt();
      const txtB = exportSharedParametersTxt();
      expect(txtA).toBe(txtB);
      expect(txtA).not.toContain('\r\n');
      expect(txtA).toContain('*META\tVERSION\tMINVERSION\nMETA\t2\t1\n');
      expect(txtA).toContain('*GROUP\tID\tNAME\nGROUP\t1\tMuebleGen\n');
      expect(txtA).toContain(
        '*PARAM\tGUID\tNAME\tDATATYPE\tDATACATEGORY\tGROUP\tVISIBLE\tDESCRIPTION\tUSERMODIFIABLE\tHIDEWHENNOVALUE'
      );
      expect(txtA).toContain('\tMuebleGen_ClassificationCode\tTEXT\t');
      expect(txtA).toContain('\tMuebleGen_Info_Ancho_Total\tLENGTH\t');
      expect(txtA).toContain('\tMuebleGen_Info_Altura_Total\tLENGTH\t');

      const entries = collectSharedParameterEntries();
      const guids = new Set(entries.map((e) => e.guid));
      expect(guids.size).toBe(entries.length);

      // Single-model export preserves exact same GUIDs as full catalog export
      const estModel = buildTemplateModel(estanteriaTemplate);
      const singleTxt = exportSharedParametersTxt(estModel);
      const catalogEntry = entries.find((e) => e.name === 'MuebleGen_Info_Ancho_Total')!;
      expect(singleTxt).toContain(`PARAM\t${catalogEntry.guid}\tMuebleGen_Info_Ancho_Total\tLENGTH\t`);
    });
  });

  describe('Extended BIM metadata & optional Shared Parameters kernel mode', () => {
    it('applies extended BIM metadata without mutating source and compiles BuiltInParameter bindings', () => {
      const base = buildTemplateModel(estanteriaTemplate);
      const extended = applyIdentityOverride(base, {
        typeName: 'Estanteria BIM Pro 1600',
        description: 'Librero modular corporativo',
        typeComments: 'Especificación BIM LOD 350',
        manufacturer: 'Taller MuebleGen',
        modelCode: 'MG-EST-1600',
        keynote: '12 50 10',
        classificationCode: '23.40.20.11',
        unitCost: 845.5,
        url: 'https://mueblegen.local/specs/est-1600',
      });

      expect(base.identity.manufacturer).toBeUndefined();
      expect(extended.typeName).toBe('Estanteria BIM Pro 1600');
      expect(extended.identity).toMatchObject({
        description: 'Librero modular corporativo',
        typeComments: 'Especificación BIM LOD 350',
        manufacturer: 'Taller MuebleGen',
        modelCode: 'MG-EST-1600',
        keynote: '12 50 10',
        classificationCode: '23.40.20.11',
        unitCost: 845.5,
        url: 'https://mueblegen.local/specs/est-1600',
      });

      const py = compileRevit2027(extended, {
        sharedParametersPath: 'C:\\BIM\\MuebleGen_SharedParameters.txt',
      });

      expect(py).toContain('BuiltInParameter.ALL_MODEL_MANUFACTURER');
      expect(py).toContain('BuiltInParameter.ALL_MODEL_MODEL');
      expect(py).toContain('BuiltInParameter.KEYNOTE_PARAM');
      expect(py).toContain('BuiltInParameter.ALL_MODEL_COST');
      expect(py).toContain('BuiltInParameter.ALL_MODEL_URL');
      expect(py).toContain('BuiltInParameter.OMNICLASS_CODE');
      expect(py).toContain('OpenSharedParameterFile()');
      expect(py).toContain('fm.AddParameter(ext_def, group_id, is_instance)');

      const decoded = decodeRevitPayload(py);
      expect(decoded.identity.manufacturer).toBe('Taller MuebleGen');
      expect(decoded.identity.modelCode).toBe('MG-EST-1600');
      expect(decoded.identity.keynote).toBe('12 50 10');
      expect(decoded.identity.classificationCode).toBe('23.40.20.11');
      expect(decoded.identity.unitCost).toBe(845.5);
      expect(decoded.identity.url).toBe('https://mueblegen.local/specs/est-1600');
      expect(decoded.sharedParameters).toEqual({
        filePath: 'C:\\BIM\\MuebleGen_SharedParameters.txt',
        bindInfoParams: true,
      });
    });

    it('rejects negative or non-finite unitCost in validateModelIR', () => {
      const base = buildTemplateModel(estanteriaTemplate);
      expect(() =>
        validateModelIR({
          ...base,
          identity: { ...base.identity, unitCost: -10 },
        })
      ).toThrow(/unitCost/);
      expect(() =>
        validateModelIR({
          ...base,
          identity: { ...base.identity, unitCost: Number.NaN },
        })
      ).toThrow(/unitCost/);
    });
  });

  describe('Multi-Type variants in a single .rfa', () => {
    it('validates and compiles multiple FamilyType variants with visibility, material, and identity overrides', () => {
      const base = buildTemplateModel(estanteriaTemplate);
      const multiType: ModelIR = {
        ...base,
        typeName: 'Estante Roble Abierto',
        typeVariants: [
          {
            id: 'tv_nogal',
            typeName: 'Estante Nogal Cerrado',
            visibilityOverrides: {
              Mostrar_Puertas_Inferiores: true,
              Mostrar_Zocalo: true,
            },
            materialOverrides: {
              estructura: {
                rgb: [82, 54, 38],
                shininess: 48,
                smoothness: 60,
              },
            },
            identity: {
              modelCode: 'MG-EST-NOGAL',
              unitCost: 1120,
              classificationCode: 'Pr_40_30_78',
            },
          },
          {
            id: 'tv_blanco',
            typeName: 'Estante Blanco Sin Zocalo',
            visibilityOverrides: {
              Mostrar_Zocalo: false,
            },
            materialOverrides: {
              estructura: {
                revitName: 'Melamina Blanco Puro',
                rgb: [244, 246, 248],
              },
            },
            identity: {
              unitCost: 780,
            },
          },
        ],
      };

      const py = compileRevit2027(multiType);
      expect(py).toContain('def apply_type_variants(');
      expect(py).toContain('fm.NewType(tv_name)');
      expect(py).toContain('fm.CurrentType = primary_type');

      const decoded = decodeRevitPayload(py);
      expect(decoded.typeVariants).toHaveLength(2);
      expect(decoded.typeVariants?.[0]).toMatchObject({
        id: 'tv_nogal',
        typeName: 'Estante Nogal Cerrado',
        visibilityOverrides: { Mostrar_Puertas_Inferiores: true, Mostrar_Zocalo: true },
        materialOverrides: {
          estructura: { rgb: [82, 54, 38], shininess: 48, smoothness: 60 },
        },
        identity: { modelCode: 'MG-EST-NOGAL', unitCost: 1120, classificationCode: 'Pr_40_30_78' },
      });
    });

    it('rejects duplicate, colliding, or invalid type variants', () => {
      const base = buildTemplateModel(estanteriaTemplate);

      // Colliding with primary typeName
      expect(() =>
        compileRevit2027({
          ...base,
          typeName: 'Tipo Principal',
          typeVariants: [{ id: 'v1', typeName: 'tipo principal' }],
        })
      ).toThrow(/collides with primary typeName/);

      // Duplicate variant names
      expect(() =>
        validateModelIR({
          ...base,
          typeVariants: [
            { id: 'v1', typeName: 'Nogal' },
            { id: 'v2', typeName: 'nogal' },
          ],
        })
      ).toThrow(/Duplicate Revit type variant name/);

      // Forbidden Revit characters
      expect(() =>
        validateModelIR({
          ...base,
          typeVariants: [{ id: 'v1', typeName: 'Bad:Name{1}' }],
        })
      ).toThrow(/Invalid Revit type variant name/);

      // Unknown visibility parameter or material
      expect(() =>
        validateModelIR({
          ...base,
          typeVariants: [
            { id: 'v1', typeName: 'V1', visibilityOverrides: { NonExistent: true } },
          ],
        })
      ).toThrow(/unknown visibility param/);

      expect(() =>
        validateModelIR({
          ...base,
          typeVariants: [
            { id: 'v1', typeName: 'V1', materialOverrides: { ghost_mat: { rgb: [10, 10, 10] } } },
          ],
        })
      ).toThrow(/unknown material/);
    });
  });

  describe('MEP Connectors (MepConnectorSpec) across 4 templates, originMode, and Revit kernel', () => {
    it('emits accurate plumbing connectors on lavamanos (L-shape and straight) matching siphon and faucet positions', () => {
      const lavL = buildTemplateModel(lavamanosTemplate, { modo: 'L', cantidad_bachas: 3 });
      expect(lavL.connectors).toHaveLength(9); // 3 basins x (sanitary + cold + hot)
      const sanitary = lavL.connectors!.filter((c) => c.kind === 'sanitary');
      const cold = lavL.connectors!.filter((c) => c.kind === 'cold_water');
      const hot = lavL.connectors!.filter((c) => c.kind === 'hot_water');
      expect(sanitary).toHaveLength(3);
      expect(cold).toHaveLength(3);
      expect(hot).toHaveLength(3);

      // Sanitary connector 1 matches siphon_1 center XY and bottom Z
      const siphon1 = lavL.primitives.find((p) => p.id === 'sifon_1');
      expect(siphon1 && siphon1.kind === 'cylinder').toBe(true);
      if (siphon1?.kind === 'cylinder') {
        expect(sanitary[0].position[0]).toBeCloseTo(siphon1.cx, 4);
        expect(sanitary[0].position[1]).toBeCloseTo(siphon1.cy, 4);
        expect(sanitary[0].position[2]).toBeCloseTo(siphon1.zIni, 4);
        expect(sanitary[0].normal).toEqual([0, 0, -1]);
        expect(sanitary[0].diameterMeters).toBe(0.04);
      }

      const lavStraight = buildTemplateModel(lavamanosTemplate, {
        modo: 'straight',
        cantidad_bachas: 2,
      });
      expect(lavStraight.connectors).toHaveLength(6);
      expect(lavStraight.connectors!.every((c) => c.diameterMeters! >= 0.015)).toBe(true);
    });

    it('emits plumbing + electrical connectors on cocina_modular', () => {
      const cocina = buildTemplateModel(cocinaModularTemplate, { modo: 'straight' });
      expect(cocina.connectors).toHaveLength(4);
      const kinds = new Set(cocina.connectors!.map((c) => c.kind));
      expect(kinds).toEqual(new Set(['sanitary', 'cold_water', 'hot_water', 'electrical']));

      const drain = cocina.connectors!.find((c) => c.kind === 'sanitary')!;
      const sinkDrain = cocina.primitives.find((p) => p.id === 'tarja_desague_1');
      if (sinkDrain?.kind === 'cylinder') {
        expect(drain.position[0]).toBeCloseTo(sinkDrain.cx, 4);
      }
      expect(drain.normal).toEqual([0, -1, 0]);
      expect(drain.diameterMeters).toBe(0.05);

      const elec = cocina.connectors!.find((c) => c.kind === 'electrical')!;
      expect(elec.voltage).toBe(120);
      expect(elec.apparentLoadVA).toBe(1800);
    });

    it('emits equipment-specific floor-fed MEP connectors on isla_cocina', () => {
      const islaParrilla = buildTemplateModel(islaCocinaTemplate, { equipamiento: 'parrilla' });
      expect(islaParrilla.connectors).toHaveLength(1);
      expect(islaParrilla.connectors![0]).toMatchObject({
        kind: 'electrical',
        voltage: 220,
        apparentLoadVA: 7200,
        normal: [0, 0, -1],
      });

      const islaTarja = buildTemplateModel(islaCocinaTemplate, { equipamiento: 'tarja' });
      expect(islaTarja.connectors).toHaveLength(4);
      expect(new Set(islaTarja.connectors!.map((c) => c.kind))).toEqual(
        new Set(['sanitary', 'cold_water', 'hot_water', 'electrical'])
      );
      expect(islaTarja.connectors!.every((c) => c.position[2] === 0.02)).toBe(true);
      expect(islaTarja.connectors!.every((c) => c.normal[2] === -1)).toBe(true);

      const islaLisa = buildTemplateModel(islaCocinaTemplate, { equipamiento: 'lisa' });
      expect(islaLisa.connectors).toHaveLength(1);
      expect(islaLisa.connectors![0].voltage).toBe(120);
    });

    it('emits per-station electrical and data connectors along cable tray on estacion_trabajo', () => {
      const est = buildTemplateModel(estacionTrabajoTemplate, { modo: 'doble', num_puestos: 3 });
      expect(est.connectors).toHaveLength(6); // 3 stations x (electrical + data)
      const elec = est.connectors!.filter((c) => c.kind === 'electrical');
      const data = est.connectors!.filter((c) => c.kind === 'data');
      expect(elec).toHaveLength(3);
      expect(data).toHaveLength(3);

      const cableTray = est.primitives.find((p) => p.id === 'canaleta_cables');
      expect(cableTray && cableTray.kind === 'cylinder').toBe(true);
      if (cableTray?.kind === 'cylinder') {
        for (const c of est.connectors!) {
          expect(c.position[1]).toBeCloseTo(cableTray.cy, 4);
          expect(c.position[2]).toBeCloseTo(cableTray.cz!, 4);
          expect(c.normal).toEqual([0, 0, -1]);
        }
      }
    });

    it('translates MEP connectors identically with geometry under applyOriginMode (corner / back-center / center) and stays idempotent', () => {
      const lavBase = buildTemplateModel(lavamanosTemplate);
      const front = lavamanosTemplate.viewportHint.frontSideLabel;

      for (const mode of ['corner', 'back-center', 'center'] as const) {
        const [dx, dy] = computeOriginOffset(lavBase.activeBounds, mode, front);
        const shifted = applyOriginMode(lavBase, mode, front);
        const shiftedTwice = applyOriginMode(shifted, mode, front);

        expect(shiftedTwice).toEqual(shifted);
        expect(shifted.connectors).toHaveLength(lavBase.connectors!.length);

        for (let i = 0; i < lavBase.connectors!.length; i++) {
          const orig = lavBase.connectors![i];
          const next = shifted.connectors![i];
          expect(next.position[0]).toBeCloseTo(orig.position[0] + dx, 4);
          expect(next.position[1]).toBeCloseTo(orig.position[1] + dy, 4);
          expect(next.position[2]).toBeCloseTo(orig.position[2], 4);
          expect(next.normal).toEqual(orig.normal);
        }

        // Verify sanitary connector #1 still aligns with shifted siphon_1
        const shiftedSiphon = shifted.primitives.find((p) => p.id === 'sifon_1');
        const shiftedSanitary = shifted.connectors!.find((c) => c.id === 'mep_sanitary_1')!;
        if (shiftedSiphon?.kind === 'cylinder') {
          expect(shiftedSanitary.position[0]).toBeCloseTo(shiftedSiphon.cx, 4);
          expect(shiftedSanitary.position[1]).toBeCloseTo(shiftedSiphon.cy, 4);
        }
      }
    });

    it('compiles Revit 2024-2027 Pipe and Electrical ConnectorElement calls and rejects invalid connectors', () => {
      const cocina = buildTemplateModel(cocinaModularTemplate);
      const py = compileRevit2027(cocina);

      expect(py).toContain('ConnectorElement.CreatePipeConnector');
      expect(py).toContain('ConnectorElement.CreateElectricalConnector');
      expect(py).toContain('PipeSystemType.DomesticColdWater');
      expect(py).toContain('PipeSystemType.DomesticHotWater');
      expect(py).toContain('PipeSystemType.Sanitary');
      expect(py).toContain('ElectricalSystemType.PowerBalanced');
      expect(py).toContain('ElectricalSystemType.Data');
      expect(py).toContain('UnitUtils.ConvertToInternalUnits');
      expect(py).toContain('UnitTypeId.Volts');
      expect(py).toContain('UnitTypeId.VoltAmperes');
      expect(py).toContain('geom_opt.ComputeReferences = True');

      const decoded = decodeRevitPayload(py);
      expect(decoded.connectors).toHaveLength(4);

      // Validation guards
      expect(() =>
        validateModelIR({
          ...cocina,
          connectors: [
            {
              id: 'bad_norm',
              kind: 'sanitary',
              position: [0.5, 0.02, 0.4],
              normal: [0, 0, 0],
              diameterMeters: 0.05,
            },
          ],
        })
      ).toThrow(/Zero-length normal/);

      expect(() =>
        validateModelIR({
          ...cocina,
          connectors: [
            {
              id: 'bad_diam',
              kind: 'cold_water',
              position: [0.5, 0.02, 0.4],
              normal: [0, -1, 0],
              diameterMeters: 0.001,
            },
          ],
        })
      ).toThrow(/diameter/);

      expect(() =>
        validateModelIR({
          ...cocina,
          connectors: [
            {
              id: 'bad_volt',
              kind: 'electrical',
              position: [0.5, 0.02, 1.0],
              normal: [0, -1, 0],
              voltage: 0,
            },
          ],
        })
      ).toThrow(/voltage/);
    });
  });
});
