import { getTemplateById } from '../templates/catalog';
import { Bounds3D, Vec3 } from '../types';
import { evaluateRoomScene, RoomEvaluationResult, RoomTemplateResolver } from './analysis';
import {
  computeDoorAccessZone,
  computeDoorSwingGeometry,
  computeInstanceSpatialFootprint,
  computeZIntervalOverlap,
  DoorAccessZoneGeometry,
  DoorSwingGeometry,
  SpatialFootprint,
  testConvexPolygons2D,
} from './geometry';
import {
  DEFAULT_MIN_CIRCULATION_METERS,
  getWallLength,
  normalizeAngleDeg,
  RoomEnvelopeSpec,
  RoomFurnitureInstanceSpec,
  RoomOpeningSpec,
  RoomSceneSpecV1,
  RoomWallId,
  roundRoomMeters,
} from './schema';

export interface AutoLayoutMetrics {
  collisions: number;
  circulationIssues: number;
  isValid: boolean;
  windowConflicts: number;
}

export interface AutoLayoutResult {
  scene: RoomSceneSpecV1;
  before: AutoLayoutMetrics;
  after: AutoLayoutMetrics;
  beforeEvaluation: RoomEvaluationResult;
  afterEvaluation: RoomEvaluationResult;
  movedCount: number;
  improved: boolean;
}

const COLLISION_EPS = 0.002;
const CIRCULATION_FLUSH_TOLERANCE = 0.05;
const PEDESTRIAN_MIN_Z = 0.15;
const PEDESTRIAN_MAX_Z = 2.05;
const WINDOW_PROXIMITY_METERS = 0.12;
const FREESTANDING_TEMPLATES = new Set(['isla_cocina', 'mesa_reuniones', 'recepcion_curva']);

interface CompiledItemInfo {
  instance: RoomFurnitureInstanceSpec;
  localBounds: Bounds3D;
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  baseArea: number;
  maxSpan: number;
  height: number;
  originalIndex: number;
}

interface PlacedEntry {
  id: string;
  footprint: SpatialFootprint;
}

interface CandidatePlacement {
  position: Vec3;
  rotationDeg: number;
  wall: RoomWallId | null;
  isPreferredOrientation: boolean;
}

interface CandidateScore {
  hardCollisions: number;
  hardPenetration: number;
  doorAccessViolations: number;
  doorAccessPenetration: number;
  circulationViolations: number;
  circulationDeficit: number;
  windowConflicts: number;
  softPenalty: number;
}

function blocksPedestrianHeight(aabb: Bounds3D): boolean {
  return aabb[5] > PEDESTRIAN_MIN_Z && aabb[4] < PEDESTRIAN_MAX_Z;
}

function frontSideAngleDeg(side: '+Y' | '-Y' | '+X' | '-X'): number {
  switch (side) {
    case '+X':
      return 0;
    case '+Y':
      return 90;
    case '-X':
      return 180;
    case '-Y':
      return 270;
  }
}

function wallInwardAngleDeg(wall: RoomWallId): number {
  switch (wall) {
    case 'west':
      return 0;
    case 'south':
      return 90;
    case 'east':
      return 180;
    case 'north':
      return 270;
  }
}

/**
 * Computes the deterministic Z rotation (degrees) that places a furniture piece's
 * back against `wall` so its front (`frontSideLabel`) faces inward into the room.
 */
export function computePreferredWallRotationDeg(
  wall: RoomWallId,
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X'
): number {
  return normalizeAngleDeg(wallInwardAngleDeg(wall) - frontSideAngleDeg(frontSideLabel));
}

