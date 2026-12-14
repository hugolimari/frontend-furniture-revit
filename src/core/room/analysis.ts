import { applyOriginMode } from '../geometry/origin';
import { getTemplateById } from '../templates/catalog';
import {
  Bounds3D,
  MaterialSpec,
  ModelIR,
  ParamValue,
  TemplateDefinition,
  Vec3,
} from '../types';
import {
  computeDoorAccessZone,
  computeDoorSwingGeometry,
  computeInstanceSpatialFootprint,
  computeRoomWallGeometry,
  computeZIntervalOverlap,
  DoorSwingGeometry,
  OpeningWorldFrame3D,
  SpatialFootprint,
  testConvexPolygons2D,
  WallSolidBox3D,
} from './geometry';
import {
  DEFAULT_MIN_CIRCULATION_METERS,
  RoomEnvelopeSpec,
  RoomFurnitureInstanceSpec,
  RoomSceneSpecV1,
  RoomWallId,
  roundRoomMeters,
} from './schema';

export type RoomTemplateResolver = (templateId: string) => TemplateDefinition | undefined;

export interface RoomInstanceEvaluation {
  instance: RoomFurnitureInstanceSpec;
  template: TemplateDefinition | null;
  model: ModelIR | null;
  resolvedParams: Record<string, ParamValue>;
  footprint: SpatialFootprint;
  hasCollision: boolean;
  hasCirculationIssue: boolean;
  buildError?: string;
}

export type RoomCollisionKind =
  | 'furniture-furniture'
  | 'furniture-wall'
  | 'furniture-door-swing'
  | 'furniture-ceiling';

export interface RoomCollisionIssue {
  id: string;
  kind: RoomCollisionKind;
  instanceIds: string[];
  wallId?: RoomWallId;
  openingId?: string;
  penetrationMeters: number;
  point: Vec3;
}

export type RoomCirculationKind =
  | 'furniture-furniture'
  | 'furniture-wall'
  | 'door-clearance';

export interface RoomCirculationIssue {
  id: string;
  kind: RoomCirculationKind;
  instanceIds: string[];
  wallId?: RoomWallId;
  openingId?: string;
  clearanceMeters: number;
  requiredMeters: number;
  segmentStart: Vec3;
  segmentEnd: Vec3;
}

export interface RoomClearanceDimension {
  id: string;
  kind: 'wall' | 'furniture';
  sourceInstanceId: string;
  targetId: string;
  distanceMeters: number;
  from: Vec3;
  to: Vec3;
  isTight: boolean;
}

export interface RoomEvaluationResult {
  roomBounds: Bounds3D;
  floorAreaM2: number;
  occupiedAreaM2: number;
  freeAreaM2: number;
  occupancyPct: number;
  instances: RoomInstanceEvaluation[];
  doorSwings: DoorSwingGeometry[];
  wallBoxes: WallSolidBox3D[];
  openingFrames: OpeningWorldFrame3D[];
  collisions: RoomCollisionIssue[];
  circulationIssues: RoomCirculationIssue[];
  isValid: boolean;
  collidingInstanceIds: string[];
  circulationInstanceIds: string[];
  collidingDoorOpeningIds: string[];
}

const COLLISION_EPS = 0.002; // 2 mm penetration tolerance
const CIRCULATION_FLUSH_TOLERANCE = 0.05; // <= 5 cm treated as flush placement against wall/neighbor
const PEDESTRIAN_MIN_Z = 0.15;
const PEDESTRIAN_MAX_Z = 2.05;

function buildInstanceMaterialsMap(
  template: TemplateDefinition,
  instance: RoomFurnitureInstanceSpec
): Record<string, MaterialSpec> {
  const map: Record<string, MaterialSpec> = {};
  for (const def of template.defaultMaterials) {
    const rgbOverride = instance.materials?.[def.id];
    const finOverride = instance.materialFinishes?.[def.id];
    map[def.id] = {
      ...def,
      rgb: rgbOverride ? ([...rgbOverride] as [number, number, number]) : def.rgb,
      shininess: finOverride?.shininess ?? def.shininess,
      smoothness: finOverride?.smoothness ?? def.smoothness,
    };
  }
  return map;
}

function buildDefaultParamsMap(template: TemplateDefinition): Record<string, ParamValue> {
  const raw: Record<string, ParamValue> = {};
  for (const p of template.params) {
    raw[p.id] = p.defaultValue;
  }
  return raw;
}

