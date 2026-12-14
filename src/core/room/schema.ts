import { clampShininess, clampSmoothness } from '../templates/materialFinishes';
import {
  MaterialFinishOverride,
  OriginMode,
  ParamValue,
  RevitCategoryId,
  TemplateDefinition,
  Vec3,
} from '../types';

export const ROOM_SCENE_SCHEMA_VERSION = 1 as const;
export const DEFAULT_MIN_CIRCULATION_METERS = 0.9;
export const DEFAULT_WALL_THICKNESS_METERS = 0.15;

export type RoomWallId = 'north' | 'south' | 'east' | 'west';
export const ROOM_WALL_IDS: readonly RoomWallId[] = ['north', 'south', 'east', 'west'] as const;

/**
 * Architectural opening type hosted on a perimeter wall.
 * Uses `window_opening` internally to keep `src/core/` free of browser global identifiers.
 */
export type RoomOpeningKind = 'door' | 'window_opening';
export type DoorSwingDirection = 'inward' | 'outward';
export type DoorHingeSide = 'left' | 'right';
export type RoomPresetId = 'office' | 'kitchen' | 'bath' | 'bedroom' | 'reception' | 'empty';

export interface RoomOpeningSpec {
  id: string;
  kind: RoomOpeningKind;
  wall: RoomWallId;
  /** Distance in meters along the host wall from its start corner (X=0 for N/S, Y=0 for E/W). */
  offset: number;
  /** Clear opening width along the host wall in meters. */
  width: number;
  /** Clear opening height in meters. */
  height: number;
  /** Sill elevation above floor (Z=0) in meters. Always 0 for doors. */
  sillHeight: number;
  /** Swing direction relative to room interior (doors only). */
  swingDirection?: DoorSwingDirection;
  /** Hinge side along wall axis: 'left' = at offset, 'right' = at offset + width (doors only). */
  hingeSide?: DoorHingeSide;
  /** Door opening angle in degrees, clamped to [45, 135] (default 90). */
  swingAngleDeg?: number;
  label?: string;
}

export interface RoomWallSpec {
  enabled: boolean;
  thickness?: number;
}

export interface RoomEnvelopeSpec {
  /** Clear interior width along X in meters. */
  width: number;
  /** Clear interior depth along Y in meters. */
  depth: number;
  /** Clear ceiling height along Z in meters. */
  ceilingHeight: number;
  /** Default wall thickness in meters (walls extend outward from clear interior bounds). */
  wallThickness: number;
  walls: Record<RoomWallId, RoomWallSpec>;
  openings: RoomOpeningSpec[];
}

export interface RoomSnapConfig {
  enabled: boolean;
  /** Grid rounding step in meters when not snapped to a wall or neighbor (e.g. 0.05 m). */
  gridStep: number;
  /** Magnetic capture radius to perimeter walls & corners in meters. */
  wallThreshold: number;
  /** Magnetic capture radius to adjacent furniture faces in meters. */
  itemThreshold: number;
}

export interface RoomFurnitureInstanceSpec {
  id: string;
  templateId: string;
  name: string;
  /** World placement [x, y, z] in room meters. */
  position: Vec3;
  /** Rotation around vertical +Z axis in degrees, normalized to [0, 360). */
  rotationDeg: number;
  /** Per-instance template parameter overrides. */
  params: Record<string, ParamValue>;
  /** Optional per-instance RGB overrides keyed by materialId. */
  materials?: Record<string, [number, number, number]>;
  /** Optional per-instance PBR finish overrides keyed by materialId. */
  materialFinishes?: Record<string, MaterialFinishOverride>;
  /** Optional Revit category override. */
  categoryOverride?: RevitCategoryId;
  /** Local anchor mode used when placing this furniture in the room (default 'center'). */
  originMode?: OriginMode;
  locked?: boolean;
}

export interface RoomSceneSpecV1 {
  schemaVersion: typeof ROOM_SCENE_SCHEMA_VERSION;
  id: string;
  name: string;
  /** Minimum clear pedestrian circulation width in meters (default 0.90 m ADA/accessibility). */
  minCirculationMeters: number;
  snap: RoomSnapConfig;
  envelope: RoomEnvelopeSpec;
  instances: RoomFurnitureInstanceSpec[];
}

