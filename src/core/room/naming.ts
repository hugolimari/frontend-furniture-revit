import { hasForbiddenRevitChars } from '../geometry/sanitizer';
import { Bounds3D, ModelIR, OriginMode, ParamValue, RevitCategoryId, Vec3 } from '../types';
import { RoomEvaluationResult, RoomInstanceEvaluation } from './analysis';
import { SpatialFootprint } from './geometry';
import { RoomSceneSpecV1, roundRoomMeters } from './schema';

export interface RoomExportItemPlan {
  /** 1-based deterministic order index. */
  index: number;
  /** Short traceable tag such as M01, M02, ... */
  code: string;
  instanceId: string;
  templateId: string;
  name: string;
  /** Unique ASCII lowercase slug with zero collisions across the room. */
  slug: string;
  /** Unique Revit-safe family identifier (without extension). */
  familyName: string;
  /** Unique Revit-safe FamilyType name embedded into the compiled ModelIR. */
  typeName: string;
  /** Collision-free filename for the individual Revit .py script. */
  scriptFileName: string;
  /** Path inside the room ZIP bundle (forward slashes). */
  scriptPath: string;
  /** Exact world placement [x, y, z] in meters. */
  position: Vec3;
  /** Exact rotation around +Z in degrees, normalized [0, 360). */
  rotationDeg: number;
  originMode: OriginMode;
  category: RevitCategoryId;
  dimensionsMeters: Vec3;
  footprint: SpatialFootprint;
  hasCollision: boolean;
  hasCirculationIssue: boolean;
  /** Export-ready ModelIR with sanitized unique typeName and Revit-safe material names. */
  model: ModelIR;
  resolvedParams: Record<string, ParamValue>;
}

export interface RoomSkippedInstance {
  instanceId: string;
  templateId: string;
  name: string;
  reason: string;
}

export interface RoomExportBundlePaths {
  readme: string;
  manifest: string;
  revitMaster: string;
  sceneGlb: string;
  sceneIfc: string;
  planSvg: string;
  sceneDxf: string;
  bomCsv: string;
  nestingCsv: string;
  nestingSvg: string;
}

export interface RoomExportPlan {
  roomId: string;
  roomName: string;
  roomSlug: string;
  zipFilename: string;
  paths: RoomExportBundlePaths;
  items: RoomExportItemPlan[];
  skipped: RoomSkippedInstance[];
}

const REVIT_FORBIDDEN_RE = /[\\:{}[\]|;<>?`~]+/g;

/**
 * Normalizes any Unicode text into a deterministic, portable ASCII lowercase slug
 * safe for ZIP paths, Revit filenames, DXF layers, and cross-platform filesystems.
 */
export function sanitizeRoomSlug(raw: string, fallback = 'item', maxLength = 42): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  const trimmed = ascii.slice(0, maxLength).replace(/_+$/g, '');
  return trimmed.length > 0 ? trimmed : fallback;
}

/**
 * Strips Revit forbidden characters (`\ : { } [ ] | ; < > ? \` ~`) and collapses whitespace
 * so family names, type names, and material names always pass Revit 2024-2027 validation.
 */
