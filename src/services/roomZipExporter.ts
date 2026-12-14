import { strToU8, zipSync } from 'fflate';
import {
  buildRoomExportPlan,
  buildRoomManifestData,
  compileRevit2027,
  compileRoomRevitMasterScript,
  computeRoomBomSummary,
  computeRoomCuttingPlan,
  exportNestingCsv,
  exportNestingSvg,
  exportRoomBomCsv,
  exportRoomDxf,
  exportRoomManifestJson,
  exportRoomPlanSvg,
  exportRoomReadmeMd,
  Language,
  NestingConfig,
  PricingConfig,
  RoomBomConsolidation,
  RoomBundleManifestV1,
  RoomCuttingConsolidation,
  RoomEvaluationResult,
  RoomExportPlan,
  RoomSceneSpecV1,
  UnitMode,
} from '../core';
import { downloadBinaryFile } from './exporter';
import { exportRoomIfc } from './roomIfcExporter';
import { exportRoomGlb } from './roomMeshExporter';

export interface BuildRoomExportBundleInput {
  scene: RoomSceneSpecV1;
  evaluation: RoomEvaluationResult;
  language?: Language;
  unitMode?: UnitMode;
  nestingConfig?: Partial<NestingConfig>;
  pricingConfig?: PricingConfig;
  timestampIso?: string;
}

export interface RoomZipEntryMeta {
  path: string;
  byteLength: number;
  category: 'docs' | 'revit' | 'scene' | 'cad' | 'production';
}

export interface RoomExportBundleResult {
  filename: string;
  zipBytes: Uint8Array;
  entries: RoomZipEntryMeta[];
  plan: RoomExportPlan;
  manifest: RoomBundleManifestV1;
  bom: RoomBomConsolidation;
  cutting: RoomCuttingConsolidation;
}

function toLfU8(text: string): Uint8Array {
  return strToU8(text.replace(/\r\n/g, '\n'));
}

/**
 * Builds the complete 100% client-side room export .zip package using `fflate`:
 * - `README.md` + `room_manifest.json`
 * - `revit/assemble_room_revit2027.py` + `revit/families/<NN>_<slug>_revit2027.py`
 * - `scene/<roomSlug>_scene.glb` + `scene/<roomSlug>_scene.ifc`
 * - `cad/<roomSlug>_plan.svg` + `cad/<roomSlug>_scene.dxf`
 * - `production/<roomSlug>_bom_consolidado.csv` + `_corte_consolidado.csv` + `_corte_consolidado.svg`
 */
export async function buildRoomExportBundle(
  input: BuildRoomExportBundleInput
): Promise<RoomExportBundleResult> {
  const language = input.language ?? 'es';
  const unitMode = input.unitMode ?? 'm';
  const plan = buildRoomExportPlan(input.scene, input.evaluation);
  const bom = computeRoomBomSummary(plan);
  const cutting = computeRoomCuttingPlan(
    plan,
    input.nestingConfig,
    input.pricingConfig,
    language
  );
  const manifest = buildRoomManifestData(input.scene, input.evaluation, plan, bom, cutting);

  const files: Record<string, Uint8Array> = {};
  const entries: RoomZipEntryMeta[] = [];

  const addFile = (
    path: string,
    bytes: Uint8Array,
    category: RoomZipEntryMeta['category']
  ) => {
    if (path in files) {
      throw new Error(`Duplicate ZIP entry path detected: "${path}"`);
    }
    files[path] = bytes;
    entries.push({ path, byteLength: bytes.byteLength, category });
  };

  // 1. Documentation & Manifest
  addFile(
    plan.paths.readme,
    toLfU8(exportRoomReadmeMd(input.scene, input.evaluation, plan, bom, cutting, language)),
    'docs'
  );
  addFile(plan.paths.manifest, toLfU8(exportRoomManifestJson(manifest)), 'docs');

  // 2. Revit 2024-2027 Master Script + Per-Furniture Individual Family Scripts
  addFile(
    plan.paths.revitMaster,
    toLfU8(compileRoomRevitMasterScript(input.scene, input.evaluation, plan)),
    'revit'
  );
  for (const item of plan.items) {
    const pyScript = compileRevit2027(item.model, { typeName: item.typeName });
    addFile(item.scriptPath, toLfU8(pyScript), 'revit');
  }

  // 3. Unified 3D Scene (.glb) & OpenBIM IFC4 (.ifc)
  const glbBuffer = await exportRoomGlb(input.scene, input.evaluation, plan);
  addFile(plan.paths.sceneGlb, new Uint8Array(glbBuffer), 'scene');

  const ifcText = exportRoomIfc(input.scene, input.evaluation, {
    filename: `${plan.roomSlug}_scene.ifc`,
    timestampIso: input.timestampIso,
    plan,
  });
  addFile(plan.paths.sceneIfc, toLfU8(ifcText), 'scene');

  // 4. Unified Architectural Floorplan (.svg) & CAD (.dxf)
  const svgText = exportRoomPlanSvg(input.scene, input.evaluation, plan, {
    language,
    unitMode,
    showDimensions: true,
    showLabels: true,
    showValidationAlerts: true,
  });
  addFile(plan.paths.planSvg, toLfU8(svgText), 'cad');

  const dxfText = exportRoomDxf(input.scene, input.evaluation, plan);
  addFile(plan.paths.sceneDxf, toLfU8(dxfText), 'cad');

  // 5. Consolidated BOM CSV & 2D Cutting Plan / Budget (CSV + SVG)
  addFile(plan.paths.bomCsv, toLfU8(exportRoomBomCsv(bom, language)), 'production');
  addFile(
    plan.paths.nestingCsv,
    toLfU8(exportNestingCsv(cutting.plan, cutting.estimate, language)),
    'production'
  );
  addFile(
    plan.paths.nestingSvg,
    toLfU8(exportNestingSvg(cutting.plan, { language })),
    'production'
  );

  const zipBytes = zipSync(files, { level: 6 });

  return {
    filename: plan.zipFilename,
    zipBytes,
    entries,
    plan,
    manifest,
    bom,
    cutting,
  };
}

/**
 * Generates and downloads the complete room export `.zip` file in the browser.
 */
export async function exportRoomZipFile(
  input: BuildRoomExportBundleInput
): Promise<RoomExportBundleResult> {
  const bundle = await buildRoomExportBundle(input);
  downloadBinaryFile(bundle.filename, 'application/zip', bundle.zipBytes);
  return bundle;
}
