import { describe, expect, it } from 'vitest';
import {
  collectPrimitiveIdsForModularBay,
  compileCustomTemplate,
  compileModularCabinetToCustomSpec,
  compileRevit2027,
  computeEdgeBandSummary,
  computeHardwareSummary,
  computeModularBayLayoutRects,
  countModularLeaves,
  createBaseCabinetPreset,
  createBookcasePreset,
  createCredenzaPreset,
  createDeskPreset,
  createModularArchetypePreset,
  createTallCabinetPreset,
  createWallCabinetPreset,
  extractBayIdFromPrimitiveId,
  extractPanelPieces,
  findFirstModularLeafId,
  MAX_MODULAR_BAY_DEPTH,
  mergeModularBayToParent,
  MODULAR_ARCHETYPE_PRESETS,
  MODULAR_CABINET_SCHEMA_VERSION,
  ModularCabinetSpecV1,
  ParamValue,
  parseCustomTemplateJson,
  resolveBayIdForPrimitiveId,
  resolveModularBay3DGuides,
  serializeCustomTemplateSpec,
  splitModularBay,
  validateCustomTemplateSpec,
  validateModularCabinetSpec,
  validateModelIR,
} from '../index';
import {
  duplicateCustomTemplateSpec,
  importCustomTemplateJsonText,
} from '../../services/customTemplates';

function buildDefaults(
  spec: ReturnType<typeof compileModularCabinetToCustomSpec>,
  overrides: Record<string, ParamValue> = {}
) {
  const tpl = compileCustomTemplate(spec);
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  Object.assign(raw, overrides);
  const { resolved, notices } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  const model = tpl.buildModel(resolved, mats, tpl.defaultCategory);
  return { tpl, resolved, notices, model };
}

function decodeRevitPayload(pyScript: string): Record<string, unknown> {
  const match = pyScript.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
  expect(match, 'PAYLOAD_B64 block should exist in compiled Revit .py script').not.toBeNull();
  const chunks = Array.from(match![1].matchAll(/"([^"]+)"/g)).map((m) => m[1]);
  const b64 = chunks.join('');
  const jsonText = Buffer.from(b64, 'base64').toString('utf-8');
  return JSON.parse(jsonText) as Record<string, unknown>;
}

