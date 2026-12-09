import {
  CommercialSheetSpec,
  NestingAlgorithm,
  NestingPieceInput,
  PackedSheet,
  PlacedPiece,
  UnplacedPiece,
} from './types';

interface Rect2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CandidatePlacement {
  x: number;
  y: number;
  placedW: number;
  placedH: number;
  rotated: boolean;
  score1: number;
  score2: number;
  freeRectIndex: number;
}

const EPS = 1e-6;

function rectContains(outer: Rect2D, inner: Rect2D): boolean {
  return (
    inner.x >= outer.x - EPS &&
    inner.y >= outer.y - EPS &&
    inner.x + inner.w <= outer.x + outer.w + EPS &&
    inner.y + inner.h <= outer.y + outer.h + EPS
  );
}

function rectsIntersect(a: Rect2D, b: Rect2D): boolean {
  return (
    a.x < b.x + b.w - EPS &&
    a.x + a.w > b.x + EPS &&
    a.y < b.y + b.h - EPS &&
    a.y + a.h > b.y + EPS
  );
}

function isBetterCandidate(a: CandidatePlacement, b: CandidatePlacement | null): boolean {
  if (!b) return true;
  if (Math.abs(a.score1 - b.score1) > EPS) return a.score1 < b.score1;
  if (Math.abs(a.score2 - b.score2) > EPS) return a.score2 < b.score2;
  if (Math.abs(a.y - b.y) > EPS) return a.y < b.y;
  if (Math.abs(a.x - b.x) > EPS) return a.x < b.x;
  if (a.rotated !== b.rotated) return !a.rotated;
  return false;
}

interface SheetBin {
  freeRects: Rect2D[];
  placements: PlacedPiece[];
  usedAreaMm2: number;
}

function findBestInMaxRects(
  freeRects: Rect2D[],
  inflW: number,
  inflH: number,
  allowRotate: boolean
): CandidatePlacement | null {
  let best: CandidatePlacement | null = null;
  const canRotate = allowRotate && Math.abs(inflW - inflH) > EPS;

  for (let i = 0; i < freeRects.length; i++) {
    const r = freeRects[i];

    // Orientation 0° (unrotated)
    if (inflW <= r.w + EPS && inflH <= r.h + EPS) {
      const remX = Math.max(0, r.w - inflW);
      const remY = Math.max(0, r.h - inflH);
      const cand: CandidatePlacement = {
        x: r.x,
        y: r.y,
        placedW: inflW,
        placedH: inflH,
        rotated: false,
        score1: Math.min(remX, remY), // Best Short Side Fit
        score2: Math.max(remX, remY), // Best Long Side Fit tie-breaker
        freeRectIndex: i,
      };
      if (isBetterCandidate(cand, best)) {
        best = cand;
      }
    }

    // Orientation 90° (rotated — ONLY if allowRotate is true)
    if (canRotate && inflH <= r.w + EPS && inflW <= r.h + EPS) {
      const remX = Math.max(0, r.w - inflH);
      const remY = Math.max(0, r.h - inflW);
      const cand: CandidatePlacement = {
        x: r.x,
        y: r.y,
        placedW: inflH,
        placedH: inflW,
        rotated: true,
        score1: Math.min(remX, remY),
        score2: Math.max(remX, remY),
        freeRectIndex: i,
      };
      if (isBetterCandidate(cand, best)) {
        best = cand;
      }
    }
  }

  return best;
}

