import { describe, expect, it } from 'vitest';
import {
  applyOriginMode,
  buildBridgeSendRequest,
  buildModelThumbnailData,
  buildRotationMatrixZYX,
  compileRevit2027,
  computeArc3D,
  computeBounds,
  computeOrthonormalBasis,
  computePrimitiveBounds,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  GeometryValidationError,
  hasPolygonSelfIntersection,
  LodVisibility,
  MaterialSpec,
  ModelIR,
  OriginMode,
  resolvePrimitivePivot,
  rotatePoint3D,
  signedArea2D,
  SolidPrimitive,
  validateModelIR,
} from '../index';

const LOD_ALL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };

const BASE_MATS: MaterialSpec[] = [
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
  return {
    templateId: 'part8a_test',
    typeName: 'Part8A_Geometry_Test',
    category: 'OST_Furniture',
    frontSideLabel: '-Y',
    primitives,
    materials: BASE_MATS,
    infoParams: [{ revitName: 'Info_TestWidth', meters: 1.0 }],
    visibilityParams: [],
    derivedParams: [],
    identity: { description: 'Part 8A Geometry Engine Test', typeComments: 'B-Rep 3D' },
    fullBounds: [0, 0, 0, 0, 0, 0],
    activeBounds: [0, 0, 0, 0, 0, 0],
    ...overrides,
  };
}

function expectValidationCode(fn: () => unknown, expectedCode: string): void {
  try {
    fn();
    expect.unreachable(`Expected GeometryValidationError with code "${expectedCode}"`);
  } catch (err) {
    expect(err).toBeInstanceOf(GeometryValidationError);
    expect((err as GeometryValidationError).code).toBe(expectedCode);
  }
}

function extractRevitPayload(pyScript: string): ModelIR {
  const match = pyScript.match(/^PAYLOAD_B64 = \(([\s\S]*?)\)$/m);
  expect(match).not.toBeNull();
  const b64Clean = match![1].replace(/[^A-Za-z0-9+/=]/g, '');
  return JSON.parse(Buffer.from(b64Clean, 'base64').toString('utf-8')) as ModelIR;
}

