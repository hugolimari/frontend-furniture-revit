import { describe, expect, it } from 'vitest';
import {
  GeometryValidationError,
  computeBounds,
  quantizeMeters,
  signedArea2D,
  validateModelIR,
} from '../geometry/sanitizer';
import { LodVisibility, MaterialSpec, ModelIR, evalVisibilityParam } from '../types';

const LOD_ALL: LodVisibility = { coarse: true, medium: true, fine: true, plan: true };

const BASE_MAT: MaterialSpec = {
  id: 'mat1',
  revitName: 'Material_Test',
  label: { es: 'Test', en: 'Test' },
  rgb: [120, 120, 120],
  shininess: 50,
  smoothness: 50,
};

function makeModel(overrides: Partial<ModelIR>): ModelIR {
  return {
    templateId: 'test',
    typeName: 'TestType',
    category: 'OST_Furniture',
    primitives: [],
    materials: [BASE_MAT],
    infoParams: [],
    visibilityParams: [],
    derivedParams: [],
    identity: { description: 'desc', typeComments: 'comments' },
    fullBounds: [0, 0, 0, 0, 0, 0],
    activeBounds: [0, 0, 0, 0, 0, 0],
    ...overrides,
  };
}

describe('sanitizer & geometry invariants', () => {
  it('quantizes to 1e-4m and rejects non-finite numbers', () => {
    expect(quantizeMeters(0.8500000000000001)).toBe(0.85);
    expect(quantizeMeters(-0)).toBe(0);
    expect(() => quantizeMeters(Number.NaN, 'p1')).toThrow(GeometryValidationError);
    expect(() => quantizeMeters(Number.POSITIVE_INFINITY, 'p1')).toThrow(GeometryValidationError);
  });

  it('rejects primitives thinner than 0.003m', () => {
    const model = makeModel({
      primitives: [
        {
          kind: 'box',
          id: 'thin_box',
          x1: 0,
          y1: 0,
          x2: 0.5,
          y2: 0.5,
          zIni: 0.1,
          zFin: 0.102,
          materialId: 'mat1',
          lod: LOD_ALL,
        },
      ],
    });
    expect(() => validateModelIR(model)).toThrow(GeometryValidationError);
  });

  it('normalizes polygon outer CCW and hole CW winding and degrades near-circular stadium holes', () => {
    const model = makeModel({
      primitives: [
        {
          kind: 'polygon',
          id: 'poly_cw',
          // Given CW, should normalize to CCW
          outer: [
            [0, 0],
            [0, 1],
            [1, 1],
            [1, 0],
          ],
          holes: [
            {
              type: 'points',
              // Given CCW, should normalize to CW
              points: [
                [0.2, 0.2],
                [0.4, 0.2],
                [0.4, 0.4],
                [0.2, 0.4],
              ],
            },
            {
              type: 'stadium',
              cx: 0.7,
              cy: 0.7,
              rMinor: 0.1,
              halfStraight: 0.001,
              orientation: 'H',
            },
          ],
          zIni: 0,
          zFin: 0.05,
          materialId: 'mat1',
          lod: LOD_ALL,
        },
      ],
    });

    const validated = validateModelIR(model);
    const poly = validated.primitives[0];
    expect(poly.kind).toBe('polygon');
    if (poly.kind === 'polygon') {
      expect(signedArea2D(poly.outer)).toBeGreaterThan(0);
      expect(poly.holes?.[0].type).toBe('points');
      if (poly.holes?.[0].type === 'points') {
        expect(signedArea2D(poly.holes[0].points)).toBeLessThan(0);
      }
      expect(poly.holes?.[1].type).toBe('circle');
    }
  });

  it('validates arc_band chord >= 0.003m for <= pi and > pi and computes cardinal bounds', () => {
    const validLargeArc = makeModel({
      primitives: [
        {
          kind: 'arc_band',
          id: 'chair_back',
          cx: 0,
          cy: -0.32,
          rInt: 0.18,
          rExt: 0.22,
          angIni: 0,
          angFin: 1.5 * Math.PI,
          zIni: 0.5,
          zFin: 0.84,
          materialId: 'mat1',
          lod: LOD_ALL,
        },
      ],
    });
    const out = validateModelIR(validLargeArc);
    expect(out.fullBounds).toEqual([-0.22, 0.22, -0.54, -0.1, 0.5, 0.84]);

    const tooShortChord = makeModel({
      primitives: [
        {
          kind: 'arc_band',
          id: 'tiny_arc',
          cx: 0,
          cy: 0,
          rInt: 0.02,
          rExt: 0.05,
          angIni: 0,
          angFin: 0.06,
          zIni: 0,
          zFin: 0.1,
          materialId: 'mat1',
          lod: LOD_ALL,
        },
      ],
    });
    expect(() => validateModelIR(tooShortChord)).toThrow(GeometryValidationError);
  });

  it('evaluates visibility and differentiates fullBounds vs activeBounds with negative Y', () => {
    const model = makeModel({
      visibilityParams: [{ id: 'ShowChair', revitName: 'ShowChair', defaultValue: false }],
      derivedParams: [
        {
          id: 'HideChair',
          revitName: 'HideChair',
          op: 'not',
          sourceRevitName: 'ShowChair',
          resolvedValue: true,
        },
      ],
      primitives: [
        {
          kind: 'box',
          id: 'counter',
          x1: 0,
          y1: 0,
          x2: 2,
          y2: 0.8,
          zIni: 0,
          zFin: 0.9,
          materialId: 'mat1',
          lod: LOD_ALL,
        },
        {
          kind: 'cylinder',
          id: 'chair',
          cx: 1,
          cy: -0.32,
          radius: 0.2,
          zIni: 0,
          zFin: 0.5,
          materialId: 'mat1',
          lod: LOD_ALL,
          visibilityParamId: 'ShowChair',
        },
      ],
    });

    const out = validateModelIR(model);
    expect(out.fullBounds).toEqual([0, 2, -0.52, 0.8, 0, 0.9]);
    expect(out.activeBounds).toEqual([0, 2, 0, 0.8, 0, 0.9]);

    expect(evalVisibilityParam('ShowChair', { ShowChair: false }, out.derivedParams)).toBe(false);
    expect(evalVisibilityParam('HideChair', { ShowChair: false }, out.derivedParams)).toBe(true);
    expect(computeBounds(out.primitives, () => true)).toEqual([0, 2, -0.52, 0.8, 0, 0.9]);
  });

  it('validates subcategories and 2D symbolic lines without mutating activeBounds', () => {
    const valid = validateModelIR(
      makeModel({
        primitives: [
          {
            kind: 'box',
            id: 'frame',
            x1: 0,
            y1: 0,
            x2: 1,
            y2: 0.4,
            zIni: 0,
            zFin: 0.8,
            materialId: 'mat1',
            lod: LOD_ALL,
            subcategory: '  Estructura  ',
          },
        ],
        symbolicLines: [
          {
            kind: 'line',
            id: 'swing_leaf',
            x1: 0,
            y1: 0,
            x2: 0,
            y2: -0.450000001,
            subcategory: ' Abatimiento_2D ',
          },
          {
            kind: 'arc',
            id: 'swing_arc',
            cx: 0,
            cy: 0,
            radius: 0.45,
            angIni: -Math.PI / 2,
            angFin: 0,
            subcategory: 'Abatimiento_2D',
          },
        ],
      })
    );

    expect(valid.primitives[0].subcategory).toBe('Estructura');
    expect(valid.symbolicLines?.[0].subcategory).toBe('Abatimiento_2D');
    expect(valid.symbolicLines?.[0].z).toBe(0);
    if (valid.symbolicLines?.[0].kind === 'line') {
      expect(valid.symbolicLines[0].y2).toBe(-0.45);
    }
    // Symbolic lines do not distort 3D solid bounds
    expect(valid.activeBounds).toEqual([0, 1, 0, 0.4, 0, 0.8]);

    // Rejects forbidden subcategory chars
    expect(() =>
      validateModelIR(
        makeModel({
          primitives: [
            {
              kind: 'box',
              id: 'bad_sub',
              x1: 0,
              y1: 0,
              x2: 0.5,
              y2: 0.5,
              zIni: 0,
              zFin: 0.5,
              materialId: 'mat1',
              lod: LOD_ALL,
              subcategory: 'Bad:Name',
            },
          ],
        })
      )
    ).toThrow(GeometryValidationError);

    // Rejects short symbolic lines and invalid arc sweeps
    expect(() =>
      validateModelIR(
        makeModel({
          symbolicLines: [{ kind: 'line', id: 'tiny', x1: 0, y1: 0, x2: 0.001, y2: 0 }],
        })
      )
    ).toThrow(GeometryValidationError);

    expect(() =>
      validateModelIR(
        makeModel({
          symbolicLines: [
            { kind: 'arc', id: 'bad_arc', cx: 0, cy: 0, radius: 0.3, angIni: 0, angFin: 0.01 },
          ],
        })
      )
    ).toThrow(GeometryValidationError);
  });

  it('normalizes and computes tight bounds for horizontal X and Y cylinders', () => {
    const out = validateModelIR(
      makeModel({
        primitives: [
          {
            kind: 'cylinder',
            id: 'rod_x',
            axis: 'X',
            cx: 0.5,
            cy: 0.3,
            cz: 1.5,
            xIni: 0.1,
            xFin: 0.9,
            radius: 0.015,
            zIni: 1.485,
            zFin: 1.515,
            materialId: 'mat1',
            lod: LOD_ALL,
          },
          {
            kind: 'cylinder',
            id: 'rod_y',
            axis: 'Y',
            cx: 0.2,
            cy: 0.4,
            cz: 0.8,
            yIni: 0.1,
            yFin: 0.7,
            radius: 0.02,
            zIni: 0.78,
            zFin: 0.82,
            materialId: 'mat1',
            lod: LOD_ALL,
          },
        ],
      })
    );

    const p0 = out.primitives[0];
    expect(p0.kind).toBe('cylinder');
    if (p0.kind === 'cylinder') {
      expect(p0.zIni).toBe(1.485);
      expect(p0.zFin).toBe(1.515);
    }
    expect(out.fullBounds).toEqual([0.1, 0.9, 0.1, 0.7, 0.78, 1.515]);
  });

  it('validates stadium innerHole even when halfStraight degrades to 0 and accepts horizontal cylinders with cz', () => {
    expect(() =>
      validateModelIR(
        makeModel({
          primitives: [
            {
              kind: 'stadium',
              id: 'bad_degraded_stadium',
              cx: 0.5,
              cy: 0.5,
              rMinor: 0.1,
              halfStraight: 0.001,
              orientation: 'H',
              innerHole: { rMinor: 0.099, halfStraight: 0 },
              zIni: 0,
              zFin: 0.1,
              materialId: 'mat1',
              lod: LOD_ALL,
            },
          ],
        })
      )
    ).toThrow(GeometryValidationError);

    const cylOnlyCz = validateModelIR(
      makeModel({
        primitives: [
          {
            kind: 'cylinder',
            id: 'rod_x_cz_only',
            axis: 'X',
            cx: 0.5,
            cy: 0.3,
            cz: 1.5,
            xIni: 0.1,
            xFin: 0.9,
            radius: 0.015,
            zIni: 0,
            zFin: 0,
            materialId: 'mat1',
            lod: LOD_ALL,
          },
        ],
      })
    );
    const c0 = cylOnlyCz.primitives[0];
    expect(c0.kind).toBe('cylinder');
    if (c0.kind === 'cylinder') {
      expect(c0.zIni).toBe(1.485);
      expect(c0.zFin).toBe(1.515);
    }
  });
});
