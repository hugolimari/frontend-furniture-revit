import { Language } from '../types';
import {
  CostEstimate,
  CostLineItem,
  HardwareItemKind,
  NestingPlanResult,
  PricingConfig,
} from './types';

export const SUPPORTED_CURRENCIES = ['USD', 'MXN', 'EUR', 'PEN', 'COP', 'CLP'] as const;

export function createDefaultPricingConfig(): PricingConfig {
  return {
    currency: 'USD',
    defaultSheetPrice: 55,
    sheetPriceByGroupKey: {},
    edgeBand045PricePerM: 0.45,
    edgeBand20PricePerM: 1.25,
    hardwareUnitPrices: {
      pulls: 3.5,
      hinges: 2.8,
      drawer_slides: 14,
      hanging_rods: 12,
      leveling_feet: 1.5,
      other_hardware: 4,
    },
    laborAndOverheadPct: 0,
  };
}

export function sanitizeUnitPrice(value: number, fallback = 0): number {
  if (!Number.isFinite(value) || value < 0) return fallback;
  return Math.round(value * 100) / 100;
}

export function sanitizeOverheadPct(value: number, fallback = 0): number {
  if (!Number.isFinite(value) || value < 0) return fallback;
  return Math.round(Math.min(200, value) * 10) / 10;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

const HARDWARE_LABELS: Record<Language, Record<HardwareItemKind, string>> = {
  es: {
    pulls: 'Tiradores / Jaladores',
    hinges: 'Bisagras cazoleta',
    drawer_slides: 'Correderas telescópicas',
    hanging_rods: 'Tubos colgadores',
    leveling_feet: 'Patas / Niveladores',
    other_hardware: 'Otros herrajes',
  },
  en: {
    pulls: 'Pulls / Handles',
    hinges: 'Concealed Hinges',
    drawer_slides: 'Drawer Slides',
    hanging_rods: 'Hanging Rods',
    leveling_feet: 'Leveling Feet',
    other_hardware: 'Other Hardware',
  },
};

export function getHardwareLabel(kind: HardwareItemKind, language: Language): string {
  return HARDWARE_LABELS[language][kind];
}

export function getHardwareUnitLabel(unit: 'pcs' | 'pairs', language: Language): string {
  if (unit === 'pairs') {
    return language === 'es' ? 'par' : 'pair';
  }
  return language === 'es' ? 'pza' : 'pc';
}

/**
 * Computes an itemized fabrication budget from a NestingPlanResult and editable PricingConfig.
 */
export function estimateNestingCost(
  plan: NestingPlanResult,
  pricing: PricingConfig,
  language: Language = 'es'
): CostEstimate {
  const lines: CostLineItem[] = [];
  let boardsSubtotal = 0;
  let edgeBandingSubtotal = 0;
  let hardwareSubtotal = 0;

  // 1. Commercial sheets per material + thickness group
  for (const group of plan.groups) {
    if (group.sheetCount <= 0) continue;
    const rawUnitPrice =
      group.groupKey in pricing.sheetPriceByGroupKey
        ? pricing.sheetPriceByGroupKey[group.groupKey]
        : pricing.defaultSheetPrice;
    const unitPrice = sanitizeUnitPrice(rawUnitPrice, pricing.defaultSheetPrice);
    const subtotal = roundMoney(group.sheetCount * unitPrice);
    boardsSubtotal = roundMoney(boardsSubtotal + subtotal);

    lines.push({
      category: 'boards',
      id: `sheet::${group.groupKey}`,
      label: `${group.materialName} (${group.thicknessMm} mm · ${group.sheetSpec.lengthMm}×${group.sheetSpec.widthMm})`,
      quantity: group.sheetCount,
      unit: language === 'es' ? 'plancha' : 'sheet',
      unitPrice,
      subtotal,
    });
  }

  // 2. Edge banding (0.45 mm & 2 mm gross linear meters including waste)
  if (plan.edgeBanding.thin045GrossMeters > 0) {
    const unitPrice = sanitizeUnitPrice(pricing.edgeBand045PricePerM, 0);
    const subtotal = roundMoney(plan.edgeBanding.thin045GrossMeters * unitPrice);
    edgeBandingSubtotal = roundMoney(edgeBandingSubtotal + subtotal);
    lines.push({
      category: 'edge_banding',
      id: 'edge::0.45mm',
      label:
        language === 'es'
          ? `Tapacanto 0.45 mm (+${plan.edgeBanding.wastePct}% merma)`
          : `Edge Banding 0.45 mm (+${plan.edgeBanding.wastePct}% waste)`,
      quantity: plan.edgeBanding.thin045GrossMeters,
      unit: 'm',
      unitPrice,
      subtotal,
    });
  }

  if (plan.edgeBanding.thick20GrossMeters > 0) {
    const unitPrice = sanitizeUnitPrice(pricing.edgeBand20PricePerM, 0);
    const subtotal = roundMoney(plan.edgeBanding.thick20GrossMeters * unitPrice);
    edgeBandingSubtotal = roundMoney(edgeBandingSubtotal + subtotal);
    lines.push({
      category: 'edge_banding',
      id: 'edge::2mm',
      label:
        language === 'es'
          ? `Tapacanto 2 mm (+${plan.edgeBanding.wastePct}% merma)`
          : `Edge Banding 2 mm (+${plan.edgeBanding.wastePct}% waste)`,
      quantity: plan.edgeBanding.thick20GrossMeters,
      unit: 'm',
      unitPrice,
      subtotal,
    });
  }

  // 3. Hardware items
  for (const hw of plan.hardware.items) {
    if (hw.quantity <= 0) continue;
    const unitPrice = sanitizeUnitPrice(pricing.hardwareUnitPrices[hw.kind] ?? 0, 0);
    const subtotal = roundMoney(hw.quantity * unitPrice);
    hardwareSubtotal = roundMoney(hardwareSubtotal + subtotal);
    lines.push({
      category: 'hardware',
      id: `hw::${hw.kind}`,
      label: getHardwareLabel(hw.kind, language),
      quantity: hw.quantity,
      unit: getHardwareUnitLabel(hw.unit, language),
      unitPrice,
      subtotal,
    });
  }

  const directMaterialsTotal = roundMoney(boardsSubtotal + edgeBandingSubtotal + hardwareSubtotal);
  const laborAndOverheadPct = sanitizeOverheadPct(pricing.laborAndOverheadPct, 0);
  const laborAndOverheadAmount = roundMoney(directMaterialsTotal * (laborAndOverheadPct / 100));
  const grandTotal = roundMoney(directMaterialsTotal + laborAndOverheadAmount);

  return {
    currency: pricing.currency || 'USD',
    lines,
    boardsSubtotal,
    edgeBandingSubtotal,
    hardwareSubtotal,
    directMaterialsTotal,
    laborAndOverheadPct,
    laborAndOverheadAmount,
    grandTotal,
  };
}
