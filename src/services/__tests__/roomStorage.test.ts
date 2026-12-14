import { describe, expect, it } from 'vitest';
import { createDefaultRoomScene, ROOM_SCENE_SCHEMA_VERSION } from '../../core';
import {
  loadRoomSceneState,
  loadWorkspaceMode,
  parseImportedRoomSceneJson,
  ROOM_SCENE_STORAGE_KEY,
  sanitizeRoomSceneSpec,
  saveRoomSceneState,
  saveWorkspaceMode,
  WORKSPACE_MODE_STORAGE_KEY,
} from '../roomStorage';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('Part 10A — Room Storage Persistence Service', () => {
  it('saves and reloads a full RoomSceneSpecV1 round-trip cleanly', () => {
    const storage = createMemoryStorage();
    const kitchen = createDefaultRoomScene('kitchen');
    kitchen.name = 'Cocina Estudio Norte';
    kitchen.instances[0].position = [2.45, 3.9, 0];

    expect(saveRoomSceneState(kitchen, storage)).toBe(true);
    const loaded = loadRoomSceneState(storage);

    expect(loaded.schemaVersion).toBe(ROOM_SCENE_SCHEMA_VERSION);
    expect(loaded.name).toBe('Cocina Estudio Norte');
    expect(loaded.instances).toHaveLength(2);
    expect(loaded.instances[0].position).toEqual([2.45, 3.9, 0]);
  });

  it('recovers gracefully from corrupt JSON, invalid schema versions, and missing storage', () => {
    const storage = createMemoryStorage();

    storage.setItem(ROOM_SCENE_STORAGE_KEY, '{not valid json!!!');
    const fromCorrupt = loadRoomSceneState(storage);
    expect(fromCorrupt.schemaVersion).toBe(1);
    expect(fromCorrupt.envelope.width).toBeGreaterThan(2);

    storage.setItem(ROOM_SCENE_STORAGE_KEY, JSON.stringify({ schemaVersion: 999, bogus: true }));
    const fromWrongVersion = loadRoomSceneState(storage);
    expect(fromWrongVersion.schemaVersion).toBe(1);
    expect(fromWrongVersion.instances.length).toBeGreaterThan(0);

    const fromNoStorage = loadRoomSceneState(undefined);
    expect(fromNoStorage.schemaVersion).toBe(1);
  });

  it('normalizes legacy opening kind "window" to "window_opening" seamlessly', () => {
    const raw = {
      schemaVersion: 1,
      id: 'room_legacy',
      name: 'Legacy Room',
      envelope: {
        width: 4.5,
        depth: 3.5,
        ceilingHeight: 2.6,
        wallThickness: 0.15,
        openings: [
          {
            id: 'win_1',
            kind: 'window',
            wall: 'north',
            offset: 1.0,
            width: 1.4,
            height: 1.2,
            sillHeight: 0.9,
          },
        ],
      },
      instances: [],
    };
    const sanitized = sanitizeRoomSceneSpec(raw);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.envelope.openings[0].kind).toBe('window_opening');

    const parsed = parseImportedRoomSceneJson(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scene.envelope.openings[0].kind).toBe('window_opening');
    }

    const bad = parseImportedRoomSceneJson('{{{');
    expect(bad.ok).toBe(false);
  });

  it('persists workspace mode ("furniture" | "room") safely and defaults to "furniture"', () => {
    const storage = createMemoryStorage();
    expect(loadWorkspaceMode(storage)).toBe('furniture');

    expect(saveWorkspaceMode('room', storage)).toBe(true);
    expect(loadWorkspaceMode(storage)).toBe('room');

    storage.setItem(WORKSPACE_MODE_STORAGE_KEY, 'unknown_mode');
    expect(loadWorkspaceMode(storage)).toBe('furniture');
  });
});
