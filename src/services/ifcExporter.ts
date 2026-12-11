import {
  computePrimitiveBounds,
  filterActivePrimitives,
  MaterialSpec,
  ModelIR,
  RevitCategoryId,
  sampleArcBandPoints,
  sampleLoopPoints,
  sampleStadiumPoints,
  SolidPrimitive,
} from '../core';

export type IfcProductEntityName =
  | 'IFCFURNITURE'
  | 'IFCSANITARYTERMINAL'
  | 'IFCBUILDINGELEMENTPROXY';

export interface IfcEntityMapping {
  entity: IfcProductEntityName;
  typeEntity: 'IFCFURNITURETYPE' | 'IFCSANITARYTERMINALTYPE' | 'IFCBUILDINGELEMENTPROXYTYPE';
  predefinedType: string;
  objectType: string;
  commonPsetName: string;
}

export interface ExportIfcOptions {
  timestampIso?: string;
  filename?: string;
}

const IFC_GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/**
 * Resolves the OpenBIM IFC4 entity, type entity, and common property set
 * from the model's Revit BuiltInCategory.
 */
export function resolveIfcEntityMapping(category: RevitCategoryId): IfcEntityMapping {
  if (category === 'OST_PlumbingFixtures') {
    return {
      entity: 'IFCSANITARYTERMINAL',
      typeEntity: 'IFCSANITARYTERMINALTYPE',
      predefinedType: 'WASHHANDBASIN',
      objectType: 'PlumbingFixture',
      commonPsetName: 'Pset_SanitaryTerminalTypeCommon',
    };
  }
  if (category === 'OST_GenericModel') {
    return {
      entity: 'IFCBUILDINGELEMENTPROXY',
      typeEntity: 'IFCBUILDINGELEMENTPROXYTYPE',
      predefinedType: 'ELEMENT',
      objectType: 'GenericModel',
      commonPsetName: 'Pset_BuildingElementProxyCommon',
    };
  }
  return {
    entity: 'IFCFURNITURE',
    typeEntity: 'IFCFURNITURETYPE',
    predefinedType: 'USERDEFINED',
    objectType: category === 'OST_Casework' ? 'Casework' : 'Furniture',
    commonPsetName: 'Pset_FurnitureTypeCommon',
  };
}

/**
 * Generates a deterministic, valid 22-character IFC compressed GUID
 * (leading character in 0..3 matching 128-bit UUID encoding).
 */
export function deterministicIfcGuid(seed: string): string {
  const bytes = new Uint8Array(16);
  for (let block = 0; block < 4; block++) {
    let h = (2166136261 ^ (block * 0x9e3779b9)) >>> 0;
    const text = `${seed}#${block}`;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    bytes[block * 4] = (h >>> 24) & 0xff;
    bytes[block * 4 + 1] = (h >>> 16) & 0xff;
    bytes[block * 4 + 2] = (h >>> 8) & 0xff;
    bytes[block * 4 + 3] = h & 0xff;
  }

  // RFC4122-style version/variant bits
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  let out = '';
  // First 2 chars encode top 1 byte (2 bits + 6 bits)
  out += IFC_GUID_CHARS[(bytes[0] >>> 6) & 0x03];
  out += IFC_GUID_CHARS[bytes[0] & 0x3f];

  // Remaining 15 bytes = 5 groups of 3 bytes -> 4 base64 chars each (20 chars total)
  for (let i = 1; i < 16; i += 3) {
    const val = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += IFC_GUID_CHARS[(val >>> 18) & 0x3f];
    out += IFC_GUID_CHARS[(val >>> 12) & 0x3f];
    out += IFC_GUID_CHARS[(val >>> 6) & 0x3f];
    out += IFC_GUID_CHARS[val & 0x3f];
  }
  return out;
}

/**
 * Escapes and encodes arbitrary UTF-8 strings into ISO-10303-21 STEP string literals.
 */
export function encodeIfcString(raw: string): string {
  let out = "'";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const code = raw.charCodeAt(i);
    if (ch === '\\') {
      out += '\\\\';
    } else if (ch === "'") {
      out += "''";
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code === 10 || code === 13 || code === 9) {
      out += ' ';
    } else {
      out += `\\X2\\${code.toString(16).toUpperCase().padStart(4, '0')}\\X0\\`;
    }
  }
  out += "'";
  return out;
}