function splitMaxRects(freeRects: Rect2D[], placed: Rect2D): Rect2D[] {
  const next: Rect2D[] = [];

  for (const fr of freeRects) {
    if (!rectsIntersect(fr, placed)) {
      next.push(fr);
      continue;
    }

    // Left strip
    if (placed.x > fr.x + EPS) {
      next.push({
        x: fr.x,
        y: fr.y,
        w: placed.x - fr.x,
        h: fr.h,
      });
    }
    // Right strip
    if (placed.x + placed.w < fr.x + fr.w - EPS) {
      next.push({
        x: placed.x + placed.w,
        y: fr.y,
        w: fr.x + fr.w - (placed.x + placed.w),
        h: fr.h,
      });
    }
    // Bottom strip (lower Y)
    if (placed.y > fr.y + EPS) {
      next.push({
        x: fr.x,
        y: fr.y,
        w: fr.w,
        h: placed.y - fr.y,
      });
    }
    // Top strip (higher Y)
    if (placed.y + placed.h < fr.y + fr.h - EPS) {
      next.push({
        x: fr.x,
        y: placed.y + placed.h,
        w: fr.w,
        h: fr.y + fr.h - (placed.y + placed.h),
      });
    }
  }

  // Prune redundant rectangles contained inside another free rectangle
  const pruned: Rect2D[] = [];
  for (let i = 0; i < next.length; i++) {
    const a = next[i];
    if (a.w <= EPS || a.h <= EPS) continue;
    let contained = false;
    for (let j = 0; j < next.length; j++) {
      if (i === j) continue;
      const b = next[j];
      if (b.w <= EPS || b.h <= EPS) continue;
      if (rectContains(b, a)) {
        // If identical rects exist, keep the one with smaller index deterministically
        if (!rectContains(a, b) || j < i) {
          contained = true;
          break;
        }
      }
    }
    if (!contained) {
      pruned.push(a);
    }
  }

  return pruned;
}

function findBestInGuillotine(
  freeRects: Rect2D[],
  inflW: number,
  inflH: number,
  allowRotate: boolean
): CandidatePlacement | null {
  let best: CandidatePlacement | null = null;
  const canRotate = allowRotate && Math.abs(inflW - inflH) > EPS;

  for (let i = 0; i < freeRects.length; i++) {
    const r = freeRects[i];
    const rArea = r.w * r.h;

    if (inflW <= r.w + EPS && inflH <= r.h + EPS) {
      const remArea = Math.max(0, rArea - inflW * inflH);
      const shortSide = Math.min(Math.max(0, r.w - inflW), Math.max(0, r.h - inflH));
      const cand: CandidatePlacement = {
        x: r.x,
        y: r.y,
        placedW: inflW,
        placedH: inflH,
        rotated: false,
        score1: remArea, // Best Area Fit
        score2: shortSide,
        freeRectIndex: i,
      };
      if (isBetterCandidate(cand, best)) {
        best = cand;
      }
    }

    if (canRotate && inflH <= r.w + EPS && inflW <= r.h + EPS) {
      const remArea = Math.max(0, rArea - inflW * inflH);
      const shortSide = Math.min(Math.max(0, r.w - inflH), Math.max(0, r.h - inflW));
      const cand: CandidatePlacement = {
        x: r.x,
        y: r.y,
        placedW: inflH,
        placedH: inflW,
        rotated: true,
        score1: remArea,
        score2: shortSide,
        freeRectIndex: i,
      };
      if (isBetterCandidate(cand, best)) {
        best = cand;
      }
    }
  }

  return best;
}

function splitGuillotine(
  freeRects: Rect2D[],
  freeRectIndex: number,
  placedW: number,
  placedH: number
): Rect2D[] {
  const r = freeRects[freeRectIndex];
  const next = freeRects.filter((_, idx) => idx !== freeRectIndex);

  const remW = Math.max(0, r.w - placedW);
  const remH = Math.max(0, r.h - placedH);

  // Shorter Leftover Axis split (guarantees disjoint guillotine cuts)
  if (remW <= remH) {
    // Horizontal cut: right strip gets placedH, top strip gets full width
    if (remW > EPS) {
      next.push({ x: r.x + placedW, y: r.y, w: remW, h: placedH });
    }
    if (remH > EPS) {
      next.push({ x: r.x, y: r.y + placedH, w: r.w, h: remH });
    }
  } else {
    // Vertical cut: top strip gets placedW, right strip gets full height
    if (remH > EPS) {
      next.push({ x: r.x, y: r.y + placedH, w: placedW, h: remH });
    }
    if (remW > EPS) {
      next.push({ x: r.x + placedW, y: r.y, w: remW, h: r.h });
    }
  }

  return next;
}

