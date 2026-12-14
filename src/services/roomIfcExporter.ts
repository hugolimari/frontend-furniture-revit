import {
  buildRoomExportPlan,
  degToRad,
  filterActivePrimitives,
  MaterialSpec,
  ROOM_WALL_IDS,
  RoomEvaluationResult,
  RoomExportPlan,
  RoomSceneSpecV1,
} from '../core';
import {
  deterministicIfcGuid,
  encodeIfcString,
  fmtIfcNum,
  resolveIfcEntityMapping,
  StepWriter,
  writePrimitiveSolid,
} from './ifcExporter';

export interface ExportRoomIfcOptions {
  timestampIso?: string;
  filename?: string;
  plan?: RoomExportPlan;
}

function writeBoxSolid(
  w: StepWriter,
  name: string,
  bounds: [number, number, number, number, number, number],
  zUpDirId: number
): number {
  const [x1, x2, y1, y2, z1, z2] = bounds;
  const dx = Math.max(0.001, x2 - x1);
  const dy = Math.max(0.001, y2 - y1);
  const dz = Math.max(0.001, z2 - z1);
  const cx = (x1 + x2) * 0.5;
  const cy = (y1 + y2) * 0.5;
  const profileId = w.add(
    `IFCRECTANGLEPROFILEDEF(.AREA.,${encodeIfcString(name)},$,${fmtIfcNum(dx)},${fmtIfcNum(dy)})`
  );
  const placeId = w.placement3D([cx, cy, z1]);
  return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtIfcNum(dz)})`);
}

function createSurfaceStyle(
  w: StepWriter,
  name: string,
  rgb: [number, number, number],
  shininess = 40,
  transparency = 0
): number {
  const r = Number((rgb[0] / 255).toFixed(4));
  const g = Number((rgb[1] / 255).toFixed(4));
  const b = Number((rgb[2] / 255).toFixed(4));
  const colorId = w.add(
    `IFCCOLOURRGB(${encodeIfcString(name)},${fmtIfcNum(r)},${fmtIfcNum(g)},${fmtIfcNum(b)})`
  );
  const specular = Number(Math.min(1, Math.max(0.05, shininess / 128)).toFixed(3));
  const renderingId = w.add(
    `IFCSURFACESTYLERENDERING(#${colorId},${fmtIfcNum(transparency)},$,$,$,$,IFCNORMALISEDRATIOMEASURE(${fmtIfcNum(
      specular
    )}),$,.NOTDEFINED.)`
  );
  return w.add(`IFCSURFACESTYLE(${encodeIfcString(name)},.BOTH.,(#${renderingId}))`);
}

/**
 * Generates a unified OpenBIM IFC4 STEP (ISO-10303-21) document for the complete room:
 * `IFCPROJECT -> IFCSITE -> IFCBUILDING -> IFCBUILDINGSTOREY -> IFCSPACE`,
 * plus architectural `IFCSLAB` (floor), pierced `IFCWALL`s, `IFCDOOR`s, `IFCWINDOW`s,
 * and every placed/rotated furniture instance (`IFCFURNITURE`, `IFCSANITARYTERMINAL`,
 * `IFCBUILDINGELEMENTPROXY`) with exact `IFCLOCALPLACEMENT` and BIM PropertySets.
 */
export function exportRoomIfc(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult,
  options: ExportRoomIfcOptions = {}
): string {
  const plan = options.plan ?? buildRoomExportPlan(scene, evaluation);
  const w = new StepWriter();
  const filename = options.filename ?? `${plan.roomSlug}_scene.ifc`;
  const rawIso = options.timestampIso ?? new Date().toISOString();
  const timestampIso = rawIso.replace(/\.\d{3}Z$/, '');
  const epochSec = Math.floor(Date.parse(rawIso) / 1000) || 1700000000;
  const seedBase = `room:${scene.id}|${plan.roomSlug}`;

  // Ownership & Application
  const personId = w.add(`IFCPERSON($,'KubicBIM','Designer',$,$,$,$,$)`);
  const orgId = w.add(`IFCORGANIZATION($,'KubicBIM Studio','Parametric BIM Room Composer',$,$)`);
  const personOrgId = w.add(`IFCPERSONANDORGANIZATION(#${personId},#${orgId},$)`);
  const appId = w.add(`IFCAPPLICATION(#${orgId},'1.0','KubicBIM Room Composer','KubicBIM')`);
  const ownerHistoryId = w.add(
    `IFCOWNERHISTORY(#${personOrgId},#${appId},$,.ADDED.,${epochSec},$,$,${epochSec})`
  );

  // Units (SI meters 1:1 with RoomSceneSpecV1)
  const lenUnitId = w.add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
  const areaUnitId = w.add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
  const volUnitId = w.add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
  const angleUnitId = w.add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
  const unitAssignId = w.add(
    `IFCUNITASSIGNMENT((#${lenUnitId},#${areaUnitId},#${volUnitId},#${angleUnitId}))`
  );

  // Geometric Context
  const worldOriginId = w.point3D(0, 0, 0);
  const zUpDirId = w.dir3D(0, 0, 1);
  const xRefDirId = w.dir3D(1, 0, 0);
  const worldPlacementId = w.add(
    `IFCAXIS2PLACEMENT3D(#${worldOriginId},#${zUpDirId},#${xRefDirId})`
  );
  const geomCtxId = w.add(
    `IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#${worldPlacementId},$)`
  );
  const bodySubCtxId = w.add(
    `IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${geomCtxId},$,.MODEL_VIEW.,$)`
  );

  // Spatial Hierarchy: Project -> Site -> Building -> Storey -> Space
  const projectId = w.add(
    `IFCPROJECT(${encodeIfcString(deterministicIfcGuid(`${seedBase}:project`))},#${ownerHistoryId},${encodeIfcString(
      `KubicBIM - ${scene.name}`
    )},${encodeIfcString('Unified Room Composer Export')},$,$,$,(#${geomCtxId}),#${unitAssignId})`
  );

  const siteLocalPlacementId = w.add(`IFCLOCALPLACEMENT($,#${worldPlacementId})`);
  const siteId = w.add(
    `IFCSITE(${encodeIfcString(deterministicIfcGuid(`${seedBase}:site`))},#${ownerHistoryId},'Default Site',$,$,#${siteLocalPlacementId},$,$,.ELEMENT.,$,$,$,$,$)`
  );

  const bldgLocalPlacementId = w.add(
    `IFCLOCALPLACEMENT(#${siteLocalPlacementId},#${worldPlacementId})`
  );
  const buildingId = w.add(
    `IFCBUILDING(${encodeIfcString(deterministicIfcGuid(`${seedBase}:building`))},#${ownerHistoryId},'Default Building',$,$,#${bldgLocalPlacementId},$,$,.ELEMENT.,$,$,$)`
  );

  const storeyLocalPlacementId = w.add(
    `IFCLOCALPLACEMENT(#${bldgLocalPlacementId},#${worldPlacementId})`
  );
  const storeyId = w.add(
    `IFCBUILDINGSTOREY(${encodeIfcString(deterministicIfcGuid(`${seedBase}:storey`))},#${ownerHistoryId},'Level 0',$,$,#${storeyLocalPlacementId},$,$,.ELEMENT.,0.)`
  );

  // IFCSPACE representing clear interior room volume
  const { envelope } = scene;
  const spaceSolidId = writeBoxSolid(
    w,
    `Space_${plan.roomSlug}`,
    [0, envelope.width, 0, envelope.depth, 0, envelope.ceilingHeight],
    zUpDirId
  );
  const spaceRepId = w.add(
    `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(#${spaceSolidId}))`
  );
  const spaceShapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${spaceRepId}))`);
  const spacePlacementId = w.add(
    `IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${worldPlacementId})`
  );
  const spaceId = w.add(
    `IFCSPACE(${encodeIfcString(deterministicIfcGuid(`${seedBase}:space`))},#${ownerHistoryId},${encodeIfcString(
      scene.name
    )},${encodeIfcString('KubicBIM Room Space')},'Room',#${spacePlacementId},#${spaceShapeId},${encodeIfcString(
      scene.name
    )},.ELEMENT.,.INTERNAL.,0.)`
  );

  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_proj`))},#${ownerHistoryId},$,$,#${projectId},(#${siteId}))`
  );
  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_site`))},#${ownerHistoryId},$,$,#${siteId},(#${buildingId}))`
  );
  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_bldg`))},#${ownerHistoryId},$,$,#${buildingId},(#${storeyId}))`
  );
  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_storey`))},#${ownerHistoryId},$,$,#${storeyId},(#${spaceId}))`
  );

  // Space PropertySets
  const spaceProps = [
    w.propSingleValue('ClearWidth_X', `IFCLENGTHMEASURE(${fmtIfcNum(envelope.width)})`),
    w.propSingleValue('ClearDepth_Y', `IFCLENGTHMEASURE(${fmtIfcNum(envelope.depth)})`),
    w.propSingleValue('CeilingHeight_Z', `IFCLENGTHMEASURE(${fmtIfcNum(envelope.ceilingHeight)})`),
    w.propSingleValue('FloorArea_M2', `IFCAREAMEASURE(${fmtIfcNum(evaluation.floorAreaM2)})`),
    w.propSingleValue('OccupancyPct', `IFCREAL(${fmtIfcNum(evaluation.occupancyPct)})`),
    w.propSingleValue('MinCirculation_M', `IFCLENGTHMEASURE(${fmtIfcNum(scene.minCirculationMeters)})`),
    w.propSingleValue('FurnitureCount', `IFCINTEGER(${plan.items.length})`),
  ];
  const spacePsetId = w.add(
    `IFCPROPERTYSET(${encodeIfcString(deterministicIfcGuid(`${seedBase}:pset_space`))},#${ownerHistoryId},'Pset_KubicBIM_Room',$,(${spaceProps
      .map((id) => `#${id}`)
      .join(',')}))`
  );
  w.add(
    `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:rel_pset_space`))},#${ownerHistoryId},$,$,(#${spaceId}),#${spacePsetId})`
  );

  // Shared Architectural Styles
  const wallStyleId = createSurfaceStyle(w, 'KubicBIM_Wall', [205, 213, 225], 25, 0);
  const floorStyleId = createSurfaceStyle(w, 'KubicBIM_Floor', [120, 128, 140], 20, 0);
  const doorStyleId = createSurfaceStyle(w, 'KubicBIM_Door', [180, 136, 91], 45, 0);
  const glassStyleId = createSurfaceStyle(w, 'KubicBIM_Glazing', [125, 211, 252], 95, 0.65);

  const storeyContainedIds: number[] = [];

  // 1. Floor Slab (IFCSLAB)
  const floorSolidId = writeBoxSolid(
    w,
    'Room_Floor_Slab',
    [
      -envelope.wallThickness,
      envelope.width + envelope.wallThickness,
      -envelope.wallThickness,
      envelope.depth + envelope.wallThickness,
      -0.15,
      0,
    ],
    zUpDirId
  );
  w.add(`IFCSTYLEDITEM(#${floorSolidId},(#${floorStyleId}),'Room_Floor_Slab')`);
  const floorRepId = w.add(
    `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(#${floorSolidId}))`
  );
  const floorShapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${floorRepId}))`);
  const floorPlacementId = w.add(`IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${worldPlacementId})`);
  const floorSlabId = w.add(
    `IFCSLAB(${encodeIfcString(deterministicIfcGuid(`${seedBase}:slab_floor`))},#${ownerHistoryId},'Room Floor',$,'Floor',#${floorPlacementId},#${floorShapeId},'FLOOR_01',.FLOOR.)`
  );
  storeyContainedIds.push(floorSlabId);

  // 2. Pierced Architectural Walls (IFCWALL per enabled wall)
  for (const wallId of ROOM_WALL_IDS) {
    const boxes = evaluation.wallBoxes.filter((b) => b.wall === wallId);
    if (boxes.length === 0) continue;

    const solidIds: number[] = [];
    for (const wb of boxes) {
      const sid = writeBoxSolid(w, wb.id, wb.bounds, zUpDirId);
      w.add(`IFCSTYLEDITEM(#${sid},(#${wallStyleId}),${encodeIfcString(wb.id)})`);
      solidIds.push(sid);
    }

    const wallRepId = w.add(
      `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(${solidIds
        .map((id) => `#${id}`)
        .join(',')}))`
    );
    const wallShapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${wallRepId}))`);
    const wallPlaceId = w.add(`IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${worldPlacementId})`);
    const ifcWallId = w.add(
      `IFCWALL(${encodeIfcString(deterministicIfcGuid(`${seedBase}:wall:${wallId}`))},#${ownerHistoryId},${encodeIfcString(
        `Wall_${wallId}`
      )},$,'Partition',#${wallPlaceId},#${wallShapeId},${encodeIfcString(`WALL_${wallId.toUpperCase()}`)},.STANDARD.)`
    );
    storeyContainedIds.push(ifcWallId);
  }

  // 3. Doors (IFCDOOR) and Glazing Openings (IFCWINDOW)
  for (const frame of evaluation.openingFrames) {
    const op = frame.opening;
    const isHoriz = frame.wall === 'north' || frame.wall === 'south';
    const [x1, x2, y1, y2, z1, z2] = frame.bounds;
    const cx = (x1 + x2) * 0.5;
    const cy = (y1 + y2) * 0.5;
    const leafHalfThick = frame.kind === 'door' ? 0.022 : 0.015;
    const panelBounds: [number, number, number, number, number, number] = isHoriz
      ? [x1, x2, cy - leafHalfThick, cy + leafHalfThick, z1, z2]
      : [cx - leafHalfThick, cx + leafHalfThick, y1, y2, z1, z2];

    const solidId = writeBoxSolid(w, `Opening_${op.id}`, panelBounds, zUpDirId);
    const styleId = frame.kind === 'door' ? doorStyleId : glassStyleId;
    w.add(`IFCSTYLEDITEM(#${solidId},(#${styleId}),${encodeIfcString(op.id)})`);
    const repId = w.add(
      `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(#${solidId}))`
    );
    const shapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${repId}))`);
    const placeId = w.add(`IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${worldPlacementId})`);

    if (frame.kind === 'door') {
      const doorId = w.add(
        `IFCDOOR(${encodeIfcString(deterministicIfcGuid(`${seedBase}:door:${op.id}`))},#${ownerHistoryId},${encodeIfcString(
          op.label || op.id
        )},$,'SingleSwingDoor',#${placeId},#${shapeId},${encodeIfcString(op.id)},${fmtIfcNum(
          op.height
        )},${fmtIfcNum(op.width)},.DOOR.,.SINGLE_SWING_LEFT.,$)`
      );
      storeyContainedIds.push(doorId);
    } else {
      const glazingId = w.add(
        `IFCWINDOW(${encodeIfcString(deterministicIfcGuid(`${seedBase}:glazing:${op.id}`))},#${ownerHistoryId},${encodeIfcString(
          op.label || op.id
        )},$,'GlazingOpening',#${placeId},#${shapeId},${encodeIfcString(op.id)},${fmtIfcNum(
          op.height
        )},${fmtIfcNum(op.width)},.WINDOW.,.SINGLE_PANEL.,$)`
      );
      storeyContainedIds.push(glazingId);
    }
  }

  // Contain architectural envelope in Storey
  if (storeyContainedIds.length > 0) {
    w.add(
      `IFCRELCONTAINEDINSPATIALSTRUCTURE(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:contain_storey`)
      )},#${ownerHistoryId},$,$,(${storeyContainedIds.map((id) => `#${id}`).join(',')}),#${storeyId})`
    );
  }

  // 4. Placed & Rotated Furniture Instances contained in IFCSPACE
  const spaceFurnitureIds: number[] = [];

  for (const item of plan.items) {
    const model = item.model;
    const itemSeed = `${seedBase}:inst:${item.code}:${item.instanceId}`;
    const mapping = resolveIfcEntityMapping(model.category);
    const allActive = filterActivePrimitives(model);
    const activePrims = allActive.filter((p) => !p.isVoid);
    const activeVoids = allActive.filter((p) => p.isVoid);

    // Materials & Surface Styles for this furniture instance
    const matSpecById = new Map<string, MaterialSpec>(model.materials.map((m) => [m.id, m]));
    const ifcMaterialIds: number[] = [];
    const surfaceStyleByMatId = new Map<string, number>();

    for (const mat of model.materials) {
      const ifcMatId = w.add(
        `IFCMATERIAL(${encodeIfcString(mat.revitName)},${encodeIfcString(mat.label.en)},${encodeIfcString(mat.id)})`
      );
      ifcMaterialIds.push(ifcMatId);
      const styleId = createSurfaceStyle(w, mat.revitName, mat.rgb, mat.shininess, 0);
      surfaceStyleByMatId.set(mat.id, styleId);
    }

    const sweptSolidIds: number[] = [];
    const tessellatedIds: number[] = [];
    const defaultMatId = model.materials[0]?.id;

    for (const prim of activePrims) {
      const written = writePrimitiveSolid(w, prim, zUpDirId);
      if (written.repKind === 'swept') {
        sweptSolidIds.push(written.id);
      } else {
        tessellatedIds.push(written.id);
      }
      const matId = matSpecById.has(prim.materialId) ? prim.materialId : defaultMatId;
      const styleId = matId ? surfaceStyleByMatId.get(matId) : undefined;
      if (styleId) {
        w.add(`IFCSTYLEDITEM(#${written.id},(#${styleId}),${encodeIfcString(`${item.code}_${prim.id}`)})`);
      }
    }

    const shapeRepIds: number[] = [];
    if (sweptSolidIds.length > 0) {
      shapeRepIds.push(
        w.add(
          `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(${sweptSolidIds
            .map((id) => `#${id}`)
            .join(',')}))`
        )
      );
    }
    if (tessellatedIds.length > 0) {
      const repName = sweptSolidIds.length > 0 ? 'Facetation' : 'Body';
      shapeRepIds.push(
        w.add(
          `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'${repName}','Tessellation',(${tessellatedIds
            .map((id) => `#${id}`)
            .join(',')}))`
        )
      );
    }
    const prodDefShapeId = w.add(
      `IFCPRODUCTDEFINITIONSHAPE($,$,(${shapeRepIds.map((id) => `#${id}`).join(',')}))`
    );

    // Exact world placement & +Z rotation via IFCAXIS2PLACEMENT3D
    const rotRad = degToRad(item.rotationDeg);
    const cos = Math.cos(rotRad);
    const sin = Math.sin(rotRad);
    const instAxisPlaceId = w.placement3D(item.position, [0, 0, 1], [cos, sin, 0]);
    const instLocalPlacementId = w.add(
      `IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${instAxisPlaceId})`
    );

    const productGuid = deterministicIfcGuid(`${itemSeed}:product`);
    const productId = w.add(
      `${mapping.entity}(${encodeIfcString(productGuid)},#${ownerHistoryId},${encodeIfcString(
        item.name
      )},${encodeIfcString(model.identity.description)},${encodeIfcString(
        mapping.objectType
      )},#${instLocalPlacementId},#${prodDefShapeId},${encodeIfcString(item.code)},.${
        mapping.predefinedType
      }.)`
    );
    spaceFurnitureIds.push(productId);

    // Void openings for this instance
    for (const voidPrim of activeVoids) {
      const writtenVoid = writePrimitiveSolid(w, voidPrim, zUpDirId);
      const voidRepType = writtenVoid.repKind === 'swept' ? 'SweptSolid' : 'Tessellation';
      const voidRepId = w.add(
        `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','${voidRepType}',(#${writtenVoid.id}))`
      );
      const voidShapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${voidRepId}))`);
      const openPlaceId = w.add(`IFCLOCALPLACEMENT(#${instLocalPlacementId},#${worldPlacementId})`);
      const openingId = w.add(
        `IFCOPENINGELEMENT(${encodeIfcString(
          deterministicIfcGuid(`${itemSeed}:void:${voidPrim.id}`)
        )},#${ownerHistoryId},${encodeIfcString(voidPrim.id)},$,'VoidOpening',#${openPlaceId},#${voidShapeId},${encodeIfcString(
          voidPrim.id
        )},.OPENING.)`
      );
      w.add(
        `IFCRELVOIDSELEMENT(${encodeIfcString(
          deterministicIfcGuid(`${itemSeed}:rel_void:${voidPrim.id}`)
        )},#${ownerHistoryId},$,$,#${productId},#${openingId})`
      );
    }

    // Material list association
    if (ifcMaterialIds.length > 0) {
      const matListId = w.add(
        `IFCMATERIALLIST((${ifcMaterialIds.map((id) => `#${id}`).join(',')}))`
      );
      w.add(
        `IFCRELASSOCIATESMATERIAL(${encodeIfcString(
          deterministicIfcGuid(`${itemSeed}:rel_mat`)
        )},#${ownerHistoryId},$,$,(#${productId}),#${matListId})`
      );
    }

    // Placement & Identity PropertySet
    const placementProps = [
      w.propSingleValue('InstanceCode', `IFCLABEL(${encodeIfcString(item.code)})`),
      w.propSingleValue('InstanceId', `IFCLABEL(${encodeIfcString(item.instanceId)})`),
      w.propSingleValue('TemplateId', `IFCLABEL(${encodeIfcString(item.templateId)})`),
      w.propSingleValue('RevitFamilyName', `IFCLABEL(${encodeIfcString(item.familyName)})`),
      w.propSingleValue('PositionX_M', `IFCLENGTHMEASURE(${fmtIfcNum(item.position[0])})`),
      w.propSingleValue('PositionY_M', `IFCLENGTHMEASURE(${fmtIfcNum(item.position[1])})`),
      w.propSingleValue('PositionZ_M', `IFCLENGTHMEASURE(${fmtIfcNum(item.position[2])})`),
      w.propSingleValue('RotationDeg', `IFCREAL(${fmtIfcNum(item.rotationDeg)})`),
      w.propSingleValue('OriginMode', `IFCLABEL(${encodeIfcString(item.originMode)})`),
    ];
    const placementPsetId = w.add(
      `IFCPROPERTYSET(${encodeIfcString(
        deterministicIfcGuid(`${itemSeed}:pset_placement`)
      )},#${ownerHistoryId},'Pset_KubicBIM_Placement',$,(${placementProps
        .map((id) => `#${id}`)
        .join(',')}))`
    );
    w.add(
      `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(
        deterministicIfcGuid(`${itemSeed}:rel_pset_placement`)
      )},#${ownerHistoryId},$,$,(#${productId}),#${placementPsetId})`
    );
  }

  if (spaceFurnitureIds.length > 0) {
    w.add(
      `IFCRELCONTAINEDINSPATIALSTRUCTURE(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:contain_space`)
      )},#${ownerHistoryId},$,$,(${spaceFurnitureIds.map((id) => `#${id}`).join(',')}),#${spaceId})`
    );
  }

  const headerLines = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${encodeIfcString(filename)},${encodeIfcString(
      timestampIso
    )},('KubicBIM User'),('KubicBIM Studio'),'KubicBIM Room IFC4 Exporter','KubicBIM Studio','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];

  return [...headerLines, ...w.getDataLines(), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