describe('ModularCabinetSpecV1 — 6 architectural archetypes', () => {
  it('exposes all 6 distinct archetypes and compiles each with zero validation/B-Rep errors at defaults and extremes', () => {
    expect(MODULAR_ARCHETYPE_PRESETS).toHaveLength(6);
    const archetypes = new Set(MODULAR_ARCHETYPE_PRESETS.map((p) => p.archetype));
    expect(archetypes).toEqual(
      new Set(['base_cabinet', 'wall_cabinet', 'tall_cabinet', 'bookcase', 'credenza', 'desk'])
    );

    for (const preset of MODULAR_ARCHETYPE_PRESETS) {
      const modular = preset.createSpec();
      const customSpec = compileModularCabinetToCustomSpec(modular);

      // Re-validating compiled spec succeeds with 0 errors
      expect(() => validateCustomTemplateSpec(customSpec)).not.toThrow();
      expect(customSpec.modularSpec).toEqual(modular);

      // 1. Default build: 0 notices, valid B-Rep ModelIR
      const defBuild = buildDefaults(customSpec);
      expect(defBuild.notices).toEqual([]);
      expect(() => validateModelIR(defBuild.model)).not.toThrow();
      expect(defBuild.model.primitives.length).toBeGreaterThanOrEqual(4);
      expect(defBuild.model.symbolicLines?.length ?? 0).toBeGreaterThanOrEqual(4);

      // 2. Extreme dimensions & thickness combinations (including under-min clamp stress)
      const extremeCases: Array<Record<string, ParamValue>> = [
        { ancho: modular.width.min, profundidad: modular.depth.min, alto: modular.height.min },
        { ancho: modular.width.max, profundidad: modular.depth.max, alto: modular.height.max },
        { ancho: modular.width.min, profundidad: modular.depth.max, alto: modular.height.min },
        { ancho: modular.width.max, profundidad: modular.depth.min, alto: modular.height.max },
        {
          ancho: 0.05,
          profundidad: 0.05,
          alto: 0.05,
          espesor_tablero: 0.045,
          ...(modular.shell.baseType === 'plinth' || modular.shell.baseType === 'legs'
            ? { alto_base: 0.35 }
            : {}),
        },
        {
          ancho: modular.width.min,
          profundidad: modular.depth.min,
          alto: modular.height.min,
          espesor_tablero: 0.012,
          ...(modular.shell.baseType === 'plinth' || modular.shell.baseType === 'legs'
            ? { alto_base: 0.04 }
            : {}),
        },
      ];

      for (const overrides of extremeCases) {
        const res = buildDefaults(customSpec, overrides);
        expect(() => validateModelIR(res.model)).not.toThrow();
        expect(res.model.primitives.length).toBeGreaterThan(0);
      }

      // 3. Revit 2027 compilation succeeds and payload decodes cleanly
      const revitPy = compileRevit2027(defBuild.model);
      const payload = decodeRevitPayload(revitPy);
      expect(payload.templateId).toBe(modular.id);
      expect(Array.isArray(payload.primitives)).toBe(true);
      expect(Array.isArray(payload.symbolicLines)).toBe(true);
      expect(Array.isArray(payload.materials)).toBe(true);
    }
  });

  it('emits clean Revit visibility toggles (Mostrar_Puertas / Mostrar_Fondo) only when applicable', () => {
    const baseSpec = compileModularCabinetToCustomSpec(createBaseCabinetPreset());
    const baseParamIds = baseSpec.params.map((p) => p.id);
    expect(baseParamIds).toContain('Mostrar_Puertas');
    expect(baseParamIds).toContain('Mostrar_Fondo');
    expect(baseParamIds).toContain('alto_base');

    // Bookcase has no doors and no plinth/legs
    const bookSpec = compileModularCabinetToCustomSpec(createBookcasePreset());
    const bookParamIds = bookSpec.params.map((p) => p.id);
    expect(bookParamIds).not.toContain('Mostrar_Puertas');
    expect(bookParamIds).toContain('Mostrar_Fondo');
    expect(bookParamIds).not.toContain('alto_base');

    // Toggling Mostrar_Puertas=false hides door panels & door handles in Nesting extraction
    const doorsShown = buildDefaults(baseSpec, { Mostrar_Puertas: true });
    const doorsHidden = buildDefaults(baseSpec, { Mostrar_Puertas: false });
    const hwShown = computeHardwareSummary(doorsShown.model, doorsShown.resolved);
    const hwHidden = computeHardwareSummary(doorsHidden.model, doorsHidden.resolved);
    expect(hwShown.doorCount).toBe(2);
    expect(hwHidden.doorCount).toBe(0);
    expect(hwShown.drawerCount).toBe(1);
    expect(hwHidden.drawerCount).toBe(1);
  });
});

