import { Bounds3D, Vec3 } from '../types';
import { computeInstanceSpatialFootprint, computeZIntervalOverlap, SpatialFootprint } from './geometry';
import {
  RoomEnvelopeSpec,
  RoomFurnitureInstanceSpec,
  RoomSnapConfig,
  RoomWallId,
  roundRoomMeters,
} from './schema';

export type SnapTargetKind =
  | 'wall'
  | 'corner'
  | 'furniture-abut'
  | 'furniture-align'
  | 'grid';

export interface SnapMatch {
  axis: 'x' | 'y';
  kind: SnapTargetKind;
  targetId: string;
  delta: number;
}

export interface SnapResult {
  position: Vec3;
  snappedX: SnapMatch | null;
  snappedY: SnapMatch | null;
  isCornerSnap: boolean;
  matches: SnapMatch[];
}

export interface SnapNeighborEntry {
  id: string;
  footprint: SpatialFootprint;
}

interface Candidate {
  priority: number; // lower is higher priority (wall=0, abut=1, align=2)
  kind: SnapTargetKind;
  targetId: string;
  delta: number;
  absDelta: number;
}

function pickBestCandidate(candidates: Candidate[]): Candidate | null {
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (Math.abs(a.absDelta - b.absDelta) > 0.015) {
      return a.absDelta - b.absDelta;
    }
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }
    return a.targetId.localeCompare(b.targetId);
  });
  return candidates[0];
}

/**
 * Deterministic magnetic snapping for placing/moving a furniture instance inside a room:
 * 1. Perimeter walls & room corners (flush zero-penetration alignment).
 * 2. Neighbor furniture edge-to-edge abutment & face alignment.
 * 3. Optional grid step fallback on unsnapped axes.
 */