const VALID_WALL_IDS = new Set<RoomWallId>(ROOM_WALL_IDS);
const VALID_ORIGIN_MODES = new Set<OriginMode>(['corner', 'back-center', 'center']);
const VALID_CATEGORIES = new Set<RevitCategoryId>([
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
]);

export function roundRoomMeters(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10000) / 10000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function clampRoomNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return roundRoomMeters(Math.min(max, Math.max(min, value)));
}

export function normalizeAngleDeg(deg: unknown, fallback = 0): number {
  if (typeof deg !== 'number' || !Number.isFinite(deg)) {
    return fallback;
  }
  const wrapped = ((deg % 360) + 360) % 360;
  const rounded = Math.round(wrapped * 100) / 100;
  return rounded >= 360 || Object.is(rounded, -0) ? 0 : rounded;
}

export function getWallLength(
  envelope: Pick<RoomEnvelopeSpec, 'width' | 'depth'>,
  wall: RoomWallId
): number {
  return wall === 'north' || wall === 'south' ? envelope.width : envelope.depth;
}

export function getWallThickness(envelope: RoomEnvelopeSpec, wall: RoomWallId): number {
  const custom = envelope.walls[wall]?.thickness;
  if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0.05) {
    return clampRoomNumber(custom, 0.05, 0.6, envelope.wallThickness);
  }
  return envelope.wallThickness;
}

function isValidRgbTuple(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    val.every((c) => typeof c === 'number' && Number.isFinite(c) && c >= 0 && c <= 255)
  );
}

export function normalizeRoomOpening(
  raw: unknown,
  envelope: Pick<RoomEnvelopeSpec, 'width' | 'depth' | 'ceilingHeight'>,
  fallbackId: string
): RoomOpeningSpec | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const wall: RoomWallId =
    typeof rec.wall === 'string' && VALID_WALL_IDS.has(rec.wall as RoomWallId)
      ? (rec.wall as RoomWallId)
      : 'south';
  const kind: RoomOpeningKind = rec.kind === 'door' ? 'door' : 'window_opening';
  const id =
    typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : fallbackId;

  const wallLen = getWallLength(envelope, wall);
  const maxWidth = Math.max(0.4, roundRoomMeters(wallLen - 0.1));
  const defaultWidth = kind === 'door' ? Math.min(0.9, maxWidth) : Math.min(1.4, maxWidth);
  const width = clampRoomNumber(rec.width, 0.4, maxWidth, defaultWidth);
  const maxOffset = Math.max(0, roundRoomMeters(wallLen - width));
  const offset = clampRoomNumber(
    rec.offset,
    0,
    maxOffset,
    roundRoomMeters(Math.min(0.4, maxOffset * 0.5))
  );

  const maxCeiling = Math.max(1.8, envelope.ceilingHeight);
  let sillHeight = 0;
  let height: number;

  if (kind === 'door') {
    sillHeight = 0;
    const maxDoorH = Math.max(1.6, roundRoomMeters(maxCeiling - 0.05));
    height = clampRoomNumber(rec.height, 1.6, maxDoorH, Math.min(2.1, maxDoorH));
  } else {
    const maxSill = Math.max(0.2, roundRoomMeters(maxCeiling - 0.5));
    sillHeight = clampRoomNumber(rec.sillHeight, 0.2, maxSill, Math.min(0.9, maxSill));
    const maxWinH = Math.max(0.3, roundRoomMeters(maxCeiling - sillHeight - 0.05));
    height = clampRoomNumber(rec.height, 0.3, maxWinH, Math.min(1.2, maxWinH));
  }

  const label =
    typeof rec.label === 'string' && rec.label.trim().length > 0 ? rec.label.trim() : undefined;

  if (kind === 'door') {
    const swingDirection: DoorSwingDirection =
      rec.swingDirection === 'outward' ? 'outward' : 'inward';
    const hingeSide: DoorHingeSide = rec.hingeSide === 'right' ? 'right' : 'left';
    const swingAngleDeg = clampRoomNumber(rec.swingAngleDeg, 45, 135, 90);
    return {
      id,
      kind,
      wall,
      offset,
      width,
      height,
      sillHeight: 0,
      swingDirection,
      hingeSide,
      swingAngleDeg,
      ...(label ? { label } : {}),
    };
  }

  return {
    id,
    kind,
    wall,
    offset,
    width,
    height,
    sillHeight,
    ...(label ? { label } : {}),
  };
}