function fmtNum(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  const rounded = Math.abs(safe) < 1e-9 ? 0 : Number(safe.toFixed(6));
  const str = String(rounded);
  return str.includes('.') || str.includes('e') || str.includes('E') ? str : `${str}.`;
}

class StepWriter {
  private nextId = 1;
  private lines: string[] = [];

  add(entityExpr: string): number {
    const id = this.nextId++;
    this.lines.push(`#${id}=${entityExpr};`);
    return id;
  }

  point2D(x: number, y: number): number {
    return this.add(`IFCCARTESIANPOINT((${fmtNum(x)},${fmtNum(y)}))`);
  }

  point3D(x: number, y: number, z: number): number {
    return this.add(`IFCCARTESIANPOINT((${fmtNum(x)},${fmtNum(y)},${fmtNum(z)}))`);
  }

  dir2D(x: number, y: number): number {
    return this.add(`IFCDIRECTION((${fmtNum(x)},${fmtNum(y)}))`);
  }

  dir3D(x: number, y: number, z: number): number {
    return this.add(`IFCDIRECTION((${fmtNum(x)},${fmtNum(y)},${fmtNum(z)}))`);
  }

  placement3D(
    origin: [number, number, number],
    axis?: [number, number, number],
    refDir?: [number, number, number]
  ): number {
    const p = this.point3D(origin[0], origin[1], origin[2]);
    const a = axis ? `#${this.dir3D(axis[0], axis[1], axis[2])}` : '$';
    const r = refDir ? `#${this.dir3D(refDir[0], refDir[1], refDir[2])}` : '$';
    return this.add(`IFCAXIS2PLACEMENT3D(#${p},${a},${r})`);
  }

  closedPolyline2D(points: Array<[number, number]>): number {
    const cleaned: Array<[number, number]> = [];
    for (const pt of points) {
      const prev = cleaned[cleaned.length - 1];
      if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-5) {
        cleaned.push(pt);
      }
    }
    if (cleaned.length >= 2) {
      const first = cleaned[0];
      const last = cleaned[cleaned.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-5) {
        cleaned.pop();
      }
    }
    const ids = cleaned.map(([x, y]) => this.point2D(x, y));
    if (ids.length > 0) {
      ids.push(ids[0]);
    }
    return this.add(`IFCPOLYLINE((${ids.map((id) => `#${id}`).join(',')}))`);
  }

  propSingleValue(name: string, typedValueExpr: string): number {
    return this.add(`IFCPROPERTYSINGLEVALUE(${encodeIfcString(name)},$,${typedValueExpr},$)`);
  }

  getDataLines(): string[] {
    return this.lines;
  }
}