export function computeSnappedPlacement(
  proposedPosition: Vec3,
  rotationDeg: number,
  localBounds: Bounds3D,
  envelope: RoomEnvelopeSpec,
  neighbors: readonly SnapNeighborEntry[],
  snapConfig: RoomSnapConfig
): SnapResult {
  if (!snapConfig.enabled) {
    const pos: Vec3 = [
      roundRoomMeters(proposedPosition[0]),
      roundRoomMeters(proposedPosition[1]),
      roundRoomMeters(Math.max(0, proposedPosition[2])),
    ];
    return {
      position: pos,
      snappedX: null,
      snappedY: null,
      isCornerSnap: false,
      matches: [],
    };
  }

  const fp = computeInstanceSpatialFootprint(
    { position: proposedPosition, rotationDeg },
    localBounds
  );
  const [minX, maxX, minY, maxY] = fp.aabb3d;

  const xCandidates: Candidate[] = [];
  const yCandidates: Candidate[] = [];

  // 1. Perimeter walls
  if (envelope.walls.west.enabled) {
    const dx = -minX;
    if (Math.abs(dx) <= snapConfig.wallThreshold) {
      xCandidates.push({
        priority: 0,
        kind: 'wall',
        targetId: 'west',
        delta: dx,
        absDelta: Math.abs(dx),
      });
    }
  }
  if (envelope.walls.east.enabled) {
    const dx = envelope.width - maxX;
    if (Math.abs(dx) <= snapConfig.wallThreshold) {
      xCandidates.push({
        priority: 0,
        kind: 'wall',
        targetId: 'east',
        delta: dx,
        absDelta: Math.abs(dx),
      });
    }
  }
  if (envelope.walls.south.enabled) {
    const dy = -minY;
    if (Math.abs(dy) <= snapConfig.wallThreshold) {
      yCandidates.push({
        priority: 0,
        kind: 'wall',
        targetId: 'south',
        delta: dy,
        absDelta: Math.abs(dy),
      });
    }
  }
  if (envelope.walls.north.enabled) {
    const dy = envelope.depth - maxY;
    if (Math.abs(dy) <= snapConfig.wallThreshold) {
      yCandidates.push({
        priority: 0,
        kind: 'wall',
        targetId: 'north',
        delta: dy,
        absDelta: Math.abs(dy),
      });
    }
  }

  // 2. Neighbor furniture abutment and parallel face alignment
  const alignThreshold = snapConfig.itemThreshold * 0.7;
  for (const neighbor of neighbors) {
    const nb = neighbor.footprint.aabb3d;
    if (computeZIntervalOverlap(fp.aabb3d, nb) <= 0.005) {
      continue;
    }
    const [oMinX, oMaxX, oMinY, oMaxY] = nb;

    const yOverlap = Math.min(maxY, oMaxY) - Math.max(minY, oMinY);
    const xOverlap = Math.min(maxX, oMaxX) - Math.max(minX, oMinX);

    if (yOverlap > 0.03) {
      const dxRight = oMaxX - minX;
      if (Math.abs(dxRight) <= snapConfig.itemThreshold) {
        xCandidates.push({
          priority: 1,
          kind: 'furniture-abut',
          targetId: neighbor.id,
          delta: dxRight,
          absDelta: Math.abs(dxRight),
        });
      }
      const dxLeft = oMinX - maxX;
      if (Math.abs(dxLeft) <= snapConfig.itemThreshold) {
        xCandidates.push({
          priority: 1,
          kind: 'furniture-abut',
          targetId: neighbor.id,
          delta: dxLeft,
          absDelta: Math.abs(dxLeft),
        });
      }
    }

    if (xOverlap > 0.03) {
      const dyNorth = oMaxY - minY;
      if (Math.abs(dyNorth) <= snapConfig.itemThreshold) {
        yCandidates.push({
          priority: 1,
          kind: 'furniture-abut',
          targetId: neighbor.id,
          delta: dyNorth,
          absDelta: Math.abs(dyNorth),
        });
      }
      const dySouth = oMinY - maxY;
      if (Math.abs(dySouth) <= snapConfig.itemThreshold) {
        yCandidates.push({
          priority: 1,
          kind: 'furniture-abut',
          targetId: neighbor.id,
          delta: dySouth,
          absDelta: Math.abs(dySouth),
        });
      }
    }

    // Face alignment (flush fronts/backs/sides across nearby furniture)
    const dxAlignMin = oMinX - minX;
    if (Math.abs(dxAlignMin) <= alignThreshold) {
      xCandidates.push({
        priority: 2,
        kind: 'furniture-align',
        targetId: neighbor.id,
        delta: dxAlignMin,
        absDelta: Math.abs(dxAlignMin),
      });
    }
    const dxAlignMax = oMaxX - maxX;
    if (Math.abs(dxAlignMax) <= alignThreshold) {
      xCandidates.push({
        priority: 2,
        kind: 'furniture-align',
        targetId: neighbor.id,
        delta: dxAlignMax,
        absDelta: Math.abs(dxAlignMax),
      });
    }
    const dyAlignMin = oMinY - minY;
    if (Math.abs(dyAlignMin) <= alignThreshold) {
      yCandidates.push({
        priority: 2,
        kind: 'furniture-align',
        targetId: neighbor.id,
        delta: dyAlignMin,
        absDelta: Math.abs(dyAlignMin),
      });
    }
    const dyAlignMax = oMaxY - maxY;
    if (Math.abs(dyAlignMax) <= alignThreshold) {
      yCandidates.push({
        priority: 2,
        kind: 'furniture-align',
        targetId: neighbor.id,
        delta: dyAlignMax,
        absDelta: Math.abs(dyAlignMax),
      });
    }
  }

  const bestX = pickBestCandidate(xCandidates);
  const bestY = pickBestCandidate(yCandidates);

  let nextX = proposedPosition[0];
  let nextY = proposedPosition[1];
  const nextZ = roundRoomMeters(Math.max(0, proposedPosition[2]));

  let snappedX: SnapMatch | null = null;
  let snappedY: SnapMatch | null = null;

  if (bestX) {
    nextX = roundRoomMeters(proposedPosition[0] + bestX.delta);
    snappedX = {
      axis: 'x',
      kind: bestX.kind,
      targetId: bestX.targetId,
      delta: roundRoomMeters(bestX.delta),
    };
  } else if (snapConfig.gridStep > 0) {
    const gridded = roundRoomMeters(
      Math.round(proposedPosition[0] / snapConfig.gridStep) * snapConfig.gridStep
    );
    nextX = gridded;
    if (Math.abs(gridded - proposedPosition[0]) > 1e-6) {
      snappedX = {
        axis: 'x',
        kind: 'grid',
        targetId: 'grid_x',
        delta: roundRoomMeters(gridded - proposedPosition[0]),
      };
    }
  }

  if (bestY) {
    nextY = roundRoomMeters(proposedPosition[1] + bestY.delta);
    snappedY = {
      axis: 'y',
      kind: bestY.kind,
      targetId: bestY.targetId,
      delta: roundRoomMeters(bestY.delta),
    };
  } else if (snapConfig.gridStep > 0) {
    const gridded = roundRoomMeters(
      Math.round(proposedPosition[1] / snapConfig.gridStep) * snapConfig.gridStep
    );
    nextY = gridded;
    if (Math.abs(gridded - proposedPosition[1]) > 1e-6) {
      snappedY = {
        axis: 'y',
        kind: 'grid',
        targetId: 'grid_y',
        delta: roundRoomMeters(gridded - proposedPosition[1]),
      };
    }
  }

  const isCornerSnap = snappedX?.kind === 'wall' && snappedY?.kind === 'wall';
  const matches: SnapMatch[] = [];
  if (isCornerSnap && snappedX && snappedY) {
    const cornerId = `${snappedY.targetId}_${snappedX.targetId}`;
    matches.push({ ...snappedX, kind: 'corner', targetId: cornerId });
    matches.push({ ...snappedY, kind: 'corner', targetId: cornerId });
  } else {
    if (snappedX && snappedX.kind !== 'grid') matches.push(snappedX);
    if (snappedY && snappedY.kind !== 'grid') matches.push(snappedY);
  }

  return {
    position: [roundRoomMeters(nextX), roundRoomMeters(nextY), nextZ],
    snappedX: isCornerSnap && snappedX ? { ...snappedX, kind: 'corner' } : snappedX,
    snappedY: isCornerSnap && snappedY ? { ...snappedY, kind: 'corner' } : snappedY,
    isCornerSnap,
    matches,
  };
}

