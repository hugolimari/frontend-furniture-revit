import { describe, expect, it } from 'vitest';
import {
  closetVestidorTemplate,
  cocinaModularTemplate,
  CommercialSheetSpec,
  computeNestingPlan,
  createDefaultNestingConfig,
  createDefaultPricingConfig,
  DEFAULT_COMMERCIAL_SHEETS,
  estanteriaTemplate,
  estimateNestingCost,
  exportNestingCsv,
  exportNestingSvg,
  listTemplates,
  ModelIR,
  NestingAlgorithm,
  NestingPieceInput,
  PackedSheet,
  packPiecesOntoSheets,
  ParamValue,
} from '../index';

function buildDefaultModel(
  tpl: ReturnType<typeof listTemplates>[number],
  paramOverrides: Record<string, ParamValue> = {}
): { model: ModelIR; resolved: Record<string, ParamValue> } {
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  const { resolved } = tpl.resolveParams({ ...raw, ...paramOverrides });
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return { model: tpl.buildModel(resolved, mats), resolved };
}

function assertSheetGeometryValid(sheet: PackedSheet, kerfMm: number, trimMm: number): void {
  const eps = 1e-4;
  const maxX = sheet.sheetSpec.lengthMm - trimMm;
  const maxY = sheet.sheetSpec.widthMm - trimMm;

  for (const p of sheet.placements) {
    // 1. Strict usable area bounds (never intrudes into perimeter trim)
    expect(p.xMm).toBeGreaterThanOrEqual(trimMm - eps);
    expect(p.yMm).toBeGreaterThanOrEqual(trimMm - eps);
    expect(p.xMm + p.placedLengthMm).toBeLessThanOrEqual(maxX + eps);
    expect(p.yMm + p.placedWidthMm).toBeLessThanOrEqual(maxY + eps);

    // 2. Grain-locked pieces must NEVER be rotated
    if (p.grainLocked) {
      expect(p.rotated).toBe(false);
      expect(p.placedLengthMm).toBe(p.origLengthMm);
      expect(p.placedWidthMm).toBe(p.origWidthMm);
    } else if (p.rotated) {
      expect(p.placedLengthMm).toBe(p.origWidthMm);
      expect(p.placedWidthMm).toBe(p.origLengthMm);
    }
  }

  // 3. Pairwise zero overlap AND >= kerfMm clearance on at least one axis
  for (let i = 0; i < sheet.placements.length; i++) {
    const a = sheet.placements[i];
    for (let j = i + 1; j < sheet.placements.length; j++) {
      const b = sheet.placements[j];
      const separatedX =
        a.xMm + a.placedLengthMm + kerfMm <= b.xMm + eps ||
        b.xMm + b.placedLengthMm + kerfMm <= a.xMm + eps;
      const separatedY =
        a.yMm + a.placedWidthMm + kerfMm <= b.yMm + eps ||
        b.yMm + b.placedWidthMm + kerfMm <= a.yMm + eps;

      expect(
        separatedX || separatedY,
        `Overlap or insufficient kerf (${kerfMm}mm) between ${a.pieceId} [${a.xMm},${a.yMm} ${a.placedLengthMm}x${a.placedWidthMm}] and ${b.pieceId} [${b.xMm},${b.yMm} ${b.placedLengthMm}x${b.placedWidthMm}]`
      ).toBe(true);
    }
  }

  // 4. Utilization + waste = 100%
  expect(sheet.utilizationPct).toBeGreaterThan(0);
  expect(sheet.utilizationPct).toBeLessThanOrEqual(100);
  expect(Math.abs(sheet.utilizationPct + sheet.wastePct - 100)).toBeLessThanOrEqual(0.11);
}

