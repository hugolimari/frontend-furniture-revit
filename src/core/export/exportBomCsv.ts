import { computeUnrotatedPrimitiveBounds, signedArea2D } from '../geometry/sanitizer';
import { computeArc3D, dist3 } from '../geometry/transforms';
import { Loop2D, ModelIR, PartRole, SolidPrimitive } from '../types';
import { buildMaterialMap, filterActivePrimitives } from './shared';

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

function inferPartRole(prim: SolidPrimitive): PartRole {
  if (prim.partRole) return prim.partRole;
  return prim.kind === 'cylinder' ? 'hardware' : 'panel';
}

function normalizePartName(id: string): string {
  return id
    .replace(/_col_\d+(_(izq|der))?$/, '')
    .replace(/_(izq|der)_caja$/, '_caja')
    .replace(/_c\d+(_(izq|der|\d+))?$/, '')
    .replace(/_(izq|der|x|y)_\d+$/, '')
    .replace(/_(izq|der|frontal|trasero)$/, '')
    .replace(/_\d+$/, '');
}

function computeLoopArea2D(loop: Loop2D): number {
  if (loop.type === 'points') {
    return Math.abs(signedArea2D(loop.points));
  }
  if (loop.type === 'circle') {
    return Math.PI * loop.radius * loop.radius;
  }
  return Math.PI * loop.rMinor * loop.rMinor + 4 * loop.rMinor * loop.halfStraight;
}

function computePrimitiveMetrics(
  prim: SolidPrimitive,
  dx: number,
  dy: number,
  dz: number,
  lengthMm: number,
  widthMm: number
): { areaM2: number; volumeM3: number } {
  if (prim.kind === 'box') {
    return {
      areaM2: (lengthMm / 1000) * (widthMm / 1000),
      volumeM3: dx * dy * dz,
    };
  }
  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    const len = axis === 'X' ? dx : axis === 'Y' ? dy : dz;
    const crossArea = Math.PI * prim.radius * prim.radius;
    const volumeM3 = crossArea * len;
    const areaM2 = axis === 'Z' && dz <= Math.max(dx, dy) ? crossArea : (lengthMm / 1000) * (widthMm / 1000);
    return { areaM2, volumeM3 };
  }
  let profileArea = 0;
  if (prim.kind === 'polygon') {
    profileArea = Math.abs(signedArea2D(prim.outer));
    if (prim.holes) {
      for (const h of prim.holes) {
        profileArea = Math.max(0, profileArea - computeLoopArea2D(h));
      }
    }
  } else if (prim.kind === 'stadium') {
    profileArea = Math.PI * prim.rMinor * prim.rMinor + 4 * prim.rMinor * prim.halfStraight;
    if (prim.innerHole) {
      const holeArea =
        Math.PI * prim.innerHole.rMinor * prim.innerHole.rMinor +
        4 * prim.innerHole.rMinor * prim.innerHole.halfStraight;
      profileArea = Math.max(0, profileArea - holeArea);
    }
  } else if (prim.kind === 'arc_band') {
    const sweep = Math.max(0, prim.angFin - prim.angIni);
    profileArea = 0.5 * sweep * (prim.rExt * prim.rExt - prim.rInt * prim.rInt);
  } else if (prim.kind === 'blend') {
    const aBot = computeLoopArea2D(prim.bottomProfile);
    const aTop = computeLoopArea2D(prim.topProfile);
    // Prismatoid / frustum volume formula: h/3 * (A1 + A2 + sqrt(A1*A2))
    const h = Math.max(0, prim.zFin - prim.zIni);
    const volumeM3 = (h / 3) * (aBot + aTop + Math.sqrt(aBot * aTop));
    const areaM2 = Math.max(aBot, aTop);
    return { areaM2, volumeM3 };
  } else if (prim.kind === 'revolve') {
    // Exact Pappus's centroid theorem via Green's theorem radial moment
    const pts = prim.profile;
    let momentR = 0;
    for (let i = 0; i < pts.length; i++) {
      const [r0, h0] = pts[i];
      const [r1, h1] = pts[(i + 1) % pts.length];
      momentR += (r0 + r1) * (r0 * h1 - r1 * h0);
    }
    const volumeM3 = Math.max(0, (prim.angle * Math.abs(momentR)) / 6);
    return { areaM2: (lengthMm / 1000) * (widthMm / 1000), volumeM3 };
  } else {
    // sweep: cross-section area * exact 3D trajectory arc length
    const secArea = computeLoopArea2D(prim.profile);
    let exactLen = 0;
    for (const seg of prim.path) {
      if (seg.kind === 'arc') {
        const arc = computeArc3D(seg.start, seg.mid, seg.end);
        exactLen += arc ? arc.arcLength : dist3(seg.start, seg.end);
      } else {
        exactLen += dist3(seg.start, seg.end);
      }
    }
    return { areaM2: (lengthMm / 1000) * (widthMm / 1000), volumeM3: secArea * exactLen };
  }
  const volumeM3 = profileArea * dz;
  const areaM2 = dz <= Math.max(dx, dy) ? profileArea : (lengthMm / 1000) * (widthMm / 1000);
  return { areaM2, volumeM3 };
}
export interface BomRow {
  role: PartRole;
  quantity: number;
  partName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  areaM2: number;
  volumeM3: number;
}