export function normalizeRoomInstance(
  raw: unknown,
  fallbackId: string
): RoomFurnitureInstanceSpec | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const rec = raw as Record<string, unknown>;
  const templateId =
    typeof rec.templateId === 'string' && rec.templateId.trim().length > 0
      ? rec.templateId.trim()
      : '';
  if (!templateId) {
    return null;
  }

  const id =
    typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : fallbackId;
  const name =
    typeof rec.name === 'string' && rec.name.trim().length > 0 ? rec.name.trim() : templateId;

  let position: Vec3 = [1, 1, 0];
  if (Array.isArray(rec.position) && rec.position.length === 3) {
    position = [
      clampRoomNumber(rec.position[0], -50, 50, 1),
      clampRoomNumber(rec.position[1], -50, 50, 1),
      clampRoomNumber(rec.position[2], 0, 10, 0),
    ];
  }

  const rotationDeg = normalizeAngleDeg(rec.rotationDeg, 0);

  const params: Record<string, ParamValue> = {};
  if (rec.params && typeof rec.params === 'object' && !Array.isArray(rec.params)) {
    for (const [k, v] of Object.entries(rec.params as Record<string, unknown>)) {
      if (
        (typeof v === 'number' && Number.isFinite(v)) ||
        typeof v === 'boolean' ||
        typeof v === 'string'
      ) {
        params[k] = v;
      }
    }
  }

  let materials: Record<string, [number, number, number]> | undefined;
  if (rec.materials && typeof rec.materials === 'object' && !Array.isArray(rec.materials)) {
    const cleaned: Record<string, [number, number, number]> = {};
    for (const [k, v] of Object.entries(rec.materials as Record<string, unknown>)) {
      if (isValidRgbTuple(v)) {
        cleaned[k] = [Math.round(v[0]), Math.round(v[1]), Math.round(v[2])];
      }
    }
    if (Object.keys(cleaned).length > 0) {
      materials = cleaned;
    }
  }

  let materialFinishes: Record<string, MaterialFinishOverride> | undefined;
  if (
    rec.materialFinishes &&
    typeof rec.materialFinishes === 'object' &&
    !Array.isArray(rec.materialFinishes)
  ) {
    const cleaned: Record<string, MaterialFinishOverride> = {};
    for (const [k, v] of Object.entries(rec.materialFinishes as Record<string, unknown>)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const fRec = v as Record<string, unknown>;
      const fin: MaterialFinishOverride = {};
      if (typeof fRec.shininess === 'number' && Number.isFinite(fRec.shininess)) {
        fin.shininess = clampShininess(fRec.shininess);
      }
      if (typeof fRec.smoothness === 'number' && Number.isFinite(fRec.smoothness)) {
        fin.smoothness = clampSmoothness(fRec.smoothness);
      }
      if (fin.shininess !== undefined || fin.smoothness !== undefined) {
        cleaned[k] = fin;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      materialFinishes = cleaned;
    }
  }

  const categoryOverride =
    typeof rec.categoryOverride === 'string' &&
    VALID_CATEGORIES.has(rec.categoryOverride as RevitCategoryId)
      ? (rec.categoryOverride as RevitCategoryId)
      : undefined;

  const originMode: OriginMode =
    typeof rec.originMode === 'string' && VALID_ORIGIN_MODES.has(rec.originMode as OriginMode)
      ? (rec.originMode as OriginMode)
      : 'center';

  const locked = typeof rec.locked === 'boolean' ? rec.locked : undefined;

  return {
    id,
    templateId,
    name,
    position,
    rotationDeg,
    params,
    originMode,
    ...(materials ? { materials } : {}),
    ...(materialFinishes ? { materialFinishes } : {}),
    ...(categoryOverride ? { categoryOverride } : {}),
    ...(locked ? { locked } : {}),
  };
}