function compileInstanceModel(
  instance: RoomFurnitureInstanceSpec,
  resolveTemplate: RoomTemplateResolver
): RoomInstanceEvaluation {
  const template = resolveTemplate(instance.templateId) ?? null;
  if (!template) {
    const fallbackBounds: Bounds3D = [-0.4, 0.4, -0.3, 0.3, 0, 0.8];
    return {
      instance,
      template: null,
      model: null,
      resolvedParams: {},
      footprint: computeInstanceSpatialFootprint(instance, fallbackBounds),
      hasCollision: false,
      hasCirculationIssue: false,
      buildError: `Template "${instance.templateId}" not found.`,
    };
  }

  const mergedRaw: Record<string, ParamValue> = {
    ...buildDefaultParamsMap(template),
    ...instance.params,
  };
  const matsMap = buildInstanceMaterialsMap(template, instance);
  const category = instance.categoryOverride ?? template.defaultCategory;
  const originMode = instance.originMode ?? 'center';

  try {
    const { resolved } = template.resolveParams(mergedRaw);
    const rawModel = template.buildModel(resolved, matsMap, category);
    const aligned = applyOriginMode(rawModel, originMode, template.viewportHint.frontSideLabel);
    const refBounds = aligned.activeBounds;
    return {
      instance,
      template,
      model: aligned,
      resolvedParams: resolved,
      footprint: computeInstanceSpatialFootprint(instance, refBounds),
      hasCollision: false,
      hasCirculationIssue: false,
    };
  } catch (err) {
    // Graceful fallback to template default params so a bad override never crashes the room scene
    try {
      const defaults = buildDefaultParamsMap(template);
      const { resolved } = template.resolveParams(defaults);
      const rawModel = template.buildModel(resolved, matsMap, category);
      const aligned = applyOriginMode(rawModel, originMode, template.viewportHint.frontSideLabel);
      return {
        instance,
        template,
        model: aligned,
        resolvedParams: resolved,
        footprint: computeInstanceSpatialFootprint(instance, aligned.activeBounds),
        hasCollision: false,
        hasCirculationIssue: false,
        buildError: err instanceof Error ? err.message : String(err),
      };
    } catch (fallbackErr) {
      const fallbackBounds: Bounds3D = [-0.4, 0.4, -0.3, 0.3, 0, 0.8];
      return {
        instance,
        template,
        model: null,
        resolvedParams: {},
        footprint: computeInstanceSpatialFootprint(instance, fallbackBounds),
        hasCollision: false,
        hasCirculationIssue: false,
        buildError: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
      };
    }
  }
}

function blocksPedestrianHeight(aabb: Bounds3D): boolean {
  return aabb[5] > PEDESTRIAN_MIN_Z && aabb[4] < PEDESTRIAN_MAX_Z;
}

/**
 * Evaluates a full `RoomSceneSpecV1`:
 * - Compiles every native or custom furniture instance into validated `ModelIR` + exact OBB2D/AABB3D.
 * - Computes wall solids with pierced doors/glazing and 2D/3D door swing geometries.
 * - Detects live collisions (furniture-furniture, furniture-wall, furniture-ceiling, furniture-door-swing).
 * - Validates minimum clear circulation widths (`< minCirculationMeters`, default `0.90 m`).
 */
