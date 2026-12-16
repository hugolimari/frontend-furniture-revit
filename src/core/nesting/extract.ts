import { buildMaterialMap, filterActivePrimitives } from '../export/shared';
import { computePrimitiveBounds, computeUnrotatedPrimitiveBounds } from '../geometry/sanitizer';
import {
  EdgeBandSpec,
  ModelIR,
  ParamValue,
  PartRole,
  SolidPrimitive,
} from '../types';
import { inferMaterialHasGrain } from './catalog';
import {
  EdgeBandMaterialSummary,
  EdgeBandSummary,
  HardwareItemKind,
  HardwareSummary,
  HardwareSummaryItem,
  NestingPieceInput,
} from './types';

function inferPartRole(prim: SolidPrimitive): PartRole {
  if (prim.partRole) return prim.partRole;
  return prim.kind === 'cylinder' ? 'hardware' : 'panel';
}

function normalizePieceLabel(id: string): string {
  return id
    .replace(/_col_\d+(_(izq|der))?$/, '')
    .replace(/_(izq|der)_caja$/, '_caja')
    .replace(/_c\d+(_(izq|der|\d+))?$/, '')
    .replace(/_(izq|der|x|y)_\d+$/, '')
    .replace(/_\d+$/, '')
    .replace(/_/g, ' ')
    .trim();
}

function resolveExplicitOrInferredEdgeBanding(
  prim: SolidPrimitive,
  thicknessMm: number
): EdgeBandSpec {
  const inferred = inferEdgeBanding(prim, thicknessMm);
  if (!prim.edgeBanding) {
    return inferred;
  }
  return {
    length1:
      prim.edgeBanding.length1 !== undefined ? prim.edgeBanding.length1 : inferred.length1,
    length2:
      prim.edgeBanding.length2 !== undefined ? prim.edgeBanding.length2 : inferred.length2,
    width1:
      prim.edgeBanding.width1 !== undefined ? prim.edgeBanding.width1 : inferred.width1,
    width2:
      prim.edgeBanding.width2 !== undefined ? prim.edgeBanding.width2 : inferred.width2,
  };
}

/**
 * Infers visible edge banding (0.45 mm thin PVC vs 2 mm high-impact ABS) per panel piece
 * based on carpentry conventions, part naming, subcategory, and board thickness.
 */
export function inferEdgeBanding(
  prim: Pick<SolidPrimitive, 'id' | 'subcategory'>,
  thicknessMm: number
): EdgeBandSpec {
  const id = prim.id.toLowerCase();
  const sub = (prim.subcategory ?? '').toLowerCase();

  // Thin back panels / HDF backing boards require no edge banding
  if (
    thicknessMm <= 10 ||
    id.includes('panel_trasero') ||
    id.includes('fondo_acustico') ||
    sub === 'panel_trasero'
  ) {
    return { length1: null, length2: null, width1: null, width2: null };
  }

  // Doors, drawer fronts, and visible credenza fronts: 2 mm ABS on all 4 visible edges
  if (
    id.includes('puerta') ||
    id.includes('cajon_frente') ||
    id.includes('frente_modulo') ||
    id.includes('gaveta_frente') ||
    /^cajon_(?!bandeja|tirador|era)/.test(id) ||
    sub === 'puertas' ||
    sub === 'frentes'
  ) {
    return { length1: '2mm', length2: '2mm', width1: '2mm', width2: '2mm' };
  }

  // Tabletops, island countertops, desk tops: 2 mm on visible perimeter
  if (
    id.includes('cubierta') ||
    id.includes('tapa') ||
    id.includes('mesa_') ||
    id.includes('mostrador')
  ) {
    const isAllAround =
      id.includes('mesa') || id.includes('isla') || id.includes('tapa');
    return {
      length1: '2mm',
      length2: isAllAround ? '2mm' : '0.45mm',
      width1: '2mm',
      width2: '2mm',
    };
  }

  // Side gables / end panels: 2 mm front edge, 0.45 mm sealed back/top/bottom
  if (id.includes('costado') || id.includes('lateral')) {
    return { length1: '2mm', length2: '0.45mm', width1: '0.45mm', width2: '0.45mm' };
  }

  // Shelves, horizontal structural decks, and vertical dividers: 2 mm front edge + 0.45 mm back seal
  if (
    id.includes('repisa') ||
    id.includes('divisor') ||
    id.includes('base_inferior') ||
    id.includes('techo_superior') ||
    sub === 'repisas'
  ) {
    return { length1: '2mm', length2: '0.45mm', width1: null, width2: null };
  }

  // Slats, drawer trays, carcasses, and general panels: 0.45 mm on long exposed edges
  return { length1: '0.45mm', length2: '0.45mm', width1: null, width2: null };
}