/**
 * Validates and normalizes an arbitrary JSON payload into a safe `RoomSceneSpecV1`.
 * Returns `null` if the payload is not an object or has an unsupported `schemaVersion`.
 */
export function normalizeRoomSceneSpec(raw: unknown): RoomSceneSpecV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== ROOM_SCENE_SCHEMA_VERSION) {
    return null;
  }

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0 ? obj.id.trim() : 'room_studio_1';
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim() : 'Estudio KubicBIM';
  const minCirculationMeters = clampRoomNumber(
    obj.minCirculationMeters,
    0.5,
    2.5,
    DEFAULT_MIN_CIRCULATION_METERS
  );

  const rawSnap =
    obj.snap && typeof obj.snap === 'object' && !Array.isArray(obj.snap)
      ? (obj.snap as Record<string, unknown>)
      : {};
  const snap: RoomSnapConfig = {
    enabled: typeof rawSnap.enabled === 'boolean' ? rawSnap.enabled : true,
    gridStep: clampRoomNumber(rawSnap.gridStep, 0.01, 0.5, 0.05),
    wallThreshold: clampRoomNumber(rawSnap.wallThreshold, 0.02, 0.6, 0.18),
    itemThreshold: clampRoomNumber(rawSnap.itemThreshold, 0.02, 0.6, 0.15),
  };

  const rawEnv =
    obj.envelope && typeof obj.envelope === 'object' && !Array.isArray(obj.envelope)
      ? (obj.envelope as Record<string, unknown>)
      : {};

  const width = clampRoomNumber(rawEnv.width, 1.2, 30, 5.0);
  const depth = clampRoomNumber(rawEnv.depth, 1.2, 30, 4.0);
  const ceilingHeight = clampRoomNumber(rawEnv.ceilingHeight, 2.0, 8.0, 2.7);
  const wallThickness = clampRoomNumber(
    rawEnv.wallThickness,
    0.05,
    0.6,
    DEFAULT_WALL_THICKNESS_METERS
  );

  const rawWalls =
    rawEnv.walls && typeof rawEnv.walls === 'object' && !Array.isArray(rawEnv.walls)
      ? (rawEnv.walls as Record<string, unknown>)
      : {};

  const walls: Record<RoomWallId, RoomWallSpec> = {
    north: { enabled: true },
    south: { enabled: true },
    east: { enabled: true },
    west: { enabled: true },
  };
  for (const wId of ROOM_WALL_IDS) {
    const wRec = rawWalls[wId];
    if (wRec && typeof wRec === 'object' && !Array.isArray(wRec)) {
      const r = wRec as Record<string, unknown>;
      const enabled = typeof r.enabled === 'boolean' ? r.enabled : true;
      const thickness =
        typeof r.thickness === 'number' && Number.isFinite(r.thickness)
          ? clampRoomNumber(r.thickness, 0.05, 0.6, wallThickness)
          : undefined;
      walls[wId] = thickness !== undefined ? { enabled, thickness } : { enabled };
    }
  }

  const envelopeBase = { width, depth, ceilingHeight };
  const openings: RoomOpeningSpec[] = [];
  const seenOpeningIds = new Set<string>();
  if (Array.isArray(rawEnv.openings)) {
    for (let i = 0; i < rawEnv.openings.length; i++) {
      const normalized = normalizeRoomOpening(rawEnv.openings[i], envelopeBase, `opening_${i + 1}`);
      if (!normalized) continue;
      let uniqueId = normalized.id;
      let suffix = 2;
      while (seenOpeningIds.has(uniqueId)) {
        uniqueId = `${normalized.id}_${suffix++}`;
      }
      seenOpeningIds.add(uniqueId);
      openings.push({ ...normalized, id: uniqueId });
    }
  }

  const instances: RoomFurnitureInstanceSpec[] = [];
  const seenInstanceIds = new Set<string>();
  if (Array.isArray(obj.instances)) {
    for (let i = 0; i < obj.instances.length; i++) {
      const normalized = normalizeRoomInstance(obj.instances[i], `inst_${i + 1}`);
      if (!normalized) continue;
      let uniqueId = normalized.id;
      let suffix = 2;
      while (seenInstanceIds.has(uniqueId)) {
        uniqueId = `${normalized.id}_${suffix++}`;
      }
      seenInstanceIds.add(uniqueId);
      instances.push({ ...normalized, id: uniqueId });
    }
  }

  return {
    schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
    id,
    name,
    minCirculationMeters,
    snap,
    envelope: {
      width,
      depth,
      ceilingHeight,
      wallThickness,
      walls,
      openings,
    },
    instances,
  };
}

