import {
  createDefaultRoomScene,
  normalizeRoomSceneSpec,
  RoomSceneSpecV1,
} from '../core';

export const ROOM_SCENE_STORAGE_KEY = 'mueblegen:room-scene:v1';
export const WORKSPACE_MODE_STORAGE_KEY = 'mueblegen:workspace-mode:v1';

export type WorkspaceMode = 'furniture' | 'room';

/**
 * Tolerantly normalizes legacy/external JSON (e.g. opening kind `'window'` -> `'window_opening'`)
 * before passing through the pure core `normalizeRoomSceneSpec`.
 */
function preprocessRawRoomPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  if (!obj.envelope || typeof obj.envelope !== 'object' || Array.isArray(obj.envelope)) {
    return raw;
  }
  const env = obj.envelope as Record<string, unknown>;
  if (!Array.isArray(env.openings)) {
    return raw;
  }
  const normalizedOpenings = env.openings.map((op) => {
    if (op && typeof op === 'object' && !Array.isArray(op)) {
      const rec = op as Record<string, unknown>;
      if (rec.kind === 'window') {
        return { ...rec, kind: 'window_opening' };
      }
    }
    return op;
  });
  return {
    ...obj,
    envelope: {
      ...env,
      openings: normalizedOpenings,
    },
  };
}

export function sanitizeRoomSceneSpec(raw: unknown): RoomSceneSpecV1 | null {
  return normalizeRoomSceneSpec(preprocessRawRoomPayload(raw));
}

export function loadRoomSceneState(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): RoomSceneSpecV1 {
  if (!storage) return createDefaultRoomScene('office');
  try {
    const raw = storage.getItem(ROOM_SCENE_STORAGE_KEY);
    if (!raw) return createDefaultRoomScene('office');
    const parsed: unknown = JSON.parse(raw);
    return sanitizeRoomSceneSpec(parsed) ?? createDefaultRoomScene('office');
  } catch {
    return createDefaultRoomScene('office');
  }
}

export function saveRoomSceneState(
  scene: RoomSceneSpecV1,
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    const sanitized = sanitizeRoomSceneSpec(scene);
    if (!sanitized) return false;
    storage.setItem(ROOM_SCENE_STORAGE_KEY, JSON.stringify(sanitized));
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceMode(
  storage: Pick<Storage, 'getItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): WorkspaceMode {
  if (!storage) return 'furniture';
  try {
    const raw = storage.getItem(WORKSPACE_MODE_STORAGE_KEY);
    return raw === 'room' ? 'room' : 'furniture';
  } catch {
    return 'furniture';
  }
}

export function saveWorkspaceMode(
  mode: WorkspaceMode,
  storage: Pick<Storage, 'setItem'> | undefined =
    typeof window !== 'undefined' ? window.localStorage : undefined
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(WORKSPACE_MODE_STORAGE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}

export type ParseRoomJsonResult =
  | { ok: true; scene: RoomSceneSpecV1 }
  | { ok: false; error: string };

export function parseImportedRoomSceneJson(rawJson: string): ParseRoomJsonResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'INVALID_JSON' };
  }
  const normalized = sanitizeRoomSceneSpec(parsed);
  if (!normalized) {
    return { ok: false, error: 'INVALID_SCHEMA' };
  }
  return { ok: true, scene: normalized };
}