export interface BomSummary {
  rows: BomRow[];
  totalPieces: number;
  totalAreaM2: number;
  totalVolumeM3: number;
  countsByRole: Record<PartRole, number>;
}

interface BomGroup extends BomRow {
  orderIndex: number;
}

/**
 * Computes a deterministic, grouped Bill of Materials (BOM) summary for active primitives,
 * separating carpentry panels/trims from hardware and fixtures.
 */
export function computeBomSummary(model: ModelIR): BomSummary {
  const active = filterActivePrimitives(model);
  const matMap = buildMaterialMap(model);

  const groups = new Map<string, BomGroup>();
  let orderCounter = 0;

  for (const prim of active) {
    if (prim.isVoid) continue;
    const [x1, x2, y1, y2, z1, z2] = computeUnrotatedPrimitiveBounds(prim);
    const dx = Math.max(0, x2 - x1);
    const dy = Math.max(0, y2 - y1);
    const dz = Math.max(0, z2 - z1);

    const [lenM, widM, thkM] = [dx, dy, dz].sort((a, b) => b - a);
    const lengthMm = Math.round(lenM * 1000);
    const widthMm = Math.round(widM * 1000);
    const thicknessMm = Math.round(thkM * 1000);

    const role = inferPartRole(prim);
    const partName = normalizePartName(prim.id);
    const material = matMap[prim.materialId]?.revitName ?? prim.materialId;

    const { areaM2: unitAreaM2, volumeM3: unitVolumeM3 } = computePrimitiveMetrics(
      prim,
      dx,
      dy,
      dz,
      lengthMm,
      widthMm
    );

    const key = `${role}\0${partName}\0${material}\0${lengthMm}\0${widthMm}\0${thicknessMm}`;
    const existing = groups.get(key);
    if (existing) {
      existing.quantity += 1;
      existing.areaM2 += unitAreaM2;
      existing.volumeM3 += unitVolumeM3;
    } else {
      groups.set(key, {
        role,
        quantity: 1,
        partName,
        material,
        lengthMm,
        widthMm,
        thicknessMm,
        areaM2: unitAreaM2,
        volumeM3: unitVolumeM3,
        orderIndex: orderCounter++,
      });
    }
  }

  const sortedGroups = Array.from(groups.values()).sort(
    (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.orderIndex - b.orderIndex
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

  const rows: BomRow[] = sortedGroups.map((g) => {
    countsByRole[g.role] += g.quantity;
    totalPieces += g.quantity;
    totalAreaM2 += g.areaM2;
    totalVolumeM3 += g.volumeM3;
    return {
      role: g.role,
      quantity: g.quantity,
      partName: g.partName,
      material: g.material,
      lengthMm: g.lengthMm,
      widthMm: g.widthMm,
      thicknessMm: g.thicknessMm,
      areaM2: g.areaM2,
      volumeM3: g.volumeM3,
    };
  });

  return {
    rows,
    totalPieces,
    totalAreaM2,
    totalVolumeM3,
    countsByRole,
  };
}

/**
 * Generates a UTF-8 BOM cut-list / BOM CSV grouped by identical part dimensions,
 * separating carpentry panels/trims from hardware and sanitary/equipment fixtures.
 */
export function exportBomCsv(model: ModelIR): string {
  const { rows } = computeBomSummary(model);

  const lines: string[] = [
    'role,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3',
  ];

  for (const g of rows) {
    lines.push(
      [
        csvEscape(g.role),
        g.quantity,
        csvEscape(g.partName),
        csvEscape(g.material),
        g.lengthMm,
        g.widthMm,
        g.thicknessMm,
        g.areaM2.toFixed(4),
        g.volumeM3.toFixed(5),
      ].join(',')
    );
  }

  return `\uFEFF${lines.join('\n')}\n`;
}
