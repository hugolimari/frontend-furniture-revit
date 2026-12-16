import { ParamValue } from '../../types';
import {
  computeModularBayLayoutRects,
  extractBayIdFromPrimitiveId,
  MAX_MODULAR_BAY_DEPTH,
  ModularBayLeafNode,
  ModularBayNode,
  ModularBaySplitNode,
  ModularCabinetSpecV1,
  ModularSplitAxis,
  sanitizeModularBayTag,
} from './schema';

export interface ModularBayParentInfo {
  parent: ModularBaySplitNode;
  childIndex: number;
}

export interface ModularBay3DGuide {
  bayId: string;
  tag: string;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  z1: number;
  z2: number;
  isEmpty: boolean;
  isOpenFront: boolean;
}

/** Collects all bay IDs present in a modular bay tree. */
export function collectModularBayIds(root: ModularBayNode): Set<string> {
  const ids = new Set<string>();
  const visit = (node: ModularBayNode) => {
    ids.add(node.id);
    if (node.kind === 'split') {
      for (const child of node.children) {
        visit(child);
      }
    }
  };
  visit(root);
  return ids;
}

/** Generates a valid, unique bay ID within the modular tree. */
export function generateUniqueModularBayId(
  base: string,
  existing: ReadonlySet<string>
): string {
  const clean = sanitizeModularBayTag(base).replace(/^[^A-Za-z]+/, 'vano_');
  const root = clean.length > 0 ? clean.slice(0, 30) : 'vano';
  if (!existing.has(root)) return root;
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${root}_${i}`.slice(0, 40);
    if (!existing.has(candidate)) return candidate;
  }
  return `vano_${existing.size + 1}`;
}

/** Finds a bay node by ID in the modular tree. */
export function findModularBayById(
  root: ModularBayNode,
  bayId: string
): ModularBayNode | null {
  if (root.id === bayId) return root;
  if (root.kind === 'split') {
    for (const child of root.children) {
      const found = findModularBayById(child, bayId);
      if (found) return found;
    }
  }
  return null;
}

/** Finds the immediate parent split node and child index for `bayId`, or `null` if root/not found. */
export function findModularBayParent(
  root: ModularBayNode,
  bayId: string
): ModularBayParentInfo | null {
  if (root.kind !== 'split') return null;
  for (let i = 0; i < root.children.length; i++) {
    const child = root.children[i];
    if (child.id === bayId) {
      return { parent: root, childIndex: i };
    }
    const nested = findModularBayParent(child, bayId);
    if (nested) return nested;
  }
  return null;
}

/** Returns the 0-based nesting depth of `bayId` (root = 0), or -1 if not found. */
export function getModularBayDepth(root: ModularBayNode, bayId: string, depth = 0): number {
  if (root.id === bayId) return depth;
  if (root.kind === 'split') {
    for (const child of root.children) {
      const d = getModularBayDepth(child, bayId, depth + 1);
      if (d !== -1) return d;
    }
  }
  return -1;
}

/** Returns the first leaf bay ID in depth-first left-to-right / bottom-to-top order. */
export function findFirstModularLeafId(root: ModularBayNode): string {
  if (root.kind === 'leaf') return root.id;
  return findFirstModularLeafId(root.children[0]);
}

/** Returns a new tree with the target bay node updated immutably. */
export function updateModularBayNode(
  root: ModularBayNode,
  bayId: string,
  updater: (node: ModularBayNode) => ModularBayNode
): ModularBayNode {
  if (root.id === bayId) {
    return updater(root);
  }
  if (root.kind === 'split') {
    let changed = false;
    const nextChildren = root.children.map((child) => {
      const updated = updateModularBayNode(child, bayId, updater);
      if (updated !== child) changed = true;
      return updated;
    });
    return changed ? { ...root, children: nextChildren } : root;
  }
  return root;
}

/**
 * Splits a bay node into `count` (2 or 3) equal proportional leaf compartments along `axis`.
 * Returns `null` if the bay cannot be split further (`MAX_MODULAR_BAY_DEPTH`).
 */
export function splitModularBay(
  root: ModularBayNode,
  bayId: string,
  axis: ModularSplitAxis,
  count: 2 | 3
): { rootBay: ModularBayNode; firstChildId: string } | null {
  const depth = getModularBayDepth(root, bayId);
  if (depth === -1 || depth >= MAX_MODULAR_BAY_DEPTH) {
    return null;
  }

  const existingIds = collectModularBayIds(root);
  const basePrefix = axis === 'horizontal' ? 'col' : 'tramo';
  const children: ModularBayLeafNode[] = [];
  for (let i = 1; i <= count; i++) {
    const childId = generateUniqueModularBayId(`${basePrefix}_${i}`, existingIds);
    existingIds.add(childId);
    children.push({
      kind: 'leaf',
      id: childId,
      sizing: { mode: 'flex', weight: 1 },
      shelvesCount: 0,
      hangingRail: false,
      front: { type: 'open' },
    });
  }

  const nextRoot = updateModularBayNode(root, bayId, (target) => ({
    kind: 'split',
    id: target.id,
    ...(target.sizing ? { sizing: target.sizing } : {}),
    axis,
    children,
  }));

  return {
    rootBay: nextRoot,
    firstChildId: children[0].id,
  };
}

/**
 * Merges a split bay (or the parent split of a leaf bay) back into a single open leaf compartment.
 * Returns `null` if the target is already the root leaf.
 */
export function mergeModularBayToParent(
  root: ModularBayNode,
  bayId: string
): { rootBay: ModularBayNode; mergedBayId: string } | null {
  const target = findModularBayById(root, bayId);
  if (!target) return null;

  const splitToCollapse: ModularBaySplitNode | null =
    target.kind === 'split'
      ? target
      : (findModularBayParent(root, bayId)?.parent ?? null);

  if (!splitToCollapse) return null;

  const nextRoot = updateModularBayNode(root, splitToCollapse.id, (node) => ({
    kind: 'leaf',
    id: node.id,
    ...(node.sizing ? { sizing: node.sizing } : {}),
    shelvesCount: 0,
    hangingRail: false,
    front: { type: 'open' },
  }));

  return {
    rootBay: nextRoot,
    mergedBayId: splitToCollapse.id,
  };
}

/**
 * Resolves which modular bay ID owns a compiled 3D primitive ID (shelf, door, drawer, handle,
 * hanging rail, local base, or internal divider). Returns `null` for outer shell pieces.
 */
export function resolveBayIdForPrimitiveId(
  modular: ModularCabinetSpecV1,
  primitiveId: string
): string | null {
  const tag = extractBayIdFromPrimitiveId(primitiveId);
  if (!tag) return null;

  const matchNode = (node: ModularBayNode): string | null => {
    if (node.id === tag || sanitizeModularBayTag(node.id) === tag) {
      return node.id;
    }
    if (node.kind === 'split') {
      for (const child of node.children) {
        const found = matchNode(child);
        if (found) return found;
      }
    }
    return null;
  };

  return matchNode(modular.rootBay);
}

/**
 * Collects all compiled primitive IDs belonging to `selectedBayId` (and its descendants if split).
 */
export function collectPrimitiveIdsForModularBay(
  modular: ModularCabinetSpecV1,
  selectedBayId: string,
  primitiveIds: readonly string[]
): string[] {
  const target = findModularBayById(modular.rootBay, selectedBayId);
  if (!target) return [];

  const targetTags = new Set<string>();
  const collectTags = (node: ModularBayNode) => {
    targetTags.add(node.id);
    targetTags.add(sanitizeModularBayTag(node.id));
    if (node.kind === 'split') {
      for (const ch of node.children) {
        collectTags(ch);
      }
    }
  };
  collectTags(target);

  return primitiveIds.filter((pid) => {
    const tag = extractBayIdFromPrimitiveId(pid);
    return tag !== null && targetTags.has(tag);
  });
}

/**
 * Computes concrete 3D bounding volumes `[x1, x2, y1, y2, z1, z2]` for every leaf bay
 * (and optionally a specific selected split bay) in a `ModularCabinetSpecV1` using live resolved params.
 * Used by `FurnitureScene` to render subtle clickable hit-volumes for empty bays and selection highlights.
 */
export function resolveModularBay3DGuides(
  modular: ModularCabinetSpecV1,
  resolvedParams?: Record<string, ParamValue>
): ModularBay3DGuide[] {
  const width =
    typeof resolvedParams?.ancho === 'number' && Number.isFinite(resolvedParams.ancho)
      ? resolvedParams.ancho
      : modular.width.default;
  const depth =
    typeof resolvedParams?.profundidad === 'number' && Number.isFinite(resolvedParams.profundidad)
      ? resolvedParams.profundidad
      : modular.depth.default;
  const height =
    typeof resolvedParams?.alto === 'number' && Number.isFinite(resolvedParams.alto)
      ? resolvedParams.alto
      : modular.height.default;
  const boardThickness =
    typeof resolvedParams?.espesor_tablero === 'number' &&
    Number.isFinite(resolvedParams.espesor_tablero)
      ? resolvedParams.espesor_tablero
      : modular.boardThickness;
  const baseHeight =
    typeof resolvedParams?.alto_base === 'number' && Number.isFinite(resolvedParams.alto_base)
      ? resolvedParams.alto_base
      : modular.shell.baseHeight;

  const y2 =
    modular.shell.backPanel === 'none'
      ? depth
      : modular.shell.backPanel === 'full'
        ? Math.max(0.04, depth - boardThickness)
        : Math.max(0.04, depth - modular.backThickness);

  const rects = computeModularBayLayoutRects(modular, {
    width,
    height,
    boardThickness,
    baseHeight,
  });

  return rects
    .filter((r) => r.width > 0.01 && r.height > 0.01)
    .map((r) => {
      const leaf = r.node.kind === 'leaf' ? r.node : null;
      const isOpenFront = leaf ? leaf.front.type === 'open' : false;
      const isEmpty = leaf
        ? leaf.front.type === 'open' && leaf.shelvesCount === 0 && !leaf.hangingRail
        : false;
      return {
        bayId: r.bayId,
        tag: sanitizeModularBayTag(r.bayId),
        x1: r.x1,
        x2: r.x2,
        y1: 0.012,
        y2: Math.max(0.03, y2 - 0.004),
        z1: r.z1,
        z2: r.z2,
        isEmpty,
        isOpenFront,
      };
    });
}