export function evaluateRoomScene(
  scene: RoomSceneSpecV1,
  resolveTemplate: RoomTemplateResolver = (id) => getTemplateById(id)
): RoomEvaluationResult {
  const { envelope } = scene;
  const minCirc =
    Number.isFinite(scene.minCirculationMeters) && scene.minCirculationMeters > 0
      ? scene.minCirculationMeters
      : DEFAULT_MIN_CIRCULATION_METERS;

  const { wallBoxes, openingFrames } = computeRoomWallGeometry(envelope);

  const doorSwings: DoorSwingGeometry[] = [];
  for (const opening of envelope.openings) {
    if (!envelope.walls[opening.wall]?.enabled) continue;
    const swing = computeDoorSwingGeometry(envelope, opening);
    if (swing) doorSwings.push(swing);
  }

  const instances = scene.instances.map((inst) => compileInstanceModel(inst, resolveTemplate));

  const collisions: RoomCollisionIssue[] = [];
  const circulationIssues: RoomCirculationIssue[] = [];
  const collidingSet = new Set<string>();
  const circulationSet = new Set<string>();
  const collidingDoorsSet = new Set<string>();

  // 1. Furniture <-> Wall & Ceiling collisions + Furniture <-> Wall circulation checks
  for (const item of instances) {
    const [minX, maxX, minY, maxY, minZ, maxZ] = item.footprint.aabb3d;
    const cx = item.footprint.obb2d.center[0];
    const cy = item.footprint.obb2d.center[1];
    const midZ = roundRoomMeters((minZ + maxZ) * 0.5);

    const wallChecks: Array<{
      wall: RoomWallId;
      overflow: number;
      gap: number;
      contactPoint: Vec3;
      segStart: Vec3;
      segEnd: Vec3;
    }> = [
      {
        wall: 'west',
        overflow: -minX,
        gap: minX,
        contactPoint: [0, cy, midZ],
        segStart: [0, cy, 0.03],
        segEnd: [minX, cy, 0.03],
      },
      {
        wall: 'east',
        overflow: maxX - envelope.width,
        gap: envelope.width - maxX,
        contactPoint: [envelope.width, cy, midZ],
        segStart: [maxX, cy, 0.03],
        segEnd: [envelope.width, cy, 0.03],
      },
      {
        wall: 'south',
        overflow: -minY,
        gap: minY,
        contactPoint: [cx, 0, midZ],
        segStart: [cx, 0, 0.03],
        segEnd: [cx, minY, 0.03],
      },
      {
        wall: 'north',
        overflow: maxY - envelope.depth,
        gap: envelope.depth - maxY,
        contactPoint: [cx, envelope.depth, midZ],
        segStart: [cx, maxY, 0.03],
        segEnd: [cx, envelope.depth, 0.03],
      },
    ];

    for (const check of wallChecks) {
      if (!envelope.walls[check.wall]?.enabled) continue;

      if (check.overflow > COLLISION_EPS) {
        collidingSet.add(item.instance.id);
        collisions.push({
          id: `col_wall_${item.instance.id}_${check.wall}`,
          kind: 'furniture-wall',
          instanceIds: [item.instance.id],
          wallId: check.wall,
          penetrationMeters: roundRoomMeters(check.overflow),
          point: check.contactPoint,
        });
      } else if (
        blocksPedestrianHeight(item.footprint.aabb3d) &&
        check.gap > CIRCULATION_FLUSH_TOLERANCE &&
        check.gap < minCirc - COLLISION_EPS
      ) {
        circulationSet.add(item.instance.id);
        circulationIssues.push({
          id: `circ_wall_${item.instance.id}_${check.wall}`,
          kind: 'furniture-wall',
          instanceIds: [item.instance.id],
          wallId: check.wall,
          clearanceMeters: roundRoomMeters(check.gap),
          requiredMeters: roundRoomMeters(minCirc),
          segmentStart: check.segStart,
          segmentEnd: check.segEnd,
        });
      }
    }

    if (maxZ > envelope.ceilingHeight + COLLISION_EPS) {
      collidingSet.add(item.instance.id);
      collisions.push({
        id: `col_ceiling_${item.instance.id}`,
        kind: 'furniture-ceiling',
        instanceIds: [item.instance.id],
        penetrationMeters: roundRoomMeters(maxZ - envelope.ceilingHeight),
        point: [cx, cy, envelope.ceilingHeight],
      });
    }
  }

  // 2. Furniture <-> Furniture OBB collisions and circulation checks
  for (let i = 0; i < instances.length; i++) {
    const a = instances[i];
    for (let j = i + 1; j < instances.length; j++) {
      const b = instances[j];
      const sat = testConvexPolygons2D(a.footprint.obb2d.corners, b.footprint.obb2d.corners);
      const zOverlap = computeZIntervalOverlap(a.footprint.aabb3d, b.footprint.aabb3d);

      if (sat.intersects && sat.penetrationMeters > COLLISION_EPS && zOverlap > COLLISION_EPS) {
        collidingSet.add(a.instance.id);
        collidingSet.add(b.instance.id);
        const zMid = roundRoomMeters(
          (Math.max(a.footprint.aabb3d[4], b.footprint.aabb3d[4]) +
            Math.min(a.footprint.aabb3d[5], b.footprint.aabb3d[5])) *
            0.5
        );
        collisions.push({
          id: `col_furn_${a.instance.id}_${b.instance.id}`,
          kind: 'furniture-furniture',
          instanceIds: [a.instance.id, b.instance.id],
          penetrationMeters: sat.penetrationMeters,
          point: [sat.closestA[0], sat.closestA[1], zMid],
        });
      } else if (
        !sat.intersects &&
        blocksPedestrianHeight(a.footprint.aabb3d) &&
        blocksPedestrianHeight(b.footprint.aabb3d) &&
        sat.distanceMeters > CIRCULATION_FLUSH_TOLERANCE &&
        sat.distanceMeters < minCirc - COLLISION_EPS
      ) {
        circulationSet.add(a.instance.id);
        circulationSet.add(b.instance.id);
        circulationIssues.push({
          id: `circ_furn_${a.instance.id}_${b.instance.id}`,
          kind: 'furniture-furniture',
          instanceIds: [a.instance.id, b.instance.id],
          clearanceMeters: sat.distanceMeters,
          requiredMeters: roundRoomMeters(minCirc),
          segmentStart: [sat.closestA[0], sat.closestA[1], 0.03],
          segmentEnd: [sat.closestB[0], sat.closestB[1], 0.03],
        });
      }
    }
  }

  // 3. Furniture <-> Door Swing collisions & Door clear access zone circulation alerts
  for (const swing of doorSwings) {
    const opening = envelope.openings.find((o) => o.id === swing.openingId);
    const doorZBounds: Bounds3D = [0, 0, 0, 0, 0, swing.height];

    for (const item of instances) {
      const zOverlap = computeZIntervalOverlap(item.footprint.aabb3d, doorZBounds);
      if (zOverlap <= COLLISION_EPS) continue;

      const swingSat = testConvexPolygons2D(item.footprint.obb2d.corners, swing.sectorPolygon);
      if (swingSat.intersects && swingSat.penetrationMeters > COLLISION_EPS) {
        collidingSet.add(item.instance.id);
        collidingDoorsSet.add(swing.openingId);
        collisions.push({
          id: `col_door_${item.instance.id}_${swing.openingId}`,
          kind: 'furniture-door-swing',
          instanceIds: [item.instance.id],
          wallId: swing.wall,
          openingId: swing.openingId,
          penetrationMeters: swingSat.penetrationMeters,
          point: [swingSat.closestA[0], swingSat.closestA[1], 0.05],
        });
        continue;
      }

      // Check inward access clearance zone in front of the door (catches outward doors or tight landings)
      if (opening) {
        const accessZone = computeDoorAccessZone(envelope, opening, minCirc);
        if (accessZone) {
          const accessSat = testConvexPolygons2D(item.footprint.obb2d.corners, accessZone.polygon);
          if (accessSat.intersects && accessSat.penetrationMeters > COLLISION_EPS) {
            const remaining = roundRoomMeters(Math.max(0, minCirc - accessSat.penetrationMeters));
            circulationSet.add(item.instance.id);
            circulationIssues.push({
              id: `circ_door_${item.instance.id}_${swing.openingId}`,
              kind: 'door-clearance',
              instanceIds: [item.instance.id],
              wallId: swing.wall,
              openingId: swing.openingId,
              clearanceMeters: remaining,
              requiredMeters: roundRoomMeters(minCirc),
              segmentStart: [swing.hingePoint[0], swing.hingePoint[1], 0.04],
              segmentEnd: [accessSat.closestA[0], accessSat.closestA[1], 0.04],
            });
          }
        }
      }
    }
  }

  for (const item of instances) {
    item.hasCollision = collidingSet.has(item.instance.id);
    item.hasCirculationIssue = circulationSet.has(item.instance.id);
  }

  const floorAreaM2 = roundRoomMeters(envelope.width * envelope.depth);
  let rawOccupiedArea = 0;
  for (const item of instances) {
    rawOccupiedArea += item.footprint.width * item.footprint.depth;
  }
  const occupiedAreaM2 = roundRoomMeters(Math.min(floorAreaM2, rawOccupiedArea));
  const freeAreaM2 = roundRoomMeters(Math.max(0, floorAreaM2 - occupiedAreaM2));
  const occupancyPct =
    floorAreaM2 > 0 ? Math.min(100, Math.round((occupiedAreaM2 / floorAreaM2) * 1000) / 10) : 0;

  const padT = envelope.wallThickness;
  const roomBounds: Bounds3D = [
    roundRoomMeters(-padT),
    roundRoomMeters(envelope.width + padT),
    roundRoomMeters(-padT),
    roundRoomMeters(envelope.depth + padT),
    0,
    envelope.ceilingHeight,
  ];

  return {
    roomBounds,
    floorAreaM2,
    occupiedAreaM2,
    freeAreaM2,
    occupancyPct,
    instances,
    doorSwings,
    wallBoxes,
    openingFrames,
    collisions,
    circulationIssues,
    isValid: collisions.length === 0 && circulationIssues.length === 0,
    collidingInstanceIds: Array.from(collidingSet),
    circulationInstanceIds: Array.from(circulationSet),
    collidingDoorOpeningIds: Array.from(collidingDoorsSet),
  };
}