/**
 * Deterministically aligns a furniture instance flush against a target perimeter wall.
 */
export function snapInstancePositionToWall(
  instance: Pick<RoomFurnitureInstanceSpec, 'position' | 'rotationDeg'>,
  localBounds: Bounds3D,
  envelope: RoomEnvelopeSpec,
  wall: RoomWallId
): Vec3 {
  const fp = computeInstanceSpatialFootprint(instance, localBounds);
  const [minX, maxX, minY, maxY] = fp.aabb3d;
  let [x, y, z] = instance.position;

  switch (wall) {
    case 'west':
      x += -minX;
      break;
    case 'east':
      x += envelope.width - maxX;
      break;
    case 'south':
      y += -minY;
      break;
    case 'north':
      y += envelope.depth - maxY;
      break;
  }

  return [roundRoomMeters(x), roundRoomMeters(y), roundRoomMeters(Math.max(0, z))];
}

export type RoomCornerId = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Deterministically aligns a furniture instance flush into one of the four room corners.
 */
export function snapInstancePositionToCorner(
  instance: Pick<RoomFurnitureInstanceSpec, 'position' | 'rotationDeg'>,
  localBounds: Bounds3D,
  envelope: RoomEnvelopeSpec,
  corner: RoomCornerId
): Vec3 {
  const wallY: RoomWallId = corner.startsWith('n') ? 'north' : 'south';
  const wallX: RoomWallId = corner.endsWith('w') ? 'west' : 'east';
  const afterY = snapInstancePositionToWall(instance, localBounds, envelope, wallY);
  return snapInstancePositionToWall(
    { position: afterY, rotationDeg: instance.rotationDeg },
    localBounds,
    envelope,
    wallX
  );
}

/**
 * Deterministically centers a furniture instance inside the room footprint.
 */
export function centerInstancePositionInRoom(
  instance: Pick<RoomFurnitureInstanceSpec, 'position' | 'rotationDeg'>,
  localBounds: Bounds3D,
  envelope: RoomEnvelopeSpec
): Vec3 {
  const fp = computeInstanceSpatialFootprint(instance, localBounds);
  const dx = envelope.width * 0.5 - fp.obb2d.center[0];
  const dy = envelope.depth * 0.5 - fp.obb2d.center[1];
  return [
    roundRoomMeters(instance.position[0] + dx),
    roundRoomMeters(instance.position[1] + dy),
    roundRoomMeters(Math.max(0, instance.position[2])),
  ];
}
