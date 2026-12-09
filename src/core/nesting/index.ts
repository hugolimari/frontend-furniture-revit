import { ModelIR, ParamValue } from '../types';
import {
  clampKerfMm,
  clampTrimMm,
  clampWastePct,
  createDefaultNestingConfig,
  resolveSheetFromCatalog,
  sanitizeAlgorithm,
} from './catalog';
import {
  computeEdgeBandSummary,
  computeHardwareSummary,
  extractPanelPieces,
} from './extract';
import { packPiecesOntoSheets } from './packer';
import {
  NestingConfig,
  NestingGroupResult,
  NestingPieceInput,
  NestingPlanResult,
} from './types';

function roundPct(v: number): number {
  return Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
}

function roundAreaM2(mm2: number): number {
  return Math.round((mm2 / 1_000_000) * 1000) / 1000;
}

/**
 * Computes the complete deterministic 2D board cutting optimization plan, edge banding
 * linear meters (with waste), and automatic hardware count for a ModelIR.
 */
export function computeNestingPlan(
  model: ModelIR,
  partialConfig?: Partial<NestingConfig>,
  resolvedParams?: Record<string, ParamValue>
): NestingPlanResult {
  const defaults = createDefaultNestingConfig();
  const sheetCatalog =
    partialConfig?.sheetCatalog && partialConfig.sheetCatalog.length > 0
      ? partialConfig.sheetCatalog
      : defaults.sheetCatalog;
  const defaultSheetId = partialConfig?.defaultSheetId ?? sheetCatalog[0].id;
  const kerfMm = clampKerfMm(partialConfig?.kerfMm ?? defaults.kerfMm);
  const trimMm = clampTrimMm(partialConfig?.trimMm ?? defaults.trimMm);
  const algorithm = sanitizeAlgorithm(partialConfig?.algorithm ?? defaults.algorithm);
  const edgeBandWastePct = clampWastePct(
    partialConfig?.edgeBandWastePct ?? defaults.edgeBandWastePct
  );
  const respectGrainByMaterial = partialConfig?.respectGrainByMaterial;
  const sheetIdByGroupKey = partialConfig?.sheetIdByGroupKey ?? {};

  const pieces = extractPanelPieces(model, respectGrainByMaterial);

  // Group panel pieces deterministically by (materialId, thicknessMm)
  const grouped = new Map<string, NestingPieceInput[]>();
  const groupOrder: string[] = [];

  for (const piece of pieces) {
    const groupKey = `${piece.materialId}::${piece.thicknessMm}`;
    const list = grouped.get(groupKey);
    if (list) {
      list.push(piece);
    } else {
      grouped.set(groupKey, [piece]);
      groupOrder.push(groupKey);
    }
  }

  // Sort groups deterministically: materialId then thickness descending
  groupOrder.sort((a, b) => {
    const [matA, thkA] = a.split('::');
    const [matB, thkB] = b.split('::');
    const matDiff = matA.localeCompare(matB);
    if (matDiff !== 0) return matDiff;
    return Number(thkB) - Number(thkA);
  });

  const groups: NestingGroupResult[] = [];
  let totalSheets = 0;
  let totalPlacedPieces = 0;
  let totalUnplacedPieces = 0;
  let totalUsedAreaMm2 = 0;
  let totalGrossSheetsAreaMm2 = 0;

  for (const groupKey of groupOrder) {
    const groupPieces = grouped.get(groupKey)!;
    const sample = groupPieces[0];
    const sheetSpec = resolveSheetFromCatalog(
      sheetCatalog,
      sheetIdByGroupKey[groupKey],
      defaultSheetId
    );

    const { sheets, unplaced } = packPiecesOntoSheets(groupPieces, sheetSpec, {
      kerfMm,
      trimMm,
      algorithm,
    });

    const groupUsedMm2 = sheets.reduce((sum, s) => sum + s.usedAreaMm2, 0);
    const groupGrossMm2 = sheets.reduce((sum, s) => sum + s.grossAreaMm2, 0);
    const utilizationPct =
      groupGrossMm2 > 0 ? roundPct((groupUsedMm2 / groupGrossMm2) * 100) : 0;
    const wastePct = sheets.length > 0 ? roundPct(100 - utilizationPct) : 0;

    totalSheets += sheets.length;
    totalPlacedPieces += groupPieces.length - unplaced.length;
    totalUnplacedPieces += unplaced.length;
    totalUsedAreaMm2 += groupUsedMm2;
    totalGrossSheetsAreaMm2 += groupGrossMm2;

    groups.push({
      groupKey,
      materialId: sample.materialId,
      materialName: sample.materialName,
      materialRgb: sample.materialRgb,
      thicknessMm: sample.thicknessMm,
      grainLocked: !sample.allowRotate,
      sheetSpec,
      sheetCount: sheets.length,
      pieceCount: groupPieces.length,
      sheets,
      unplaced,
      totalPiecesAreaM2: roundAreaM2(groupUsedMm2),
      totalSheetsAreaM2: roundAreaM2(groupGrossMm2),
      utilizationPct,
      wastePct,
    });
  }

  const overallUtilizationPct =
    totalGrossSheetsAreaMm2 > 0
      ? roundPct((totalUsedAreaMm2 / totalGrossSheetsAreaMm2) * 100)
      : 0;
  const overallWastePct = totalSheets > 0 ? roundPct(100 - overallUtilizationPct) : 0;

  const edgeBanding = computeEdgeBandSummary(pieces, edgeBandWastePct);
  const hardware = computeHardwareSummary(model, resolvedParams);

  return {
    templateId: model.templateId,
    typeName: model.typeName,
    config: {
      defaultSheetId,
      kerfMm,
      trimMm,
      algorithm,
      edgeBandWastePct,
    },
    groups,
    totalSheets,
    totalPanelPieces: pieces.length,
    totalPlacedPieces,
    totalUnplacedPieces,
    totalPiecesAreaM2: roundAreaM2(totalUsedAreaMm2),
    totalSheetsAreaM2: roundAreaM2(totalGrossSheetsAreaMm2),
    overallUtilizationPct,
    overallWastePct,
    edgeBanding,
    hardware,
  };
}

export * from './types';
export * from './catalog';
export * from './packer';
export * from './extract';
export * from './costing';
export * from './exporters';