function doesFootprintConflictWithGlazing(
  footprint: SpatialFootprint,
  envelope: RoomEnvelopeSpec,
  opening: RoomOpeningSpec
): boolean {
  if (opening.kind !== 'window_opening') return false;
  if (!envelope.walls[opening.wall]?.enabled) return false;

  const [minX, maxX, minY, maxY, , maxZ] = footprint.aabb3d;
  // Low furniture that fits completely beneath the sill does not block glazing
  if (maxZ <= opening.sillHeight + 0.02) {
    return false;
  }

  const opStart = opening.offset;
  const opEnd = opening.offset + opening.width;

  switch (opening.wall) {
    case 'north': {
      const dist = envelope.depth - maxY;
      if (dist > WINDOW_PROXIMITY_METERS) return false;
      return Math.min(maxX, opEnd) - Math.max(minX, opStart) > 0.02;
    }
    case 'south': {
      const dist = minY;
      if (dist > WINDOW_PROXIMITY_METERS) return false;
      return Math.min(maxX, opEnd) - Math.max(minX, opStart) > 0.02;
    }
    case 'west': {
      const dist = minX;
      if (dist > WINDOW_PROXIMITY_METERS) return false;
      return Math.min(maxY, opEnd) - Math.max(minY, opStart) > 0.02;
    }
    case 'east': {
      const dist = envelope.width - maxX;
      if (dist > WINDOW_PROXIMITY_METERS) return false;
      return Math.min(maxY, opEnd) - Math.max(minY, opStart) > 0.02;
    }
  }
}

export function countRoomWindowConflicts(
  envelope: RoomEnvelopeSpec,
  footprints: readonly SpatialFootprint[]
): number {
  let count = 0;
  for (const opening of envelope.openings) {
    if (opening.kind !== 'window_opening') continue;
    for (const fp of footprints) {
      if (doesFootprintConflictWithGlazing(fp, envelope, opening)) {
        count += 1;
      }
    }
  }
  return count;
}

function compareScores(a: CandidateScore, b: CandidateScore): number {
  if (a.hardCollisions !== b.hardCollisions) return a.hardCollisions - b.hardCollisions;
  if (Math.abs(a.hardPenetration - b.hardPenetration) > 1e-4) {
    return a.hardPenetration - b.hardPenetration;
  }
  if (a.doorAccessViolations !== b.doorAccessViolations) {
    return a.doorAccessViolations - b.doorAccessViolations;
  }
  if (Math.abs(a.doorAccessPenetration - b.doorAccessPenetration) > 1e-4) {
    return a.doorAccessPenetration - b.doorAccessPenetration;
  }
  if (a.circulationViolations !== b.circulationViolations) {
    return a.circulationViolations - b.circulationViolations;
  }
  if (Math.abs(a.circulationDeficit - b.circulationDeficit) > 1e-4) {
    return a.circulationDeficit - b.circulationDeficit;
  }
  if (a.windowConflicts !== b.windowConflicts) return a.windowConflicts - b.windowConflicts;
  return a.softPenalty - b.softPenalty;
}