/**
 * Creates a clean, collision-free, accessibility-valid starter `RoomSceneSpecV1`.
 */
export function createDefaultRoomScene(preset: RoomPresetId = 'office'): RoomSceneSpecV1 {
  const baseWalls: Record<RoomWallId, RoomWallSpec> = {
    north: { enabled: true },
    south: { enabled: true },
    east: { enabled: true },
    west: { enabled: true },
  };
  const baseSnap: RoomSnapConfig = {
    enabled: true,
    gridStep: 0.05,
    wallThreshold: 0.18,
    itemThreshold: 0.15,
  };

  if (preset === 'kitchen') {
    return {
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: 'room_kitchen_1',
      name: 'Cocina Integral',
      minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
      snap: baseSnap,
      envelope: {
        width: 5.4,
        depth: 4.4,
        ceilingHeight: 2.7,
        wallThickness: DEFAULT_WALL_THICKNESS_METERS,
        walls: baseWalls,
        openings: [
          {
            id: 'door_main',
            kind: 'door',
            wall: 'south',
            offset: 0.4,
            width: 0.9,
            height: 2.1,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: 'Acceso',
          },
          {
            id: 'glazing_east',
            kind: 'window_opening',
            wall: 'east',
            offset: 1.4,
            width: 1.6,
            height: 1.2,
            sillHeight: 1.0,
            label: 'Ventana Este',
          },
        ],
      },
      instances: [
        {
          id: 'inst_cocina_1',
          templateId: 'cocina_modular',
          name: 'Cocina Modular',
          position: [2.7, 4.07, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: {
            configuracion: 'lineal',
            largo_x: 3.0,
            profundidad_base: 0.62,
          },
        },
        {
          id: 'inst_isla_1',
          templateId: 'isla_cocina',
          name: 'Isla Central',
          position: [2.7, 2.05, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: {
            largo_total: 2.4,
            ancho_total: 1.0,
            Mostrar_Taburetes: false,
          },
        },
      ],
    };
  }

  if (preset === 'bath') {
    return {
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: 'room_bath_1',
      name: 'Baño / Sanitario',
      minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
      snap: baseSnap,
      envelope: {
        width: 3.6,
        depth: 3.0,
        ceilingHeight: 2.6,
        wallThickness: DEFAULT_WALL_THICKNESS_METERS,
        walls: baseWalls,
        openings: [
          {
            id: 'door_main',
            kind: 'door',
            wall: 'south',
            offset: 0.3,
            width: 0.8,
            height: 2.1,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: 'Acceso',
          },
          {
            id: 'glazing_east',
            kind: 'window_opening',
            wall: 'east',
            offset: 0.8,
            width: 1.1,
            height: 0.9,
            sillHeight: 1.3,
            label: 'Ventana Alta',
          },
        ],
      },
      instances: [
        {
          id: 'inst_lavamanos_1',
          templateId: 'lavamanos',
          name: 'Lavamanos Doble',
          position: [2.85, 2.7, 0],
          rotationDeg: 180,
          originMode: 'center',
          params: {
            modo: 'straight',
            ancho_total_x: 1.5,
            profundidad_meson: 0.6,
            cantidad_bachas: 2,
          },
        },
        {
          id: 'inst_estanteria_bano_1',
          templateId: 'estanteria',
          name: 'Mueble Auxiliar',
          position: [0.45, 2.825, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: {
            ancho_total: 0.9,
            profundidad: 0.35,
            alto_total: 1.85,
          },
        },
      ],
    };
  }

  if (preset === 'bedroom') {
    return {
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: 'room_bedroom_1',
      name: 'Dormitorio Principal',
      minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
      snap: baseSnap,
      envelope: {
        width: 5.2,
        depth: 4.5,
        ceilingHeight: 2.7,
        wallThickness: DEFAULT_WALL_THICKNESS_METERS,
        walls: baseWalls,
        openings: [
          {
            id: 'door_main',
            kind: 'door',
            wall: 'south',
            offset: 0.35,
            width: 0.9,
            height: 2.1,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: 'Acceso',
          },
          {
            id: 'glazing_east',
            kind: 'window_opening',
            wall: 'east',
            offset: 1.3,
            width: 1.6,
            height: 1.3,
            sillHeight: 0.9,
            label: 'Ventana Este',
          },
        ],
      },
      instances: [
        {
          id: 'inst_cama_1',
          templateId: 'cama_cabecera',
          name: 'Cama Queen',
          position: [2.95, 3.4, 0],
          rotationDeg: 180,
          originMode: 'center',
          params: {
            ancho_colchon: 1.6,
            largo_colchon: 2.0,
            ancho_buro: 0.45,
            Mostrar_Buros: true,
          },
        },
        {
          id: 'inst_closet_1',
          templateId: 'closet_vestidor',
          name: 'Clóset Vestidor',
          position: [0.3, 3.5, 0],
          rotationDeg: 90,
          originMode: 'center',
          params: {
            ancho_total: 2.0,
            profundidad: 0.6,
            alto_total: 2.2,
            Mostrar_Cajones_Abiertos: false,
          },
        },
        {
          id: 'inst_tv_1',
          templateId: 'mueble_tv_alistonado',
          name: 'Mueble TV',
          position: [4.3, 0.215, 0],
          rotationDeg: 180,
          originMode: 'center',
          params: {
            ancho_total: 1.8,
            profundidad_credenza: 0.42,
            alto_total: 2.0,
          },
        },
      ],
    };
  }

  if (preset === 'reception') {
    return {
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: 'room_reception_1',
      name: 'Recepción / Lobby',
      minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
      snap: baseSnap,
      envelope: {
        width: 6.2,
        depth: 5.0,
        ceilingHeight: 3.0,
        wallThickness: DEFAULT_WALL_THICKNESS_METERS,
        walls: baseWalls,
        openings: [
          {
            id: 'door_main',
            kind: 'door',
            wall: 'south',
            offset: 0.45,
            width: 1.0,
            height: 2.2,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: 'Acceso Principal',
          },
          {
            id: 'glazing_south',
            kind: 'window_opening',
            wall: 'south',
            offset: 2.6,
            width: 2.8,
            height: 1.6,
            sillHeight: 0.85,
            label: 'Ventanal Fachada',
          },
        ],
      },
      instances: [
        {
          id: 'inst_recepcion_1',
          templateId: 'recepcion_curva',
          name: 'Mostrador Recepción',
          position: [3.1, 3.1, 0],
          rotationDeg: 0,
          originMode: 'center',
          params: {
            radio_exterior: 1.45,
            profundidad_mostrador: 0.7,
            angulo_barrido_deg: 110,
          },
        },
        {
          id: 'inst_banca_1',
          templateId: 'banca_jardinera',
          name: 'Banca Espera',
          position: [5.875, 2.7, 0],
          rotationDeg: 270,
          originMode: 'center',
          params: {
            largo_total: 2.2,
            profundidad_total: 0.65,
          },
        },
        {
          id: 'inst_estanteria_rec_1',
          templateId: 'estanteria',
          name: 'Exhibidor Oeste',
          position: [0.175, 4.2, 0],
          rotationDeg: 90,
          originMode: 'center',
          params: {
            ancho_total: 1.6,
            profundidad: 0.35,
            alto_total: 2.1,
          },
        },
      ],
    };
  }

  if (preset === 'empty') {
    return {
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: 'room_empty_1',
      name: 'Ambiente Vacío',
      minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
      snap: baseSnap,
      envelope: {
        width: 4.8,
        depth: 3.8,
        ceilingHeight: 2.7,
        wallThickness: DEFAULT_WALL_THICKNESS_METERS,
        walls: baseWalls,
        openings: [
          {
            id: 'door_main',
            kind: 'door',
            wall: 'south',
            offset: 0.4,
            width: 0.9,
            height: 2.1,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: 'Acceso',
          },
          {
            id: 'glazing_east',
            kind: 'window_opening',
            wall: 'east',
            offset: 1.1,
            width: 1.5,
            height: 1.2,
            sillHeight: 0.9,
            label: 'Ventana Este',
          },
        ],
      },
      instances: [],
    };
  }

  // Default: 'office' — clean studio room with 2 furniture pieces and >= 0.90m circulation
  return {
    schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
    id: 'room_studio_1',
    name: 'Estudio / Oficina',
    minCirculationMeters: DEFAULT_MIN_CIRCULATION_METERS,
    snap: baseSnap,
    envelope: {
      width: 5.0,
      depth: 4.0,
      ceilingHeight: 2.7,
      wallThickness: DEFAULT_WALL_THICKNESS_METERS,
      walls: baseWalls,
      openings: [
        {
          id: 'door_main',
          kind: 'door',
          wall: 'south',
          offset: 0.4,
          width: 0.9,
          height: 2.1,
          sillHeight: 0,
          swingDirection: 'inward',
          hingeSide: 'left',
          swingAngleDeg: 90,
          label: 'Puerta Acceso',
        },
        {
          id: 'glazing_east',
          kind: 'window_opening',
          wall: 'east',
          offset: 1.2,
          width: 1.6,
          height: 1.2,
          sillHeight: 0.9,
          label: 'Ventana Este',
        },
      ],
    },
    instances: [
      {
        id: 'inst_estanteria_1',
        templateId: 'estanteria',
        name: 'Librero Norte',
        position: [2.2, 3.825, 0],
        rotationDeg: 0,
        originMode: 'center',
        params: {
          ancho_total: 1.6,
          profundidad: 0.35,
          alto_total: 2.0,
        },
      },
      {
        id: 'inst_escritorio_1',
        templateId: 'estacion_trabajo',
        name: 'Escritorio Operativo',
        position: [3.2, 1.85, 0],
        rotationDeg: 0,
        originMode: 'center',
        params: {
          modo: 'simple',
          num_puestos: 1,
          ancho_puesto: 1.4,
          profundidad_puesto: 0.75,
        },
      },
    ],
  };
}

/**
 * Generates a unique deterministic instance ID not already present in `existingIds`.
 */
export function generateUniqueRoomInstanceId(
  templateId: string,
  existingIds: ReadonlySet<string>
): string {
  const base = `inst_${templateId.replace(/[^A-Za-z0-9_]+/g, '_')}`;
  for (let i = 1; i < 10_000; i++) {
    const candidate = `${base}_${i}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `${base}_${existingIds.size + 1}`;
}

/**
 * Generates a unique opening ID not already present in `existingIds`.
 */
export function generateUniqueOpeningId(
  kind: RoomOpeningKind,
  existingIds: ReadonlySet<string>
): string {
  const prefix = kind === 'door' ? 'door' : 'glazing';
  for (let i = 1; i < 10_000; i++) {
    const candidate = `${prefix}_${i}`;
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}_${existingIds.size + 1}`;
}

/**
 * Builds a fresh `RoomFurnitureInstanceSpec` for any native or custom `TemplateDefinition`.
 */
export function createRoomInstanceFromTemplate(
  template: TemplateDefinition,
  existingIds: ReadonlySet<string>,
  options: {
    position?: Vec3;
    rotationDeg?: number;
    name?: string;
    language?: 'es' | 'en';
  } = {}
): RoomFurnitureInstanceSpec {
  const id = generateUniqueRoomInstanceId(template.id, existingIds);
  const params: Record<string, ParamValue> = {};
  for (const p of template.params) {
    params[p.id] = p.defaultValue;
  }
  const lang = options.language ?? 'es';
  const baseLabel = options.name?.trim() || template.label[lang];
  const countForTemplate = Array.from(existingIds).filter((eid) =>
    eid.startsWith(`inst_${template.id}_`)
  ).length;
  const name = countForTemplate > 0 ? `${baseLabel} ${countForTemplate + 1}` : baseLabel;

  return {
    id,
    templateId: template.id,
    name,
    position: options.position ?? [2.0, 2.0, 0],
    rotationDeg: normalizeAngleDeg(options.rotationDeg ?? 0),
    originMode: 'center',
    params,
  };
}