describe('Part 8A — 3D Transform Math & Orthonormal Basis', () => {
  it('applies sequential extrinsic X -> Y -> Z rotations (M = Rz * Ry * Rx) around arbitrary pivot', () => {
    // Rotate (1, 0, 0) around Z by +90 deg about origin -> (0, 1, 0)
    const pZ = rotatePoint3D([1, 0, 0], [0, 0, Math.PI / 2], [0, 0, 0]);
    expect(pZ[0]).toBeCloseTo(0, 6);
    expect(pZ[1]).toBeCloseTo(1, 6);
    expect(pZ[2]).toBeCloseTo(0, 6);

    // Rotate (0, 1, 0) around X by +90 deg then Z by +90 deg:
    // Step 1 (Rx): (0, 1, 0) -> (0, 0, 1)
    // Step 2 (Rz): (0, 0, 1) -> (0, 0, 1)
    const pXZ = rotatePoint3D([0, 1, 0], [Math.PI / 2, 0, Math.PI / 2], [0, 0, 0]);
    expect(pXZ[0]).toBeCloseTo(0, 6);
    expect(pXZ[1]).toBeCloseTo(0, 6);
    expect(pXZ[2]).toBeCloseTo(1, 6);

    // Rotate (0, 0, 1) around X by +90 deg then Z by +90 deg:
    // Step 1 (Rx): (0, 0, 1) -> (0, -1, 0)
    // Step 2 (Rz): (0, -1, 0) -> (1, 0, 0)
    const pXZ2 = rotatePoint3D([0, 0, 1], [Math.PI / 2, 0, Math.PI / 2], [0, 0, 0]);
    expect(pXZ2[0]).toBeCloseTo(1, 6);
    expect(pXZ2[1]).toBeCloseTo(0, 6);
    expect(pXZ2[2]).toBeCloseTo(0, 6);

    // Non-origin pivot [1, 2, 3]: rotating [2, 2, 3] by +90 deg around Z -> [1, 3, 3]
    const pPiv = rotatePoint3D([2, 2, 3], [0, 0, Math.PI / 2], [1, 2, 3]);
    expect(pPiv[0]).toBeCloseTo(1, 6);
    expect(pPiv[1]).toBeCloseTo(3, 6);
    expect(pPiv[2]).toBeCloseTo(3, 6);

    // Rotation matrix must be orthogonal (det = +1)
    const m = buildRotationMatrixZYX([0.3, -0.5, 0.8]);
    const det =
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    expect(det).toBeCloseTo(1, 6);
  });

  it('computes right-handed orthonormal basis and exact 3D circular arcs', () => {
    const zBasis = computeOrthonormalBasis([0, 0, 1]);
    expect(zBasis).toEqual({ u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1] });

    const xBasis = computeOrthonormalBasis([2, 0, 0]);
    expect(xBasis).toEqual({ u: [0, 1, 0], v: [0, 0, 1], w: [1, 0, 0] });

    // Semicircle in YZ plane: center (0, 0.08, 0.25), radius 0.08
    const arc = computeArc3D([0, 0, 0.25], [0, 0.08, 0.33], [0, 0.16, 0.25]);
    expect(arc).not.toBeNull();
    expect(arc!.radius).toBeCloseTo(0.08, 5);
    expect(arc!.center[0]).toBeCloseTo(0, 5);
    expect(arc!.center[1]).toBeCloseTo(0.08, 5);
    expect(arc!.center[2]).toBeCloseTo(0.25, 5);
    expect(arc!.sweepAngle).toBeCloseTo(Math.PI, 5);
    expect(arc!.arcLength).toBeCloseTo(0.08 * Math.PI, 5);

    // Collinear points return null
    expect(computeArc3D([0, 0, 0], [0, 0.5, 0], [0, 1, 0])).toBeNull();
  });

  it('detects 2D self-intersecting bowtie polygons while accepting valid concave polygons', () => {
    const bowtie: Array<[number, number]> = [
      [0, 0],
      [1, 1],
      [1, 0],
      [0, 1],
    ];
    expect(hasPolygonSelfIntersection(bowtie)).toBe(true);

    const lShape: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 0.4],
      [0.4, 0.4],
      [0.4, 1],
      [0, 1],
    ];
    expect(hasPolygonSelfIntersection(lShape)).toBe(false);
  });
});

