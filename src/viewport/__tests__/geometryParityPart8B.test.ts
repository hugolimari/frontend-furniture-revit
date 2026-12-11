import * as THREE from 'three';
import { unzipSync, strFromU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  applyOriginMode,
  boothRestauranteTemplate,
  buildModelThumbnailData,
  cocinaModularTemplate,
  compileRevit2027,
  computeBomSummary,
  computePrimitiveBounds,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  exportSingleViewSvg,
  extractPanelPieces,
  lavamanosTemplate,
  LodVisibility,
  MaterialSpec,
  mesaReunionesTemplate,
  ModelIR,
  SolidPrimitive,
  TemplateDefinition,
  validateModelIR,
} from '../../core';
import { exportModelIfc } from '../../services/ifcExporter';
import { exportModelObj, exportModelStl } from '../../services/meshExporters';
import { exportModelUsdz } from '../../services/usdzExporter';
import { buildPrimitiveGeometry } from '../primitiveGeometry';

const LOD_ALL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };

const MATS: MaterialSpec[] = [
  {
    id: 'wood',
    revitName: 'Madera Roble',
    label: { es: 'Madera', en: 'Wood' },
    rgb: [175, 130, 88],
    shininess: 48,
    smoothness: 60,
  },
  {
    id: 'chrome',
    revitName: 'Acero Cromado',
    label: { es: 'Cromo', en: 'Chrome' },
    rgb: [205, 212, 220],
    shininess: 110,
    smoothness: 92,
  },
];

function makeModel(primitives: SolidPrimitive[], overrides: Partial<ModelIR> = {}): ModelIR {
  return validateModelIR({
    templateId: 'part8b_parity',
    typeName: 'Part8B_Parity_Test',
    category: 'OST_Furniture',
    frontSideLabel: '-Y',
    primitives,
    materials: MATS,
    infoParams: [{ revitName: 'Info_TestWidth', meters: 1.0 }],
    visibilityParams: [],
    derivedParams: [],
    identity: { description: 'Part 8B Parity Suite', typeComments: 'Three.js + Exporters' },
    fullBounds: [0, 0, 0, 0, 0, 0],
    activeBounds: [0, 0, 0, 0, 0, 0],
    ...overrides,
  });
}

function assertBoundsParity(prim: SolidPrimitive, tolerance = 0.003): void {
  const built = buildPrimitiveGeometry(prim);
  const pos = built.geometry.getAttribute('position');
  const norm = built.geometry.getAttribute('normal');
  const uv = built.geometry.getAttribute('uv');
  expect(pos).toBeDefined();
  expect(pos.count).toBeGreaterThanOrEqual(8);
  expect(norm).toBeDefined();
  expect(uv).toBeDefined();

  let allFinite = true;
  for (let i = 0; i < pos.count; i++) {
    if (
      !Number.isFinite(pos.getX(i)) ||
      !Number.isFinite(pos.getY(i)) ||
      !Number.isFinite(pos.getZ(i)) ||
      !Number.isFinite(norm.getX(i)) ||
      !Number.isFinite(norm.getY(i)) ||
      !Number.isFinite(norm.getZ(i))
    ) {
      allFinite = false;
      break;
    }
  }
  expect(allFinite).toBe(true);

  const mesh = new THREE.Mesh(built.geometry);
  mesh.position.set(built.position[0], built.position[1], built.position[2]);
  mesh.rotation.set(built.rotation[0], built.rotation[1], built.rotation[2]);
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  built.geometry.dispose();

  const [minX, maxX, minY, maxY, minZ, maxZ] = computePrimitiveBounds(prim);
  expect(Math.abs(box.min.x - minX)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(box.max.x - maxX)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(box.min.y - minY)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(box.max.y - maxY)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(box.min.z - minZ)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(box.max.z - maxZ)).toBeLessThanOrEqual(tolerance);
}

