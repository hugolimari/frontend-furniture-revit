import { resolvePrimitivePivot } from '../geometry/sanitizer';
import { extractPrimitiveFaces3D } from '../geometry/tessellation';
import { hasNonZeroRotation, rotatePoint3D } from '../geometry/transforms';
import { ModelIR, SolidPrimitive, SymbolicLine2D, Vec3 } from '../types';
import {
  buildMaterialMap,
  filterActivePrimitives,
  filterActiveSymbolicLines,
  sampleArcBandPoints,
  sampleCirclePoints,
  sampleLoopPoints,
  sampleStadiumPoints,
} from './shared';

function sanitizeLayerName(raw: string, prefix = 'MG_'): string {
  const clean = raw.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return `${prefix}${clean || 'DEFAULT'}`.slice(0, 31);
}

function normalizeDxfAngleDeg(rad: number): number {
  const deg = (rad * 180) / Math.PI;
  const wrapped = ((deg % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

function emitSymbolicEntity(sym: SymbolicLine2D, layer: string): string[] {
  const z = sym.z ?? 0;
  if (sym.kind === 'line') {
    return [
      '0',
      'LINE',
      '8',
      layer,
      '6',
      'DASHED',
      '10',
      formatNum(sym.x1),
      '20',
      formatNum(sym.y1),
      '30',
      formatNum(z),
      '11',
      formatNum(sym.x2),
      '21',
      formatNum(sym.y2),
      '31',
      formatNum(z),
    ];
  }
  return [
    '0',
    'ARC',
    '8',
    layer,
    '6',
    'DASHED',
    '10',
    formatNum(sym.cx),
    '20',
    formatNum(sym.cy),
    '30',
    formatNum(z),
    '40',
    formatNum(sym.radius),
    '50',
    formatNum(normalizeDxfAngleDeg(sym.angIni)),
    '51',
    formatNum(normalizeDxfAngleDeg(sym.angFin)),
  ];
}

function formatNum(n: number): string {
  return n.toFixed(4);
}

function dxf3DFace(
  layer: string,
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  p4: [number, number, number]
): string[] {
  return [
    '0',
    '3DFACE',
    '8',
    layer,
    '10',
    formatNum(p1[0]),
    '20',
    formatNum(p1[1]),
    '30',
    formatNum(p1[2]),
    '11',
    formatNum(p2[0]),
    '21',
    formatNum(p2[1]),
    '31',
    formatNum(p2[2]),
    '12',
    formatNum(p3[0]),
    '22',
    formatNum(p3[1]),
    '32',
    formatNum(p3[2]),
    '13',
    formatNum(p4[0]),
    '23',
    formatNum(p4[1]),
    '33',
    formatNum(p4[2]),
  ];
}

function dxfClosedPolyline3DPoints(layer: string, pts: Array<[number, number, number]>): string[] {
  const out: string[] = ['0', 'POLYLINE', '8', layer, '66', '1', '70', '9'];
  for (const [x, y, z] of pts) {
    out.push('0', 'VERTEX', '8', layer, '70', '32', '10', formatNum(x), '20', formatNum(y), '30', formatNum(z));
  }
  out.push('0', 'SEQEND');
  return out;
}

function makePointRotator(prim: SolidPrimitive): (pt: Vec3) => Vec3 {
  if (!hasNonZeroRotation(prim.rotation)) {
    return (pt) => pt;
  }
  const rot = prim.rotation;
  const pivot = resolvePrimitivePivot(prim);
  return (pt) => rotatePoint3D(pt, rot, pivot);
}

function emitExtrudedLoopFaces(
  layer: string,
  pts: Array<[number, number]>,
  zIni: number,
  zFin: number,
  rotPt: (pt: Vec3) => Vec3
): string[] {
  const out: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push(
      ...dxf3DFace(
        layer,
        rotPt([a[0], a[1], zIni]),
        rotPt([b[0], b[1], zIni]),
        rotPt([b[0], b[1], zFin]),
        rotPt([a[0], a[1], zFin])
      )
    );
  }
  out.push(...dxfClosedPolyline3DPoints(layer, pts.map(([x, y]) => rotPt([x, y, zIni]))));
  out.push(...dxfClosedPolyline3DPoints(layer, pts.map(([x, y]) => rotPt([x, y, zFin]))));
  return out;
}

function emitPrimitiveEntities(prim: SolidPrimitive, layer: string): string[] {
  if (prim.kind === 'revolve' || prim.kind === 'sweep' || prim.kind === 'blend') {
    const faces = extractPrimitiveFaces3D(prim, 'medium');
    const out: string[] = [];
    for (const f of faces) {
      out.push(...dxf3DFace(layer, f.verts[0], f.verts[1], f.verts[2], f.verts[2]));
    }
    return out;
  }

  const rotPt = makePointRotator(prim);

  if (prim.kind === 'box') {
    const { x1, y1, x2, y2, zIni, zFin } = prim;
    return [
      ...dxf3DFace(layer, rotPt([x1, y1, zIni]), rotPt([x2, y1, zIni]), rotPt([x2, y2, zIni]), rotPt([x1, y2, zIni])),
      ...dxf3DFace(layer, rotPt([x1, y1, zFin]), rotPt([x2, y1, zFin]), rotPt([x2, y2, zFin]), rotPt([x1, y2, zFin])),
      ...dxf3DFace(layer, rotPt([x1, y1, zIni]), rotPt([x2, y1, zIni]), rotPt([x2, y1, zFin]), rotPt([x1, y1, zFin])),
      ...dxf3DFace(layer, rotPt([x2, y1, zIni]), rotPt([x2, y2, zIni]), rotPt([x2, y2, zFin]), rotPt([x2, y1, zFin])),
      ...dxf3DFace(layer, rotPt([x2, y2, zIni]), rotPt([x1, y2, zIni]), rotPt([x1, y2, zFin]), rotPt([x2, y2, zFin])),
      ...dxf3DFace(layer, rotPt([x1, y2, zIni]), rotPt([x1, y1, zIni]), rotPt([x1, y1, zFin]), rotPt([x1, y2, zFin])),
    ];
  }

  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    const segments = 24;
    if (axis === 'X') {
      const xIni = prim.xIni ?? prim.cx - 0.1;
      const xFin = prim.xFin ?? prim.cx + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const ring = sampleCirclePoints(prim.cy, cz, prim.radius, segments);
      const out: string[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        out.push(
          ...dxf3DFace(
            layer,
            rotPt([xIni, a[0], a[1]]),
            rotPt([xIni, b[0], b[1]]),
            rotPt([xFin, b[0], b[1]]),
            rotPt([xFin, a[0], a[1]])
          )
        );
      }
      out.push(...dxfClosedPolyline3DPoints(layer, ring.map(([y, z]) => rotPt([xIni, y, z]))));
      out.push(...dxfClosedPolyline3DPoints(layer, ring.map(([y, z]) => rotPt([xFin, y, z]))));
      return out;
    }
    if (axis === 'Y') {
      const yIni = prim.yIni ?? prim.cy - 0.1;
      const yFin = prim.yFin ?? prim.cy + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const ring = sampleCirclePoints(prim.cx, cz, prim.radius, segments);
      const out: string[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        out.push(
          ...dxf3DFace(
            layer,
            rotPt([a[0], yIni, a[1]]),
            rotPt([b[0], yIni, b[1]]),
            rotPt([b[0], yFin, b[1]]),
            rotPt([a[0], yFin, a[1]])
          )
        );
      }
      out.push(...dxfClosedPolyline3DPoints(layer, ring.map(([x, z]) => rotPt([x, yIni, z]))));
      out.push(...dxfClosedPolyline3DPoints(layer, ring.map(([x, z]) => rotPt([x, yFin, z]))));
      return out;
    }
    const pts = sampleCirclePoints(prim.cx, prim.cy, prim.radius, segments);
    return emitExtrudedLoopFaces(layer, pts, prim.zIni, prim.zFin, rotPt);
  }

  if (prim.kind === 'polygon') {
    const out = emitExtrudedLoopFaces(layer, prim.outer, prim.zIni, prim.zFin, rotPt);
    if (prim.holes) {
      for (const h of prim.holes) {
        out.push(...emitExtrudedLoopFaces(layer, sampleLoopPoints(h), prim.zIni, prim.zFin, rotPt));
      }
    }
    return out;
  }

  if (prim.kind === 'stadium') {
    const pts = sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      12
    );
    const out = emitExtrudedLoopFaces(layer, pts, prim.zIni, prim.zFin, rotPt);
    if (prim.innerHole) {
      const holePts = sampleStadiumPoints(
        prim.cx,
        prim.cy,
        prim.innerHole.rMinor,
        prim.innerHole.halfStraight,
        prim.orientation,
        12
      );
      out.push(...emitExtrudedLoopFaces(layer, holePts, prim.zIni, prim.zFin, rotPt));
    }
    return out;
  }

  const arcPts = sampleArcBandPoints(
    prim.cx,
    prim.cy,
    prim.rInt,
    prim.rExt,
    prim.angIni,
    prim.angFin,
    24
  );
  return emitExtrudedLoopFaces(layer, arcPts, prim.zIni, prim.zFin, rotPt);
}

