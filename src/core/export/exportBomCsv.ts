import { computePrimitiveBounds } from '../geometry/sanitizer';
import { ModelIR } from '../types';
import { buildMaterialMap, filterActivePrimitives } from './shared';

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Generates a UTF-8 BOM cut-list / BOM CSV summarizing every active solid in millimeters.
 */
export function exportBomCsv(model: ModelIR): string {
  const active = filterActivePrimitives(model);
  const matMap = buildMaterialMap(model);

  const lines: string[] = [
    'id,kind,material,length_x_mm,depth_y_mm,height_z_mm,z_base_mm,bbox_volume_m3',
  ];

  for (const prim of active) {
    const [x1, x2, y1, y2, z1, z2] = computePrimitiveBounds(prim);
    const dx = Math.max(0, x2 - x1);
    const dy = Math.max(0, y2 - y1);
    const dz = Math.max(0, z2 - z1);
    const matName = matMap[prim.materialId]?.revitName ?? prim.materialId;

    lines.push(
      [
        csvEscape(prim.id),
        csvEscape(prim.kind),
        csvEscape(matName),
        Math.round(dx * 1000),
        Math.round(dy * 1000),
        Math.round(dz * 1000),
        Math.round(z1 * 1000),
        (dx * dy * dz).toFixed(5),
      ].join(',')
    );
  }

  return `\uFEFF${lines.join('\n')}\n`;
}