function buildShowcaseModel(includeVoid = true): ModelIR {
  const prims: SolidPrimitive[] = [
    {
      kind: 'box',
      id: 'cabinet_body',
      x1: 0.2,
      y1: 0.1,
      x2: 1.2,
      y2: 0.6,
      zIni: 0.2,
      zFin: 0.85,
      materialId: 'wood',
      lod: LOD_ALL,
      partRole: 'panel',
    },
    {
      kind: 'box',
      id: 'tilted_backrest',
      x1: 0.2,
      y1: 0.54,
      x2: 1.2,
      y2: 0.58,
      zIni: 0.85,
      zFin: 1.25,
      rotation: [0.22, 0.05, -0.08],
      pivot: [0.7, 0.56, 0.85],
      materialId: 'wood',
      lod: LOD_ALL,
      partRole: 'panel',
    },
    {
      kind: 'revolve',
      id: 'turned_pedestal',
      profile: [
        [0, 0],
        [0.14, 0],
        [0.06, 0.1],
        [0.09, 0.2],
        [0, 0.2],
      ],
      axisOrigin: [0.7, 0.35, 0],
      angle: 2 * Math.PI,
      materialId: 'wood',
      lod: LOD_ALL,
      partRole: 'trim',
    },
    {
      kind: 'revolve',
      id: 'quarter_collar',
      profile: [
        [0.08, 0],
        [0.14, 0],
        [0.14, 0.08],
        [0.08, 0.08],
      ],
      axisOrigin: [0.3, 0.35, 0.85],
      axisDirection: [1, 0, 0],
      startAngle: 0,
      angle: Math.PI / 2,
      materialId: 'chrome',
      lod: LOD_ALL,
      partRole: 'fixture',
    },
    {
      kind: 'blend',
      id: 'tapered_leg_fl',
      bottomProfile: {
        type: 'points',
        points: [
          [0.24, 0.14],
          [0.28, 0.14],
          [0.28, 0.18],
          [0.24, 0.18],
        ],
      },
      topProfile: {
        type: 'points',
        points: [
          [0.23, 0.13],
          [0.29, 0.13],
          [0.29, 0.19],
          [0.23, 0.19],
        ],
      },
      topOffset: [0.03, 0.02],
      zIni: 0,
      zFin: 0.2,
      materialId: 'wood',
      lod: LOD_ALL,
      partRole: 'trim',
    },
    {
      kind: 'blend',
      id: 'conical_foot',
      bottomProfile: { type: 'circle', cx: 1.1, cy: 0.5, radius: 0.035 },
      topProfile: { type: 'circle', cx: 1.1, cy: 0.5, radius: 0.02 },
      zIni: 0,
      zFin: 0.2,
      materialId: 'chrome',
      lod: LOD_ALL,
      partRole: 'hardware',
    },
    {
      kind: 'sweep',
      id: 'curved_faucet',
      profile: { type: 'circle', cx: 0, cy: 0, radius: 0.012 },
      path: [
        { kind: 'line', start: [0.7, 0.5, 0.85], end: [0.7, 0.5, 1.02] },
        { kind: 'arc', start: [0.7, 0.5, 1.02], mid: [0.7, 0.43, 1.09], end: [0.7, 0.36, 1.02] },
        { kind: 'line', start: [0.7, 0.36, 1.02], end: [0.7, 0.36, 0.98] },
      ],
      materialId: 'chrome',
      lod: LOD_ALL,
      partRole: 'fixture',
    },
    {
      kind: 'sweep',
      id: 'rail_3d',
      profile: { type: 'circle', cx: 0, cy: 0, radius: 0.008 },
      path: [
        { kind: 'line', start: [0.25, 0.12, 0.5], end: [0.45, 0.12, 0.5] },
        { kind: 'line', start: [0.45, 0.12, 0.5], end: [0.45, 0.25, 0.5] },
        { kind: 'line', start: [0.45, 0.25, 0.5], end: [0.45, 0.25, 0.7] },
      ],
      materialId: 'chrome',
      lod: LOD_ALL,
      partRole: 'trim',
    },
  ];

  if (includeVoid) {
    prims.push({
      kind: 'box',
      id: 'front_recess_void',
      x1: 0.45,
      y1: 0.02,
      x2: 0.95,
      y2: 0.2,
      zIni: 0.65,
      zFin: 0.75,
      isVoid: true,
      cutTargetIds: ['cabinet_body'],
      materialId: 'wood',
      lod: LOD_ALL,
    });
  }

  return makeModel(prims);
}