function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

function roundPct(v: number): number {
  return Math.round(Math.min(100, Math.max(0, v)) * 10) / 10;
}

/**
 * Deterministic 2D Bin Packer for rectangular carpentry panels.
 *
 * Uses virtual bin expansion `(usableLength + kerf, usableWidth + kerf)` with inflated piece
 * footprints `(pieceLength + kerf, pieceWidth + kerf)`. This mathematically guarantees:
 * 1. Zero overlaps and >= kerfMm saw-blade clearance between any two pieces on the same sheet.
 * 2. Every placed piece remains strictly inside `[trimMm, sheetLength - trimMm] x [trimMm, sheetWidth - trimMm]`.
 * 3. Pieces with `allowRotate === false` (grain-locked) are never rotated 90 degrees.
 */
export function packPiecesOntoSheets(
  pieces: ReadonlyArray<NestingPieceInput>,
  sheetSpec: CommercialSheetSpec,
  options: {
    kerfMm: number;
    trimMm: number;
    algorithm: NestingAlgorithm;
  }
): { sheets: PackedSheet[]; unplaced: UnplacedPiece[] } {
  const kerf = Math.max(0, options.kerfMm);
  const trim = Math.max(0, options.trimMm);
  const usableLengthMm = sheetSpec.lengthMm - 2 * trim;
  const usableWidthMm = sheetSpec.widthMm - 2 * trim;

  if (usableLengthMm <= 0 || usableWidthMm <= 0) {
    return {
      sheets: [],
      unplaced: pieces.map((p) => ({
        pieceId: p.id,
        label: p.label,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        reason: 'invalid_usable_area',
      })),
    };
  }

  // Deterministic descending sort: area -> max side -> length -> id
  const sorted = [...pieces].sort((a, b) => {
    const areaDiff = b.lengthMm * b.widthMm - a.lengthMm * a.widthMm;
    if (areaDiff !== 0) return areaDiff;
    const maxDiff = Math.max(b.lengthMm, b.widthMm) - Math.max(a.lengthMm, a.widthMm);
    if (maxDiff !== 0) return maxDiff;
    const lenDiff = b.lengthMm - a.lengthMm;
    if (lenDiff !== 0) return lenDiff;
    return a.id.localeCompare(b.id);
  });

  const virtualBinW = usableLengthMm + kerf;
  const virtualBinH = usableWidthMm + kerf;

  const bins: SheetBin[] = [];
  const unplaced: UnplacedPiece[] = [];

  const fitsOnEmptySheet = (p: NestingPieceInput): boolean => {
    const fitsDirect = p.lengthMm <= usableLengthMm + EPS && p.widthMm <= usableWidthMm + EPS;
    const fitsRotated =
      p.allowRotate && p.widthMm <= usableLengthMm + EPS && p.lengthMm <= usableWidthMm + EPS;
    return fitsDirect || fitsRotated;
  };

  const findInBin = (bin: SheetBin, inflW: number, inflH: number, allowRotate: boolean) =>
    options.algorithm === 'guillotine'
      ? findBestInGuillotine(bin.freeRects, inflW, inflH, allowRotate)
      : findBestInMaxRects(bin.freeRects, inflW, inflH, allowRotate);

  for (const piece of sorted) {
    if (piece.lengthMm <= 0 || piece.widthMm <= 0 || !fitsOnEmptySheet(piece)) {
      unplaced.push({
        pieceId: piece.id,
        label: piece.label,
        lengthMm: piece.lengthMm,
        widthMm: piece.widthMm,
        reason: 'oversized_for_sheet',
      });
      continue;
    }

    const inflW = piece.lengthMm + kerf;
    const inflH = piece.widthMm + kerf;

    // Best-fit across open sheets (or open a new sheet)
    let chosenBinIdx = -1;
    let chosenCand: CandidatePlacement | null = null;

    for (let bIdx = 0; bIdx < bins.length; bIdx++) {
      const cand = findInBin(bins[bIdx], inflW, inflH, piece.allowRotate);
      if (cand && isBetterCandidate(cand, chosenCand)) {
        chosenCand = cand;
        chosenBinIdx = bIdx;
      }
    }

    if (chosenBinIdx === -1 || !chosenCand) {
      const newBin: SheetBin = {
        freeRects: [{ x: 0, y: 0, w: virtualBinW, h: virtualBinH }],
        placements: [],
        usedAreaMm2: 0,
      };
      const cand = findInBin(newBin, inflW, inflH, piece.allowRotate);
      if (!cand) {
        unplaced.push({
          pieceId: piece.id,
          label: piece.label,
          lengthMm: piece.lengthMm,
          widthMm: piece.widthMm,
          reason: 'oversized_for_sheet',
        });
        continue;
      }
      bins.push(newBin);
      chosenBinIdx = bins.length - 1;
      chosenCand = cand;
    }

    const bin = bins[chosenBinIdx];
    const placedRect: Rect2D = {
      x: chosenCand.x,
      y: chosenCand.y,
      w: chosenCand.placedW,
      h: chosenCand.placedH,
    };

    if (options.algorithm === 'guillotine') {
      bin.freeRects = splitGuillotine(
        bin.freeRects,
        chosenCand.freeRectIndex,
        chosenCand.placedW,
        chosenCand.placedH
      );
    } else {
      bin.freeRects = splitMaxRects(bin.freeRects, placedRect);
    }

    const realLengthMm = chosenCand.rotated ? piece.widthMm : piece.lengthMm;
    const realWidthMm = chosenCand.rotated ? piece.lengthMm : piece.widthMm;

    bin.placements.push({
      pieceId: piece.id,
      label: piece.label,
      sheetIndex: chosenBinIdx,
      xMm: roundCoord(trim + chosenCand.x),
      yMm: roundCoord(trim + chosenCand.y),
      placedLengthMm: realLengthMm,
      placedWidthMm: realWidthMm,
      origLengthMm: piece.lengthMm,
      origWidthMm: piece.widthMm,
      rotated: chosenCand.rotated,
      grainLocked: !piece.allowRotate,
      edgeBanding: piece.edgeBanding,
    });
    bin.usedAreaMm2 += realLengthMm * realWidthMm;
  }

  const grossAreaMm2 = sheetSpec.lengthMm * sheetSpec.widthMm;
  const usableAreaMm2 = usableLengthMm * usableWidthMm;

  const sheets: PackedSheet[] = bins.map((bin, sheetIndex) => {
    const utilizationPct = grossAreaMm2 > 0 ? roundPct((bin.usedAreaMm2 / grossAreaMm2) * 100) : 0;
    const usableUtilizationPct =
      usableAreaMm2 > 0 ? roundPct((bin.usedAreaMm2 / usableAreaMm2) * 100) : 0;
    const wastePct = roundPct(100 - utilizationPct);

    return {
      sheetIndex,
      sheetSpec,
      usableXMinMm: trim,
      usableYMinMm: trim,
      usableLengthMm,
      usableWidthMm,
      placements: bin.placements,
      usedAreaMm2: Math.round(bin.usedAreaMm2),
      usableAreaMm2: Math.round(usableAreaMm2),
      grossAreaMm2: Math.round(grossAreaMm2),
      utilizationPct,
      wastePct,
      usableUtilizationPct,
    };
  });

  return { sheets, unplaced };
}