function writePrimitiveSolid(
  w: StepWriter,
  prim: SolidPrimitive,
  zUpDirId: number
): number {
  if (prim.kind === 'box') {
    const depth = Math.max(0.001, prim.zFin - prim.zIni);
    const dx = Math.max(0.001, prim.x2 - prim.x1);
    const dy = Math.max(0.001, prim.y2 - prim.y1);
    const cx = (prim.x1 + prim.x2) * 0.5;
    const cy = (prim.y1 + prim.y2) * 0.5;
    const profileId = w.add(
      `IFCRECTANGLEPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},$,${fmtNum(dx)},${fmtNum(dy)})`
    );
    const placeId = w.placement3D([cx, cy, prim.zIni]);
    return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(depth)})`);
  }

  if (prim.kind === 'cylinder') {
    const depth = Math.max(0.001, prim.zFin - prim.zIni);
    const axis = prim.axis ?? 'Z';
    const profileId = w.add(
      `IFCCIRCLEPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},$,${fmtNum(prim.radius)})`
    );
    if (axis === 'X') {
      const x1 = prim.xIni ?? prim.cx - 0.1;
      const x2 = prim.xFin ?? prim.cx + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const len = Math.max(0.001, x2 - x1);
      const placeId = w.placement3D([x1, prim.cy, cz], [1, 0, 0], [0, 1, 0]);
      return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(len)})`);
    }
    if (axis === 'Y') {
      const y1 = prim.yIni ?? prim.cy - 0.1;
      const y2 = prim.yFin ?? prim.cy + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const len = Math.max(0.001, y2 - y1);
      const placeId = w.placement3D([prim.cx, y1, cz], [0, 1, 0], [0, 0, 1]);
      return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(len)})`);
    }
    const placeId = w.placement3D([prim.cx, prim.cy, prim.zIni]);
    return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(depth)})`);
  }

  if (prim.kind === 'polygon') {
    const depth = Math.max(0.001, prim.zFin - prim.zIni);
    const outerPolyId = w.closedPolyline2D(prim.outer);
    let profileId: number;
    if (prim.holes && prim.holes.length > 0) {
      const holeIds = prim.holes.map((h) => w.closedPolyline2D(sampleLoopPoints(h)));
      profileId = w.add(
        `IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,${encodeIfcString(prim.id)},#${outerPolyId},(${holeIds
          .map((id) => `#${id}`)
          .join(',')}))`
      );
    } else {
      profileId = w.add(
        `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},#${outerPolyId})`
      );
    }
    const placeId = w.placement3D([0, 0, prim.zIni]);
    return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(depth)})`);
  }

  if (prim.kind === 'stadium') {
    const depth = Math.max(0.001, prim.zFin - prim.zIni);
    const outerPts = sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      14
    );
    const outerPolyId = w.closedPolyline2D(outerPts);
    let profileId: number;
    if (prim.innerHole) {
      const innerPts = sampleStadiumPoints(
        prim.cx,
        prim.cy,
        prim.innerHole.rMinor,
        prim.innerHole.halfStraight,
        prim.orientation,
        14
      );
      const innerPolyId = w.closedPolyline2D(innerPts);
      profileId = w.add(
        `IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,${encodeIfcString(prim.id)},#${outerPolyId},(#${innerPolyId}))`
      );
    } else {
      profileId = w.add(
        `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},#${outerPolyId})`
      );
    }
    const placeId = w.placement3D([0, 0, prim.zIni]);
    return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(depth)})`);
  }

  if (prim.kind === 'arc_band') {
    const depth = Math.max(0.001, prim.zFin - prim.zIni);
    const arcPts = sampleArcBandPoints(
      prim.cx,
      prim.cy,
      prim.rInt,
      prim.rExt,
      prim.angIni,
      prim.angFin,
      24
    );
    const outerPolyId = w.closedPolyline2D(arcPts);
    const profileId = w.add(
      `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},#${outerPolyId})`
    );
    const placeId = w.placement3D([0, 0, prim.zIni]);
    return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(depth)})`);
  }

  // Bounding-box IFC solid fallback for revolve/sweep/blend (full B-Rep/mesh in Part 8B)
  const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
  const dx = Math.max(0.001, x2 - x1);
  const dy = Math.max(0.001, y2 - y1);
  const dz = Math.max(0.001, z2 - z1);
  const profileId = w.add(
    `IFCRECTANGLEPROFILEDEF(.AREA.,${encodeIfcString(prim.id)},$,${fmtNum(dx)},${fmtNum(dy)})`
  );
  const placeId = w.placement3D([(x1 + x2) * 0.5, (y1 + y2) * 0.5, z1]);
  return w.add(`IFCEXTRUDEDAREASOLID(#${profileId},#${placeId},#${zUpDirId},${fmtNum(dz)})`);
}

/**
 * Generates an OpenBIM IFC4 STEP (ISO-10303-21) document 100% offline in the browser,
 * mapping Revit categories to IFC4 entities (IfcFurniture, IfcSanitaryTerminal,
 * IfcBuildingElementProxy), exact B-Rep extruded solids, styled materials,
 * and PropertySets containing Info_* parameters and BIM identity metadata.
 */