/**
 * Extracts active `panel` role primitives from a ModelIR into deterministic 2D NestingPieceInput items.
 */
export function extractPanelPieces(
  model: ModelIR,
  respectGrainByMaterial?: Record<string, boolean>
): NestingPieceInput[] {
  const active = filterActivePrimitives(model);
  const matMap = buildMaterialMap(model);
  const pieces: NestingPieceInput[] = [];

  for (const prim of active) {
    if (prim.isVoid) continue;
    if (inferPartRole(prim) !== 'panel') {
      continue;
    }

    const [x1, x2, y1, y2, z1, z2] = computeUnrotatedPrimitiveBounds(prim);
    const dx = Math.max(0, x2 - x1);
    const dy = Math.max(0, y2 - y1);
    const dz = Math.max(0, z2 - z1);

    const [lenM, widM, thkM] = [dx, dy, dz].sort((a, b) => b - a);
    const lengthMm = Math.round(lenM * 1000);
    const widthMm = Math.round(widM * 1000);
    const thicknessMm = Math.max(1, Math.round(thkM * 1000));

    if (lengthMm <= 0 || widthMm <= 0) {
      continue;
    }

    const mat = matMap[prim.materialId];
    const materialName = mat?.revitName ?? prim.materialId;
    const materialRgb: [number, number, number] = mat ? [...mat.rgb] : [180, 180, 180];

    const grainLocked =
      respectGrainByMaterial && prim.materialId in respectGrainByMaterial
        ? Boolean(respectGrainByMaterial[prim.materialId])
        : inferMaterialHasGrain(mat ?? { id: prim.materialId, revitName: materialName });

    pieces.push({
      id: prim.id,
      label: normalizePieceLabel(prim.id) || prim.id,
      materialId: prim.materialId,
      materialName,
      materialRgb,
      thicknessMm,
      lengthMm,
      widthMm,
      allowRotate: !grainLocked,
      edgeBanding: resolveExplicitOrInferredEdgeBanding(prim, thicknessMm),
    });
  }

  return pieces;
}

function roundMeters(m: number): number {
  return Math.round(m * 100) / 100;
}

/**
 * Computes linear meters of 0.45 mm and 2 mm edge banding across all extracted panel pieces,
 * including the configured waste margin percentage.
 */
