import { describe, expect, it } from 'vitest';
import {
  buildRoomExportPlan,
  buildRoomManifestData,
  compileCustomTemplate,
  compileRoomRevitMasterScript,
  computeBomSummary,
  computeNestingPlan,
  computeRoomBomSummary,
  computeRoomCuttingPlan,
  createDefaultRoomScene,
  customCredenzaAlistonadaSpec,
  evaluateRoomScene,
  exportRoomBomCsv,
  exportRoomDxf,
  exportRoomManifestJson,
  exportRoomPlanSvg,
  exportRoomReadmeMd,
  getTemplateById,
  hasForbiddenRevitChars,
  RoomSceneSpecV1,
  sanitizeRevitSafeName,
  sanitizeRoomSlug,
  transformInstancePoint3D,
} from '..';

function decodeBase64Payload(pyScript: string, constName: string): Record<string, unknown> {
  const re = new RegExp(`${constName}\\s*=\\s*\\(([\\s\\S]*?)\\)`);
  const match = pyScript.match(re);
  expect(match, `Expected ${constName} block in Python script`).not.toBeNull();
  const b64 = match![1].replace(/["\s]/g, '');
  const jsonText = Buffer.from(b64, 'base64').toString('utf-8');
  return JSON.parse(jsonText) as Record<string, unknown>;
}

describe('Part 10B — Pure Room Export, Naming, Revit Master, Floorplan & Consolidation', () => {
  it('generates deterministic, collision-free slugs, Revit names, and ZIP paths for duplicate names, accents, forbidden chars, and custom templates', () => {
    const customTemplate = compileCustomTemplate(customCredenzaAlistonadaSpec);
    const resolver = (id: string) =>
      id === customTemplate.id ? customTemplate : getTemplateById(id);

    const base = createDefaultRoomScene('office');
    const scene: RoomSceneSpecV1 = {
      ...base,
      name: 'Estación Diseño: "Norte" [2026]',
      instances: [
        {
          id: 'inst_a',
          templateId: 'estanteria',
          name: 'Librero: Principal [A]',
          position: [1.2, 3.6, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 1.8 },
        },
        {
          id: 'inst_b',
          templateId: 'estanteria',
          name: 'Librero: Principal [A]',
          position: [2.8, 3.6, 0],
          rotationDeg: 90,
          originMode: 'center',
          params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 1.8 },
        },
        {
          id: 'inst_c',
          templateId: customTemplate.id,
          name: 'Librero: Principal [A]',
          position: [2.0, 1.5, 0],
          rotationDeg: 180,
          originMode: 'center',
          params: {},
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene, resolver);
    const planA = buildRoomExportPlan(scene, evaluation);
    const planB = buildRoomExportPlan(scene, evaluation);

    // Fully deterministic
    expect(planA.roomSlug).toBe(planB.roomSlug);
    expect(planA.roomSlug).toBe('estacion_diseno_norte_2026');
    expect(planA.items.map((i) => i.scriptPath)).toEqual(planB.items.map((i) => i.scriptPath));
    expect(planA.items).toHaveLength(3);

    // Zero collisions across slugs, familyNames, typeNames, scriptPaths
    expect(new Set(planA.items.map((i) => i.slug)).size).toBe(3);
    expect(new Set(planA.items.map((i) => i.familyName)).size).toBe(3);
    expect(new Set(planA.items.map((i) => i.typeName)).size).toBe(3);
    expect(new Set(planA.items.map((i) => i.scriptPath)).size).toBe(3);
    expect(planA.items.map((i) => i.code)).toEqual(['M01', 'M02', 'M03']);

    // Zero Revit forbidden characters in familyName, typeName, or materials
    for (const item of planA.items) {
      expect(hasForbiddenRevitChars(item.familyName)).toBe(false);
      expect(hasForbiddenRevitChars(item.typeName)).toBe(false);
      for (const mat of item.model.materials) {
        expect(hasForbiddenRevitChars(mat.revitName)).toBe(false);
      }
    }

    expect(sanitizeRoomSlug('   ***   ', 'fallback')).toBe('fallback');
    expect(sanitizeRevitSafeName('::??<>||', 'FallbackName')).toBe('FallbackName');
  });

  it('compiles Revit 2024-2027 master assembly script, manifest, and README with exact (x, y, z, rotationDeg) parity', () => {
    const base = createDefaultRoomScene('kitchen');
    const scene: RoomSceneSpecV1 = {
      ...base,
      instances: [
        base.instances[0],
        {
          ...base.instances[1],
          position: [2.75, 1.95, 0.05],
          rotationDeg: 90,
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene);
    const plan = buildRoomExportPlan(scene, evaluation);
    const bom = computeRoomBomSummary(plan);
    const cutting = computeRoomCuttingPlan(plan, undefined, undefined, 'es');

    const masterPy = compileRoomRevitMasterScript(scene, evaluation, plan);
    expect(masterPy).not.toContain('\r\n');
    expect(masterPy).toContain('#! python2');
    expect(masterPy).toContain('M_TO_FT = 1.0 / 0.3048');
    expect(masterPy).toContain('NewFamilyInstance');
    expect(masterPy).toContain('ElementTransformUtils.RotateElement');
    expect(masterPy).toContain('Wall.Create');

    const decoded = decodeBase64Payload(masterPy, 'ROOM_PAYLOAD_B64') as {
      roomId: string;
      roomName: string;
      instances: Array<{
        code: string;
        position: [number, number, number];
        rotationDeg: number;
        familyName: string;
        scriptPath: string;
      }>;
    };

    expect(decoded.roomId).toBe(scene.id);
    expect(decoded.instances).toHaveLength(2);
    expect(decoded.instances[0].position).toEqual(plan.items[0].position);
    expect(decoded.instances[0].rotationDeg).toBe(0);
    expect(decoded.instances[1].position).toEqual([2.75, 1.95, 0.05]);
    expect(decoded.instances[1].rotationDeg).toBe(90);

    const manifest = buildRoomManifestData(scene, evaluation, plan, bom, cutting);
    const manifestJson = exportRoomManifestJson(manifest);
    const parsedManifest = JSON.parse(manifestJson);
    expect(parsedManifest.schemaVersion).toBe(1);
    expect(parsedManifest.instances[1].position).toEqual({ x: 2.75, y: 1.95, z: 0.05 });
    expect(parsedManifest.instances[1].rotationDeg).toBe(90);
    expect(parsedManifest.files.familyScripts).toEqual(plan.items.map((i) => i.scriptPath));

    const readmeEs = exportRoomReadmeMd(scene, evaluation, plan, bom, cutting, 'es');
    const readmeEn = exportRoomReadmeMd(scene, evaluation, plan, bom, cutting, 'en');
    expect(readmeEs).toContain('Flujo de Ensamblaje en Revit 2024–2027');
    expect(readmeEs).toContain('2.750');
    expect(readmeEn).toContain('Revit 2024–2027 Assembly Workflow');
  });

  it('exports unified architectural floorplan SVG and R12 CAD DXF with pierced walls, door swings, glazing, dimensions, and exact rotated coordinates', () => {
    const base = createDefaultRoomScene('office');
    const scene: RoomSceneSpecV1 = {
      ...base,
      instances: [
        base.instances[0],
        {
          ...base.instances[1],
          position: [3.1, 1.75, 0],
          rotationDeg: 45,
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene);
    const plan = buildRoomExportPlan(scene, evaluation);

    const svg = exportRoomPlanSvg(scene, evaluation, plan, {
      language: 'es',
      unitMode: 'm',
      showDimensions: true,
      showLabels: true,
    });
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('data-width-m="5.0000"');
    expect(svg).toContain('data-depth-m="4.0000"');
    expect(svg).toContain('<g id="room-walls">');
    expect(svg).toContain('data-opening-kind="door"');
    expect(svg).toContain('data-opening-kind="glazing"');
    expect(svg).toContain('<g id="room-dimensions">');
    expect(svg).toContain('5.00 m');
    expect(svg).toContain('4.00 m');
    expect(svg).toContain('data-x="3.1000" data-y="1.7500" data-rotation-deg="45.00"');

    const dxf = exportRoomDxf(scene, evaluation, plan);
    expect(dxf).toContain('AC1009');
    expect(dxf).toContain('$INSUNITS\n70\n6');
    expect(dxf).toContain('KB_WALLS');
    expect(dxf).toContain('KB_DOORS');
    expect(dxf).toContain('KB_OPENINGS');
    expect(dxf).toContain('KB_DIMS');
    expect(dxf).toContain('KB_FURN_OBB');
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);

    // Verify exact rotated corner coordinate of the 45-deg rotated furniture appears in DXF OBB
    const rotatedItem = plan.items[1];
    const [cx, cy] = rotatedItem.footprint.obb2d.corners[0];
    expect(dxf).toContain(cx.toFixed(4));
    expect(dxf).toContain(cy.toFixed(4));

    // Verify 3D point transform matches 90-degree exact rotation
    const p90 = transformInstancePoint3D([1, 0, 0.5], [2, 3, 0.1], 90);
    expect(p90[0]).toBeCloseTo(2, 6);
    expect(p90[1]).toBeCloseTo(4, 6);
    expect(p90[2]).toBeCloseTo(0.6, 6);
  });

  it('consolidates multi-furniture BOM accurately and escapes CSV formula injection', () => {
    const base = createDefaultRoomScene('office');
    const scene: RoomSceneSpecV1 = {
      ...base,
      instances: [
        {
          id: 'inst_s1',
          templateId: 'estanteria',
          name: '=HYPERLINK("bad")',
          position: [1.5, 3.6, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 1.8 },
        },
        {
          id: 'inst_s2',
          templateId: 'estanteria',
          name: 'Librero Gemelo',
          position: [3.2, 3.6, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 1.8 },
        },
      ],
    };

    const evaluation = evaluateRoomScene(scene);
    const plan = buildRoomExportPlan(scene, evaluation);
    const singleBom = computeBomSummary(plan.items[0].model);
    const roomBom = computeRoomBomSummary(plan);

    // Two identical shelves must double total pieces, area, and volume, while merging rows
    expect(roomBom.totalPieces).toBe(singleBom.totalPieces * 2);
    expect(roomBom.totalAreaM2).toBeCloseTo(singleBom.totalAreaM2 * 2, 4);
    expect(roomBom.totalVolumeM3).toBeCloseTo(singleBom.totalVolumeM3 * 2, 5);
    expect(roomBom.rows.length).toBe(singleBom.rows.length);
    expect(roomBom.rows[0].sources).toHaveLength(2);

    const csv = exportRoomBomCsv(roomBom, 'es');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('furniture_sources');
    expect(csv).toContain('ROOM_TOTAL');
    // Formula-injection neutralization on instance name starting with '='
    expect(csv).toContain("'=HYPERLINK");
  });

  it('consolidates multi-furniture 2D Nesting across shared materials without overlaps, sums hardware & edge banding, and separates different finishes', () => {
    const base = createDefaultRoomScene('kitchen');
    const evaluation = evaluateRoomScene(base);
    const plan = buildRoomExportPlan(base, evaluation);
    const consolidated = computeRoomCuttingPlan(plan, undefined, undefined, 'es');

    expect(consolidated.plan.totalPanelPieces).toBeGreaterThan(10);
    expect(consolidated.plan.totalPlacedPieces).toBe(consolidated.plan.totalPanelPieces);
    expect(consolidated.plan.totalUnplacedPieces).toBe(0);
    expect(consolidated.plan.totalSheets).toBeGreaterThan(0);
    expect(consolidated.plan.edgeBanding.totalGrossMeters).toBeGreaterThan(0);
    expect(consolidated.plan.hardware.totals.pulls).toBeGreaterThan(0);
    expect(consolidated.estimate.grandTotal).toBeGreaterThan(0);

    // Verify strict non-overlap & usable sheet bounds on every placed piece across all sheets
    for (const group of consolidated.plan.groups) {
      for (const sheet of group.sheets) {
        const placements = sheet.placements;
        for (const p of placements) {
          expect(p.xMm).toBeGreaterThanOrEqual(sheet.usableXMinMm);
          expect(p.yMm).toBeGreaterThanOrEqual(sheet.usableYMinMm);
          expect(p.xMm + p.placedLengthMm).toBeLessThanOrEqual(
            sheet.usableXMinMm + sheet.usableLengthMm + 0.01
          );
          expect(p.yMm + p.placedWidthMm).toBeLessThanOrEqual(
            sheet.usableYMinMm + sheet.usableWidthMm + 0.01
          );
        }
        for (let i = 0; i < placements.length; i++) {
          for (let j = i + 1; j < placements.length; j++) {
            const a = placements[i];
            const b = placements[j];
            const overlapsX = a.xMm < b.xMm + b.placedLengthMm && b.xMm < a.xMm + a.placedLengthMm;
            const overlapsY = a.yMm < b.yMm + b.placedWidthMm && b.yMm < a.yMm + a.placedWidthMm;
            expect(overlapsX && overlapsY).toBe(false);
          }
        }
      }
    }

    // Cross-furniture board optimization: 2 small identical shelves share boards -> <= sum of individual sheets
    const twoSmallScene: RoomSceneSpecV1 = {
      ...createDefaultRoomScene('empty'),
      instances: [
        {
          id: 'small_1',
          templateId: 'estanteria',
          name: 'Estante 1',
          position: [1.0, 3.5, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: { ancho_total: 0.7, profundidad: 0.3, alto_total: 0.9, num_niveles: 3 },
        },
        {
          id: 'small_2',
          templateId: 'estanteria',
          name: 'Estante 2',
          position: [2.5, 3.5, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: { ancho_total: 0.7, profundidad: 0.3, alto_total: 0.9, num_niveles: 3 },
        },
      ],
    };
    const twoEval = evaluateRoomScene(twoSmallScene);
    const twoPlan = buildRoomExportPlan(twoSmallScene, twoEval);
    const singlePlan = computeNestingPlan(twoPlan.items[0].model, undefined, twoPlan.items[0].resolvedParams);
    const sharedRoomCutting = computeRoomCuttingPlan(twoPlan);

    expect(sharedRoomCutting.plan.totalPanelPieces).toBe(singlePlan.totalPanelPieces * 2);
    expect(sharedRoomCutting.plan.totalSheets).toBeLessThanOrEqual(singlePlan.totalSheets * 2);

    // Changing one shelf's material RGB must separate them into distinct board groups
    const diffColorScene: RoomSceneSpecV1 = {
      ...twoSmallScene,
      instances: [
        twoSmallScene.instances[0],
        {
          ...twoSmallScene.instances[1],
          materials: { estructura: [40, 40, 45] },
        },
      ],
    };
    const diffEval = evaluateRoomScene(diffColorScene);
    const diffPlan = buildRoomExportPlan(diffColorScene, diffEval);
    const diffCutting = computeRoomCuttingPlan(diffPlan);
    expect(diffCutting.plan.groups.length).toBeGreaterThan(sharedRoomCutting.plan.groups.length);
  });
});
