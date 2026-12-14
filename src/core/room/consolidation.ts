import { BomRow, computeBomSummary } from '../export/exportBomCsv';
import {
  clampKerfMm,
  clampTrimMm,
  clampWastePct,
  createDefaultNestingConfig,
  resolveSheetFromCatalog,
  sanitizeAlgorithm,
} from '../nesting/catalog';
import { createDefaultPricingConfig, estimateNestingCost } from '../nesting/costing';
import {
  computeEdgeBandSummary,
  computeHardwareSummary,
  extractPanelPieces,
} from '../nesting/extract';
import { packPiecesOntoSheets } from '../nesting/packer';
import {
  CostEstimate,
  HardwareItemKind,
  HardwareSummary,
  HardwareSummaryItem,
  NestingConfig,
  NestingGroupResult,
  NestingPieceInput,
  NestingPlanResult,
  PricingConfig,
} from '../nesting/types';
import { Language, PartRole } from '../types';
import { RoomExportPlan, sanitizeRoomSlug } from './naming';

const ROLE_ORDER: Record<PartRole, number> = {
  panel: 0,
  trim: 1,
  hardware: 2,
  fixture: 3,
};

function csvEscape(value: string | number): string {
  const raw = String(value);
  const str = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rgbToHexCompact([r, g, b]: [number, number, number]): string {
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `${ch(r)}${ch(g)}${ch(b)}`;
}

function roundPct(v: number): number {
  return Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
}

function roundAreaM2(mm2: number): number {
  return Math.round((mm2 / 1_000_000) * 1000) / 1000;
}

export interface RoomBomRowSource {
  code: string;
  instanceId: string;
  name: string;
  quantity: number;
}

export interface RoomConsolidatedBomRow extends BomRow {
  sources: RoomBomRowSource[];
}

export interface RoomInstanceBomSummary {
  code: string;
  instanceId: string;
  templateId: string;
  name: string;
  totalPieces: number;
  totalAreaM2: number;
  totalVolumeM3: number;
  countsByRole: Record<PartRole, number>;
}

export interface RoomBomConsolidation {
  roomName: string;
  roomSlug: string;
  rows: RoomConsolidatedBomRow[];
  perInstance: RoomInstanceBomSummary[];
  totalPieces: number;
  totalAreaM2: number;
  totalVolumeM3: number;
  countsByRole: Record<PartRole, number>;
}

/**
 * Consolidates BOM summaries across every furniture instance in the room
 * (reusing `computeBomSummary` from `exportBomCsv.ts`), merging identical parts
 * while retaining full per-furniture traceability.
 */
export function computeRoomBomSummary(plan: RoomExportPlan): RoomBomConsolidation {
  const grouped = new Map<
    string,
    {
      row: RoomConsolidatedBomRow;
      orderIndex: number;
    }
  >();
  let orderCounter = 0;

  const perInstance: RoomInstanceBomSummary[] = [];

  for (const item of plan.items) {
    const summary = computeBomSummary(item.model);
    perInstance.push({
      code: item.code,
      instanceId: item.instanceId,
      templateId: item.templateId,
      name: item.name,
      totalPieces: summary.totalPieces,
      totalAreaM2: summary.totalAreaM2,
      totalVolumeM3: summary.totalVolumeM3,
      countsByRole: { ...summary.countsByRole },
    });

    for (const row of summary.rows) {
      const key = `${row.role}\0${row.partName}\0${row.material}\0${row.lengthMm}\0${row.widthMm}\0${row.thicknessMm}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.row.quantity += row.quantity;
        existing.row.areaM2 += row.areaM2;
        existing.row.volumeM3 += row.volumeM3;
        existing.row.sources.push({
          code: item.code,
          instanceId: item.instanceId,
          name: item.name,
          quantity: row.quantity,
        });
      } else {
        grouped.set(key, {
          orderIndex: orderCounter++,
          row: {
            ...row,
            sources: [
              {
                code: item.code,
                instanceId: item.instanceId,
                name: item.name,
                quantity: row.quantity,
              },
            ],
          },
        });
      }
    }
  }

  const sorted = Array.from(grouped.values()).sort(
    (a, b) => ROLE_ORDER[a.row.role] - ROLE_ORDER[b.row.role] || a.orderIndex - b.orderIndex
  );

  const countsByRole: Record<PartRole, number> = {
    panel: 0,
    trim: 0,
    hardware: 0,
    fixture: 0,
  };
  let totalPieces = 0;
  let totalAreaM2 = 0;
  let totalVolumeM3 = 0;

  const rows: RoomConsolidatedBomRow[] = sorted.map(({ row }) => {
    countsByRole[row.role] += row.quantity;
    totalPieces += row.quantity;
    totalAreaM2 += row.areaM2;
    totalVolumeM3 += row.volumeM3;
    return row;
  });

  return {
    roomName: plan.roomName,
    roomSlug: plan.roomSlug,
    rows,
    perInstance,
    totalPieces,
    totalAreaM2,
    totalVolumeM3,
    countsByRole,
  };
}

/**
 * Exports the consolidated multi-furniture room BOM as a UTF-8 CSV (with BOM mark and CSV-injection escaping).
 */
export function exportRoomBomCsv(
  consolidation: RoomBomConsolidation,
  language: Language = 'es'
): string {
  const lines: string[] = [
    'role,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3,furniture_sources',
  ];

  for (const row of consolidation.rows) {
    const sourceLabel = row.sources
      .map((s) => `${s.code}:${s.name}(x${s.quantity})`)
      .join('; ');
    lines.push(
      [
        csvEscape(row.role),
        row.quantity,
        csvEscape(row.partName),
        csvEscape(row.material),
        row.lengthMm,
        row.widthMm,
        row.thicknessMm,
        row.areaM2.toFixed(4),
        row.volumeM3.toFixed(5),
        csvEscape(sourceLabel),
      ].join(',')
    );
  }

  lines.push('');
  lines.push(
    'summary_section,code,furniture_name,template_id,total_pieces,panels,trims,hardware,fixtures,area_m2,volume_m3'
  );
  for (const inst of consolidation.perInstance) {
    lines.push(
      [
        'FURNITURE',
        csvEscape(inst.code),
        csvEscape(inst.name),
        csvEscape(inst.templateId),
        inst.totalPieces,
        inst.countsByRole.panel,
        inst.countsByRole.trim,
        inst.countsByRole.hardware,
        inst.countsByRole.fixture,
        inst.totalAreaM2.toFixed(4),
        inst.totalVolumeM3.toFixed(5),
      ].join(',')
    );
  }
  lines.push(
    [
      'ROOM_TOTAL',
      '',
      csvEscape(
        language === 'es'
          ? `Total Ambiente: ${consolidation.roomName}`
          : `Room Total: ${consolidation.roomName}`
      ),
      '',
      consolidation.totalPieces,
      consolidation.countsByRole.panel,
      consolidation.countsByRole.trim,
      consolidation.countsByRole.hardware,
      consolidation.countsByRole.fixture,
      consolidation.totalAreaM2.toFixed(4),
      consolidation.totalVolumeM3.toFixed(5),
    ].join(',')
  );

  return `\uFEFF${lines.join('\n')}\n`;
}

export interface RoomInstanceCuttingSummary {
  code: string;
  instanceId: string;
  templateId: string;
  name: string;
  panelPieces: number;
  doorCount: number;
  drawerCount: number;
  hardwareTotal: number;
}

export interface RoomCuttingConsolidation {
  plan: NestingPlanResult;
  estimate: CostEstimate;
  perInstance: RoomInstanceCuttingSummary[];
}

function buildMergedHardwareSummary(summaries: ReadonlyArray<HardwareSummary>): HardwareSummary {
  const totals: Record<HardwareItemKind, number> = {
    pulls: 0,
    hinges: 0,
    drawer_slides: 0,
    hanging_rods: 0,
    leveling_feet: 0,
    other_hardware: 0,
  };
  let doorCount = 0;
  let drawerCount = 0;

  for (const hw of summaries) {
    totals.pulls += hw.totals.pulls;
    totals.hinges += hw.totals.hinges;
    totals.drawer_slides += hw.totals.drawer_slides;
    totals.hanging_rods += hw.totals.hanging_rods;
    totals.leveling_feet += hw.totals.leveling_feet;
    totals.other_hardware += hw.totals.other_hardware;
    doorCount += hw.doorCount;
    drawerCount += hw.drawerCount;
  }

  const items: HardwareSummaryItem[] = [];
  if (totals.pulls > 0) {
    items.push({
      kind: 'pulls',
      quantity: totals.pulls,
      unit: 'pcs',
      basis: {
        es: `${totals.pulls} tirador(es) acumulados en el ambiente`,
        en: `${totals.pulls} pull(s) summed across the room`,
      },
    });
  }
  if (totals.hinges > 0) {
    items.push({
      kind: 'hinges',
      quantity: totals.hinges,
      unit: 'pcs',
      basis: {
        es: `${doorCount} puerta(s) activa(s) en el ambiente (2–4 bisagras c/u)`,
        en: `${doorCount} active door(s) in the room (2–4 hinges each)`,
      },
    });
  }
  if (totals.drawer_slides > 0) {
    items.push({
      kind: 'drawer_slides',
      quantity: totals.drawer_slides,
      unit: 'pairs',
      basis: {
        es: `${drawerCount} cajón(es) activo(s) en el ambiente (1 par c/u)`,
        en: `${drawerCount} active drawer(s) in the room (1 pair each)`,
      },
    });
  }
  if (totals.hanging_rods > 0) {
    items.push({
      kind: 'hanging_rods',
      quantity: totals.hanging_rods,
      unit: 'pcs',
      basis: {
        es: `${totals.hanging_rods} tubo(s) colgador(es) en el ambiente`,
        en: `${totals.hanging_rods} hanging rod(s) in the room`,
      },
    });
  }
  if (totals.leveling_feet > 0) {
    items.push({
      kind: 'leveling_feet',
      quantity: totals.leveling_feet,
      unit: 'pcs',
      basis: {
        es: `${totals.leveling_feet} pata(s) / nivelador(es) en el ambiente`,
        en: `${totals.leveling_feet} foot/leveler(s) in the room`,
      },
    });
  }
  if (totals.other_hardware > 0) {
    items.push({
      kind: 'other_hardware',
      quantity: totals.other_hardware,
      unit: 'pcs',
      basis: {
        es: `${totals.other_hardware} accesorio(s) metálico(s) adicional(es)`,
        en: `${totals.other_hardware} additional hardware accessory(ies)`,
      },
    });
  }

  return {
    items,
    totals,
    doorCount,
    drawerCount,
  };
}

/**
 * Consolidates 2D board cutting optimization (Nesting), edge banding linear meters,
 * automatic hardware counts, and estimated fabrication budget across ALL furniture
 * instances in the room (reusing `src/core/nesting/`).
 *
 * Panels sharing identical material name, RGB finish, and thickness across different
 * furniture pieces are grouped together so sheets are genuinely shared and optimized.
 */
export function computeRoomCuttingPlan(
  roomPlan: RoomExportPlan,
  partialNestingConfig?: Partial<NestingConfig>,
  pricingConfig?: PricingConfig,
  language: Language = 'es'
): RoomCuttingConsolidation {
  const defaults = createDefaultNestingConfig();
  const sheetCatalog =
    partialNestingConfig?.sheetCatalog && partialNestingConfig.sheetCatalog.length > 0
      ? partialNestingConfig.sheetCatalog
      : defaults.sheetCatalog;
  const defaultSheetId = partialNestingConfig?.defaultSheetId ?? sheetCatalog[0].id;
  const kerfMm = clampKerfMm(partialNestingConfig?.kerfMm ?? defaults.kerfMm);
  const trimMm = clampTrimMm(partialNestingConfig?.trimMm ?? defaults.trimMm);
  const algorithm = sanitizeAlgorithm(partialNestingConfig?.algorithm ?? defaults.algorithm);
  const edgeBandWastePct = clampWastePct(
    partialNestingConfig?.edgeBandWastePct ?? defaults.edgeBandWastePct
  );
  const respectGrainByMaterial = partialNestingConfig?.respectGrainByMaterial;
  const sheetIdByGroupKey = partialNestingConfig?.sheetIdByGroupKey ?? {};

  const allPieces: NestingPieceInput[] = [];
  const hardwareSummaries: HardwareSummary[] = [];
  const perInstance: RoomInstanceCuttingSummary[] = [];

  for (const item of roomPlan.items) {
    const rawPieces = extractPanelPieces(item.model, respectGrainByMaterial);
    const hw = computeHardwareSummary(item.model, item.resolvedParams);
    hardwareSummaries.push(hw);

    const hwTotal =
      hw.totals.pulls +
      hw.totals.hinges +
      hw.totals.drawer_slides +
      hw.totals.hanging_rods +
      hw.totals.leveling_feet +
      hw.totals.other_hardware;

    perInstance.push({
      code: item.code,
      instanceId: item.instanceId,
      templateId: item.templateId,
      name: item.name,
      panelPieces: rawPieces.length,
      doorCount: hw.doorCount,
      drawerCount: hw.drawerCount,
      hardwareTotal: hwTotal,
    });

    for (const piece of rawPieces) {
      const canonicalMatId = `${sanitizeRoomSlug(piece.materialName, piece.materialId, 28)}_${rgbToHexCompact(
        piece.materialRgb
      )}`;
      const grainLockedOverride =
        respectGrainByMaterial && canonicalMatId in respectGrainByMaterial
          ? Boolean(respectGrainByMaterial[canonicalMatId])
          : respectGrainByMaterial && piece.materialId in respectGrainByMaterial
            ? Boolean(respectGrainByMaterial[piece.materialId])
            : !piece.allowRotate;

      allPieces.push({
        ...piece,
        id: `${item.code}_${piece.id}`,
        label: `${item.code} ${piece.label}`,
        materialId: canonicalMatId,
        allowRotate: !grainLockedOverride,
      });
    }
  }

  // Group panel pieces deterministically by (canonicalMaterialId, thicknessMm)
  const grouped = new Map<string, NestingPieceInput[]>();
  const groupOrder: string[] = [];

  for (const piece of allPieces) {
    const groupKey = `${piece.materialId}::${piece.thicknessMm}`;
    const list = grouped.get(groupKey);
    if (list) {
      list.push(piece);
    } else {
      grouped.set(groupKey, [piece]);
      groupOrder.push(groupKey);
    }
  }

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

  const edgeBanding = computeEdgeBandSummary(allPieces, edgeBandWastePct);
  const hardware = buildMergedHardwareSummary(hardwareSummaries);

  const plan: NestingPlanResult = {
    templateId: roomPlan.roomSlug,
    typeName: roomPlan.roomName,
    config: {
      defaultSheetId,
      kerfMm,
      trimMm,
      algorithm,
      edgeBandWastePct,
    },
    groups,
    totalSheets,
    totalPanelPieces: allPieces.length,
    totalPlacedPieces,
    totalUnplacedPieces,
    totalPiecesAreaM2: roundAreaM2(totalUsedAreaMm2),
    totalSheetsAreaM2: roundAreaM2(totalGrossSheetsAreaMm2),
    overallUtilizationPct,
    overallWastePct,
    edgeBanding,
    hardware,
  };

  const effectivePricing = pricingConfig ?? createDefaultPricingConfig();
  const estimate = estimateNestingCost(plan, effectivePricing, language);

  return {
    plan,
    estimate,
    perInstance,
  };
}