describe('Part 8A — B-Rep Validation & Exact Bounds (rotation, revolve, sweep, blend, void)', () => {
  it('computes exact rotated bounds for boxes, cylinders, and rejects non-finite rotation/pivot', () => {
    // 1.0 x 0.2 x 0.2 box rotated 90 deg around Z at center (0.5, 0.1, 0.1) -> 0.2 x 1.0 x 0.2
    const rotBox: SolidPrimitive = {
      kind: 'box',
      id: 'slanted_leg',
      x1: 0,
      y1: 0,
      x2: 1.0,
      y2: 0.2,
      zIni: 0,
      zFin: 0.2,
      rotation: [0, 0, Math.PI / 2],
      materialId: 'wood',
      lod: LOD_ALL,
    };
    const model = validateModelIR(makeModel([rotBox]));
    expect(resolvePrimitivePivot(model.primitives[0])).toEqual([0.5, 0.1, 0.1]);
    expect(model.activeBounds).toEqual([0.4, 0.6, -0.4, 0.6, 0, 0.2]);

    // 1.0 x 1.0 square rotated 45 deg around Z about (0.5, 0.5, 0.5) -> span = sqrt(2)
    const rot45 = validateModelIR(
      makeModel([
        {
          kind: 'box',
          id: 'diamond',
          x1: 0,
          y1: 0,
          x2: 1,
          y2: 1,
          zIni: 0,
          zFin: 0.5,
          rotation: [0, 0, Math.PI / 4],
          materialId: 'wood',
          lod: LOD_ALL,
        },
      ])
    );
    expect(rot45.activeBounds[1] - rot45.activeBounds[0]).toBeCloseTo(Math.SQRT2, 3);
    expect(rot45.activeBounds[3] - rot45.activeBounds[2]).toBeCloseTo(Math.SQRT2, 3);
    expect(rot45.activeBounds[5] - rot45.activeBounds[4]).toBeCloseTo(0.5, 4);

    // Vertical cylinder tilted 90 deg around Y about origin -> horizontal along +X
    const tiltedCyl = validateModelIR(
      makeModel([
        {
          kind: 'cylinder',
          id: 'tilted_cyl',
          cx: 0,
          cy: 0,
          radius: 0.05,
          zIni: 0,
          zFin: 0.8,
          rotation: [0, Math.PI / 2, 0],
          pivot: [0, 0, 0],
          materialId: 'chrome',
          lod: LOD_ALL,
        },
      ])
    );
    expect(tiltedCyl.activeBounds).toEqual([0, 0.8, -0.05, 0.05, -0.05, 0.05]);

    // Rejects NaN rotation and Infinity pivot
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([{ ...rotBox, rotation: [Number.NaN, 0, 0] }])
        ),
      'NON_FINITE'
    );
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([{ ...rotBox, pivot: [0, Number.POSITIVE_INFINITY, 0] }])
        ),
      'NON_FINITE'
    );
  });

  it('validates revolve primitives (full 360°, partial arc, custom axis) and rejects invalid B-Rep profiles', () => {
    // Full 360° tapered pedestal around vertical axis at (0.5, 0.4, 0)
    const fullRevolve: SolidPrimitive = {
      kind: 'revolve',
      id: 'pedestal_base',
      // Given CW intentionally -> sanitizer should normalize CCW
      profile: [
        [0, 0],
        [0, 0.72],
        [0.08, 0.72],
        [0.24, 0],
      ],
      axisOrigin: [0.5, 0.4, 0],
      angle: 2 * Math.PI,
      materialId: 'wood',
      lod: LOD_ALL,
    };
    const outFull = validateModelIR(makeModel([fullRevolve]));
    const revOut = outFull.primitives[0];
    expect(revOut.kind).toBe('revolve');
    if (revOut.kind === 'revolve') {
      expect(signedArea2D(revOut.profile)).toBeGreaterThan(0);
      expect(revOut.axisDirection).toEqual([0, 0, 1]);
    }
    expect(outFull.activeBounds).toEqual([0.26, 0.74, 0.16, 0.64, 0, 0.72]);

    // Partial 90° quarter-round revolve starting at angle 0 (from +X to +Y)
    const partialRevolve = validateModelIR(
      makeModel([
        {
          kind: 'revolve',
          id: 'quarter_collar',
          profile: [
            [0.1, 0],
            [0.2, 0],
            [0.2, 0.1],
            [0.1, 0.1],
          ],
          axisOrigin: [0, 0, 0],
          startAngle: 0,
          angle: Math.PI / 2,
          materialId: 'chrome',
          lod: LOD_ALL,
        },
      ])
    );
    expect(partialRevolve.activeBounds).toEqual([0, 0.2, 0, 0.2, 0, 0.1]);

    // Rejects negative radius crossing axis
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...fullRevolve,
              id: 'bad_neg_r',
              profile: [
                [-0.05, 0],
                [0.1, 0],
                [0.1, 0.2],
                [-0.05, 0.2],
              ],
            },
          ])
        ),
      'NEGATIVE_REVOLVE_RADIUS'
    );

    // Rejects invalid revolution angles (< 0.05 or > 2*PI)
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...fullRevolve, id: 'tiny_ang', angle: 0.01 }])),
      'INVALID_REVOLVE_ANGLE'
    );
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...fullRevolve, id: 'over_ang', angle: 2.2 * Math.PI }])),
      'INVALID_REVOLVE_ANGLE'
    );

    // Rejects self-intersecting bowtie profile
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...fullRevolve,
              id: 'bowtie_rev',
              profile: [
                [0.05, 0],
                [0.2, 0.2],
                [0.2, 0],
                [0.05, 0.2],
              ],
            },
          ])
        ),
      'SELF_INTERSECTING_POLYGON'
    );

    // Rejects zero-length axis direction
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...fullRevolve, id: 'zero_axis', axisDirection: [0, 0, 0] }])),
      'ZERO_REVOLVE_AXIS'
    );
  });

  it('validates 3D sweep trajectories (planar gooseneck + non-planar 3D) and enforces strict B-Rep rules', () => {
    // Gooseneck faucet in YZ plane: vertical riser + 180° curved arch + downward spout
    const gooseneck: SolidPrimitive = {
      kind: 'sweep',
      id: 'faucet_gooseneck',
      profile: { type: 'circle', cx: 0, cy: 0, radius: 0.012 },
      path: [
        { kind: 'line', start: [0.5, 0.45, 0.85], end: [0.5, 0.45, 1.05] },
        { kind: 'arc', start: [0.5, 0.45, 1.05], mid: [0.5, 0.37, 1.13], end: [0.5, 0.29, 1.05] },
        { kind: 'line', start: [0.5, 0.29, 1.05], end: [0.5, 0.29, 1.0] },
      ],
      profilePlaneLocation: 'start',
      materialId: 'chrome',
      lod: LOD_ALL,
    };

    const out = validateModelIR(makeModel([gooseneck]));
    // X span = 0.5 ± 0.012, Y span = [0.29 - 0.012, 0.45 + 0.012], Z span = [0.85, 1.13 + 0.012]
    expect(out.activeBounds[0]).toBeCloseTo(0.488, 2);
    expect(out.activeBounds[1]).toBeCloseTo(0.512, 2);
    expect(out.activeBounds[2]).toBeCloseTo(0.278, 2);
    expect(out.activeBounds[3]).toBeCloseTo(0.462, 2);
    expect(out.activeBounds[4]).toBeCloseTo(0.85, 2);
    expect(out.activeBounds[5]).toBeCloseTo(1.142, 2);

    // Rejects empty path
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...gooseneck, id: 'empty_sweep', path: [] }])),
      'EMPTY_SWEEP_PATH'
    );

    // Rejects discontinuous path (gap > 1mm)
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...gooseneck,
              id: 'gap_sweep',
              path: [
                { kind: 'line', start: [0, 0, 0], end: [0, 0, 0.2] },
                { kind: 'line', start: [0, 0.05, 0.2], end: [0, 0.05, 0.4] },
              ],
            },
          ])
        ),
      'DISCONTINUOUS_SWEEP_PATH'
    );

    // Rejects profile radius >= arc bend radius (self-intersection in Revit sweep)
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...gooseneck,
              id: 'tight_bend',
              profile: { type: 'circle', cx: 0, cy: 0, radius: 0.09 },
            },
          ])
        ),
      'SWEEP_SELF_INTERSECTION'
    );

    // Rejects 180-degree foldback reversal
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...gooseneck,
              id: 'foldback',
              path: [
                { kind: 'line', start: [0, 0, 0], end: [0, 0, 0.2] },
                { kind: 'line', start: [0, 0, 0.2], end: [0, 0, 0.05] },
              ],
            },
          ])
        ),
      'SWEEP_SELF_INTERSECTION'
    );

    // Rejects collinear arc points
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...gooseneck,
              id: 'collinear_arc',
              path: [{ kind: 'arc', start: [0, 0, 0], mid: [0, 0.1, 0], end: [0, 0.2, 0] }],
            },
          ])
        ),
      'INVALID_SWEEP_ARC'
    );

    // Rejects short segment (< 0.003m)
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...gooseneck,
              id: 'short_seg',
              path: [{ kind: 'line', start: [0, 0, 0], end: [0, 0, 0.002] }],
            },
          ])
        ),
      'SHORT_CURVE'
    );
  });

  it('validates blend primitives with bottom/top profiles and topOffset, and enforces B-Rep limits', () => {
    const taperedLeg: SolidPrimitive = {
      kind: 'blend',
      id: 'tapered_leg_1',
      bottomProfile: { type: 'circle', cx: 0.1, cy: 0.1, radius: 0.02 },
      topProfile: { type: 'circle', cx: 0.1, cy: 0.1, radius: 0.04 },
      topOffset: [0.06, -0.04],
      zIni: 0,
      zFin: 0.72,
      materialId: 'wood',
      lod: LOD_ALL,
    };

    const out = validateModelIR(makeModel([taperedLeg]));
    // Bottom X: [0.08, 0.12], Top X: [0.16 - 0.04, 0.16 + 0.04] = [0.12, 0.20] -> [0.08, 0.20]
    // Bottom Y: [0.08, 0.12], Top Y: [0.06 - 0.04, 0.06 + 0.04] = [0.02, 0.10] -> [0.02, 0.12]
    expect(out.activeBounds).toEqual([0.08, 0.2, 0.02, 0.12, 0, 0.72]);

    // Rejects blend shorter than 0.003m
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...taperedLeg, id: 'thin_blend', zFin: 0.002 }])),
      'SHORT_HEIGHT'
    );

    // Rejects blend with profile radius < 0.003m
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([
            {
              ...taperedLeg,
              id: 'tiny_top',
              topProfile: { type: 'circle', cx: 0.1, cy: 0.1, radius: 0.002 },
            },
          ])
        ),
      'SHORT_RADIUS'
    );
  });

  it('validates void cutTargetIds strictly and excludes protruding voids from positive activeBounds/fullBounds', () => {
    const solidPanel: SolidPrimitive = {
      kind: 'box',
      id: 'door_panel',
      x1: 0,
      y1: 0,
      x2: 0.6,
      y2: 0.02,
      zIni: 0,
      zFin: 0.8,
      materialId: 'wood',
      lod: LOD_ALL,
    };
    // Void finger-pull groove that protrudes -0.05m in Y so it cuts cleanly without coplanar faces
    const grooveVoid: SolidPrimitive = {
      kind: 'box',
      id: 'handle_groove',
      x1: 0.15,
      y1: -0.05,
      x2: 0.45,
      y2: 0.012,
      zIni: 0.72,
      zFin: 0.76,
      isVoid: true,
      cutTargetIds: ['door_panel'],
      materialId: 'wood',
      lod: LOD_ALL,
    };

    const validated = validateModelIR(makeModel([solidPanel, grooveVoid]));
    // Positive bounds MUST NOT be inflated by protruding void (-0.05 in Y)
    expect(validated.fullBounds).toEqual([0, 0.6, 0, 0.02, 0, 0.8]);
    expect(validated.activeBounds).toEqual([0, 0.6, 0, 0.02, 0, 0.8]);
    // Void's own primitive bounds & includeVoids=true still report the void geometry
    expect(computePrimitiveBounds(validated.primitives[1])).toEqual([0.15, 0.45, -0.05, 0.012, 0.72, 0.76]);
    expect(computeBounds(validated.primitives, () => true, true)).toEqual([0, 0.6, -0.05, 0.02, 0, 0.8]);

    // Rejects cutTargetIds on a solid (non-void) primitive
    expectValidationCode(
      () => validateModelIR(makeModel([{ ...solidPanel, cutTargetIds: ['door_panel'] }])),
      'CUT_TARGETS_ON_SOLID'
    );

    // Rejects self-cut
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([solidPanel, { ...grooveVoid, cutTargetIds: ['handle_groove'] }])
        ),
      'VOID_SELF_CUT'
    );

    // Rejects unknown target ID
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([solidPanel, { ...grooveVoid, cutTargetIds: ['nonexistent_solid'] }])
        ),
      'UNKNOWN_CUT_TARGET'
    );

    // Rejects void targeting another void
    const secondVoid: SolidPrimitive = {
      ...grooveVoid,
      id: 'second_void',
      cutTargetIds: ['handle_groove'],
    };
    expectValidationCode(
      () => validateModelIR(makeModel([solidPanel, grooveVoid, secondVoid])),
      'VOID_CUT_VOID_TARGET'
    );

    // Rejects duplicate target IDs
    expectValidationCode(
      () =>
        validateModelIR(
          makeModel([solidPanel, { ...grooveVoid, cutTargetIds: ['door_panel', 'door_panel'] }])
        ),
      'DUPLICATE_CUT_TARGET'
    );
  });
});