describe('ModularCabinetSpecV1 — Nesting 2D panels, edge banding & hardware counts', () => {
  it('counts panels, doors, drawers, pulls, hinges, hanging rods, and legs accurately across presets', () => {
    // 1. Base cabinet: 2 doors + 1 drawer + 1 shelf + plinth + top + bottom + 2 sides + back + 1 horizontal divider
    const base = buildDefaults(compileModularCabinetToCustomSpec(createBaseCabinetPreset()));
    const basePanels = extractPanelPieces(base.model);
    const baseHw = computeHardwareSummary(base.model, base.resolved);
    const baseEdges = computeEdgeBandSummary(basePanels, 10);

    expect(baseHw.doorCount).toBe(2);
    expect(baseHw.drawerCount).toBe(1);
    expect(baseHw.totals.hinges).toBe(4); // 2 doors * 2 hinges each
    expect(baseHw.totals.drawer_slides).toBe(1);
    expect(baseHw.totals.pulls).toBe(3); // 2 door pulls + 1 drawer pull
    expect(baseEdges.thick20NetMeters).toBeGreaterThan(0);
    // Thin 6mm inset back panel must have no edge banding
    const backPiece = basePanels.find((p) => p.id === 'panel_trasero');
    expect(backPiece).toBeDefined();
    expect(backPiece!.thicknessMm).toBe(6);
    expect(backPiece!.edgeBanding).toEqual({
      length1: null,
      length2: null,
      width1: null,
      width2: null,
    });

    // 2. Wall cabinet: 2 doors + 2 shelves + 2 sides + bottom + top + back = 9 panels
    const wall = buildDefaults(compileModularCabinetToCustomSpec(createWallCabinetPreset()));
    const wallPanels = extractPanelPieces(wall.model);
    const wallHw = computeHardwareSummary(wall.model, wall.resolved);
    expect(wallPanels).toHaveLength(9);
    expect(wallHw.doorCount).toBe(2);
    expect(wallHw.totals.pulls).toBe(2);
    expect(wallHw.totals.hinges).toBe(4);
    expect(wall.model.symbolicLines?.filter((l) => l.subcategory === 'Abatimiento_2D')).toHaveLength(4);

    // 3. Tall cabinet (closet): 1 hanging rod + 3 drawers + 3 shelves
    const closet = buildDefaults(compileModularCabinetToCustomSpec(createTallCabinetPreset()));
    const closetHw = computeHardwareSummary(closet.model, closet.resolved);
    expect(closetHw.drawerCount).toBe(3);
    expect(closetHw.totals.drawer_slides).toBe(3);
    expect(closetHw.totals.pulls).toBe(3);
    expect(closetHw.totals.hanging_rods).toBe(1);
    expect(closetHw.totals.other_hardware).toBe(2); // 2 vertical rod supports

    // 4. Credenza: 4 leveling legs + 2 doors + 2 door pulls + 3 shelves
    const credenza = buildDefaults(compileModularCabinetToCustomSpec(createCredenzaPreset()));
    const credenzaHw = computeHardwareSummary(credenza.model, credenza.resolved);
    expect(credenzaHw.doorCount).toBe(2);
    expect(credenzaHw.totals.pulls).toBe(2);
    expect(credenzaHw.totals.leveling_feet).toBe(4);
    expect(credenzaHw.totals.hinges).toBe(4);

    // 5. Desk: no bottom under knee space, local bottom under 3-drawer pedestal, 3 drawer fronts + 3 pulls
    const desk = buildDefaults(compileModularCabinetToCustomSpec(createDeskPreset()));
    const deskPanels = extractPanelPieces(desk.model);
    const deskHw = computeHardwareSummary(desk.model, desk.resolved);
    expect(deskPanels.some((p) => p.id === 'base_inferior')).toBe(false);
    expect(deskPanels.some((p) => p.id === 'base_vano__pedestal_cajones')).toBe(true);
    expect(deskHw.drawerCount).toBe(3);
    expect(deskHw.totals.pulls).toBe(3);
    expect(deskHw.totals.drawer_slides).toBe(3);

    // 6. Bookcase: 4 + 5 + 4 = 13 shelves + 2 sides + 2 vertical dividers + bottom + top + back = 20 panels
    const bookcase = buildDefaults(compileModularCabinetToCustomSpec(createBookcasePreset()));
    const bookPanels = extractPanelPieces(bookcase.model);
    expect(bookPanels.filter((p) => p.id.startsWith('repisa__'))).toHaveLength(13);
    expect(bookPanels).toHaveLength(20);
  });
});