describe('Part 8B — Three.js Geometry Parity (ModelIR vs Three.js vs Revit Payload)', () => {
  it('matches Three.js bounding boxes exactly with ModelIR ZYX rotations, pivots, revolve, sweep, and blend', () => {
    const model = buildShowcaseModel(true);
    for (const prim of model.primitives) {
      assertBoundsParity(prim, 0.003);
    }

    // Composed non-commutative ZYX rotation on cylinder with explicit off-center pivot
    const rotCylModel = makeModel([
      {
        kind: 'cylinder',
        id: 'rot_cyl',
        cx: 0.1,
        cy: 0.2,
        radius: 0.04,
        zIni: 0,
        zFin: 0.6,
        rotation: [0.45, -0.65, 0.85],
        pivot: [0, 0, 0],
        materialId: 'chrome',
        lod: LOD_ALL,
      },
      {
        kind: 'polygon',
        id: 'rot_poly',
        outer: [
          [0, 0],
          [0.5, 0],
          [0.5, 0.2],
          [0.2, 0.2],
          [0.2, 0.4],
          [0, 0.4],
        ],
        zIni: 0,
        zFin: 0.05,
        rotation: [0.3, 0.2, -0.4],
        materialId: 'wood',
        lod: LOD_ALL,
      },
    ]);

    for (const prim of rotCylModel.primitives) {
      assertBoundsParity(prim, 0.003);
    }

    // Verify Revit PAYLOAD_B64 parity after originMode shift
    const shifted = applyOriginMode(model, 'center', '-Y');
    const py = compileRevit2027(shifted);
    const match = py.match(/PAYLOAD_B64 = \(([\s\S]*?)\)/);
    expect(match).not.toBeNull();
    const payload = JSON.parse(
      Buffer.from(match![1].replace(/[^A-Za-z0-9+/=]/g, ''), 'base64').toString('utf-8')
    ) as ModelIR;

    for (let i = 0; i < shifted.primitives.length; i++) {
      const pShifted = shifted.primitives[i];
      const pPayload = payload.primitives[i];
      const b1 = computePrimitiveBounds(pShifted);
      const b2 = computePrimitiveBounds(pPayload);
      for (let k = 0; k < 6; k++) {
        expect(b1[k]).toBeCloseTo(b2[k], 4);
      }
      assertBoundsParity(pPayload, 0.003);
    }
  });
});