/**
 * Computes dynamic separation dimensions from a selected furniture instance
 * to all enabled perimeter walls and up to 2 nearest neighbor furniture pieces.
 */
export function computeDynamicClearanceDimensions(
  envelope: RoomEnvelopeSpec,
  instances: readonly RoomInstanceEvaluation[],
  selectedInstanceId: string | null,
  minCirculationMeters = DEFAULT_MIN_CIRCULATION_METERS
): RoomClearanceDimension[] {
  if (!selectedInstanceId) return [];
  const target = instances.find((item) => item.instance.id === selectedInstanceId);
  if (!target) return [];

  const dims: RoomClearanceDimension[] = [];
  const [minX, maxX, minY, maxY] = target.footprint.aabb3d;
  const cx = target.footprint.obb2d.center[0];
  const cy = target.footprint.obb2d.center[1];
  const zLine = 0.02;

  const wallSpecs: Array<{
    wall: RoomWallId;
    dist: number;
    from: Vec3;
    to: Vec3;
  }> = [
    { wall: 'west', dist: minX, from: [0, cy, zLine], to: [minX, cy, zLine] },
    {
      wall: 'east',
      dist: envelope.width - maxX,
      from: [maxX, cy, zLine],
      to: [envelope.width, cy, zLine],
    },
    { wall: 'south', dist: minY, from: [cx, 0, zLine], to: [cx, minY, zLine] },
    {
      wall: 'north',
      dist: envelope.depth - maxY,
      from: [cx, maxY, zLine],
      to: [cx, envelope.depth, zLine],
    },
  ];

  for (const ws of wallSpecs) {
    if (!envelope.walls[ws.wall]?.enabled) continue;
    if (ws.dist <= 0.005) continue; // Flush or overlapping wall
    const d = roundRoomMeters(ws.dist);
    dims.push({
      id: `dim_wall_${target.instance.id}_${ws.wall}`,
      kind: 'wall',
      sourceInstanceId: target.instance.id,
      targetId: ws.wall,
      distanceMeters: d,
      from: ws.from,
      to: ws.to,
      isTight: d > CIRCULATION_FLUSH_TOLERANCE && d < minCirculationMeters - COLLISION_EPS,
    });
  }

  // Nearest non-overlapping neighbor furniture pieces (up to 2 within 3.5 m)
  const neighborDims: RoomClearanceDimension[] = [];
  for (const other of instances) {
    if (other.instance.id === target.instance.id) continue;
    const sat = testConvexPolygons2D(target.footprint.obb2d.corners, other.footprint.obb2d.corners);
    if (sat.intersects || sat.distanceMeters <= 0.005 || sat.distanceMeters > 3.5) continue;
    neighborDims.push({
      id: `dim_furn_${target.instance.id}_${other.instance.id}`,
      kind: 'furniture',
      sourceInstanceId: target.instance.id,
      targetId: other.instance.id,
      distanceMeters: sat.distanceMeters,
      from: [sat.closestA[0], sat.closestA[1], zLine + 0.005],
      to: [sat.closestB[0], sat.closestB[1], zLine + 0.005],
      isTight:
        sat.distanceMeters > CIRCULATION_FLUSH_TOLERANCE &&
        sat.distanceMeters < minCirculationMeters - COLLISION_EPS,
    });
  }

  neighborDims.sort((a, b) => a.distanceMeters - b.distanceMeters);
  dims.push(...neighborDims.slice(0, 2));

  return dims;
}
