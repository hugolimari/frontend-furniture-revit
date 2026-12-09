import { EdgeBandSpec, EdgeBandThickness, Language } from '../types';

export type { EdgeBandSpec, EdgeBandThickness };

export type NestingAlgorithm = 'maxrects' | 'guillotine';

export interface CommercialSheetSpec {
  id: string;
  name: Record<Language, string>;
  lengthMm: number;
  widthMm: number;
  isCustom?: boolean;
}

export interface NestingConfig {
  sheetCatalog: CommercialSheetSpec[];
  defaultSheetId: string;
  sheetIdByGroupKey?: Record<string, string>;
  kerfMm: number;
  trimMm: number;
  algorithm: NestingAlgorithm;
  /** Per-material override: true = respect grain (lock 90° rotation), false = free rotation. */
  respectGrainByMaterial?: Record<string, boolean>;
  /** Edge banding waste margin percentage (e.g. 10 = +10%). */
  edgeBandWastePct: number;
}

export interface NestingPieceInput {
  id: string;
  label: string;
  materialId: string;
  materialName: string;
  materialRgb: [number, number, number];
  thicknessMm: number;
  lengthMm: number;
  widthMm: number;
  allowRotate: boolean;
  edgeBanding: EdgeBandSpec;
}

export interface PlacedPiece {
  pieceId: string;
  label: string;
  sheetIndex: number;
  /** Exact X origin from sheet edge in mm (>= trimMm). */
  xMm: number;
  /** Exact Y origin from sheet edge in mm (>= trimMm). */
  yMm: number;
  /** Placed span along sheet X axis in mm. */
  placedLengthMm: number;
  /** Placed span along sheet Y axis in mm. */
  placedWidthMm: number;
  /** Unrotated nominal length in mm. */
  origLengthMm: number;
  /** Unrotated nominal width in mm. */
  origWidthMm: number;
  rotated: boolean;
  grainLocked: boolean;
  edgeBanding: EdgeBandSpec;
}

export interface UnplacedPiece {
  pieceId: string;
  label: string;
  lengthMm: number;
  widthMm: number;
  reason: 'oversized_for_sheet' | 'invalid_usable_area';
}

export interface PackedSheet {
  sheetIndex: number;
  sheetSpec: CommercialSheetSpec;
  usableXMinMm: number;
  usableYMinMm: number;
  usableLengthMm: number;
  usableWidthMm: number;
  placements: PlacedPiece[];
  usedAreaMm2: number;
  usableAreaMm2: number;
  grossAreaMm2: number;
  /** Percentage of total commercial sheet area used (0..100). */
  utilizationPct: number;
  /** Percentage of total commercial sheet area wasted (100 - utilizationPct). */
  wastePct: number;
  /** Percentage of usable area (excluding trim) used (0..100). */
  usableUtilizationPct: number;
}

export interface NestingGroupResult {
  groupKey: string;
  materialId: string;
  materialName: string;
  materialRgb: [number, number, number];
  thicknessMm: number;
  grainLocked: boolean;
  sheetSpec: CommercialSheetSpec;
  sheetCount: number;
  pieceCount: number;
  sheets: PackedSheet[];
  unplaced: UnplacedPiece[];
  totalPiecesAreaM2: number;
  totalSheetsAreaM2: number;
  utilizationPct: number;
  wastePct: number;
}

export interface EdgeBandMaterialSummary {
  materialId: string;
  materialName: string;
  thin045NetMeters: number;
  thin045GrossMeters: number;
  thick20NetMeters: number;
  thick20GrossMeters: number;
}

export interface EdgeBandSummary {
  thin045NetMeters: number;
  thin045GrossMeters: number;
  thick20NetMeters: number;
  thick20GrossMeters: number;
  totalNetMeters: number;
  totalGrossMeters: number;
  wastePct: number;
  byMaterial: EdgeBandMaterialSummary[];
}

export type HardwareItemKind =
  | 'pulls'
  | 'hinges'
  | 'drawer_slides'
  | 'hanging_rods'
  | 'leveling_feet'
  | 'other_hardware';

export interface HardwareSummaryItem {
  kind: HardwareItemKind;
  quantity: number;
  unit: 'pcs' | 'pairs';
  basis: Record<Language, string>;
}

export interface HardwareSummary {
  items: HardwareSummaryItem[];
  totals: Record<HardwareItemKind, number>;
  doorCount: number;
  drawerCount: number;
}

export interface NestingPlanResult {
  templateId: string;
  typeName: string;
  config: {
    defaultSheetId: string;
    kerfMm: number;
    trimMm: number;
    algorithm: NestingAlgorithm;
    edgeBandWastePct: number;
  };
  groups: NestingGroupResult[];
  totalSheets: number;
  totalPanelPieces: number;
  totalPlacedPieces: number;
  totalUnplacedPieces: number;
  totalPiecesAreaM2: number;
  totalSheetsAreaM2: number;
  overallUtilizationPct: number;
  overallWastePct: number;
  edgeBanding: EdgeBandSummary;
  hardware: HardwareSummary;
}

export interface PricingConfig {
  currency: string;
  defaultSheetPrice: number;
  sheetPriceByGroupKey: Record<string, number>;
  edgeBand045PricePerM: number;
  edgeBand20PricePerM: number;
  hardwareUnitPrices: Record<HardwareItemKind, number>;
  laborAndOverheadPct: number;
}

export interface CostLineItem {
  category: 'boards' | 'edge_banding' | 'hardware';
  id: string;
  label: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
}

export interface CostEstimate {
  currency: string;
  lines: CostLineItem[];
  boardsSubtotal: number;
  edgeBandingSubtotal: number;
  hardwareSubtotal: number;
  directMaterialsTotal: number;
  laborAndOverheadPct: number;
  laborAndOverheadAmount: number;
  grandTotal: number;
}
