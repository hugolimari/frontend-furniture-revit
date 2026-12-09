import {
  Bounds3D,
  computePrimitiveBounds,
  LodVisibility,
  SolidPrimitive,
  UnitMode,
} from '../core';

export type CameraViewMode = 'iso' | 'plan' | 'front' | 'back' | 'left' | 'right';
export type LodSimulationMode = 'all' | 'plan' | 'coarse';

export function isPrimitiveVisibleInLod(
  lod: LodVisibility,
  mode: LodSimulationMode
): boolean {
  if (mode === 'plan') return lod.plan;
  if (mode === 'coarse') return lod.coarse;
  return true;
}

export function computeBoundsDimensions(bounds: Bounds3D): {
  dx: number;
  dy: number;
  dz: number;
} {
  return {
    dx: Math.max(0, bounds[1] - bounds[0]),
    dy: Math.max(0, bounds[3] - bounds[2]),
    dz: Math.max(0, bounds[5] - bounds[4]),
  };
}

export function formatBoundsDimension(meters: number, unitMode: UnitMode): string {
  const safe = Math.max(0, meters);
  if (unitMode === 'mm') {
    return `${Math.round(safe * 1000)} mm`;
  }
  const formatted = safe.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return `${formatted || '0'} m`;
}

export function getPrimitiveDimensionsMm(primitive: SolidPrimitive): {
  dxMm: number;
  dyMm: number;
  dzMm: number;
} {
  const [minX, maxX, minY, maxY, minZ, maxZ] = computePrimitiveBounds(primitive);
  return {
    dxMm: Math.round(Math.max(0, maxX - minX) * 1000),
    dyMm: Math.round(Math.max(0, maxY - minY) * 1000),
    dzMm: Math.round(Math.max(0, maxZ - minZ) * 1000),
  };
}

export function computeWallReferenceTransform(
  bounds: Bounds3D,
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X'
): { position: [number, number, number]; size: [number, number, number] } {
  const [minX, maxX, minY, maxY, , maxZ] = bounds;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const wallThickness = 0.15;
  const wallGap = 0.005;
  const wallHeight = Math.max(2.6, maxZ + 0.45);
  const spanX = Math.max(1.2, maxX - minX + 1.2);
  const spanY = Math.max(1.2, maxY - minY + 1.2);

  switch (frontSideLabel) {
    case '-Y':
      return {
        position: [cx, maxY + wallGap + wallThickness * 0.5, wallHeight * 0.5],
        size: [spanX, wallThickness, wallHeight],
      };
    case '+Y':
      return {
        position: [cx, minY - wallGap - wallThickness * 0.5, wallHeight * 0.5],
        size: [spanX, wallThickness, wallHeight],
      };
    case '+X':
      return {
        position: [minX - wallGap - wallThickness * 0.5, cy, wallHeight * 0.5],
        size: [wallThickness, spanY, wallHeight],
      };
    case '-X':
      return {
        position: [maxX + wallGap + wallThickness * 0.5, cy, wallHeight * 0.5],
        size: [wallThickness, spanY, wallHeight],
      };
  }
}

export function computeHumanSilhouetteTransform(
  bounds: Bounds3D,
  frontSideLabel: '+Y' | '-Y' | '+X' | '-X'
): { position: [number, number, number]; rotationZ: number } {
  const [minX, maxX, minY, maxY] = bounds;
  const sideOffset = 0.48;
  const frontOffset = 0.38;

  switch (frontSideLabel) {
    case '-Y':
      return {
        position: [maxX + sideOffset, minY - frontOffset, 0],
        rotationZ: Math.PI * 0.15,
      };
    case '+Y':
      return {
        position: [minX - sideOffset, maxY + frontOffset, 0],
        rotationZ: -Math.PI * 0.85,
      };
    case '+X':
      return {
        position: [maxX + frontOffset, maxY + sideOffset, 0],
        rotationZ: -Math.PI * 0.35,
      };
    case '-X':
      return {
        position: [minX - frontOffset, minY - sideOffset, 0],
        rotationZ: Math.PI * 0.65,
      };
  }
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(target.closest('input, select, textarea, [contenteditable="true"]'));
}

export type ViewportShortcutAction =
  | { type: 'view'; mode: CameraViewMode }
  | { type: 'fit' };

export function resolveViewportShortcut(
  event: {
    key: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    target: EventTarget | null;
  },
  currentViewMode: CameraViewMode,
  isModalOpen = false,
  activeElement: Element | null = typeof document !== 'undefined' ? document.activeElement : null
): ViewportShortcutAction | null {
  if (isModalOpen) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  if (isEditableKeyboardTarget(event.target) || isEditableKeyboardTarget(activeElement)) {
    return null;
  }

  switch (event.key) {
    case '1':
      return { type: 'view', mode: 'iso' };
    case '2':
      return { type: 'view', mode: 'plan' };
    case '3':
      return { type: 'view', mode: 'front' };
    case '4':
      return { type: 'view', mode: 'back' };
    case '5':
      return { type: 'view', mode: currentViewMode === 'left' ? 'right' : 'left' };
    case 'f':
    case 'F':
      return { type: 'fit' };
    default:
      return null;
  }
}
