import {
  buildMaterialMap,
  filterActivePrimitives,
  sampleArcBandPoints,
  sampleCirclePoints,
  sampleStadiumPoints,
} from '../export/shared';
import { resolvePrimitivePivot } from '../geometry/sanitizer';
import { extractPrimitiveFaces3D } from '../geometry/tessellation';
import { hasNonZeroRotation, rotatePoint3D, rotateVector3D } from '../geometry/transforms';
import {
  MaterialSpec,
  ModelIR,
  ParamValue,
  SolidPrimitive,
  StudioPreset,
  TemplateDefinition,
} from '../types';

export interface ThumbnailPolygon {
  points: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  opacity?: number;
}

export interface TemplateThumbnailData {
  templateId: string;
  viewBox: string;
  width: number;
  height: number;
  floorPoints: string;
  polygons: ThumbnailPolygon[];
  dimensionsMeters: [number, number, number];
  primitiveCount: number;
}

type Vec3 = [number, number, number];

interface Face3D {
  verts: Vec3[];
  normal: Vec3;
  rgb: [number, number, number];
  depth: number;
  isTop: boolean;
}

const DEFAULT_WIDTH = 220;
const DEFAULT_HEIGHT = 148;

// Camera direction in canonical space (front = -Y, right = +X, up = +Z)
const CAM_RAW: Vec3 = [0.74, -0.82, 0.56];
const CAM_LEN = Math.hypot(CAM_RAW[0], CAM_RAW[1], CAM_RAW[2]);
const CAM_V: Vec3 = [CAM_RAW[0] / CAM_LEN, CAM_RAW[1] / CAM_LEN, CAM_RAW[2] / CAM_LEN];

// Screen right R = normalize(cross((0,0,1), CAM_V)) = normalize((-V_y, V_x, 0))
const R_RAW: Vec3 = [-CAM_V[1], CAM_V[0], 0];
const R_LEN = Math.hypot(R_RAW[0], R_RAW[1]);
const SCREEN_R: Vec3 = [R_RAW[0] / R_LEN, R_RAW[1] / R_LEN, 0];

// Screen up U = cross(CAM_V, SCREEN_R)
const SCREEN_U: Vec3 = [
  CAM_V[1] * SCREEN_R[2] - CAM_V[2] * SCREEN_R[1],
  CAM_V[2] * SCREEN_R[0] - CAM_V[0] * SCREEN_R[2],
  CAM_V[0] * SCREEN_R[1] - CAM_V[1] * SCREEN_R[0],
];

// Key directional light vector for crisp isometric shading
const LIGHT_RAW: Vec3 = [0.42, -0.58, 0.86];
const LIGHT_LEN = Math.hypot(LIGHT_RAW[0], LIGHT_RAW[1], LIGHT_RAW[2]);
const LIGHT_DIR: Vec3 = [
  LIGHT_RAW[0] / LIGHT_LEN,
  LIGHT_RAW[1] / LIGHT_LEN,
  LIGHT_RAW[2] / LIGHT_LEN,
];