describe('Part 8A — OriginMode Deterministic Translation & Revit 2024–2027 Kernel Parity', () => {
  function buildShowcaseModel(): ModelIR {
    return validateModelIR(
      makeModel(
        [
          // Base box solid (cut target)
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
            subcategory: 'Estructura',
          },
          // Rotated backrest panel with explicit pivot
          {
            kind: 'box',
            id: 'tilted_backrest',
            x1: 0.2,
            y1: 0.56,
            x2: 1.2,
            y2: 0.6,
            zIni: 0.85,
            zFin: 1.25,
            rotation: [0.18, 0, 0],
            pivot: [0.7, 0.58, 0.85],
            materialId: 'wood',
            lod: LOD_ALL,
          },
          // Turned pedestal via revolve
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
          },
          // Tapered leg via blend with topOffset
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
            topOffset: [0.02, 0.02],
            zIni: 0,
            zFin: 0.2,
            materialId: 'wood',
            lod: LOD_ALL,
          },
          // Planar curved sweep (gooseneck faucet)
          {
            kind: 'sweep',
            id: 'curved_faucet',
            profile: { type: 'circle', cx: 0, cy: 0, radius: 0.01 },
            path: [
              { kind: 'line', start: [0.7, 0.5, 0.85], end: [0.7, 0.5, 1.02] },
              { kind: 'arc', start: [0.7, 0.5, 1.02], mid: [0.7, 0.43, 1.09], end: [0.7, 0.36, 1.02] },
              { kind: 'line', start: [0.7, 0.36, 1.02], end: [0.7, 0.36, 0.98] },
            ],
            materialId: 'chrome',
            lod: LOD_ALL,
            partRole: 'fixture',
          },
          // Non-coplanar 3D sweep (3-axis conduit)
          {
            kind: 'sweep',
            id: 'rail_3d',
            profile: { type: 'circle', cx: 0, cy: 0, radius: 0.008 },
            path: [
              { kind: 'line', start: [0.25, 0.12, 0.5], end: [0.45, 0.12, 0.5] },
              { kind: 'line', start: [0.45, 0.12, 0.5], end: [0.45, 0.25, 0.5] },
              { kind: 'line', start: [0.45, 0.25, 0.5], end: [0.45, 0.25, 0.7] },
            ],
            profilePlaneLocation: 'mid',
            materialId: 'chrome',
            lod: LOD_ALL,
          },
          // Void box cutting the cabinet body
          {
            kind: 'box',
            id: 'front_recess_void',
            x1: 0.45,
            y1: 0.05,
            x2: 0.95,
            y2: 0.2,
            zIni: 0.65,
            zFin: 0.75,
            isVoid: true,
            cutTargetIds: ['cabinet_body'],
            materialId: 'wood',
            lod: LOD_ALL,
          },
        ],
        { typeName: 'KubicBIM_Part8A_Showcase' }
      )
    );
  }

  it('shifts revolve, sweep, blend, rotated pivot, and void deterministically and idempotently across all originModes', () => {
    const base = buildShowcaseModel();
    const baseSpanX = base.activeBounds[1] - base.activeBounds[0];
    const baseSpanY = base.activeBounds[3] - base.activeBounds[2];
    const baseMinZ = base.activeBounds[4];
    const baseMaxZ = base.activeBounds[5];

    const modes: OriginMode[] = ['corner', 'back-center', 'center'];
    for (const mode of modes) {
      const shifted = applyOriginMode(base, mode, '-Y');
      const shiftedTwice = applyOriginMode(shifted, mode, '-Y');
      expect(shiftedTwice).toEqual(shifted);

      // Dimensions and Z elevation are strictly invariant
      expect(shifted.activeBounds[1] - shifted.activeBounds[0]).toBeCloseTo(baseSpanX, 3);
      expect(shifted.activeBounds[3] - shifted.activeBounds[2]).toBeCloseTo(baseSpanY, 3);
      expect(shifted.activeBounds[4]).toBeCloseTo(baseMinZ, 4);
      expect(shifted.activeBounds[5]).toBeCloseTo(baseMaxZ, 4);

      if (mode === 'corner') {
        expect(shifted.activeBounds[0]).toBeCloseTo(0, 4);
        expect(shifted.activeBounds[2]).toBeCloseTo(0, 4);
      } else if (mode === 'center') {
        expect((shifted.activeBounds[0] + shifted.activeBounds[1]) * 0.5).toBeCloseTo(0, 4);
        expect((shifted.activeBounds[2] + shifted.activeBounds[3]) * 0.5).toBeCloseTo(0, 4);
      } else {
        // back-center with -Y front -> maxY == 0, centered in X
        expect((shifted.activeBounds[0] + shifted.activeBounds[1]) * 0.5).toBeCloseTo(0, 4);
        expect(shifted.activeBounds[3]).toBeCloseTo(0, 4);
      }

      // Void still preserves isVoid & cutTargetIds
      const shiftedVoid = shifted.primitives.find((p) => p.id === 'front_recess_void');
      expect(shiftedVoid?.isVoid).toBe(true);
      expect(shiftedVoid?.cutTargetIds).toEqual(['cabinet_body']);

      // Rotated backrest pivot shifted cleanly in XY and preserved Z
      const shiftedBack = shifted.primitives.find((p) => p.id === 'tilted_backrest');
      expect(shiftedBack?.pivot?.[2]).toBeCloseTo(0.85, 4);
      expect(shiftedBack?.rotation).toEqual([0.18, 0, 0]);

      // Blend topOffset stayed invariant as relative delta
      const shiftedBlend = shifted.primitives.find((p) => p.id === 'tapered_leg_fl');
      expect(shiftedBlend?.kind).toBe('blend');
      if (shiftedBlend?.kind === 'blend') {
        expect(shiftedBlend.topOffset).toEqual([0.02, 0.02]);
      }
    }
  });

  it('compiles all new primitives, rotations, and voids into valid Revit 2024–2027 IronPython 2.7', () => {
    const model = applyOriginMode(buildShowcaseModel(), 'center', '-Y');
    const py = compileRevit2027(model);

    // IronPython 2.7 & Revit 2024-2027 compatibility guards
    const lines = py.split('\n');
    expect(lines[0]).toBe('# -*- coding: utf-8 -*-');
    expect(lines[1]).toBe('#! python2');
    expect(lines[2]).toBe('from __future__ import division');
    expect(py).not.toContain('\r\n');
    expect(py).not.toMatch(/\bf["']/);
    expect(py).not.toMatch(/\bdef\s+\w+\([^)]*:\s*[A-Za-z_]/);
    expect(py).not.toMatch(/\)\s*->\s*[A-Za-z_]/);
    expect(py).not.toContain('ParameterType');
    expect(py).not.toContain('BuiltInParameterGroup');
    expect(py).not.toContain('DisplayUnitType');
    expect(py).not.toContain('.IntegerValue');
    expect(py).not.toContain('SubTransaction');
    expect(py).not.toContain('ViewPlan');

    // Required Revit 2024-2027 3D kernel APIs
    expect(py).toContain('doc.FamilyCreate.NewRevolution(is_solid, caa, sp, axis_line, start_ang, end_ang)');
    expect(py).toContain('doc.Application.Create.NewCurveLoopsProfile(prof_caa)');
    expect(py).toContain('doc.FamilyCreate.NewSweep(is_solid, path_ca, path_sp, sweep_profile, 0, prof_loc)');
    expect(py).toContain('doc.FamilyCreate.NewSweep(is_solid, ref_array, sweep_profile, 0, prof_loc)');
    expect(py).toContain('doc.FamilyCreate.NewBlend(is_solid, top_ca, base_ca, sp)');
    expect(py).toContain('blend.BottomOffset = 0.0');
    expect(py).toContain('blend.TopOffset = depth_ft');
    expect(py).toContain('doc.FamilyCreate.NewExtrusion(is_solid, caa, sp, depth_ft)');
    expect(py).toContain('create_primitive_form(doc, sp_cache, prim, False)');
    expect(py).toContain('InstanceVoidCutUtils.AddInstanceVoidCut(doc, solid_elem, void_elem)');
    expect(py).toContain('SolidSolidCutUtils.AddCutBetweenSolids(doc, solid_elem, void_elem)');
    expect(py).toContain('doc.CombineElements(comb)');
    expect(py).toContain('ElementTransformUtils.RotateElement(doc, elem.Id, axis_x, rx)');
    expect(py).toContain('ElementTransformUtils.RotateElement(doc, elem.Id, axis_y, ry)');
    expect(py).toContain('ElementTransformUtils.RotateElement(doc, elem.Id, axis_z, rz)');

    // Decoded PAYLOAD_B64 preserves exact dimensional parity and new primitive fields
    const payload = extractRevitPayload(py);
    expect(payload.activeBounds).toEqual(model.activeBounds);
    expect(payload.fullBounds).toEqual(model.fullBounds);
    expect(payload.primitives).toHaveLength(7);
    expect(payload.primitives.map((p) => p.kind)).toEqual([
      'box',
      'box',
      'revolve',
      'blend',
      'sweep',
      'sweep',
      'box',
    ]);
    const payloadVoid = payload.primitives.find((p) => p.id === 'front_recess_void');
    expect(payloadVoid?.isVoid).toBe(true);
    expect(payloadVoid?.cutTargetIds).toEqual(['cabinet_body']);
  });

  it('keeps existing pure exporters (BOM CSV, DXF, SVG, thumbnails) safe with new primitives and voids', () => {
    const model = buildShowcaseModel();
    const bom = exportBomCsv(model);
    expect(bom).not.toContain('front_recess_void');
    expect(bom).toContain('cabinet_body');
    expect(bom).toContain('turned_pedestal');
    expect(bom).toContain('tapered_leg_fl');

    const dxf = exportCadDxf(model);
    expect(dxf).toContain('0\nEOF');
    expect(dxf).toContain('3DFACE');

    const svg = exportDrawingSvg(model);
    expect(svg).toContain('<svg');
    expect(svg).toContain('Active solids: 6'); // 7 primitives minus 1 void

    const thumb = buildModelThumbnailData(model);
    expect(thumb.polygons.length).toBeGreaterThan(0);

    // Bridge protocol accepts new 3D primitives & voids seamlessly
    const bridgeReq = buildBridgeSendRequest(model, 'generate_active_rfa', undefined, 'req_part8a_01');
    expect(bridgeReq.model.primitives).toHaveLength(7);
    expect(bridgeReq.model.activeBounds).toEqual(model.activeBounds);
  });

  it('supports horizontal-axis revolve, rotated blend, and void revolve/sweep/blend cutting targets', () => {
    // Horizontal X-axis turned rail from x=0.1 to x=0.5, radius 0.03 around (0.1, 0.2, 0.6)
    const horizRevolve: SolidPrimitive = {
      kind: 'revolve',
      id: 'turned_rail_x',
      profile: [
        [0, 0],
        [0.03, 0],
        [0.03, 0.4],
        [0, 0.4],
      ],
      axisOrigin: [0.1, 0.2, 0.6],
      axisDirection: [1, 0, 0],
      angle: 2 * Math.PI,
      materialId: 'wood',
      lod: LOD_ALL,
    };

    // Void blend cutting the turned rail
    const voidBlend: SolidPrimitive = {
      kind: 'blend',
      id: 'notch_void_blend',
      bottomProfile: {
        type: 'points',
        // CW intentionally -> should normalize CCW
        points: [
          [0.25, 0.15],
          [0.25, 0.25],
          [0.35, 0.25],
          [0.35, 0.15],
        ],
      },
      topProfile: {
        type: 'stadium',
        cx: 0.3,
        cy: 0.2,
        rMinor: 0.02,
        halfStraight: 0.03,
        orientation: 'H',
      },
      zIni: 0.58,
      zFin: 0.65,
      isVoid: true,
      cutTargetIds: ['turned_rail_x'],
      materialId: 'wood',
      lod: LOD_ALL,
    };

    const validated = validateModelIR(makeModel([horizRevolve, voidBlend]));
    // Only horizRevolve contributes to positive activeBounds
    expect(validated.activeBounds).toEqual([0.1, 0.5, 0.17, 0.23, 0.57, 0.63]);
    const vb = validated.primitives[1];
    expect(vb.kind).toBe('blend');
    if (vb.kind === 'blend' && vb.bottomProfile.type === 'points') {
      expect(signedArea2D(vb.bottomProfile.points)).toBeGreaterThan(0);
    }

    // Compiles cleanly to Revit Python with both solids and voids
    const py = compileRevit2027(validated);
    expect(py).toContain('NewRevolution(is_solid');
    expect(py).toContain('NewBlend(is_solid');
  });
});