describe('Part 8B — Pure, IFC4, USDZ & 3D Mesh Exporters with 3D Primitives & Voids', () => {
  it('excludes voids and computes accurate BOM, Nesting, DXF, SVG, and Thumbnails for 3D primitives', () => {
    const withVoid = buildShowcaseModel(true);
    const withoutVoid = buildShowcaseModel(false);

    // 1. BOM CSV & Nesting exclude voids and keep unrotated dimensions for tilted panels
    const bom = computeBomSummary(withVoid);
    expect(bom.totalPieces).toBe(withoutVoid.primitives.length);
    const csv = exportBomCsv(withVoid);
    expect(csv).not.toContain('front_recess_void');

    const backrestRow = bom.rows.find((r) => r.partName === 'tilted_backrest');
    expect(backrestRow).toBeDefined();
    // Unrotated dimensions: 1000 x 400 x 40 mm (NOT inflated by ZYX rotation)
    expect(backrestRow!.lengthMm).toBe(1000);
    expect(backrestRow!.widthMm).toBe(400);
    expect(backrestRow!.thicknessMm).toBe(40);

    // Curved gooseneck sweep volume uses exact arc length: 0.17 + pi*0.07 + 0.04 = 0.4299m
    const faucetRow = bom.rows.find((r) => r.partName === 'curved_faucet');
    expect(faucetRow).toBeDefined();
    const expectedFaucetVol = Math.PI * 0.012 * 0.012 * (0.17 + Math.PI * 0.07 + 0.04);
    expect(faucetRow!.volumeM3).toBeCloseTo(expectedFaucetVol, 6);

    // Quarter collar revolve volume uses exact Pappus centroid theorem:
    // r in [0.08, 0.14], h in [0, 0.08], angle = PI/2 -> V = (PI/2) * 0.11 * (0.06 * 0.08)
    const collarRow = bom.rows.find((r) => r.partName === 'quarter_collar');
    expect(collarRow).toBeDefined();
    expect(collarRow!.volumeM3).toBeCloseTo((Math.PI / 2) * 0.11 * 0.06 * 0.08, 6);

    // Nesting pieces keep tilted backrest real thickness (40mm) and exclude void
    const pieces = extractPanelPieces(withVoid);
    const nestBack = pieces.find((p) => p.id === 'tilted_backrest');
    expect(nestBack).toBeDefined();
    expect(nestBack!.thicknessMm).toBe(40);
    expect(nestBack!.lengthMm).toBe(1000);
    expect(nestBack!.widthMm).toBe(400);
    expect(pieces.some((p) => p.id === 'front_recess_void')).toBe(false);

    // 2. DXF emits full 3DFACE meshes for revolve/sweep/blend and excludes voids
    const dxfWithVoid = exportCadDxf(withVoid);
    const dxfWithoutVoid = exportCadDxf(withoutVoid);
    expect(dxfWithVoid).toBe(dxfWithoutVoid);
    expect(dxfWithVoid).toContain('3DFACE');
    expect(dxfWithVoid).not.toContain('NaN');

    // 3. SVG drawings render curved sweep <path>, rotated silhouettes, and exclude voids
    const svg = exportDrawingSvg(withVoid);
    const svgNoVoid = exportDrawingSvg(withoutVoid);
    expect(svg).toBe(svgNoVoid);
    expect(svg).toContain('<path ');
    expect(svg).not.toContain('NaN');
    for (const view of ['plan', 'front', 'side'] as const) {
      const single = exportSingleViewSvg(withVoid, view);
      expect(single).toBe(exportSingleViewSvg(withoutVoid, view));
      expect(single).not.toContain('NaN');
    }

    // 4. Vector thumbnails exclude voids and render real polygons without NaN
    const thumbWithVoid = buildModelThumbnailData(withVoid);
    const thumbNoVoid = buildModelThumbnailData(withoutVoid);
    expect(thumbWithVoid.primitiveCount).toBe(withoutVoid.primitives.length);
    expect(thumbWithVoid.polygons.length).toBe(thumbNoVoid.polygons.length);
    for (const poly of thumbWithVoid.polygons) {
      expect(poly.points).not.toContain('NaN');
    }
  });

  it('exports IFC4 with IFCREVOLVEDAREASOLID, IFCTRIANGULATEDFACESET, rotated placements, and IFCOPENINGELEMENT voids', () => {
    const model = buildShowcaseModel(true);
    const ifc = exportModelIfc(model, { timestampIso: '2026-12-10T12:00:00Z' });

    expect(ifc.startsWith('ISO-10303-21;\nHEADER;\n')).toBe(true);
    expect(ifc).toContain("FILE_SCHEMA(('IFC4'));");
    expect(ifc).toContain('IFCREVOLVEDAREASOLID(');
    expect(ifc).toContain('IFCCARTESIANPOINTLIST3D(');
    expect(ifc).toContain('IFCTRIANGULATEDFACESET(');
    expect(ifc).toContain("'SweptSolid'");
    expect(ifc).toContain("'Tessellation'");
    expect(ifc).toContain('IFCOPENINGELEMENT(');
    expect(ifc).toContain('IFCRELVOIDSELEMENT(');
    expect(ifc).toContain(`'PrimitiveCount',$,IFCINTEGER(${model.primitives.length - 1})`);
    expect(ifc).not.toContain('NaN');
  });

  it('exports STL, OBJ, and USDZ cleanly with 3D primitives and excludes voids', async () => {
    const withVoid = buildShowcaseModel(true);
    const withoutVoid = buildShowcaseModel(false);

    const stlWith = exportModelStl(withVoid);
    const stlWithout = exportModelStl(withoutVoid);
    const trisWith = new DataView(stlWith.buffer, stlWith.byteOffset, stlWith.byteLength).getUint32(80, true);
    const trisWithout = new DataView(stlWithout.buffer, stlWithout.byteOffset, stlWithout.byteLength).getUint32(80, true);
    expect(trisWith).toBe(trisWithout);
    expect(trisWith).toBeGreaterThan(200);

    const objWith = exportModelObj(withVoid);
    expect(objWith).not.toContain('front_recess_void');
    expect(objWith).toContain('o curved_faucet');
    expect(objWith).toContain('o turned_pedestal');
    expect(objWith).toContain('o tapered_leg_fl');

    const usdz = await exportModelUsdz(withVoid);
    const entries = unzipSync(usdz);
    const usda = strFromU8(entries['model.usda']);
    expect(usda).toContain('#usda 1.0');
    expect(usda).not.toContain('front_recess_void');
  });
});

