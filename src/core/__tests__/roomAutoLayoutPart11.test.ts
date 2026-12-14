import { describe, expect, it } from 'vitest';
import {
  autoLayoutRoomScene,
  compileCustomTemplate,
  computePreferredWallRotationDeg,
  countRoomWindowConflicts,
  createDefaultRoomScene,
  customCredenzaAlistonadaSpec,
  evaluateRoomScene,
  getTemplateById,
  RoomPresetId,
  RoomSceneSpecV1,
} from '../index';

describe('Part 11 — Starter Room Presets & Deterministic Offline Auto-Layout', () => {
  const ALL_PRESETS: RoomPresetId[] = [
    'office',
    'kitchen',
    'bath',
    'bedroom',
    'reception',
    'empty',
  ];

  it('all 6 starter room presets (including bath, bedroom, reception) evaluate valid with 0 collisions and 0 circulation alerts', () => {
    for (const presetId of ALL_PRESETS) {
      const scene = createDefaultRoomScene(presetId);
      const evaluation = evaluateRoomScene(scene);

      expect(
        evaluation.collisions,
        `Preset "${presetId}" had collisions: ${JSON.stringify(evaluation.collisions)}`
      ).toEqual([]);
      expect(
        evaluation.circulationIssues,
        `Preset "${presetId}" had circulation issues: ${JSON.stringify(evaluation.circulationIssues)}`
      ).toEqual([]);
      expect(evaluation.isValid, `Preset "${presetId}" should be valid`).toBe(true);
      expect(
        countRoomWindowConflicts(
          scene.envelope,
          evaluation.instances.map((i) => i.footprint)
        ),
        `Preset "${presetId}" should not block windows`
      ).toBe(0);

      if (presetId === 'empty') {
        expect(scene.instances.length).toBe(0);
      } else {
        expect(scene.instances.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('computes exact wall-aligned rotations so furniture fronts face into the room', () => {
    expect(computePreferredWallRotationDeg('north', '-Y')).toBe(0);
    expect(computePreferredWallRotationDeg('south', '-Y')).toBe(180);
    expect(computePreferredWallRotationDeg('west', '-Y')).toBe(90);
    expect(computePreferredWallRotationDeg('east', '-Y')).toBe(270);

    expect(computePreferredWallRotationDeg('north', '+Y')).toBe(180);
    expect(computePreferredWallRotationDeg('south', '+Y')).toBe(0);
    expect(computePreferredWallRotationDeg('west', '+Y')).toBe(270);
    expect(computePreferredWallRotationDeg('east', '+Y')).toBe(90);
  });

  it('deterministically resolves overlapping furniture, wall overflows, and door swing conflicts', () => {
    const base = createDefaultRoomScene('office');
    // Pile 3 furniture pieces right on top of the South door swing and protruding outside the South wall
    const chaotic: RoomSceneSpecV1 = {
      ...base,
      instances: [
        {
          ...base.instances[0],
          position: [0.6, 0.25, 0], // inside door swing & protruding through South wall
          rotationDeg: 35,
        },
        {
          ...base.instances[1],
          position: [0.9, 0.4, 0], // overlapping instance 0 & door swing
          rotationDeg: 120,
        },
        {
          id: 'inst_mesa_extra',
          templateId: 'mesa_reuniones',
          name: 'Mesa Extra',
          position: [0.8, 0.5, 0], // colliding with both
          rotationDeg: 0,
          originMode: 'center',
          params: {
            largo_total: 1.4,
            ancho_total: 0.9,
          },
        },
      ],
    };

    const run1 = autoLayoutRoomScene(chaotic);
    const run2 = autoLayoutRoomScene(chaotic);

    // 100% deterministic across repeated runs
    expect(run1.scene).toEqual(run2.scene);
    expect(run1.before).toEqual(run2.before);
    expect(run1.after).toEqual(run2.after);

    // Started invalid with collisions, ended completely clean!
    expect(run1.before.collisions).toBeGreaterThan(0);
    expect(run1.before.isValid).toBe(false);
    expect(run1.after.collisions).toBe(0);
    expect(run1.after.circulationIssues).toBe(0);
    expect(run1.after.windowConflicts).toBe(0);
    expect(run1.after.isValid).toBe(true);
    expect(run1.improved).toBe(true);
    expect(run1.movedCount).toBeGreaterThan(0);
  });

  it('avoids blocking tall glazing windows when solid wall spans are available', () => {
    const base = createDefaultRoomScene('empty');
    const sceneWithBlockedWindow: RoomSceneSpecV1 = {
      ...base,
      instances: [
        {
          id: 'inst_tall_shelf',
          templateId: 'estanteria',
          name: 'Librero Alto',
          // Placed flush against East wall directly covering the glazing_east window (offset 1.1..2.6, sill 0.9)
          position: [base.envelope.width - 0.175, 1.85, 0],
          rotationDeg: 270,
          originMode: 'center',
          params: {
            ancho_total: 1.5,
            profundidad: 0.35,
            alto_total: 2.1,
          },
        },
      ],
    };

    const result = autoLayoutRoomScene(sceneWithBlockedWindow);
    expect(result.before.windowConflicts).toBe(1);
    expect(result.after.windowConflicts).toBe(0);
    expect(result.after.collisions).toBe(0);
    expect(result.after.circulationIssues).toBe(0);
    expect(result.improved).toBe(true);
  });

  it('respects locked instances and arranges movable furniture cleanly around them', () => {
    const base = createDefaultRoomScene('office');
    const lockedShelf = {
      ...base.instances[0],
      locked: true,
    };
    const collidingDesk = {
      ...base.instances[1],
      position: [...base.instances[0].position] as [number, number, number],
    };

    const scene: RoomSceneSpecV1 = {
      ...base,
      instances: [lockedShelf, collidingDesk],
    };

    const result = autoLayoutRoomScene(scene);
    // Locked shelf stays at exact coordinates
    expect(result.scene.instances[0].position).toEqual(lockedShelf.position);
    expect(result.scene.instances[0].rotationDeg).toEqual(lockedShelf.rotationDeg);
    // Desk moved to resolve collision cleanly
    expect(result.before.collisions).toBeGreaterThan(0);
    expect(result.after.collisions).toBe(0);
    expect(result.after.circulationIssues).toBe(0);
    expect(result.after.isValid).toBe(true);
  });

  it('supports custom Part 9 templates via custom resolver and handles empty rooms cleanly', () => {
    const empty = createDefaultRoomScene('empty');
    const emptyRes = autoLayoutRoomScene(empty);
    expect(emptyRes.movedCount).toBe(0);
    expect(emptyRes.improved).toBe(false);
    expect(emptyRes.after.isValid).toBe(true);

    const customTpl = compileCustomTemplate(customCredenzaAlistonadaSpec);
    const customScene: RoomSceneSpecV1 = {
      ...empty,
      instances: [
        {
          id: 'inst_custom_1',
          templateId: customTpl.id,
          name: 'Custom Credenza',
          position: [0.6, 0.3, 0], // inside door swing
          rotationDeg: 0,
          originMode: 'center',
          params: {},
        },
      ],
    };

    const resolver = (id: string) =>
      id === customTpl.id ? customTpl : getTemplateById(id);
    const res = autoLayoutRoomScene(customScene, resolver);
    expect(res.before.collisions).toBeGreaterThan(0);
    expect(res.after.collisions).toBe(0);
    expect(res.after.circulationIssues).toBe(0);
    expect(res.after.isValid).toBe(true);
  });
});