export function sanitizeRevitSafeName(raw: string, fallback = 'KubicBIM_Item', maxLength = 72): string {
  const cleaned = raw
    .replace(REVIT_FORBIDDEN_RE, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();

  if (!cleaned || hasForbiddenRevitChars(cleaned)) {
    return fallback;
  }
  return cleaned;
}

function allocateUniqueKey(base: string, usedLower: Set<string>, separator = '_'): string {
  const normalizedBase = base.trim() || 'item';
  let candidate = normalizedBase;
  let suffix = 2;
  while (usedLower.has(candidate.toLowerCase())) {
    candidate = `${normalizedBase}${separator}${suffix++}`;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}

function sanitizeExportModel(
  itemEval: RoomInstanceEvaluation,
  uniqueTypeName: string
): ModelIR {
  const src = itemEval.model!;
  const safeMaterials = src.materials.map((m, idx) => ({
    ...m,
    revitName: sanitizeRevitSafeName(m.revitName, `KubicBIM_Mat_${idx + 1}`, 64),
  }));

  let safeVariants = src.typeVariants;
  if (safeVariants && safeVariants.length > 0) {
    const usedVariantNames = new Set<string>([uniqueTypeName.toLowerCase()]);
    safeVariants = safeVariants.map((v, idx) => {
      const cleaned = sanitizeRevitSafeName(v.typeName, `Variant_${idx + 1}`, 64);
      const uniqueVar = allocateUniqueKey(cleaned, usedVariantNames, ' ');
      return { ...v, typeName: uniqueVar };
    });
  }

  return {
    ...src,
    typeName: uniqueTypeName,
    materials: safeMaterials,
    ...(safeVariants ? { typeVariants: safeVariants } : {}),
  };
}

function boundsDimensions(bounds: Bounds3D): Vec3 {
  return [
    roundRoomMeters(Math.max(0, bounds[1] - bounds[0])),
    roundRoomMeters(Math.max(0, bounds[3] - bounds[2])),
    roundRoomMeters(Math.max(0, bounds[5] - bounds[4])),
  ];
}

/**
 * Builds a complete, deterministic, collision-free naming and export plan for all
 * furniture instances and bundle artifacts in a room scene.
 */
export function buildRoomExportPlan(
  scene: RoomSceneSpecV1,
  evaluation: RoomEvaluationResult
): RoomExportPlan {
  const roomSlug = sanitizeRoomSlug(scene.name || scene.id, 'ambiente_kubicbim', 40);
  const zipFilename = `${roomSlug}_kubicbim_ambiente.zip`;

  const paths: RoomExportBundlePaths = {
    readme: 'README.md',
    manifest: 'room_manifest.json',
    revitMaster: 'revit/assemble_room_revit2027.py',
    sceneGlb: `scene/${roomSlug}_scene.glb`,
    sceneIfc: `scene/${roomSlug}_scene.ifc`,
    planSvg: `cad/${roomSlug}_plan.svg`,
    sceneDxf: `cad/${roomSlug}_scene.dxf`,
    bomCsv: `production/${roomSlug}_bom_consolidado.csv`,
    nestingCsv: `production/${roomSlug}_corte_consolidado.csv`,
    nestingSvg: `production/${roomSlug}_corte_consolidado.svg`,
  };

  const usedSlugs = new Set<string>();
  const usedFamilyNames = new Set<string>();
  const usedTypeNames = new Set<string>();
  const usedScriptFiles = new Set<string>();

  const items: RoomExportItemPlan[] = [];
  const skipped: RoomSkippedInstance[] = [];

  let compiledCount = 0;

  for (const itemEval of evaluation.instances) {
    const inst = itemEval.instance;
    if (!itemEval.model) {
      skipped.push({
        instanceId: inst.id,
        templateId: inst.templateId,
        name: inst.name,
        reason: itemEval.buildError ?? 'Model could not be compiled.',
      });
      continue;
    }

    compiledCount += 1;
    const padded = String(compiledCount).padStart(2, '0');
    const code = `M${padded}`;

    const baseSlug = sanitizeRoomSlug(inst.name || inst.templateId, `mueble_${padded}`, 36);
    const slug = allocateUniqueKey(baseSlug, usedSlugs, '_');

    const baseFamily = sanitizeRevitSafeName(`KubicBIM_${padded}_${slug}`, `KubicBIM_${padded}`, 64);
    const familyName = allocateUniqueKey(baseFamily, usedFamilyNames, '_');

    const rawTypeLabel = inst.name.trim()
      ? `${code} - ${inst.name.trim()}`
      : `${code} - ${itemEval.model.typeName}`;
    const baseType = sanitizeRevitSafeName(rawTypeLabel, `KubicBIM_${code}`, 64);
    const typeName = allocateUniqueKey(baseType, usedTypeNames, ' ');

    const baseScriptFile = `${padded}_${slug}_revit2027.py`;
    const scriptFileName = allocateUniqueKey(baseScriptFile, usedScriptFiles, '_');
    const scriptPath = `revit/families/${scriptFileName}`;

    const exportModel = sanitizeExportModel(itemEval, typeName);

    items.push({
      index: compiledCount,
      code,
      instanceId: inst.id,
      templateId: inst.templateId,
      name: inst.name,
      slug,
      familyName,
      typeName,
      scriptFileName,
      scriptPath,
      position: [
        roundRoomMeters(inst.position[0]),
        roundRoomMeters(inst.position[1]),
        roundRoomMeters(inst.position[2]),
      ],
      rotationDeg: inst.rotationDeg,
      originMode: inst.originMode ?? 'center',
      category: exportModel.category,
      dimensionsMeters: boundsDimensions(itemEval.footprint.localBounds),
      footprint: itemEval.footprint,
      hasCollision: itemEval.hasCollision,
      hasCirculationIssue: itemEval.hasCirculationIssue,
      model: exportModel,
      resolvedParams: itemEval.resolvedParams,
    });
  }

  return {
    roomId: scene.id,
    roomName: scene.name,
    roomSlug,
    zipFilename,
    paths,
    items,
    skipped,
  };
}