export function computeEdgeBandSummary(
  pieces: ReadonlyArray<NestingPieceInput>,
  wastePct: number
): EdgeBandSummary {
  const safeWaste = Math.max(0, Number.isFinite(wastePct) ? wastePct : 0);
  const factor = 1 + safeWaste / 100;

  let thinNet = 0;
  let thickNet = 0;

  const byMatMap = new Map<
    string,
    { materialId: string; materialName: string; thinNet: number; thickNet: number }
  >();

  for (const piece of pieces) {
    const lenM = piece.lengthMm / 1000;
    const widM = piece.widthMm / 1000;
    const edges: Array<{ thickness: '0.45mm' | '2mm' | null; meters: number }> = [
      { thickness: piece.edgeBanding.length1, meters: lenM },
      { thickness: piece.edgeBanding.length2, meters: lenM },
      { thickness: piece.edgeBanding.width1, meters: widM },
      { thickness: piece.edgeBanding.width2, meters: widM },
    ];

    let pThin = 0;
    let pThick = 0;
    for (const e of edges) {
      if (e.thickness === '0.45mm') pThin += e.meters;
      else if (e.thickness === '2mm') pThick += e.meters;
    }

    if (pThin === 0 && pThick === 0) continue;

    thinNet += pThin;
    thickNet += pThick;

    const existing = byMatMap.get(piece.materialId);
    if (existing) {
      existing.thinNet += pThin;
      existing.thickNet += pThick;
    } else {
      byMatMap.set(piece.materialId, {
        materialId: piece.materialId,
        materialName: piece.materialName,
        thinNet: pThin,
        thickNet: pThick,
      });
    }
  }

  const byMaterial: EdgeBandMaterialSummary[] = Array.from(byMatMap.values()).map((entry) => ({
    materialId: entry.materialId,
    materialName: entry.materialName,
    thin045NetMeters: roundMeters(entry.thinNet),
    thin045GrossMeters: roundMeters(entry.thinNet * factor),
    thick20NetMeters: roundMeters(entry.thickNet),
    thick20GrossMeters: roundMeters(entry.thickNet * factor),
  }));

  return {
    thin045NetMeters: roundMeters(thinNet),
    thin045GrossMeters: roundMeters(thinNet * factor),
    thick20NetMeters: roundMeters(thickNet),
    thick20GrossMeters: roundMeters(thickNet * factor),
    totalNetMeters: roundMeters(thinNet + thickNet),
    totalGrossMeters: roundMeters((thinNet + thickNet) * factor),
    wastePct: safeWaste,
    byMaterial,
  };
}

function hingesForDoorHeightMm(heightMm: number): number {
  if (heightMm > 1600) return 4;
  if (heightMm > 900) return 3;
  return 2;
}

function isDoorPanel(prim: SolidPrimitive): boolean {
  if (inferPartRole(prim) !== 'panel') return false;
  const id = prim.id.toLowerCase();
  const baseId = id.split('__')[0];
  const sub = (prim.subcategory ?? '').toLowerCase();
  return (
    baseId.startsWith('puerta') ||
    baseId.includes('_puerta_') ||
    baseId.startsWith('frente_modulo') ||
    sub === 'puertas'
  );
}

function isDrawerFrontPanel(prim: SolidPrimitive): boolean {
  if (inferPartRole(prim) !== 'panel') return false;
  const baseId = prim.id.toLowerCase().split('__')[0];
  // Explicit drawer front prefixes are always drawer fronts (even if a bay tag contains "cajonera_")
  if (baseId.startsWith('cajon_frente') || baseId.startsWith('gaveta_frente')) {
    return true;
  }
  // Exclude trays, carcasses, tops, and dividers so open/closed drawers are never double-counted
  if (
    baseId.includes('bandeja') ||
    baseId.includes('tapa_cajonera') ||
    baseId.includes('cajonera_') ||
    baseId.includes('gaveta_carcasa') ||
    baseId.includes('gaveta_div')
  ) {
    return false;
  }
  return baseId.startsWith('cajon_');
}

/**
 * Automatically counts hardware components from active `hardware` role primitives,
 * active door/drawer panels, and optional template parameters.
 */