function scoreCandidate(
  candidate: CandidatePlacement,
  item: CompiledItemInfo,
  envelope: RoomEnvelopeSpec,
  doorSwings: readonly DoorSwingGeometry[],
  doorAccessZones: readonly DoorAccessZoneGeometry[],
  placed: readonly PlacedEntry[],
  minCirc: number,
  preferInterior: boolean
): CandidateScore {
  const fp = computeInstanceSpatialFootprint(
    { position: candidate.position, rotationDeg: candidate.rotationDeg },
    item.localBounds
  );
  const [minX, maxX, minY, maxY, , maxZ] = fp.aabb3d;

  let hardCollisions = 0;
  let hardPenetration = 0;
  let doorAccessViolations = 0;
  let doorAccessPenetration = 0;
  let circulationViolations = 0;
  let circulationDeficit = 0;
  let windowConflicts = 0;

  // 1. Perimeter walls & ceiling
  const wallGaps: Array<{ wall: RoomWallId; overflow: number; gap: number }> = [
    { wall: 'west', overflow: -minX, gap: minX },
    { wall: 'east', overflow: maxX - envelope.width, gap: envelope.width - maxX },
    { wall: 'south', overflow: -minY, gap: minY },
    { wall: 'north', overflow: maxY - envelope.depth, gap: envelope.depth - maxY },
  ];

  const isPedestrian = blocksPedestrianHeight(fp.aabb3d);
  for (const wg of wallGaps) {
    if (!envelope.walls[wg.wall]?.enabled) continue;
    if (wg.overflow > COLLISION_EPS) {
      hardCollisions += 1;
      hardPenetration += wg.overflow;
    } else if (
      isPedestrian &&
      wg.gap > CIRCULATION_FLUSH_TOLERANCE &&
      wg.gap < minCirc - COLLISION_EPS
    ) {
      circulationViolations += 1;
      circulationDeficit += minCirc - wg.gap;
    }
  }

  if (maxZ > envelope.ceilingHeight + COLLISION_EPS) {
    hardCollisions += 1;
    hardPenetration += maxZ - envelope.ceilingHeight;
  }

  // 2. Door swings & door access clearance zones
  for (let i = 0; i < doorSwings.length; i++) {
    const swing = doorSwings[i];
    const doorZBounds: Bounds3D = [0, 0, 0, 0, 0, swing.height];
    if (computeZIntervalOverlap(fp.aabb3d, doorZBounds) <= COLLISION_EPS) continue;

    const swingSat = testConvexPolygons2D(fp.obb2d.corners, swing.sectorPolygon);
    if (swingSat.intersects && swingSat.penetrationMeters > COLLISION_EPS) {
      hardCollisions += 1;
      hardPenetration += swingSat.penetrationMeters;
      continue;
    }

    const accessZone = doorAccessZones[i];
    if (accessZone) {
      const accessSat = testConvexPolygons2D(fp.obb2d.corners, accessZone.polygon);
      if (accessSat.intersects && accessSat.penetrationMeters > COLLISION_EPS) {
        doorAccessViolations += 1;
        doorAccessPenetration += accessSat.penetrationMeters;
      }
    }
  }

  // 3. Already-placed furniture items
  for (const other of placed) {
    const sat = testConvexPolygons2D(fp.obb2d.corners, other.footprint.obb2d.corners);
    const zOverlap = computeZIntervalOverlap(fp.aabb3d, other.footprint.aabb3d);

    if (sat.intersects && sat.penetrationMeters > COLLISION_EPS && zOverlap > COLLISION_EPS) {
      hardCollisions += 1;
      hardPenetration += sat.penetrationMeters;
    } else if (
      !sat.intersects &&
      isPedestrian &&
      blocksPedestrianHeight(other.footprint.aabb3d) &&
      sat.distanceMeters > CIRCULATION_FLUSH_TOLERANCE &&
      sat.distanceMeters < minCirc - COLLISION_EPS
    ) {
      circulationViolations += 1;
      circulationDeficit += minCirc - sat.distanceMeters;
    }
  }

  // 4. Glazing / window obstructions
  for (const op of envelope.openings) {
    if (doesFootprintConflictWithGlazing(fp, envelope, op)) {
      windowConflicts += 1;
    }
  }

  // 5. Soft architectural preference score (lower is better)
  let softPenalty = 0;
  const isFreestandingTemplate = FREESTANDING_TEMPLATES.has(item.instance.templateId);
  if (candidate.wall === null) {
    softPenalty += preferInterior && isFreestandingTemplate ? 0.1 : isFreestandingTemplate ? 0.8 : 2.5;
  } else if (preferInterior && isFreestandingTemplate) {
    softPenalty += 0.6;
  }
  if (!candidate.isPreferredOrientation) {
    softPenalty += 1.4;
  }

  // Gently prefer keeping items reasonably close to original placement when scores tie
  const dxOrig = candidate.position[0] - item.instance.position[0];
  const dyOrig = candidate.position[1] - item.instance.position[1];
  softPenalty += Math.hypot(dxOrig, dyOrig) * 0.04;

  // Prefer keeping central room area clear for wall-hugging items
  if (candidate.wall !== null) {
    const centerDist = Math.hypot(
      fp.obb2d.center[0] - envelope.width * 0.5,
      fp.obb2d.center[1] - envelope.depth * 0.5
    );
    softPenalty -= centerDist * 0.02;
  }

  return {
    hardCollisions,
    hardPenetration: roundRoomMeters(hardPenetration),
    doorAccessViolations,
    doorAccessPenetration: roundRoomMeters(doorAccessPenetration),
    circulationViolations,
    circulationDeficit: roundRoomMeters(circulationDeficit),
    windowConflicts,
    softPenalty: roundRoomMeters(softPenalty),
  };
}