/**
 * Generates an R12 ASCII DXF file in meters (Z-up) organized by material layers.
 */
export function exportCadDxf(model: ModelIR): string {
  const active = filterActivePrimitives(model);
  const activeSymbolic = filterActiveSymbolicLines(model);
  const matMap = buildMaterialMap(model);
  const lines: string[] = [];

  const symLayers = Array.from(
    new Set(activeSymbolic.map((s) => sanitizeLayerName(s.subcategory ?? 'SYMBOLIC', 'MG_SYM_')))
  );

  lines.push('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC');

  lines.push('0', 'SECTION', '2', 'TABLES');
  lines.push(
    '0',
    'TABLE',
    '2',
    'LTYPE',
    '70',
    '2',
    '0',
    'LTYPE',
    '2',
    'CONTINUOUS',
    '70',
    '0',
    '3',
    'Solid line',
    '72',
    '65',
    '73',
    '0',
    '40',
    '0.0',
    '0',
    'LTYPE',
    '2',
    'DASHED',
    '70',
    '0',
    '3',
    'Dashed __ __ __ __',
    '72',
    '65',
    '73',
    '2',
    '40',
    '0.0600',
    '49',
    '0.0400',
    '49',
    '-0.0200',
    '0',
    'ENDTAB'
  );

  const uniqueMatLayers: Array<{ name: string; colorIdx: number }> = [];
  const seenLayers = new Set<string>();
  for (let i = 0; i < model.materials.length; i++) {
    const layerName = sanitizeLayerName(model.materials[i].id);
    if (!seenLayers.has(layerName)) {
      seenLayers.add(layerName);
      uniqueMatLayers.push({ name: layerName, colorIdx: (i % 7) + 1 });
    }
  }
  const uniqueSymLayers = symLayers.filter((l) => {
    if (seenLayers.has(l)) return false;
    seenLayers.add(l);
    return true;
  });

  lines.push('0', 'TABLE', '2', 'LAYER', '70', String(uniqueMatLayers.length + uniqueSymLayers.length));
  for (const ml of uniqueMatLayers) {
    lines.push('0', 'LAYER', '2', ml.name, '70', '0', '62', String(ml.colorIdx), '6', 'CONTINUOUS');
  }
  for (const symLayer of uniqueSymLayers) {
    lines.push('0', 'LAYER', '2', symLayer, '70', '0', '62', '5', '6', 'DASHED');
  }
  lines.push('0', 'ENDTAB', '0', 'ENDSEC');

  lines.push('0', 'SECTION', '2', 'ENTITIES');
  for (const prim of active) {
    if (prim.isVoid) continue;
    const matId = matMap[prim.materialId]?.id ?? prim.materialId;
    lines.push(...emitPrimitiveEntities(prim, sanitizeLayerName(matId)));
  }
  for (const sym of activeSymbolic) {
    const symLayer = sanitizeLayerName(sym.subcategory ?? 'SYMBOLIC', 'MG_SYM_');
    lines.push(...emitSymbolicEntity(sym, symLayer));
  }
  lines.push('0', 'ENDSEC', '0', 'EOF');

  return `${lines.join('\n')}\n`;
}