export function computeHardwareSummary(
  model: ModelIR,
  resolvedParams?: Record<string, ParamValue>
): HardwareSummary {
  const active = filterActivePrimitives(model);

  let pulls = 0;
  let hinges = 0;
  let doorCount = 0;
  let drawerCount = 0;
  let hangingRods = 0;
  let levelingFeet = 0;
  let otherHardware = 0;
  let nightstandPulls = 0;

  for (const prim of active) {
    if (prim.isVoid) continue;
    const role = inferPartRole(prim);
    const id = prim.id.toLowerCase();

    if (role === 'hardware') {
      const baseId = id.split('__')[0];
      if (/(tirador|manija|jalador|handle|pull)/i.test(baseId)) {
        pulls += 1;
        if (baseId.startsWith('buro_tirador')) {
          nightstandPulls += 1;
        }
      } else if (/(tubo_colgador|colgador|hanging_rod)/i.test(baseId)) {
        hangingRods += 1;
      } else if (/(pata_niveladora|pata_credenza|nivelador|pedestal_zapata)/i.test(baseId)) {
        levelingFeet += 1;
      } else {
        otherHardware += 1;
      }
      continue;
    }

    if (isDoorPanel(prim)) {
      doorCount += 1;
      const [, , , , z1, z2] = computePrimitiveBounds(prim);
      const heightMm = Math.round(Math.max(0, z2 - z1) * 1000);
      hinges += hingesForDoorHeightMm(heightMm);
    } else if (isDrawerFrontPanel(prim)) {
      drawerCount += 1;
    }
  }

  // Nightstand drawers (e.g. cama_cabecera buro_tirador_*) imply 1 drawer slide pair per active nightstand
  if (drawerCount === 0 && nightstandPulls > 0) {
    drawerCount = nightstandPulls;
  }

  // Fallback parameter awareness if a template specifies num_cajones without explicit drawer front IDs
  if (
    drawerCount === 0 &&
    resolvedParams &&
    typeof resolvedParams.num_cajones === 'number' &&
    resolvedParams.num_cajones > 0
  ) {
    const bays =
      typeof resolvedParams.num_cuerpos === 'number' && resolvedParams.num_cuerpos > 0
        ? Math.round(resolvedParams.num_cuerpos)
        : 1;
    drawerCount = Math.round(resolvedParams.num_cajones) * bays;
  }

  const drawerSlides = drawerCount;

  const totals: Record<HardwareItemKind, number> = {
    pulls,
    hinges,
    drawer_slides: drawerSlides,
    hanging_rods: hangingRods,
    leveling_feet: levelingFeet,
    other_hardware: otherHardware,
  };

  const items: HardwareSummaryItem[] = [];

  if (pulls > 0) {
    items.push({
      kind: 'pulls',
      quantity: pulls,
      unit: 'pcs',
      basis: {
        es: `${pulls} tirador(es) detectados en rol hardware`,
        en: `${pulls} pull(s) detected from hardware role`,
      },
    });
  }

  if (hinges > 0) {
    items.push({
      kind: 'hinges',
      quantity: hinges,
      unit: 'pcs',
      basis: {
        es: `${doorCount} puerta(s) activa(s) (2–4 bisagras según altura)`,
        en: `${doorCount} active door(s) (2–4 hinges by height)`,
      },
    });
  }

  if (drawerSlides > 0) {
    items.push({
      kind: 'drawer_slides',
      quantity: drawerSlides,
      unit: 'pairs',
      basis: {
        es: `${drawerCount} cajón(es) activo(s) (1 par por cajón)`,
        en: `${drawerCount} active drawer(s) (1 pair per drawer)`,
      },
    });
  }

  if (hangingRods > 0) {
    items.push({
      kind: 'hanging_rods',
      quantity: hangingRods,
      unit: 'pcs',
      basis: {
        es: `${hangingRods} tubo(s) colgador(es) activo(s)`,
        en: `${hangingRods} active hanging rod(s)`,
      },
    });
  }

  if (levelingFeet > 0) {
    items.push({
      kind: 'leveling_feet',
      quantity: levelingFeet,
      unit: 'pcs',
      basis: {
        es: `${levelingFeet} pata(s) / nivelador(es) activo(s)`,
        en: `${levelingFeet} active foot/leveler(s)`,
      },
    });
  }

  if (otherHardware > 0) {
    items.push({
      kind: 'other_hardware',
      quantity: otherHardware,
      unit: 'pcs',
      basis: {
        es: `${otherHardware} accesorio(s) metálico(s) adicional(es)`,
        en: `${otherHardware} additional hardware accessory(ies)`,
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
