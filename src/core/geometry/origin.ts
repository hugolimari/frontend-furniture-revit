import {
  Bounds3D,
  Loop2D,
  MepConnectorSpec,
  ModelIR,
  OriginMode,
  SolidPrimitive,
  SymbolicLine2D,
} from '../types';
import { quantizeMeters, validateModelIR } from './sanitizer';

export type FrontSideLabel = '+Y' | '-Y' | '+X' | '-X';

function isDegenerateXY(bounds: Bounds3D): boolean {
  return bounds[1] - bounds[0] <= 0 && bounds[3] - bounds[2] <= 0;
}

/**
 * Computes the deterministic XY translation `[dx, dy]` in meters needed to place
 * the requested insertion point (`originMode`) at world origin `(0, 0, 0)`.
 * Z elevation is never altered so furniture always rests on the Revit Ref. Level (`Z = 0`).
 */
export function computeOriginOffset(
  bounds: Bounds3D,
  originMode: OriginMode,
  frontSideLabel: FrontSideLabel = '-Y'
): [number, number] {
  if (isDegenerateXY(bounds)) {
    return [0, 0];
  }

  const [minX, maxX, minY, maxY] = bounds;
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;

  let anchorX: number;
  let anchorY: number;

  if (originMode === 'center') {
    anchorX = midX;
    anchorY = midY;
  } else if (originMode === 'back-center') {
    switch (frontSideLabel) {
      case '+Y':
        anchorX = midX;
        anchorY = minY;
        break;
      case '+X':
        anchorX = minX;
        anchorY = midY;
        break;
      case '-X':
        anchorX = maxX;
        anchorY = midY;
        break;
      case '-Y':
      default:
        anchorX = midX;
        anchorY = maxY;
        break;
    }
  } else {
    // 'corner': minimum XY bounding corner placed at (0, 0)
    anchorX = minX;
    anchorY = minY;
  }

  return [quantizeMeters(-anchorX, 'origin_dx'), quantizeMeters(-anchorY, 'origin_dy')];
}

function translateLoop2D(loop: Loop2D, dx: number, dy: number): Loop2D {
  if (loop.type === 'points') {
    return {
      type: 'points',
      points: loop.points.map(([x, y]) => [x + dx, y + dy]),
    };
  }
  if (loop.type === 'circle') {
    return {
      ...loop,
      cx: loop.cx + dx,
      cy: loop.cy + dy,
    };
  }
  return {
    ...loop,
    cx: loop.cx + dx,
    cy: loop.cy + dy,
  };
}

function translatePrimitive(p: SolidPrimitive, dx: number, dy: number): SolidPrimitive {
  switch (p.kind) {
    case 'box':
      return {
        ...p,
        x1: p.x1 + dx,
        x2: p.x2 + dx,
        y1: p.y1 + dy,
        y2: p.y2 + dy,
      };
    case 'cylinder':
      return {
        ...p,
        cx: p.cx + dx,
        cy: p.cy + dy,
        ...(p.xIni !== undefined ? { xIni: p.xIni + dx } : {}),
        ...(p.xFin !== undefined ? { xFin: p.xFin + dx } : {}),
        ...(p.yIni !== undefined ? { yIni: p.yIni + dy } : {}),
        ...(p.yFin !== undefined ? { yFin: p.yFin + dy } : {}),
      };
    case 'polygon':
      return {
        ...p,
        outer: p.outer.map(([x, y]) => [x + dx, y + dy]),
        ...(p.holes ? { holes: p.holes.map((h) => translateLoop2D(h, dx, dy)) } : {}),
      };
    case 'stadium':
      return {
        ...p,
        cx: p.cx + dx,
        cy: p.cy + dy,
      };
    case 'arc_band':
      return {
        ...p,
        cx: p.cx + dx,
        cy: p.cy + dy,
      };
  }
}

function translateSymbolicLine(s: SymbolicLine2D, dx: number, dy: number): SymbolicLine2D {
  if (s.kind === 'line') {
    return {
      ...s,
      x1: s.x1 + dx,
      y1: s.y1 + dy,
      x2: s.x2 + dx,
      y2: s.y2 + dy,
    };
  }
  return {
    ...s,
    cx: s.cx + dx,
    cy: s.cy + dy,
  };
}

function translateMepConnector(c: MepConnectorSpec, dx: number, dy: number): MepConnectorSpec {
  return {
    ...c,
    position: [c.position[0] + dx, c.position[1] + dy, c.position[2]],
  };
}

/**
 * Returns a new validated ModelIR shifted deterministically in XY so the requested
 * insertion point (`originMode`) coincides with `(0, 0, 0)`.
 * Also translates MEP connectors (`connectors`) along with geometry and symbolic lines.
 * Guaranteed idempotent: calling it twice with the same `originMode` produces identical coordinates.
 */
export function applyOriginMode(
  model: ModelIR,
  originMode: OriginMode = 'corner',
  frontSideLabel?: FrontSideLabel
): ModelIR {
  const effectiveFront: FrontSideLabel = frontSideLabel ?? model.frontSideLabel ?? '-Y';
  const refBounds = isDegenerateXY(model.activeBounds) ? model.fullBounds : model.activeBounds;
  const [dx, dy] = computeOriginOffset(refBounds, originMode, effectiveFront);

  const translatedPrimitives =
    dx === 0 && dy === 0
      ? model.primitives
      : model.primitives.map((p) => translatePrimitive(p, dx, dy));

  const translatedSymbolic =
    model.symbolicLines === undefined
      ? undefined
      : dx === 0 && dy === 0
        ? model.symbolicLines
        : model.symbolicLines.map((s) => translateSymbolicLine(s, dx, dy));

  const translatedConnectors =
    model.connectors === undefined
      ? undefined
      : dx === 0 && dy === 0
        ? model.connectors
        : model.connectors.map((c) => translateMepConnector(c, dx, dy));

  return validateModelIR({
    ...model,
    originMode,
    frontSideLabel: effectiveFront,
    primitives: translatedPrimitives,
    ...(translatedSymbolic !== undefined ? { symbolicLines: translatedSymbolic } : {}),
    ...(translatedConnectors !== undefined ? { connectors: translatedConnectors } : {}),
  });
}