function dot3(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function rotateToCanonicalFront(
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X'
): Vec3 {
  const dx = x - cx;
  const dy = y - cy;
  if (frontSideLabel === '+Y') {
    return [-dx, -dy, z];
  }
  if (frontSideLabel === '+X') {
    return [dy, -dx, z];
  }
  if (frontSideLabel === '-X') {
    return [-dy, dx, z];
  }
  return [dx, dy, z];
}

function shadeRgb(rgb: [number, number, number], normal: Vec3): string {
  const ndotl = Math.max(0, dot3(normal, LIGHT_DIR));
  const factor = 0.68 + 0.38 * ndotl;
  const r = Math.min(255, Math.max(0, Math.round(rgb[0] * factor)));
  const g = Math.min(255, Math.max(0, Math.round(rgb[1] * factor)));
  const b = Math.min(255, Math.max(0, Math.round(rgb[2] * factor)));
  return `rgb(${r},${g},${b})`;
}

function darkenRgb(rgb: [number, number, number], mult = 0.42): string {
  const r = Math.min(255, Math.max(0, Math.round(rgb[0] * mult)));
  const g = Math.min(255, Math.max(0, Math.round(rgb[1] * mult)));
  const b = Math.min(255, Math.max(0, Math.round(rgb[2] * mult)));
  return `rgb(${r},${g},${b})`;
}

function polygonSignedArea2D(pts: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

function ensureCCW(pts: Array<[number, number]>): Array<[number, number]> {
  if (pts.length < 3) return pts;
  return polygonSignedArea2D(pts) < 0 ? [...pts].reverse() : pts;
}

function pushVisibleFace(
  faces: Face3D[],
  verts: Vec3[],
  normal: Vec3,
  rgb: [number, number, number],
  isTop = false
): void {
  if (verts.length < 3) return;
  if (dot3(normal, CAM_V) <= 0.005) return;
  let sumDepth = 0;
  for (const v of verts) {
    sumDepth += dot3(v, CAM_V);
  }
  faces.push({
    verts,
    normal,
    rgb,
    depth: sumDepth / verts.length,
    isTop,
  });
}

function rotateDirToCanonicalFront(
  vx: number,
  vy: number,
  vz: number,
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X'
): Vec3 {
  if (frontSideLabel === '+Y') {
    return [-vx, -vy, vz];
  }
  if (frontSideLabel === '+X') {
    return [vy, -vx, vz];
  }
  if (frontSideLabel === '-X') {
    return [-vy, vx, vz];
  }
  return [vx, vy, vz];
}

function addExtrudedContourFaces(
  faces: Face3D[],
  contour2D: Array<[number, number]>,
  zIni: number,
  zFin: number,
  rgb: [number, number, number],
  toCanonical: (x: number, y: number, z: number) => Vec3,
  toCanonicalDir: (vx: number, vy: number, vz: number) => Vec3,
  prim: SolidPrimitive
): void {
  const ccw = ensureCCW(contour2D);
  if (ccw.length < 3) return;

  const hasRot = hasNonZeroRotation(prim.rotation);
  const pivot = hasRot ? resolvePrimitivePivot(prim) : undefined;
  const xformPt = (x: number, y: number, z: number): Vec3 => {
    const p = hasRot && pivot ? rotatePoint3D([x, y, z], prim.rotation!, pivot) : ([x, y, z] as Vec3);
    return toCanonical(p[0], p[1], p[2]);
  };
  const xformDir = (vx: number, vy: number, vz: number): Vec3 => {
    const d = hasRot ? rotateVector3D([vx, vy, vz], prim.rotation!) : ([vx, vy, vz] as Vec3);
    return toCanonicalDir(d[0], d[1], d[2]);
  };

  const topVerts: Vec3[] = ccw.map(([x, y]) => xformPt(x, y, zFin));
  const botVerts: Vec3[] = ccw.map(([x, y]) => xformPt(x, y, zIni));

  // Top face (+Z in local primitive space)
  pushVisibleFace(faces, topVerts, normalize3(xformDir(0, 0, 1)), rgb, true);
  if (hasRot) {
    // Bottom face may become visible when primitive is tilted
    pushVisibleFace(faces, [...botVerts].reverse(), normalize3(xformDir(0, 0, -1)), rgb, false);
  }

  // Side quads (outward normal from CCW edge in local XY = (dy, -dx, 0))
  for (let i = 0; i < ccw.length; i++) {
    const next = (i + 1) % ccw.length;
    const ex = ccw[next][0] - ccw[i][0];
    const ey = ccw[next][1] - ccw[i][1];
    const normal = normalize3(xformDir(ey, -ex, 0));
    pushVisibleFace(faces, [botVerts[i], botVerts[next], topVerts[next], topVerts[i]], normal, rgb, false);
  }
}

function collectPrimitiveFaces(
  prim: SolidPrimitive,
  rgb: [number, number, number],
  toCanonical: (x: number, y: number, z: number) => Vec3,
  toCanonicalDir: (vx: number, vy: number, vz: number) => Vec3,
  faces: Face3D[]
): void {
  if (prim.isVoid) return;
  if (prim.kind === 'box') {
    const contour: Array<[number, number]> = [
      [prim.x1, prim.y1],
      [prim.x2, prim.y1],
      [prim.x2, prim.y2],
      [prim.x1, prim.y2],
    ];
    addExtrudedContourFaces(faces, contour, prim.zIni, prim.zFin, rgb, toCanonical, toCanonicalDir, prim);
    return;
  }

  if (prim.kind === 'cylinder') {
    const axis = prim.axis ?? 'Z';
    if (axis === 'X') {
      const x1 = prim.xIni ?? prim.cx - 0.1;
      const x2 = prim.xFin ?? prim.cx + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const r = prim.radius;
      const contour: Array<[number, number]> = [
        [x1, prim.cy - r],
        [x2, prim.cy - r],
        [x2, prim.cy + r],
        [x1, prim.cy + r],
      ];
      addExtrudedContourFaces(faces, contour, cz - r, cz + r, rgb, toCanonical, toCanonicalDir, prim);
      return;
    }
    if (axis === 'Y') {
      const y1 = prim.yIni ?? prim.cy - 0.1;
      const y2 = prim.yFin ?? prim.cy + 0.1;
      const cz = prim.cz ?? (prim.zIni + prim.zFin) * 0.5;
      const r = prim.radius;
      const contour: Array<[number, number]> = [
        [prim.cx - r, y1],
        [prim.cx + r, y1],
        [prim.cx + r, y2],
        [prim.cx - r, y2],
      ];
      addExtrudedContourFaces(faces, contour, cz - r, cz + r, rgb, toCanonical, toCanonicalDir, prim);
      return;
    }
    const ring = sampleCirclePoints(prim.cx, prim.cy, prim.radius, 12);
    addExtrudedContourFaces(faces, ring, prim.zIni, prim.zFin, rgb, toCanonical, toCanonicalDir, prim);
    return;
  }

  if (prim.kind === 'polygon') {
    addExtrudedContourFaces(faces, prim.outer, prim.zIni, prim.zFin, rgb, toCanonical, toCanonicalDir, prim);
    return;
  }

  if (prim.kind === 'stadium') {
    const ring = sampleStadiumPoints(
      prim.cx,
      prim.cy,
      prim.rMinor,
      prim.halfStraight,
      prim.orientation,
      8
    );
    addExtrudedContourFaces(faces, ring, prim.zIni, prim.zFin, rgb, toCanonical, toCanonicalDir, prim);
    return;
  }

  if (prim.kind === 'arc_band') {
    const arcPts = sampleArcBandPoints(
      prim.cx,
      prim.cy,
      prim.rInt,
      prim.rExt,
      prim.angIni,
      prim.angFin,
      14
    );
    addExtrudedContourFaces(faces, arcPts, prim.zIni, prim.zFin, rgb, toCanonical, toCanonicalDir, prim);
    return;
  }

  const faces3D = extractPrimitiveFaces3D(prim, 'low');
  for (const f of faces3D) {
    const verts = f.verts.map((v) => toCanonical(v[0], v[1], v[2]));
    const normal = normalize3(toCanonicalDir(f.normal[0], f.normal[1], f.normal[2]));
    pushVisibleFace(faces, verts, normal, rgb, f.normal[2] > 0.7);
  }
}

function projectTo2D(v: Vec3): [number, number] {
  return [dot3(v, SCREEN_R), -dot3(v, SCREEN_U)];
}

export function buildDefaultTemplateModel(tpl: TemplateDefinition): ModelIR {
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  const { resolved } = tpl.resolveParams(raw);
  const mats: Record<string, MaterialSpec> = {};
  for (const m of tpl.defaultMaterials) {
    mats[m.id] = m;
  }
  return tpl.buildModel(resolved, mats, tpl.defaultCategory);
}

export function buildModelThumbnailData(
  model: ModelIR,
  options: {
    width?: number;
    height?: number;
    frontSideLabel?: '+Y' | '-Y' | '+X' | '-X';
  } = {}
): TemplateThumbnailData {
  const width = options.width ?? DEFAULT_WIDTH;
  const height = options.height ?? DEFAULT_HEIGHT;
  const frontSideLabel = options.frontSideLabel ?? model.frontSideLabel ?? '-Y';

  const activePrims = filterActivePrimitives(model).filter((p) => !p.isVoid);
  const matMap = buildMaterialMap(model);
  const [minX, maxX, minY, maxY, minZ, maxZ] = model.activeBounds;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;

  const toCanonical = (x: number, y: number, z: number): Vec3 =>
    rotateToCanonicalFront(x, y, z, cx, cy, frontSideLabel);
  const toCanonicalDir = (vx: number, vy: number, vz: number): Vec3 =>
    rotateDirToCanonicalFront(vx, vy, vz, frontSideLabel);

  const faces: Face3D[] = [];
  for (const prim of activePrims) {
    const mat = matMap[prim.materialId] ?? model.materials[0];
    const rgb: [number, number, number] = mat ? mat.rgb : [180, 186, 196];
    collectPrimitiveFaces(prim, rgb, toCanonical, toCanonicalDir, faces);
  }

  // Painter's algorithm: far (smaller depth) first, near (larger depth) last
  faces.sort((a, b) => {
    const diff = a.depth - b.depth;
    if (Math.abs(diff) > 1e-4) return diff;
    return Number(a.isTop) - Number(b.isTop);
  });

  // Floor footprint corners
  const floor3D: Vec3[] = [
    toCanonical(minX, minY, minZ),
    toCanonical(maxX, minY, minZ),
    toCanonical(maxX, maxY, minZ),
    toCanonical(minX, maxY, minZ),
  ];

  // Collect projected bounds
  let pMinX = Infinity;
  let pMaxX = -Infinity;
  let pMinY = Infinity;
  let pMaxY = -Infinity;

  const include2D = ([px, py]: [number, number]) => {
    if (px < pMinX) pMinX = px;
    if (px > pMaxX) pMaxX = px;
    if (py < pMinY) pMinY = py;
    if (py > pMaxY) pMaxY = py;
  };

  const projectedFloor = floor3D.map(projectTo2D);
  for (const pt of projectedFloor) include2D(pt);

  const projectedFaces = faces.map((f) => {
    const pts = f.verts.map(projectTo2D);
    for (const pt of pts) include2D(pt);
    return { face: f, pts };
  });

  if (!Number.isFinite(pMinX)) {
    pMinX = -1;
    pMaxX = 1;
    pMinY = -1;
    pMaxY = 1;
  }

  const padX = 18;
  const padY = 14;
  const spanX = Math.max(1e-4, pMaxX - pMinX);
  const spanY = Math.max(1e-4, pMaxY - pMinY);
  const scale = Math.min((width - padX * 2) / spanX, (height - padY * 2) / spanY);
  const offsetX = (width - spanX * scale) * 0.5 - pMinX * scale;
  const offsetY = (height - spanY * scale) * 0.5 - pMinY * scale;

  const formatPts = (pts: Array<[number, number]>): string =>
    pts
      .map(([px, py]) => `${(px * scale + offsetX).toFixed(1)},${(py * scale + offsetY).toFixed(1)}`)
      .join(' ');

  const polygons: ThumbnailPolygon[] = projectedFaces.map(({ face, pts }) => ({
    points: formatPts(pts),
    fill: shadeRgb(face.rgb, face.normal),
    stroke: darkenRgb(face.rgb, 0.36),
    strokeWidth: 0.75,
  }));

  return {
    templateId: model.templateId,
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    floorPoints: formatPts(projectedFloor),
    polygons,
    dimensionsMeters: [
      Math.max(0, Number((maxX - minX).toFixed(3))),
      Math.max(0, Number((maxY - minY).toFixed(3))),
      Math.max(0, Number((maxZ - minZ).toFixed(3))),
    ],
    primitiveCount: activePrims.length,
  };
}

const THUMBNAIL_CACHE = new Map<string, TemplateThumbnailData>();
const PRESET_THUMBNAIL_CACHE = new Map<string, TemplateThumbnailData>();

export function buildPresetTemplateModel(
  tpl: TemplateDefinition,
  preset: StudioPreset
): ModelIR {
  const raw: Record<string, ParamValue> = {};
  for (const p of tpl.params) {
    raw[p.id] = p.defaultValue;
  }
  for (const [k, v] of Object.entries(preset.params)) {
    raw[k] = v;
  }
  const { resolved } = tpl.resolveParams(raw);
  const mats: Record<string, MaterialSpec> = {};
  for (const m of tpl.defaultMaterials) {
    mats[m.id] = m;
  }
  return tpl.buildModel(resolved, mats, preset.category ?? tpl.defaultCategory);
}

export function getTemplateThumbnailData(tpl: TemplateDefinition): TemplateThumbnailData {
  const key = `${tpl.id}:v${tpl.version}`;
  const cached = THUMBNAIL_CACHE.get(key);
  if (cached) {
    return cached;
  }
  const model = buildDefaultTemplateModel(tpl);
  const data = buildModelThumbnailData(model, {
    frontSideLabel: tpl.viewportHint.frontSideLabel,
  });
  THUMBNAIL_CACHE.set(key, data);
  return data;
}

export function getStudioPresetThumbnailData(
  tpl: TemplateDefinition,
  preset: StudioPreset
): TemplateThumbnailData {
  const key = `${tpl.id}:v${tpl.version}:${preset.id}`;
  const cached = PRESET_THUMBNAIL_CACHE.get(key);
  if (cached) {
    return cached;
  }
  const model = buildPresetTemplateModel(tpl, preset);
  const data = buildModelThumbnailData(model, {
    width: 140,
    height: 84,
    frontSideLabel: tpl.viewportHint.frontSideLabel,
  });
  PRESET_THUMBNAIL_CACHE.set(key, data);
  return data;
}

export function clearTemplateThumbnailCache(): void {
  THUMBNAIL_CACHE.clear();
  PRESET_THUMBNAIL_CACHE.clear();
}

export function exportTemplateThumbnailSvg(tpl: TemplateDefinition): string {
  const data = getTemplateThumbnailData(tpl);
  const polys = data.polygons
    .map(
      (p) =>
        `  <polygon points="${p.points}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" stroke-linejoin="round" />`
    )
    .join('\n');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${data.viewBox}" width="${data.width}" height="${data.height}" data-template-id="${data.templateId}">`,
    `  <rect width="${data.width}" height="${data.height}" fill="#0E1013" />`,
    `  <polygon points="${data.floorPoints}" fill="#1E293B" fill-opacity="0.45" stroke="#334155" stroke-width="0.7" />`,
    polys,
    `</svg>`,
  ].join('\n');
}