describe('ModularCabinetSpecV1 — nested fixed + flex divisions & geometry accuracy', () => {
  it('supports depth-4 nested splits with fixed + flex mix, inset doors, 6 drawers, and open top / no back', () => {
    const complex: ModularCabinetSpecV1 = {
      schemaVersion: MODULAR_CABINET_SCHEMA_VERSION,
      id: 'modular_complejo_d4',
      label: { es: 'Mueble Profundidad 4', en: 'Depth-4 Complex Cabinet' },
      description: { es: 'Prueba de anidamiento profundo.', en: 'Deep nesting stress test.' },
      archetype: 'tall_cabinet',
      environment: 'oficina',
      defaultCategory: 'OST_Casework',
      width: { default: 2.2, min: 1.2, max: 3.6, step: 0.05 },
      depth: { default: 0.5, min: 0.35, max: 0.75, step: 0.02 },
      height: { default: 2.2, min: 1.5, max: 2.8, step: 0.05 },
      boardThickness: 0.018,
      backThickness: 0.006,
      shell: {
        baseType: 'floor',
        topType: 'open',
        backPanel: 'none',
      },
      rootBay: {
        kind: 'split',
        id: 'd0_root',
        axis: 'horizontal',
        children: [
          {
            kind: 'leaf',
            id: 'd1_fixed_drawers',
            sizing: { mode: 'fixed', meters: 0.45 },
            shelvesCount: 0,
            hangingRail: false,
            front: { type: 'drawers', count: 6, hasHandles: true },
          },
          {
            kind: 'split',
            id: 'd1_right',
            sizing: { mode: 'flex', weight: 1 },
            axis: 'vertical',
            children: [
              {
                kind: 'split',
                id: 'd2_bottom',
                sizing: { mode: 'fixed', meters: 0.9 },
                axis: 'horizontal',
                children: [
                  {
                    kind: 'split',
                    id: 'd3_nested',
                    sizing: { mode: 'flex', weight: 1 },
                    axis: 'vertical',
                    children: [
                      {
                        kind: 'leaf',
                        id: 'd4_low_inset',
                        sizing: { mode: 'flex', weight: 1 },
                        shelvesCount: 1,
                        hangingRail: false,
                        front: {
                          type: 'doors',
                          count: 1,
                          hinge: 'right',
                          style: 'Inset',
                          hasHandles: true,
                        },
                      },
                      {
                        kind: 'leaf',
                        id: 'd4_high_open',
                        sizing: { mode: 'flex', weight: 1 },
                        shelvesCount: 2,
                        hangingRail: false,
                        front: { type: 'open' },
                      },
                    ],
                  },
                  {
                    kind: 'leaf',
                    id: 'd3_double_inset',
                    sizing: { mode: 'flex', weight: 1 },
                    shelvesCount: 1,
                    hangingRail: false,
                    front: {
                      type: 'doors',
                      count: 2,
                      style: 'Inset',
                      hasHandles: false,
                    },
                  },
                ],
              },
              {
                kind: 'leaf',
                id: 'd2_top_rail',
                sizing: { mode: 'flex', weight: 1 },
                shelvesCount: 0,
                hangingRail: true,
                front: { type: 'open' },
              },
            ],
          },
        ],
      },
      materials: createTallCabinetPreset().materials,
    };

    expect(countModularLeaves(complex.rootBay)).toBe(5);
    const compiledSpec = compileModularCabinetToCustomSpec(complex);

    // Check default, stretched, and shrunken builds
    const atDefault = buildDefaults(compiledSpec);
    const atWide = buildDefaults(compiledSpec, { ancho: 3.4, alto: 2.6 });
    const atTiny = buildDefaults(compiledSpec, { ancho: 0.2, alto: 0.2, profundidad: 0.1 });

    for (const res of [atDefault, atWide, atTiny]) {
      expect(() => validateModelIR(res.model)).not.toThrow();
    }

    // Fixed left column must remain exactly 0.45 m wide even when cabinet stretches from 2.2 m to 3.4 m!
    const getLeftDividerX1 = (m: typeof atDefault.model) => {
      const div = m.primitives.find((p) => p.id === 'divisor_v__d0_root__1');
      expect(div && div.kind === 'box').toBe(true);
      return div && div.kind === 'box' ? div.x1 : -1;
    };
    const expectedDivX1 = 0.018 + 0.45; // left gable + 0.45 m fixed bay
    expect(getLeftDividerX1(atDefault.model)).toBeCloseTo(expectedDivX1, 3);
    expect(getLeftDividerX1(atWide.model)).toBeCloseTo(expectedDivX1, 3);

    // Layout rects helper matches fixed bay width
    const rects = computeModularBayLayoutRects(complex);
    const fixedRect = rects.find((r) => r.bayId === 'd1_fixed_drawers');
    expect(fixedRect).toBeDefined();
    expect(fixedRect!.width).toBeCloseTo(0.45, 4);

    // Hardware check: 6 drawers + 3 inset doors (1 with handle, 2 without) + 1 hanging rod
    const hw = computeHardwareSummary(atDefault.model, atDefault.resolved);
    expect(hw.drawerCount).toBe(6);
    expect(hw.doorCount).toBe(3);
    expect(hw.totals.pulls).toBe(7); // 6 drawer pulls + 1 single-door pull
    expect(hw.totals.hanging_rods).toBe(1);

    // Revit compile passes
    expect(() => compileRevit2027(atDefault.model)).not.toThrow();
  });

  it('handles all-fixed children proportionally when stretched without gaps or B-Rep failures', () => {
    const base = createBookcasePreset('modular_all_fixed');
    base.rootBay = {
      kind: 'split',
      id: 'all_fixed_split',
      axis: 'horizontal',
      children: [
        {
          kind: 'leaf',
          id: 'f1',
          sizing: { mode: 'fixed', meters: 0.4 },
          shelvesCount: 2,
          hangingRail: false,
          front: { type: 'open' },
        },
        {
          kind: 'leaf',
          id: 'f2',
          sizing: { mode: 'fixed', meters: 0.6 },
          shelvesCount: 2,
          hangingRail: false,
          front: { type: 'open' },
        },
      ],
    };

    const spec = compileModularCabinetToCustomSpec(base);
    const stretched = buildDefaults(spec, { ancho: 2.5 });
    expect(() => validateModelIR(stretched.model)).not.toThrow();

    // Right shelf reaches right gable interior cleanly
    const f2Shelf = stretched.model.primitives.find((p) => p.id === 'repisa__f2__1');
    expect(f2Shelf && f2Shelf.kind === 'box').toBe(true);
    if (f2Shelf && f2Shelf.kind === 'box') {
      expect(f2Shelf.x2).toBeCloseTo(2.5 - 0.018, 3);
    }
  });
});

