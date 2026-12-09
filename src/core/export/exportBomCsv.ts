import { computePrimitiveBounds } from '../geometry/sanitizer';
import { ModelIR, PartRole, SolidPrimitive } from '../types';
import { buildMaterialMap, filterActivePrimitives } from './shared';

const ROLE_ORDER: Record<PartRole, number> = {
  panel: 0,
  trim: 1,
  hardware: 2,
  fixture: 3,
};

function csvEscape(value: string | number): string {
  const str = String(value);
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

interface BomGroup {
  role: PartRole;
  quantity: number;
  partName: string;
  material: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  areaM2: number;
  volumeM3: number;
  orderIndex: number;
}

/**
 * Generates a UTF-8 BOM cut-list / BOM CSV grouped by identical part dimensions,
 * separating carpentry panels/trims from hardware and sanitary/equipment fixtures.
 */
export function exportBomCsv(model: ModelIR): string {
  const active = filterActivePrimitives(model);
  const matMap = buildMaterialMap(model);

  const groups = new Map<string, BomGroup>();
  let orderCounter = 0;

  for (const prim of active) {
    const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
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

    const unitAreaM2 = (lengthMm / 1000) * (widthMm / 1000);
    const unitVolumeM3 = dx * dy * dz;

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

  const lines: string[] = [
    'role,quantity,part_name,material,length_mm,width_mm,thickness_mm,area_m2,volume_m3',
  ];

  for (const g of sortedGroups) {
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