describe('Part 8B — Upgraded Real Templates Across Parametric Extremes', () => {
  function runTemplateExtremeMatrix(
    tpl: TemplateDefinition,
    cases: Array<Record<string, number | boolean | string>>,
    expectedKinds: string[]
  ) {
    for (const rawCase of cases) {
      const defaults = Object.fromEntries(tpl.params.map((p) => [p.id, p.defaultValue]));
      const { resolved } = tpl.resolveParams({ ...defaults, ...rawCase });
      const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
      const model = validateModelIR(tpl.buildModel(resolved, mats, tpl.defaultCategory));

      for (const kind of expectedKinds) {
        expect(model.primitives.some((p) => p.kind === kind)).toBe(true);
      }

      for (const prim of model.primitives) {
        assertBoundsParity(prim, 0.003);
      }

      const py = compileRevit2027(model);
      expect(py).toContain('# -*- coding: utf-8 -*-');
    }
  }

  it('validates lavamanos curved gooseneck sweep & revolve escutcheon across extremes', () => {
    runTemplateExtremeMatrix(
      lavamanosTemplate,
      [
        { modo: 'L', ancho_total_x: 1.4, largo_total_y: 1.58, profundidad_meson: 0.6, altura_total: 0.9, cantidad_bachas: 3 },
        { modo: 'L', ancho_total_x: 1.15, largo_total_y: 1.15, profundidad_meson: 0.5, altura_total: 0.75, cantidad_bachas: 1 },
        { modo: 'L', ancho_total_x: 3.0, largo_total_y: 3.0, profundidad_meson: 0.8, altura_total: 1.0, cantidad_bachas: 6 },
        { modo: 'straight', ancho_total_x: 0.65, profundidad_meson: 0.5, altura_total: 0.75, cantidad_bachas: 1 },
        { modo: 'straight', ancho_total_x: 3.0, profundidad_meson: 0.8, altura_total: 1.0, cantidad_bachas: 6 },
      ],
      ['sweep', 'revolve']
    );
  });

  it('validates cocina_modular curved gooseneck sweep & revolve escutcheon across extremes', () => {
    runTemplateExtremeMatrix(
      cocinaModularTemplate,
      [
        { modo: 'straight', tipo_tarja: 'simple', ancho_total_x: 1.4, profundidad_bajo: 0.55, altura_cubierta: 0.85 },
        { modo: 'L', tipo_tarja: 'doble', ancho_total_x: 3.2, largo_total_y: 2.6, profundidad_bajo: 0.75, altura_cubierta: 0.95 },
      ],
      ['sweep', 'revolve']
    );
  });

  it('validates mesa_reuniones tapered A-frame blend pedestals across extremes', () => {
    runTemplateExtremeMatrix(
      mesaReunionesTemplate,
      [
        { forma_cubierta: 'rectangular', largo_total: 1.6, ancho_total: 0.9, altura_total: 0.7, espesor_cubierta: 0.02, num_pedestales: 2 },
        { forma_cubierta: 'capsula', largo_total: 6.0, ancho_total: 1.8, altura_total: 0.85, espesor_cubierta: 0.06, num_pedestales: 5 },
      ],
      ['blend']
    );
  });

  it('validates booth_restaurante tilted ergonomic backrests and turned table base across extremes', () => {
    runTemplateExtremeMatrix(
      boothRestauranteTemplate,
      [
        { configuracion: 'cara_simple', ancho_booth: 0.9, alto_respaldo: 0.85, altura_asiento: 0.42 },
      ],
      ['box']
    );
    runTemplateExtremeMatrix(
      boothRestauranteTemplate,
      [
        { configuracion: 'doble_cara', ancho_booth: 2.2, profundidad_total: 2.1, alto_respaldo: 1.8, altura_asiento: 0.48, Mostrar_Mesa: true },
      ],
      ['revolve']
    );
  });
});