describe('ModularCabinetSpecV1 — schema validation, bay ID extraction & persistence', () => {
  it('rejects invalid nesting depth, child counts, shelves, drawers, and duplicate bay IDs', () => {
    const valid = createWallCabinetPreset();

    // Depth > 4
    const makeDeep = (depth: number): ModularCabinetSpecV1['rootBay'] => {
      if (depth > MAX_MODULAR_BAY_DEPTH) {
        return {
          kind: 'leaf',
          id: `leaf_d${depth}`,
          sizing: { mode: 'flex', weight: 1 },
          shelvesCount: 0,
          hangingRail: false,
          front: { type: 'open' },
        };
      }
      return {
        kind: 'split',
        id: `split_d${depth}`,
        sizing: { mode: 'flex', weight: 1 },
        axis: 'horizontal',
        children: [
          makeDeep(depth + 1),
          {
            kind: 'leaf',
            id: `sib_d${depth}`,
            sizing: { mode: 'flex', weight: 1 },
            shelvesCount: 0,
            hangingRail: false,
            front: { type: 'open' },
          },
        ],
      };
    };
    expect(() =>
      validateModularCabinetSpec({ ...valid, rootBay: makeDeep(0) })
    ).toThrow(/maximum depth/i);

    // Split with 1 child
    expect(() =>
      validateModularCabinetSpec({
        ...valid,
        rootBay: {
          kind: 'split',
          id: 'bad_split',
          axis: 'horizontal',
          children: [
            {
              kind: 'leaf',
              id: 'only_one',
              shelvesCount: 0,
              hangingRail: false,
              front: { type: 'open' },
            },
          ],
        },
      })
    ).toThrow(/between 2 and 6/i);

    // Duplicate bay IDs
    expect(() =>
      validateModularCabinetSpec({
        ...valid,
        rootBay: {
          kind: 'split',
          id: 'dup_root',
          axis: 'horizontal',
          children: [
            {
              kind: 'leaf',
              id: 'same_id',
              shelvesCount: 0,
              hangingRail: false,
              front: { type: 'open' },
            },
            {
              kind: 'leaf',
              id: 'same_id',
              shelvesCount: 0,
              hangingRail: false,
              front: { type: 'open' },
            },
          ],
        },
      })
    ).toThrow(/duplicate modular bay id/i);

    // shelvesCount > 10
    expect(() =>
      validateModularCabinetSpec({
        ...valid,
        rootBay: {
          kind: 'leaf',
          id: 'too_many_shelves',
          shelvesCount: 11,
          hangingRail: false,
          front: { type: 'open' },
        },
      })
    ).toThrow(/shelvesCount/i);

    // drawers count > 6
    expect(() =>
      validateModularCabinetSpec({
        ...valid,
        rootBay: {
          kind: 'leaf',
          id: 'too_many_drawers',
          shelvesCount: 0,
          hangingRail: false,
          front: { type: 'drawers', count: 7 as 6, hasHandles: true },
        },
      })
    ).toThrow(/Drawer count/i);
  });

  it('extracts originating bay IDs from compiled primitive IDs', () => {
    expect(extractBayIdFromPrimitiveId('puerta__puertas_inf__izq')).toBe('puertas_inf');
    expect(extractBayIdFromPrimitiveId('puerta__puerta_izq')).toBe('puerta_izq');
    expect(extractBayIdFromPrimitiveId('repisa__col_centro__3')).toBe('col_centro');
    expect(extractBayIdFromPrimitiveId('cajon_frente__pedestal_cajones__2')).toBe('pedestal_cajones');
    expect(extractBayIdFromPrimitiveId('tubo_colgador__zona_colgador')).toBe('zona_colgador');
    expect(extractBayIdFromPrimitiveId('costado_izq')).toBeNull();
  });

  it('round-trips modularSpec cleanly through JSON serialization, duplication, and import', () => {
    const modular = createModularArchetypePreset('base_cabinet', 'mi_gabinete_modular');
    const customSpec = compileModularCabinetToCustomSpec(modular);

    // JSON export -> parse preserves modularSpec
    const json = serializeCustomTemplateSpec(customSpec, false);
    const parsed = parseCustomTemplateJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.spec.modularSpec).toEqual(modular);
    }

    // Duplication keeps modularSpec.id & label synchronized
    const dup = duplicateCustomTemplateSpec(customSpec, new Set([customSpec.id]));
    expect(dup.id).not.toBe(customSpec.id);
    expect(dup.modularSpec?.id).toBe(dup.id);
    expect(dup.modularSpec?.label).toEqual(dup.label);

    // Import with colliding ID renames both spec.id and modularSpec.id cleanly
    const imported = importCustomTemplateJsonText(json, new Set([customSpec.id]));
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.renamedFrom).toBe('mi_gabinete_modular');
      expect(imported.spec.modularSpec?.id).toBe(imported.spec.id);
    }
  });

  it('splits, merges, resolves 3D guides, and synchronizes bay/primitive IDs cleanly via treeOps', () => {
    const wall = createWallCabinetPreset('test_ops');
    expect(findFirstModularLeafId(wall.rootBay)).toBe('vano_principal');

    // Split into 2 horizontal columns
    const split2 = splitModularBay(wall.rootBay, 'vano_principal', 'horizontal', 2);
    expect(split2).not.toBeNull();
    expect(countModularLeaves(split2!.rootBay)).toBe(2);

    // Split second column vertically into 2 tiers
    const splitNode = split2!.rootBay;
    expect(splitNode.kind).toBe('split');
    const rightColId = splitNode.kind === 'split' ? splitNode.children[1].id : '';
    const splitVert = splitModularBay(split2!.rootBay, rightColId, 'vertical', 2);
    expect(splitVert).not.toBeNull();
    expect(countModularLeaves(splitVert!.rootBay)).toBe(3);

    const updatedModular: ModularCabinetSpecV1 = { ...wall, rootBay: splitVert!.rootBay };
    const compiled = compileModularCabinetToCustomSpec(updatedModular);
    const built = buildDefaults(compiled);

    // 3D guides exist for all bays, marking open empty leaves clearly
    const guides = resolveModularBay3DGuides(updatedModular, built.resolved);
    const leafGuides = guides.filter((g) => g.isEmpty);
    expect(leafGuides.length).toBe(3);
    for (const g of leafGuides) {
      expect(g.x2).toBeGreaterThan(g.x1);
      expect(g.y2).toBeGreaterThan(g.y1);
      expect(g.z2).toBeGreaterThan(g.z1);
    }

    // Check bidirectional primitive <-> bay ID resolution on tall cabinet
    const closet = createTallCabinetPreset('test_closet_sync');
    const closetSpec = compileModularCabinetToCustomSpec(closet);
    const closetBuild = buildDefaults(closetSpec);
    const allPrimIds = closetBuild.model.primitives.map((p) => p.id);

    expect(resolveBayIdForPrimitiveId(closet, 'tubo_colgador__zona_colgador')).toBe('zona_colgador');
    expect(resolveBayIdForPrimitiveId(closet, 'cajon_frente__cajonera_inf__1')).toBe('cajonera_inf');
    expect(resolveBayIdForPrimitiveId(closet, 'costado_izq')).toBeNull();

    const drawerPrimIds = collectPrimitiveIdsForModularBay(closet, 'cajonera_inf', allPrimIds);
    expect(drawerPrimIds.length).toBeGreaterThanOrEqual(3);
    expect(drawerPrimIds.every((id) => id.includes('__cajonera_inf'))).toBe(true);

    // Merge vertical split back to single column
    const merged = mergeModularBayToParent(splitVert!.rootBay, splitVert!.firstChildId);
    expect(merged).not.toBeNull();
    expect(merged!.mergedBayId).toBe(rightColId);
    expect(countModularLeaves(merged!.rootBay)).toBe(2);
  });
});