export function exportModelIfc(model: ModelIR, options: ExportIfcOptions = {}): string {
  const w = new StepWriter();
  const mapping = resolveIfcEntityMapping(model.category);
  const activePrims = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const filename = options.filename ?? `${model.templateId}_mueblegen.ifc`;
  const timestampIso = (options.timestampIso ?? new Date().toISOString()).replace(/\.\d{3}Z$/, '');
  const epochSec = Math.floor(Date.parse(options.timestampIso ?? new Date().toISOString()) / 1000) || 1700000000;
  const seedBase = `${model.templateId}|${model.typeName}|${model.category}`;

  // Ownership & Application
  const personId = w.add(`IFCPERSON($,'MuebleGen','Designer',$,$,$,$,$)`);
  const orgId = w.add(`IFCORGANIZATION($,'MuebleGen Revit Studio','Parametric BIM Furniture Studio',$,$)`);
  const personOrgId = w.add(`IFCPERSONANDORGANIZATION(#${personId},#${orgId},$)`);
  const appId = w.add(
    `IFCAPPLICATION(#${orgId},'1.0','MuebleGen Revit Studio','MuebleGen')`
  );
  const ownerHistoryId = w.add(
    `IFCOWNERHISTORY(#${personOrgId},#${appId},$,.ADDED.,${epochSec},$,$,${epochSec})`
  );

  // Units (SI meters 1:1 with ModelIR)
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

  // Spatial Hierarchy: Project -> Site -> Building -> Storey
  const projectId = w.add(
    `IFCPROJECT(${encodeIfcString(deterministicIfcGuid(`${seedBase}:project`))},#${ownerHistoryId},${encodeIfcString(
      `MuebleGen - ${model.typeName}`
    )},${encodeIfcString(model.identity.description)},$,$,$,(#${geomCtxId}),#${unitAssignId})`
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

  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_proj`))},#${ownerHistoryId},$,$,#${projectId},(#${siteId}))`
  );
  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_site`))},#${ownerHistoryId},$,$,#${siteId},(#${buildingId}))`
  );
  w.add(
    `IFCRELAGGREGATES(${encodeIfcString(deterministicIfcGuid(`${seedBase}:agg_bldg`))},#${ownerHistoryId},$,$,#${buildingId},(#${storeyId}))`
  );

  // Materials & Surface Styles
  const matSpecById = new Map<string, MaterialSpec>(model.materials.map((m) => [m.id, m]));
  const ifcMaterialIds: number[] = [];
  const surfaceStyleByMatId = new Map<string, number>();

  for (const mat of model.materials) {
    const ifcMatId = w.add(
      `IFCMATERIAL(${encodeIfcString(mat.revitName)},${encodeIfcString(mat.label.en)},${encodeIfcString(mat.id)})`
    );
    ifcMaterialIds.push(ifcMatId);

    const r = Number((mat.rgb[0] / 255).toFixed(4));
    const g = Number((mat.rgb[1] / 255).toFixed(4));
    const b = Number((mat.rgb[2] / 255).toFixed(4));
    const colorId = w.add(
      `IFCCOLOURRGB(${encodeIfcString(mat.revitName)},${fmtNum(r)},${fmtNum(g)},${fmtNum(b)})`
    );
    const specular = Number(Math.min(1, Math.max(0.05, mat.shininess / 128)).toFixed(3));
    const renderingId = w.add(
      `IFCSURFACESTYLERENDERING(#${colorId},0.,$,$,$,$,IFCNORMALISEDRATIOMEASURE(${fmtNum(
        specular
      )}),$,.NOTDEFINED.)`
    );
    const surfaceStyleId = w.add(
      `IFCSURFACESTYLE(${encodeIfcString(mat.revitName)},.BOTH.,(#${renderingId}))`
    );
    surfaceStyleByMatId.set(mat.id, surfaceStyleId);
  }

  // Geometry Solids + Styled Items
  const solidIds: number[] = [];
  const defaultMatId = model.materials[0]?.id;
  for (const prim of activePrims) {
    const solidId = writePrimitiveSolid(w, prim, zUpDirId);
    solidIds.push(solidId);

    const matId = matSpecById.has(prim.materialId) ? prim.materialId : defaultMatId;
    const styleId = matId ? surfaceStyleByMatId.get(matId) : undefined;
    if (styleId) {
      w.add(`IFCSTYLEDITEM(#${solidId},(#${styleId}),${encodeIfcString(prim.id)})`);
    }
  }

  const shapeRepId = w.add(
    `IFCSHAPEREPRESENTATION(#${bodySubCtxId},'Body','SweptSolid',(${solidIds
      .map((id) => `#${id}`)
      .join(',')}))`
  );
  const prodDefShapeId = w.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${shapeRepId}))`);

  // Product Entity + Type Entity
  const productPlacementId = w.add(
    `IFCLOCALPLACEMENT(#${storeyLocalPlacementId},#${worldPlacementId})`
  );
  const productGuid = deterministicIfcGuid(`${seedBase}:product`);
  const productTag = model.identity.modelCode || model.templateId;
  const productId = w.add(
    `${mapping.entity}(${encodeIfcString(productGuid)},#${ownerHistoryId},${encodeIfcString(
      model.typeName
    )},${encodeIfcString(model.identity.description)},${encodeIfcString(
      mapping.objectType
    )},#${productPlacementId},#${prodDefShapeId},${encodeIfcString(productTag)},.${
      mapping.predefinedType
    }.)`
  );

  // Type definition (IFC4 signatures differ slightly across FurnitureType / SanitaryTerminalType / BuildingElementProxyType)
  const typeGuid = deterministicIfcGuid(`${seedBase}:type`);
  let typeId: number;
  if (mapping.typeEntity === 'IFCFURNITURETYPE') {
    typeId = w.add(
      `IFCFURNITURETYPE(${encodeIfcString(typeGuid)},#${ownerHistoryId},${encodeIfcString(
        model.typeName
      )},${encodeIfcString(model.identity.description)},$,$,$,${encodeIfcString(
        productTag
      )},$,.NOTDEFINED.,.${mapping.predefinedType}.)`
    );
  } else {
    typeId = w.add(
      `${mapping.typeEntity}(${encodeIfcString(typeGuid)},#${ownerHistoryId},${encodeIfcString(
        model.typeName
      )},${encodeIfcString(model.identity.description)},$,$,$,${encodeIfcString(
        productTag
      )},$,.${mapping.predefinedType}.)`
    );
  }

  w.add(
    `IFCRELDEFINESBYTYPE(${encodeIfcString(deterministicIfcGuid(`${seedBase}:rel_type`))},#${ownerHistoryId},$,$,(#${productId}),#${typeId})`
  );

  // Containment in Storey
  w.add(
    `IFCRELCONTAINEDINSPATIALSTRUCTURE(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:contain`)
    )},#${ownerHistoryId},$,$,(#${productId}),#${storeyId})`
  );

  // Material Association
  if (ifcMaterialIds.length > 0) {
    const matListId = w.add(
      `IFCMATERIALLIST((${ifcMaterialIds.map((id) => `#${id}`).join(',')}))`
    );
    w.add(
      `IFCRELASSOCIATESMATERIAL(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:rel_mat`)
      )},#${ownerHistoryId},$,$,(#${productId}),#${matListId})`
    );
  }

  // PropertySet 1: Standard IFC Common Pset
  const commonProps: number[] = [
    w.propSingleValue(
      'Reference',
      `IFCIDENTIFIER(${encodeIfcString(model.identity.modelCode || model.typeName)})`
    ),
    w.propSingleValue('Status', `IFCLABEL('NEW')`),
  ];
  const commonPsetId = w.add(
    `IFCPROPERTYSET(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:pset_common`)
    )},#${ownerHistoryId},${encodeIfcString(mapping.commonPsetName)},$,(${commonProps
      .map((id) => `#${id}`)
      .join(',')}))`
  );
  w.add(
    `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:rel_pset_common`)
    )},#${ownerHistoryId},$,$,(#${productId}),#${commonPsetId})`
  );

  // PropertySet 2: Info_* Dimensional Parameters + Active Bounds
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;
  const dimProps: number[] = [];
  for (const ip of model.infoParams) {
    dimProps.push(w.propSingleValue(ip.revitName, `IFCLENGTHMEASURE(${fmtNum(ip.meters)})`));
  }
  dimProps.push(
    w.propSingleValue('ActiveWidth_X', `IFCLENGTHMEASURE(${fmtNum(Math.max(0, maxX - minX))})`),
    w.propSingleValue('ActiveDepth_Y', `IFCLENGTHMEASURE(${fmtNum(Math.max(0, maxY - minY))})`),
    w.propSingleValue('ActiveHeight_Z', `IFCLENGTHMEASURE(${fmtNum(Math.max(0, maxZ - minZ))})`),
    w.propSingleValue('OriginMode', `IFCLABEL(${encodeIfcString(model.originMode ?? 'corner')})`)
  );
  const dimPsetId = w.add(
    `IFCPROPERTYSET(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:pset_dims`)
    )},#${ownerHistoryId},'Pset_MuebleGen_Dimensions',$,(${dimProps
      .map((id) => `#${id}`)
      .join(',')}))`
  );
  w.add(
    `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:rel_pset_dims`)
    )},#${ownerHistoryId},$,$,(#${productId}),#${dimPsetId})`
  );

  // PropertySet 3: BIM Identity Metadata
  const idProps: number[] = [
    w.propSingleValue('TemplateId', `IFCTEXT(${encodeIfcString(model.templateId)})`),
    w.propSingleValue('TypeName', `IFCLABEL(${encodeIfcString(model.typeName)})`),
    w.propSingleValue('RevitCategory', `IFCLABEL(${encodeIfcString(model.category)})`),
    w.propSingleValue('Description', `IFCTEXT(${encodeIfcString(model.identity.description)})`),
    w.propSingleValue('TypeComments', `IFCTEXT(${encodeIfcString(model.identity.typeComments)})`),
    w.propSingleValue('PrimitiveCount', `IFCINTEGER(${activePrims.length})`),
  ];
  if (model.identity.manufacturer) {
    idProps.push(
      w.propSingleValue('Manufacturer', `IFCLABEL(${encodeIfcString(model.identity.manufacturer)})`)
    );
  }
  if (model.identity.modelCode) {
    idProps.push(
      w.propSingleValue('ModelCode', `IFCLABEL(${encodeIfcString(model.identity.modelCode)})`)
    );
  }
  if (model.identity.keynote) {
    idProps.push(
      w.propSingleValue('Keynote', `IFCLABEL(${encodeIfcString(model.identity.keynote)})`)
    );
  }
  if (model.identity.classificationCode) {
    idProps.push(
      w.propSingleValue(
        'ClassificationCode',
        `IFCLABEL(${encodeIfcString(model.identity.classificationCode)})`
      )
    );
  }
  if (model.identity.unitCost !== undefined && Number.isFinite(model.identity.unitCost)) {
    idProps.push(w.propSingleValue('UnitCost', `IFCREAL(${fmtNum(model.identity.unitCost)})`));
  }
  if (model.identity.url) {
    idProps.push(w.propSingleValue('URL', `IFCTEXT(${encodeIfcString(model.identity.url)})`));
  }

  const identityPsetId = w.add(
    `IFCPROPERTYSET(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:pset_identity`)
    )},#${ownerHistoryId},'Pset_MuebleGen_Identity',$,(${idProps
      .map((id) => `#${id}`)
      .join(',')}))`
  );
  w.add(
    `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(
      deterministicIfcGuid(`${seedBase}:rel_pset_identity`)
    )},#${ownerHistoryId},$,$,(#${productId}),#${identityPsetId})`
  );

  // Optional Classification Reference
  if (model.identity.classificationCode) {
    const classRefId = w.add(
      `IFCCLASSIFICATIONREFERENCE($,${encodeIfcString(
        model.identity.classificationCode
      )},${encodeIfcString(model.typeName)},$,$,$)`
    );
    w.add(
      `IFCRELASSOCIATESCLASSIFICATION(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:rel_class`)
      )},#${ownerHistoryId},$,$,(#${productId}),#${classRefId})`
    );
  }

  // Optional MEP Connectors summary PropertySet
  if (model.connectors && model.connectors.length > 0) {
    const mepProps: number[] = [
      w.propSingleValue('ConnectorCount', `IFCINTEGER(${model.connectors.length})`),
      ...model.connectors.map((c) =>
        w.propSingleValue(
          `MEP_${c.id}`,
          `IFCLABEL(${encodeIfcString(
            `${c.kind} @ (${c.position.map((v) => v.toFixed(3)).join(', ')})`
          )})`
        )
      ),
    ];
    const mepPsetId = w.add(
      `IFCPROPERTYSET(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:pset_mep`)
      )},#${ownerHistoryId},'Pset_MuebleGen_MEP',$,(${mepProps
        .map((id) => `#${id}`)
        .join(',')}))`
    );
    w.add(
      `IFCRELDEFINESBYPROPERTIES(${encodeIfcString(
        deterministicIfcGuid(`${seedBase}:rel_pset_mep`)
      )},#${ownerHistoryId},$,$,(#${productId}),#${mepPsetId})`
    );
  }

  const headerLines = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${encodeIfcString(filename)},${encodeIfcString(
      timestampIso
    )},('MuebleGen User'),('MuebleGen Revit Studio'),'MuebleGen IFC4 Exporter','MuebleGen Revit Studio','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];

  return [...headerLines, ...w.getDataLines(), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
}