describe('Part 5 Core: 2D Nesting, Grain Respect, Edge Banding, Hardware & Costing', () => {
  it('exposes the 3 commercial board sizes by default (2440x1220, 2750x1830, 2150x2440)', () => {
    const dims = DEFAULT_COMMERCIAL_SHEETS.map((s) => `${s.lengthMm}x${s.widthMm}`);
    expect(dims).toEqual(['2440x1220', '2750x1830', '2150x2440']);
    const cfg = createDefaultNestingConfig();
    expect(cfg.kerfMm).toBe(4);
    expect(cfg.trimMm).toBe(10);
  });

  it('produces zero overlaps, honors kerf & trim bounds, and stays 100% deterministic across all 13 templates (MaxRects & Guillotine)', () => {
    const templates = listTemplates();
    const algorithms: NestingAlgorithm[] = ['maxrects', 'guillotine'];

    for (const alg of algorithms) {
      for (const tpl of templates) {
        const { model, resolved } = buildDefaultModel(tpl);
        const plan1 = computeNestingPlan(
          model,
          { algorithm: alg, kerfMm: 4, trimMm: 10, defaultSheetId: 'sheet_2750x1830' },
          resolved
        );
        const plan2 = computeNestingPlan(
          model,
          { algorithm: alg, kerfMm: 4, trimMm: 10, defaultSheetId: 'sheet_2750x1830' },
          resolved
        );

        expect(plan1).toEqual(plan2);
        expect(plan1.totalPanelPieces).toBeGreaterThan(0);

        for (const group of plan1.groups) {
          for (const sheet of group.sheets) {
            assertSheetGeometryValid(sheet, 4, 10);
          }
        }
      }
    }
  });

  it('strictly enforces grain lock vs free 90-degree rotation', () => {
    const narrowTallSheet: CommercialSheetSpec = {
      id: 'test_sheet',
      name: { es: 'Test', en: 'Test' },
      lengthMm: 1220,
      widthMm: 1620,
    };
    // Usable with 10mm trim: 1200 x 1600 mm
    // Piece is 1500 x 500 mm: does NOT fit unrotated along X (1500 > 1200), DOES fit rotated 90° (500 <= 1200 && 1500 <= 1600)
    const basePiece: NestingPieceInput = {
      id: 'panel_veta_1',
      label: 'panel veta',
      materialId: 'madera',
      materialName: 'Roble Natural',
      materialRgb: [200, 170, 130],
      thicknessMm: 18,
      lengthMm: 1500,
      widthMm: 500,
      allowRotate: false,
      edgeBanding: { length1: '2mm', length2: null, width1: null, width2: null },
    };

    for (const alg of ['maxrects', 'guillotine'] as const) {
      const locked = packPiecesOntoSheets([basePiece], narrowTallSheet, {
        kerfMm: 4,
        trimMm: 10,
        algorithm: alg,
      });
      expect(locked.sheets).toHaveLength(0);
      expect(locked.unplaced).toHaveLength(1);
      expect(locked.unplaced[0].reason).toBe('oversized_for_sheet');

      const free = packPiecesOntoSheets(
        [{ ...basePiece, allowRotate: true }],
        narrowTallSheet,
        {
          kerfMm: 4,
          trimMm: 10,
          algorithm: alg,
        }
      );
      expect(free.unplaced).toHaveLength(0);
      expect(free.sheets).toHaveLength(1);
      const placed = free.sheets[0].placements[0];
      expect(placed.rotated).toBe(true);
      expect(placed.placedLengthMm).toBe(500);
      expect(placed.placedWidthMm).toBe(1500);
      assertSheetGeometryValid(free.sheets[0], 4, 10);
    }
  });

  it('packs exact boundary pieces separated by exact kerf without overflowing trim', () => {
    // Sheet 2440x1220, trim=10 -> usable 2420x1200, kerf=4
    // Two pieces of 1208x1200: 1208 + 4 + 1208 = 2420 -> exact tight fit on 1 sheet!
    const sheet = DEFAULT_COMMERCIAL_SHEETS[0];
    const pieces: NestingPieceInput[] = [
      {
        id: 'p1',
        label: 'p1',
        materialId: 'm',
        materialName: 'M',
        materialRgb: [200, 200, 200],
        thicknessMm: 18,
        lengthMm: 1208,
        widthMm: 1200,
        allowRotate: false,
        edgeBanding: { length1: null, length2: null, width1: null, width2: null },
      },
      {
        id: 'p2',
        label: 'p2',
        materialId: 'm',
        materialName: 'M',
        materialRgb: [200, 200, 200],
        thicknessMm: 18,
        lengthMm: 1208,
        widthMm: 1200,
        allowRotate: false,
        edgeBanding: { length1: null, length2: null, width1: null, width2: null },
      },
    ];

    const res = packPiecesOntoSheets(pieces, sheet, {
      kerfMm: 4,
      trimMm: 10,
      algorithm: 'maxrects',
    });
    expect(res.unplaced).toHaveLength(0);
    expect(res.sheets).toHaveLength(1);
    assertSheetGeometryValid(res.sheets[0], 4, 10);
    const [a, b] = res.sheets[0].placements;
    expect(a.xMm).toBe(10);
    expect(b.xMm).toBe(1222); // 10 + 1208 + 4
    expect(b.xMm + b.placedLengthMm).toBe(2430); // 2440 - 10
  });

  it('groups panels by material and thickness and respects explicit edge banding + waste %', () => {
    const { model, resolved } = buildDefaultModel(estanteriaTemplate, {
      Mostrar_Puertas_Inferiores: true,
    });
    const plan = computeNestingPlan(model, { edgeBandWastePct: 10 }, resolved);

    // Estanteria with lower doors has:
    // estructura 25mm (sides, shelves, dividers), estructura 18mm (doors), fondo 6mm (back panel)
    const groupKeys = plan.groups.map((g) => g.groupKey);
    expect(groupKeys).toContain('estructura::25');
    expect(groupKeys).toContain('estructura::18');
    expect(groupKeys).toContain('fondo::6');

    // Wood structure material defaults to grain-locked; white melamine back panel defaults to free rotation
    const estructuraGroup = plan.groups.find((g) => g.groupKey === 'estructura::25')!;
    const fondoGroup = plan.groups.find((g) => g.groupKey === 'fondo::6')!;
    expect(estructuraGroup.grainLocked).toBe(true);
    expect(fondoGroup.grainLocked).toBe(false);

    // Edge banding: both 0.45mm and 2mm > 0, gross = net * 1.10
    expect(plan.edgeBanding.thin045NetMeters).toBeGreaterThan(0);
    expect(plan.edgeBanding.thick20NetMeters).toBeGreaterThan(0);
    expect(plan.edgeBanding.thin045GrossMeters).toBeCloseTo(
      plan.edgeBanding.thin045NetMeters * 1.1,
      1
    );
    expect(plan.edgeBanding.thick20GrossMeters).toBeCloseTo(
      plan.edgeBanding.thick20NetMeters * 1.1,
      1
    );

    // Explicit edgeBanding override on a primitive
    const cloned: ModelIR = {
      ...model,
      primitives: model.primitives.map((p) =>
        p.id === 'panel_trasero'
          ? { ...p, edgeBanding: { length1: '2mm', length2: '2mm', width1: null, width2: null } }
          : p
      ),
    };
    const planWithOverride = computeNestingPlan(cloned, { edgeBandWastePct: 0 }, resolved);
    expect(planWithOverride.edgeBanding.thick20NetMeters).toBeGreaterThan(
      plan.edgeBanding.thick20NetMeters
    );
  });

  it('auto-counts pulls, hinges, drawer slides, hanging rods, and leveling feet accurately without double-counting open drawers', () => {
    // 1. Estantería without doors vs with doors
    const estNoDoors = buildDefaultModel(estanteriaTemplate, {
      Mostrar_Puertas_Inferiores: false,
    });
    const planNoDoors = computeNestingPlan(estNoDoors.model, undefined, estNoDoors.resolved);
    expect(planNoDoors.hardware.totals.pulls).toBe(0);
    expect(planNoDoors.hardware.totals.hinges).toBe(0);

    const estWithDoors = buildDefaultModel(estanteriaTemplate, {
      Mostrar_Puertas_Inferiores: true,
    });
    const planWithDoors = computeNestingPlan(
      estWithDoors.model,
      undefined,
      estWithDoors.resolved
    );
    expect(planWithDoors.hardware.doorCount).toBe(3);
    expect(planWithDoors.hardware.totals.pulls).toBe(3);
    expect(planWithDoors.hardware.totals.hinges).toBe(6); // 3 short doors x 2 hinges

    // 2. Closet Vestidor: closed drawers vs open drawers must yield the SAME drawer slide count!
    const closetClosed = buildDefaultModel(closetVestidorTemplate, {
      Abrir_Cajonera: false,
      Mostrar_Puertas: true,
    });
    const closetOpen = buildDefaultModel(closetVestidorTemplate, {
      Abrir_Cajonera: true,
      Mostrar_Puertas: true,
    });
    const planClosetClosed = computeNestingPlan(
      closetClosed.model,
      undefined,
      closetClosed.resolved
    );
    const planClosetOpen = computeNestingPlan(
      closetOpen.model,
      undefined,
      closetOpen.resolved
    );

    // 3 bays x 3 drawers = 9 drawer slide pairs regardless of open/closed toggle
    expect(planClosetClosed.hardware.drawerCount).toBe(9);
    expect(planClosetOpen.hardware.drawerCount).toBe(9);
    expect(planClosetClosed.hardware.totals.drawer_slides).toBe(9);
    expect(planClosetOpen.hardware.totals.drawer_slides).toBe(9);
    // Tall doors (> 1600 mm) get 4 hinges per door
    expect(planClosetClosed.hardware.doorCount).toBeGreaterThanOrEqual(3);
    expect(planClosetClosed.hardware.totals.hinges).toBe(planClosetClosed.hardware.doorCount * 4);
    // Hanging rods in even bays (bay 0 and bay 2 -> 2 rods)
    expect(planClosetClosed.hardware.totals.hanging_rods).toBe(2);

    // 3. Cocina Modular: detects leveling feet, doors, drawers, and pulls
    const cocina = buildDefaultModel(cocinaModularTemplate, { modo: 'straight' });
    const planCocina = computeNestingPlan(cocina.model, undefined, cocina.resolved);
    expect(planCocina.hardware.totals.leveling_feet).toBe(4);
    expect(planCocina.hardware.totals.pulls).toBeGreaterThan(0);
    expect(planCocina.hardware.totals.hinges).toBeGreaterThan(0);
    expect(planCocina.hardware.totals.drawer_slides).toBeGreaterThan(0);
  });

  it('calculates itemized costs accurately and exports valid CSV & SVG cutting plans', () => {
    const { model, resolved } = buildDefaultModel(estanteriaTemplate, {
      Mostrar_Puertas_Inferiores: true,
    });
    const plan = computeNestingPlan(model, undefined, resolved);
    const pricing = {
      ...createDefaultPricingConfig(),
      currency: 'MXN',
      defaultSheetPrice: 1000,
      edgeBand045PricePerM: 10,
      edgeBand20PricePerM: 25,
      laborAndOverheadPct: 20,
    };

    const estimate = estimateNestingCost(plan, pricing, 'es');
    expect(estimate.currency).toBe('MXN');
    expect(estimate.boardsSubtotal).toBe(plan.totalSheets * 1000);
    expect(estimate.directMaterialsTotal).toBeCloseTo(
      estimate.boardsSubtotal + estimate.edgeBandingSubtotal + estimate.hardwareSubtotal,
      2
    );
    expect(estimate.laborAndOverheadAmount).toBeCloseTo(estimate.directMaterialsTotal * 0.2, 2);
    expect(estimate.grandTotal).toBeCloseTo(
      estimate.directMaterialsTotal + estimate.laborAndOverheadAmount,
      2
    );

    const csv = exportNestingCsv(plan, estimate, 'es');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain(
      'section,material,thickness_mm,grain_locked,sheet_index,sheet_size_mm,piece_id'
    );
    expect(csv).toContain('CUT_PIECE');
    expect(csv).toContain('SHEET_GROUP');
    expect(csv).toContain('GRAND_TOTAL');
    expect(csv).toContain('MXN');

    const svgEs = exportNestingSvg(plan, { language: 'es' });
    expect(svgEs).toContain('<svg ');
    expect(svgEs).toContain('PLANO DE CORTE 2D');
    expect(svgEs).toContain('data-piece-id="costado_izq"');
    expect(svgEs).toContain('</svg>');

    const svgEnSingle = exportNestingSvg(plan, {
      language: 'en',
      groupKey: plan.groups[0].groupKey,
      sheetIndex: 0,
    });
    expect(svgEnSingle).toContain('2D CUTTING PLAN');
    expect(svgEnSingle).toContain('data-sheets="1"');
  });
});