function generateCandidatesForItem(
  item: CompiledItemInfo,
  envelope: RoomEnvelopeSpec,
  doorSwings: readonly DoorSwingGeometry[],
  placed: readonly PlacedEntry[],
  minCirc: number,
  wallOrder: readonly RoomWallId[]
): CandidatePlacement[] {
  const candidates: CandidatePlacement[] = [];
  const seenKeys = new Set<string>();
  const z = roundRoomMeters(Math.max(0, item.instance.position[2]));

  const pushCandidate = (
    x: number,
    y: number,
    rotationDeg: number,
    wall: RoomWallId | null,
    isPreferredOrientation: boolean
  ) => {
    const rx = roundRoomMeters(x);
    const ry = roundRoomMeters(y);
    const rot = normalizeAngleDeg(rotationDeg);
    const key = `${Math.round(rx * 200)}:${Math.round(ry * 200)}:${Math.round(rot)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    candidates.push({
      position: [rx, ry, z],
      rotationDeg: rot,
      wall,
      isPreferredOrientation,
    });
  };

  // A. Perimeter wall-aligned placements
  for (const wall of wallOrder) {
    if (!envelope.walls[wall]?.enabled) continue;
    const isHorizontal = wall === 'north' || wall === 'south';
    const wallLen = getWallLength(envelope, wall);

    const prefRot = computePreferredWallRotationDeg(wall, item.frontSideLabel);
    const altRot = normalizeAngleDeg(prefRot + 90);
    const rotations = prefRot === altRot ? [prefRot] : [prefRot, altRot];

    for (let rIdx = 0; rIdx < rotations.length; rIdx++) {
      const rot = rotations[rIdx];
      const zeroFp = computeInstanceSpatialFootprint(
        { position: [0, 0, z], rotationDeg: rot },
        item.localBounds
      );
      const [bMinX, bMaxX, bMinY, bMaxY] = zeroFp.aabb3d;
      const itemSpan = isHorizontal ? bMaxX - bMinX : bMaxY - bMinY;
      const tOffset = isHorizontal ? bMinX : bMinY;

      const maxTStart = wallLen - itemSpan;
      if (maxTStart < -COLLISION_EPS) continue;
      const safeMaxT = Math.max(0, maxTStart);

      const normalCoord =
        wall === 'north'
          ? envelope.depth - bMaxY
          : wall === 'south'
            ? -bMinY
            : wall === 'west'
              ? -bMinX
              : envelope.width - bMaxX;

      const tAnchors = new Set<number>();
      const addT = (tVal: number) => {
        if (!Number.isFinite(tVal)) return;
        const clamped = Math.max(0, Math.min(safeMaxT, tVal));
        tAnchors.add(roundRoomMeters(clamped));
      };

      // Exact corners, minCirc insets, wall center
      addT(0);
      addT(safeMaxT);
      addT(safeMaxT * 0.5);
      if (safeMaxT >= minCirc) {
        addT(minCirc);
        addT(safeMaxT - minCirc);
      }

      // Opening-aware anchors on this wall
      for (const op of envelope.openings) {
        if (op.wall !== wall) continue;
        addT(op.offset - itemSpan);
        addT(op.offset - itemSpan - 0.05);
        addT(op.offset + op.width);
        addT(op.offset + op.width + 0.05);
        if (op.kind === 'door') {
          addT(op.offset - itemSpan - minCirc);
          addT(op.offset + op.width + minCirc);
        }
      }

      // Door swing clearance anchors projected onto this wall
      for (const swing of doorSwings) {
        const [sMinX, sMaxX, sMinY, sMaxY] = swing.bounds2d;
        const sMin = isHorizontal ? sMinX : sMinY;
        const sMax = isHorizontal ? sMaxX : sMaxY;
        addT(sMin - itemSpan - 0.05);
        addT(sMax + 0.05);
      }

      // Abutment & minCirc spacing relative to already-placed items
      for (const other of placed) {
        const [oMinX, oMaxX, oMinY, oMaxY] = other.footprint.aabb3d;
        const oMin = isHorizontal ? oMinX : oMinY;
        const oMax = isHorizontal ? oMaxX : oMaxY;
        addT(oMin - itemSpan);
        addT(oMax);
        addT(oMin - itemSpan - minCirc);
        addT(oMax + minCirc);
      }

      // Deterministic tangent sweep every 0.20 m
      const step = Math.max(0.15, Math.min(0.25, safeMaxT / 14 || 0.2));
      for (let t = 0; t <= safeMaxT + 1e-4; t += step) {
        addT(t);
      }

      const sortedT = Array.from(tAnchors).sort((a, b) => a - b);
      for (const tStart of sortedT) {
        const posT = tStart - tOffset;
        if (isHorizontal) {
          pushCandidate(posT, normalCoord, rot, wall, rIdx === 0);
        } else {
          pushCandidate(normalCoord, posT, rot, wall, rIdx === 0);
        }
      }
    }
  }

  // B. Interior / freestanding candidates (for islands, conference tables, or full walls)
  const interiorRots = [0, 90, 180, 270];
  for (const rot of interiorRots) {
    const zeroFp = computeInstanceSpatialFootprint(
      { position: [0, 0, z], rotationDeg: rot },
      item.localBounds
    );
    const [bMinX, bMaxX, bMinY, bMaxY] = zeroFp.aabb3d;
    const itemW = bMaxX - bMinX;
    const itemD = bMaxY - bMinY;

    // Room center always considered as fallback
    const centerX = (envelope.width - itemW) * 0.5 - bMinX;
    const centerY = (envelope.depth - itemD) * 0.5 - bMinY;
    pushCandidate(centerX, centerY, rot, null, rot === 0 || rot === 180);

    const safeMinX = minCirc;
    const safeMaxX = envelope.width - minCirc - itemW;
    const safeMinY = minCirc;
    const safeMaxY = envelope.depth - minCirc - itemD;

    if (safeMaxX >= safeMinX - COLLISION_EPS && safeMaxY >= safeMinY - COLLISION_EPS) {
      const clampedMaxX = Math.max(safeMinX, safeMaxX);
      const clampedMaxY = Math.max(safeMinY, safeMaxY);
      const gridN = 4;
      for (let ix = 0; ix <= gridN; ix++) {
        const xMinEdge = safeMinX + ((clampedMaxX - safeMinX) * ix) / gridN;
        for (let iy = 0; iy <= gridN; iy++) {
          const yMinEdge = safeMinY + ((clampedMaxY - safeMinY) * iy) / gridN;
          pushCandidate(
            xMinEdge - bMinX,
            yMinEdge - bMinY,
            rot,
            null,
            rot === 0 || rot === 180
          );
        }
      }
    }
  }

  return candidates;
}

interface LayoutStrategy {
  name: string;
  order: (items: readonly CompiledItemInfo[]) => CompiledItemInfo[];
  wallOrder: readonly RoomWallId[];
  preferInterior: boolean;
}

const LAYOUT_STRATEGIES: readonly LayoutStrategy[] = [
  {
    name: 'area-desc-nwes',
    order: (items) =>
      [...items].sort(
        (a, b) =>
          b.baseArea - a.baseArea ||
          b.height - a.height ||
          a.instance.id.localeCompare(b.instance.id)
      ),
    wallOrder: ['north', 'west', 'east', 'south'],
    preferInterior: false,
  },
  {
    name: 'area-desc-nesw-island',
    order: (items) =>
      [...items].sort(
        (a, b) =>
          b.baseArea - a.baseArea ||
          b.height - a.height ||
          a.instance.id.localeCompare(b.instance.id)
      ),
    wallOrder: ['north', 'east', 'west', 'south'],
    preferInterior: true,
  },
  {
    name: 'span-desc-wnes',
    order: (items) =>
      [...items].sort(
        (a, b) =>
          b.maxSpan - a.maxSpan ||
          b.baseArea - a.baseArea ||
          a.instance.id.localeCompare(b.instance.id)
      ),
    wallOrder: ['west', 'north', 'east', 'south'],
    preferInterior: false,
  },
  {
    name: 'height-desc-enws',
    order: (items) =>
      [...items].sort(
        (a, b) =>
          b.height - a.height ||
          b.baseArea - a.baseArea ||
          a.instance.id.localeCompare(b.instance.id)
      ),
    wallOrder: ['east', 'north', 'west', 'south'],
    preferInterior: true,
  },
  {
    name: 'original-order-nwes',
    order: (items) => [...items].sort((a, b) => a.originalIndex - b.originalIndex),
    wallOrder: ['north', 'west', 'south', 'east'],
    preferInterior: false,
  },
];

function runLayoutStrategy(
  scene: RoomSceneSpecV1,
  lockedItems: readonly CompiledItemInfo[],
  movableItems: readonly CompiledItemInfo[],
  doorSwings: readonly DoorSwingGeometry[],
  doorAccessZones: readonly DoorAccessZoneGeometry[],
  minCirc: number,
  strategy: LayoutStrategy
): RoomSceneSpecV1 {
  const placed: PlacedEntry[] = lockedItems.map((item) => ({
    id: item.instance.id,
    footprint: computeInstanceSpatialFootprint(item.instance, item.localBounds),
  }));

  const updatedById = new Map<string, { position: Vec3; rotationDeg: number }>();
  const orderedMovable = strategy.order(movableItems);

  for (const item of orderedMovable) {
    const candidates = generateCandidatesForItem(
      item,
      scene.envelope,
      doorSwings,
      placed,
      minCirc,
      strategy.wallOrder
    );

    let bestCandidate: CandidatePlacement | null = null;
    let bestScore: CandidateScore | null = null;

    for (const candidate of candidates) {
      const score = scoreCandidate(
        candidate,
        item,
        scene.envelope,
        doorSwings,
        doorAccessZones,
        placed,
        minCirc,
        strategy.preferInterior
      );
      if (!bestScore || compareScores(score, bestScore) < 0) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }

    const chosenPos = bestCandidate ? bestCandidate.position : item.instance.position;
    const chosenRot = bestCandidate ? bestCandidate.rotationDeg : item.instance.rotationDeg;

    updatedById.set(item.instance.id, {
      position: chosenPos,
      rotationDeg: chosenRot,
    });
    placed.push({
      id: item.instance.id,
      footprint: computeInstanceSpatialFootprint(
        { position: chosenPos, rotationDeg: chosenRot },
        item.localBounds
      ),
    });
  }

  return {
    ...scene,
    instances: scene.instances.map((inst) => {
      const updated = updatedById.get(inst.id);
      if (!updated) return inst;
      return {
        ...inst,
        position: updated.position,
        rotationDeg: updated.rotationDeg,
      };
    }),
  };
}

function buildMetrics(
  envelope: RoomEnvelopeSpec,
  evaluation: RoomEvaluationResult
): AutoLayoutMetrics {
  const windowConflicts = countRoomWindowConflicts(
    envelope,
    evaluation.instances.map((i) => i.footprint)
  );
  return {
    collisions: evaluation.collisions.length,
    circulationIssues: evaluation.circulationIssues.length,
    isValid: evaluation.isValid,
    windowConflicts,
  };
}

function compareLayoutEvaluations(
  aMetrics: AutoLayoutMetrics,
  aEval: RoomEvaluationResult,
  bMetrics: AutoLayoutMetrics,
  bEval: RoomEvaluationResult
): number {
  if (aMetrics.collisions !== bMetrics.collisions) {
    return aMetrics.collisions - bMetrics.collisions;
  }
  const aPen = aEval.collisions.reduce((s, c) => s + c.penetrationMeters, 0);
  const bPen = bEval.collisions.reduce((s, c) => s + c.penetrationMeters, 0);
  if (Math.abs(aPen - bPen) > 1e-4) {
    return aPen - bPen;
  }
  if (aMetrics.circulationIssues !== bMetrics.circulationIssues) {
    return aMetrics.circulationIssues - bMetrics.circulationIssues;
  }
  if (aMetrics.windowConflicts !== bMetrics.windowConflicts) {
    return aMetrics.windowConflicts - bMetrics.windowConflicts;
  }
  return 0;
}

function countMovedInstances(
  before: readonly RoomFurnitureInstanceSpec[],
  after: readonly RoomFurnitureInstanceSpec[]
): number {
  let moved = 0;
  for (let i = 0; i < before.length; i++) {
    const a = before[i];
    const b = after[i];
    if (!b) continue;
    const posChanged =
      Math.abs(a.position[0] - b.position[0]) > 0.005 ||
      Math.abs(a.position[1] - b.position[1]) > 0.005 ||
      Math.abs(a.position[2] - b.position[2]) > 0.005;
    const rotChanged = Math.abs(normalizeAngleDeg(a.rotationDeg) - normalizeAngleDeg(b.rotationDeg)) > 0.5;
    if (posChanged || rotChanged) {
      moved += 1;
    }
  }
  return moved;
}

/**
 * 100% offline, deterministic room furniture auto-layout engine (zero AI/LLM, zero randomness).
 * Rearranges unlocked furniture instances against clear walls (or balanced interior island spots),
 * avoiding doors, door swing arcs, glazing sills, room bounds, and tight clearances (< minCirculationMeters).
 */
export function autoLayoutRoomScene(
  scene: RoomSceneSpecV1,
  resolveTemplate: RoomTemplateResolver = (id) => getTemplateById(id)
): AutoLayoutResult {
  const beforeEvaluation = evaluateRoomScene(scene, resolveTemplate);
  const before = buildMetrics(scene.envelope, beforeEvaluation);

  if (scene.instances.length === 0) {
    return {
      scene,
      before,
      after: before,
      beforeEvaluation,
      afterEvaluation: beforeEvaluation,
      movedCount: 0,
      improved: false,
    };
  }

  const minCirc =
    Number.isFinite(scene.minCirculationMeters) && scene.minCirculationMeters > 0
      ? scene.minCirculationMeters
      : DEFAULT_MIN_CIRCULATION_METERS;

  const doorSwings: DoorSwingGeometry[] = [];
  const doorAccessZones: DoorAccessZoneGeometry[] = [];
  for (const opening of scene.envelope.openings) {
    if (!scene.envelope.walls[opening.wall]?.enabled) continue;
    const swing = computeDoorSwingGeometry(scene.envelope, opening);
    if (!swing) continue;
    const zone = computeDoorAccessZone(scene.envelope, opening, minCirc);
    if (!zone) continue;
    doorSwings.push(swing);
    doorAccessZones.push(zone);
  }

  const compiledItems: CompiledItemInfo[] = beforeEvaluation.instances.map((ev, index) => ({
    instance: ev.instance,
    localBounds: ev.footprint.localBounds,
    frontSideLabel: ev.template?.viewportHint.frontSideLabel ?? '-Y',
    baseArea: ev.footprint.width * ev.footprint.depth,
    maxSpan: Math.max(ev.footprint.width, ev.footprint.depth),
    height: ev.footprint.height,
    originalIndex: index,
  }));

  const lockedItems = compiledItems.filter((item) => item.instance.locked === true);
  const movableItems = compiledItems.filter((item) => item.instance.locked !== true);

  if (movableItems.length === 0) {
    return {
      scene,
      before,
      after: before,
      beforeEvaluation,
      afterEvaluation: beforeEvaluation,
      movedCount: 0,
      improved: false,
    };
  }

  let bestScene: RoomSceneSpecV1 | null = null;
  let bestEval: RoomEvaluationResult | null = null;
  let bestMetrics: AutoLayoutMetrics | null = null;

  for (const strategy of LAYOUT_STRATEGIES) {
    const candidateScene = runLayoutStrategy(
      scene,
      lockedItems,
      movableItems,
      doorSwings,
      doorAccessZones,
      minCirc,
      strategy
    );
    const candidateEval = evaluateRoomScene(candidateScene, resolveTemplate);
    const candidateMetrics = buildMetrics(candidateScene.envelope, candidateEval);

    if (
      !bestMetrics ||
      !bestEval ||
      compareLayoutEvaluations(candidateMetrics, candidateEval, bestMetrics, bestEval) < 0
    ) {
      bestScene = candidateScene;
      bestEval = candidateEval;
      bestMetrics = candidateMetrics;
    }

    // Early deterministic exit as soon as we achieve a completely clean layout
    if (
      candidateMetrics.collisions === 0 &&
      candidateMetrics.circulationIssues === 0 &&
      candidateMetrics.windowConflicts === 0
    ) {
      break;
    }
  }

  // Never make the spatial quality strictly worse than the input layout
  if (
    !bestScene ||
    !bestEval ||
    !bestMetrics ||
    compareLayoutEvaluations(bestMetrics, bestEval, before, beforeEvaluation) > 0
  ) {
    return {
      scene,
      before,
      after: before,
      beforeEvaluation,
      afterEvaluation: beforeEvaluation,
      movedCount: 0,
      improved: false,
    };
  }

  const movedCount = countMovedInstances(scene.instances, bestScene.instances);
  const improved =
    bestMetrics.collisions < before.collisions ||
    bestMetrics.circulationIssues < before.circulationIssues ||
    bestMetrics.windowConflicts < before.windowConflicts;

  return {
    scene: bestScene,
    before,
    after: bestMetrics,
    beforeEvaluation,
    afterEvaluation: bestEval,
    movedCount,
    improved,
  };
}
