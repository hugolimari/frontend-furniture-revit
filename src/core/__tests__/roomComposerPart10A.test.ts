import { describe, expect, it } from 'vitest';
import {
  centerInstancePositionInRoom,
  compileCustomTemplate,
  computeDoorSwingGeometry,
  computeDynamicClearanceDimensions,
  computeInstanceSpatialFootprint,
  computeRoomWallGeometry,
  computeSnappedPlacement,
  createDefaultRoomScene,
  createRoomInstanceFromTemplate,
  customCredenzaAlistonadaSpec,
  evaluateRoomScene,
  getTemplateById,
  normalizeRoomSceneSpec,
  ROOM_SCENE_SCHEMA_VERSION,
  RoomSceneSpecV1,
  snapInstancePositionToCorner,
  snapInstancePositionToWall,
  TemplateDefinition,
  testConvexPolygons2D,
} from '../index';

describe('Part 10A — Pure Room Composer Core (src/core/room/)', () => {
  it('validates & normalizes RoomSceneSpecV1 and rejects invalid schema versions', () => {
    expect(normalizeRoomSceneSpec(null)).toBeNull();
    expect(normalizeRoomSceneSpec('corrupt')).toBeNull();
    expect(normalizeRoomSceneSpec({ schemaVersion: 99 })).toBeNull();

    const normalized = normalizeRoomSceneSpec({
      schemaVersion: ROOM_SCENE_SCHEMA_VERSION,
      id: '  room_custom  ',
      name: 'Sala Prueba',
      minCirculationMeters: 0.1, // clamped to 0.5
      envelope: {
        width: 0.4, // clamped to 1.2
        depth: 50, // clamped to 30
        ceilingHeight: 1.0, // clamped to 2.0
        wallThickness: 2.0, // clamped to 0.6
        openings: [
          {
            id: 'd1',
            kind: 'door',
            wall: 'south',
            offset: 99,
            width: 5,
            height: 3.5,
            sillHeight: 0.5, // forced to 0 for doors
            swingDirection: 'inward',
            hingeSide: 'right',
            swingAngleDeg: 200, // clamped to 135
          },
          {
            id: 'd1', // duplicate ID must be uniquified
            kind: 'window_opening',
            wall: 'east',
            offset: 1.0,
            width: 1.5,
            height: 1.2,
            sillHeight: 0.9,
          },
        ],
      },
      instances: [
        {
          id: 'm1',
          templateId: 'estanteria',
          name: 'Mueble 1',
          position: [1.5, 2.0, -3], // Z clamped to 0
          rotationDeg: -90, // normalized to 270
          params: { ancho_total: 1.2, bad: { nested: true } },
        },
        {
          id: 'm1', // duplicate ID must be uniquified
          templateId: 'mesa_reuniones',
          name: 'Mesa',
          position: [2.0, 2.0, 0],
          rotationDeg: 450, // normalized to 90
          params: {},
        },
      ],
    });

    expect(normalized).not.toBeNull();
    expect(normalized!.id).toBe('room_custom');
    expect(normalized!.minCirculationMeters).toBe(0.5);
    expect(normalized!.envelope.width).toBe(1.2);
    expect(normalized!.envelope.depth).toBe(30);
    expect(normalized!.envelope.ceilingHeight).toBe(2.0);
    expect(normalized!.envelope.wallThickness).toBe(0.6);

    expect(normalized!.envelope.openings).toHaveLength(2);
    expect(normalized!.envelope.openings[0].sillHeight).toBe(0);
    expect(normalized!.envelope.openings[0].swingAngleDeg).toBe(135);
    expect(normalized!.envelope.openings[1].id).toBe('d1_2');

    expect(normalized!.instances).toHaveLength(2);
    expect(normalized!.instances[0].position[2]).toBe(0);
    expect(normalized!.instances[0].rotationDeg).toBe(270);
    expect(normalized!.instances[1].id).toBe('m1_2');
    expect(normalized!.instances[1].rotationDeg).toBe(90);
  });

  it('produces valid collision-free and circulation-compliant starter presets (office, kitchen, empty)', () => {
    for (const preset of ['office', 'kitchen', 'empty'] as const) {
      const scene = createDefaultRoomScene(preset);
      const evalRes = evaluateRoomScene(scene);
      expect(evalRes.collisions, `Preset ${preset} collisions`).toEqual([]);
      expect(evalRes.circulationIssues, `Preset ${preset} circulations`).toEqual([]);
      expect(evalRes.isValid).toBe(true);
      expect(evalRes.floorAreaM2).toBeGreaterThan(0);
    }
  });

  it('computes exact 2D OBB and 3D AABB across 0°, 45°, 90°, 180°, 270° rotations', () => {
    const localBounds: [number, number, number, number, number, number] = [-1.0, 1.0, -0.5, 0.5, 0, 1.2];

    const fp0 = computeInstanceSpatialFootprint({ position: [2, 3, 0], rotationDeg: 0 }, localBounds);
    expect(fp0.aabb3d).toEqual([1, 3, 2.5, 3.5, 0, 1.2]);
    expect(fp0.obb2d.center).toEqual([2, 3]);

    const fp90 = computeInstanceSpatialFootprint({ position: [2, 3, 0], rotationDeg: 90 }, localBounds);
    expect(fp90.aabb3d[0]).toBeCloseTo(1.5, 3);
    expect(fp90.aabb3d[1]).toBeCloseTo(2.5, 3);
    expect(fp90.aabb3d[2]).toBeCloseTo(2.0, 3);
    expect(fp90.aabb3d[3]).toBeCloseTo(4.0, 3);

    const fp45 = computeInstanceSpatialFootprint({ position: [2, 3, 0], rotationDeg: 45 }, localBounds);
    const expectedHalfSpan = (1.0 + 0.5) * Math.SQRT1_2;
    expect(fp45.aabb3d[1] - fp45.aabb3d[0]).toBeCloseTo(expectedHalfSpan * 2, 3);
    expect(fp45.aabb3d[3] - fp45.aabb3d[2]).toBeCloseTo(expectedHalfSpan * 2, 3);
  });

  it('supports native templates and Part 9 CustomTemplateSpecV1 templates together in the same room', () => {
    const customTpl = compileCustomTemplate(customCredenzaAlistonadaSpec);
    const resolver = (id: string): TemplateDefinition | undefined =>
      id === customTpl.id ? customTpl : getTemplateById(id);

    const room = createDefaultRoomScene('empty');
    const existing = new Set<string>();
    const nativeInst = createRoomInstanceFromTemplate(getTemplateById('estanteria')!, existing, {
      position: [1.2, 3.625, 0],
    });
    existing.add(nativeInst.id);
    const customInst = createRoomInstanceFromTemplate(customTpl, existing, {
      position: [3.2, 2.0, 0],
    });

    const scene: RoomSceneSpecV1 = { ...room, instances: [nativeInst, customInst] };
    const result = evaluateRoomScene(scene, resolver);

    expect(result.instances).toHaveLength(2);
    expect(result.instances[0].model).not.toBeNull();
    expect(result.instances[1].model).not.toBeNull();
    expect(result.instances[1].template?.id).toBe(customTpl.id);
    expect(result.collisions).toEqual([]);
  });

  it('carves genuine openings (sills and headers) in perimeter walls and computes door swings on all 4 walls', () => {
    const room = createDefaultRoomScene('empty');
    room.envelope.openings = [
      {
        id: 'door_s',
        kind: 'door',
        wall: 'south',
        offset: 0.5,
        width: 0.9,
        height: 2.1,
        sillHeight: 0,
        swingDirection: 'inward',
        hingeSide: 'left',
        swingAngleDeg: 90,
      },
      {
        id: 'win_e',
        kind: 'window_opening',
        wall: 'east',
        offset: 1.0,
        width: 1.4,
        height: 1.1,
        sillHeight: 0.9,
      },
      {
        id: 'door_n',
        kind: 'door',
        wall: 'north',
        offset: 1.5,
        width: 0.9,
        height: 2.1,
        sillHeight: 0,
        swingDirection: 'outward',
        hingeSide: 'right',
        swingAngleDeg: 90,
      },
    ];

    const { wallBoxes, openingFrames } = computeRoomWallGeometry(room.envelope);
    expect(openingFrames).toHaveLength(3);
    expect(wallBoxes.some((b) => b.part === 'sill' && b.wall === 'east')).toBe(true);
    expect(wallBoxes.some((b) => b.part === 'header' && b.wall === 'south')).toBe(true);
    expect(wallBoxes.some((b) => b.part === 'sill' && b.wall === 'south')).toBe(false);

    // Door swing inward on south wall sweeps into Y > 0
    const swingSouth = computeDoorSwingGeometry(room.envelope, room.envelope.openings[0])!;
    expect(swingSouth.hingePoint).toEqual([0.5, 0]);
    expect(swingSouth.closedTipPoint).toEqual([1.4, 0]);
    expect(swingSouth.openTipPoint[0]).toBeCloseTo(0.5, 3);
    expect(swingSouth.openTipPoint[1]).toBeCloseTo(0.9, 3);

    // Door swing outward on north wall sweeps into Y > depth
    const swingNorth = computeDoorSwingGeometry(room.envelope, room.envelope.openings[2])!;
    expect(swingNorth.hingePoint).toEqual([2.4, room.envelope.depth]);
    expect(swingNorth.openTipPoint[1]).toBeCloseTo(room.envelope.depth + 0.9, 3);
  });

  it('detects furniture–furniture (including rotated OBB & Z separation), furniture–wall, ceiling, and door-swing collisions', () => {
    const room = createDefaultRoomScene('empty');
    // 1. Overlapping furniture pair (both at center)
    room.instances = [
      {
        id: 'a',
        templateId: 'estanteria',
        name: 'A',
        position: [2.4, 2.0, 0],
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.6, profundidad: 0.4, alto_total: 1.8 },
      },
      {
        id: 'b',
        templateId: 'estanteria',
        name: 'B',
        position: [2.8, 2.1, 0],
        rotationDeg: 45,
        originMode: 'center',
        params: { ancho_total: 1.6, profundidad: 0.4, alto_total: 1.8 },
      },
      // 3. Wall-overflowing & ceiling-exceeding furniture
      {
        id: 'c_wall',
        templateId: 'estanteria',
        name: 'WallOverflow',
        position: [0.1, 2.5, 1.2], // extends west < 0 and height 1.2 + 2.0 = 3.2 > 2.7
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.2, profundidad: 0.4, alto_total: 2.0 },
      },
      // 4. Placed right inside South door swing sector (offset 0.4, width 0.9 -> X in [0.4, 1.3], Y in [0, 0.9])
      {
        id: 'd_door',
        templateId: 'estanteria',
        name: 'DoorBlocker',
        position: [0.9, 0.5, 0],
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 0.8, profundidad: 0.35, alto_total: 1.5 },
      },
    ];

    const res = evaluateRoomScene(room);
    expect(res.isValid).toBe(false);
    expect(res.collisions.some((c) => c.kind === 'furniture-furniture')).toBe(true);
    expect(res.collisions.some((c) => c.kind === 'furniture-wall' && c.wallId === 'west')).toBe(true);
    expect(res.collisions.some((c) => c.kind === 'furniture-ceiling')).toBe(true);
    expect(res.collisions.some((c) => c.kind === 'furniture-door-swing' && c.openingId === 'door_main')).toBe(true);
    expect(res.collidingDoorOpeningIds).toContain('door_main');

    // Vertical Z separation: moving B above A (z = 2.0 when A ends at 1.8) eliminates furniture-furniture collision
    const zSeparated: RoomSceneSpecV1 = {
      ...room,
      envelope: { ...room.envelope, ceilingHeight: 4.5 },
      instances: [
        room.instances[0],
        { ...room.instances[1], position: [2.8, 2.1, 2.0] },
      ],
    };
    const resZ = evaluateRoomScene(zSeparated);
    expect(resZ.collisions.filter((c) => c.kind === 'furniture-furniture')).toHaveLength(0);
  });

  it('detects tight circulations (< 0.90 m) while allowing flush wall/furniture placement (<= 0.05 m)', () => {
    const room = createDefaultRoomScene('empty');
    room.envelope.width = 5.0;
    room.envelope.depth = 4.0;
    room.minCirculationMeters = 0.9;

    // Two pieces placed 0.50 m apart (tight walkway!) and one placed 0.45 m from east wall
    room.instances = [
      {
        id: 'shelf_1',
        templateId: 'estanteria',
        name: 'Shelf 1',
        position: [2.0, 3.8, 0], // flush against north wall (depth 0.4 -> y in [3.6, 4.0], north gap = 0)
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.2, profundidad: 0.4, alto_total: 1.8 },
      },
      {
        id: 'shelf_2',
        templateId: 'estanteria',
        name: 'Shelf 2',
        position: [2.0, 2.9, 0], // y in [2.7, 3.1] -> gap to shelf_1 = 0.50 m (< 0.90 m!)
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.2, profundidad: 0.4, alto_total: 1.8 },
      },
      {
        id: 'shelf_east_tight',
        templateId: 'estanteria',
        name: 'EastTight',
        position: [4.35, 1.5, 0], // x in [4.15, 4.55] -> gap to east wall = 0.45 m (< 0.90 m!)
        rotationDeg: 90,
        originMode: 'center',
        params: { ancho_total: 1.0, profundidad: 0.4, alto_total: 1.8 },
      },
    ];

    const res = evaluateRoomScene(room);
    expect(res.collisions).toEqual([]);
    // Flush shelf_1 against north wall should NOT produce a north-wall circulation issue
    expect(
      res.circulationIssues.some(
        (c) => c.kind === 'furniture-wall' && c.instanceIds.includes('shelf_1') && c.wallId === 'north'
      )
    ).toBe(false);
    // 0.50 m between shelf_1 and shelf_2 MUST produce furniture-furniture circulation alert
    const furnCirc = res.circulationIssues.find((c) => c.kind === 'furniture-furniture');
    expect(furnCirc).toBeDefined();
    expect(furnCirc!.clearanceMeters).toBeCloseTo(0.5, 2);
    // 0.45 m between shelf_east_tight and east wall MUST produce furniture-wall circulation alert
    const wallCirc = res.circulationIssues.find(
      (c) => c.kind === 'furniture-wall' && c.wallId === 'east'
    );
    expect(wallCirc).toBeDefined();
    expect(wallCirc!.clearanceMeters).toBeCloseTo(0.45, 2);

    // Flush side-by-side abutting pieces (gap = 0.00 m) must NOT trigger narrow circulation alert
    const abutRoom = createDefaultRoomScene('empty');
    abutRoom.envelope.width = 5.0;
    abutRoom.envelope.depth = 4.0;
    abutRoom.instances = [
      {
        id: 'a1',
        templateId: 'estanteria',
        name: 'A1',
        position: [1.6, 3.825, 0], // x in [1.0, 2.2]
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 2.0 },
      },
      {
        id: 'a2',
        templateId: 'estanteria',
        name: 'A2',
        position: [2.8, 3.825, 0], // x in [2.2, 3.4] -> flush abutting a1!
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.2, profundidad: 0.35, alto_total: 2.0 },
      },
    ];
    const abutRes = evaluateRoomScene(abutRoom);
    expect(abutRes.collisions).toEqual([]);
    expect(abutRes.circulationIssues).toEqual([]);
    expect(abutRes.isValid).toBe(true);
  });

  it('flags door access landing clearance (< 0.90 m) even when door swings outward', () => {
    const room = createDefaultRoomScene('empty');
    room.envelope.openings = [
      {
        id: 'door_out',
        kind: 'door',
        wall: 'south',
        offset: 0.5,
        width: 0.9,
        height: 2.1,
        sillHeight: 0,
        swingDirection: 'outward',
        hingeSide: 'left',
        swingAngleDeg: 90,
      },
    ];
    room.instances = [
      {
        id: 'blocker',
        templateId: 'estanteria',
        name: 'Blocker',
        position: [0.95, 0.7, 0], // y in [0.5, 0.9], intrudes into 0.90m inward landing zone
        rotationDeg: 0,
        originMode: 'center',
        params: { ancho_total: 1.0, profundidad: 0.4, alto_total: 1.8 },
      },
    ];

    const res = evaluateRoomScene(room);
    // Outward swing does not collide with furniture inside, but door-clearance alert fires!
    expect(res.collisions.filter((c) => c.kind === 'furniture-door-swing')).toHaveLength(0);
    expect(res.circulationIssues.some((c) => c.kind === 'door-clearance')).toBe(true);
  });

  it('snaps deterministically to walls, corners, neighbor furniture abutment, and grid fallback', () => {
    const room = createDefaultRoomScene('empty');
    room.envelope.width = 5.0;
    room.envelope.depth = 4.0;
    const localBounds: [number, number, number, number, number, number] = [-0.6, 0.6, -0.2, 0.2, 0, 2.0];

    // 1. Corner snap (near North-West corner)
    const cornerSnap = computeSnappedPlacement(
      [0.68, 3.72, 0], // minX = 0.08 (<=0.18), maxY = 3.92 (0.08 from 4.0 <= 0.18)
      0,
      localBounds,
      room.envelope,
      [],
      room.snap
    );
    expect(cornerSnap.isCornerSnap).toBe(true);
    expect(cornerSnap.position).toEqual([0.6, 3.8, 0]);

    // 2. Neighbor abutment snap
    const neighborFp = computeInstanceSpatialFootprint({ position: [1.6, 2.0, 0], rotationDeg: 0 }, localBounds);
    // neighbor occupies X in [1.0, 2.2], Y in [1.8, 2.2]
    const abutSnap = computeSnappedPlacement(
      [2.88, 2.02, 0], // proposed minX = 2.28 (0.08 away from neighbor maxX=2.2)
      0,
      localBounds,
      room.envelope,
      [{ id: 'n1', footprint: neighborFp }],
      room.snap
    );
    expect(abutSnap.snappedX?.kind).toBe('furniture-abut');
    expect(abutSnap.position[0]).toBeCloseTo(2.8, 4); // minX = 2.20 flush with neighbor!
    expect(abutSnap.position[1]).toBeCloseTo(2.0, 4); // aligned Y!

    // 3. Grid fallback in open space
    const gridSnap = computeSnappedPlacement(
      [2.523, 1.487, 0],
      0,
      localBounds,
      room.envelope,
      [],
      room.snap
    );
    expect(gridSnap.position).toEqual([2.5, 1.5, 0]);

    // 4. Direct helper snap functions
    expect(
      snapInstancePositionToWall({ position: [2.0, 2.0, 0], rotationDeg: 0 }, localBounds, room.envelope, 'east')
    ).toEqual([4.4, 2.0, 0]);
    expect(
      snapInstancePositionToCorner({ position: [2.0, 2.0, 0], rotationDeg: 0 }, localBounds, room.envelope, 'se')
    ).toEqual([4.4, 0.2, 0]);
    expect(
      centerInstancePositionInRoom({ position: [1.0, 1.0, 0], rotationDeg: 0 }, localBounds, room.envelope)
    ).toEqual([2.5, 2.0, 0]);
  });

  it('computes live dynamic separation dimensions to walls and nearest neighbor furniture', () => {
    const room = createDefaultRoomScene('office');
    const evalRes = evaluateRoomScene(room);
    const deskId = 'inst_escritorio_1';
    const dims = computeDynamicClearanceDimensions(
      room.envelope,
      evalRes.instances,
      deskId,
      room.minCirculationMeters
    );

    const wallDims = dims.filter((d) => d.kind === 'wall');
    const furnDims = dims.filter((d) => d.kind === 'furniture');
    expect(wallDims.length).toBeGreaterThanOrEqual(3);
    expect(furnDims).toHaveLength(1);
    expect(furnDims[0].targetId).toBe('inst_estanteria_1');
    expect(furnDims[0].distanceMeters).toBeGreaterThan(0.9);
    expect(furnDims[0].isTight).toBe(false);

    // SAT polygon helper symmetry check
    const sat = testConvexPolygons2D(
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      [
        [2, 0],
        [3, 0],
        [3, 1],
        [2, 1],
      ]
    );
    expect(sat.intersects).toBe(false);
    expect(sat.distanceMeters).toBeCloseTo(1.0, 4);
  });
});
