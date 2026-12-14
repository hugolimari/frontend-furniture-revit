// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultRoomScene,
  evaluateRoomScene,
  listTemplates,
  RoomSceneSpecV1,
} from '../../core';
import { resolveUndoRedoShortcut, useUndoableState } from '../../services/undoHistory';
import { RoomComposerPanel } from '../room/RoomComposerPanel';
import { TopBar } from '../TopBar';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Part 11 — Undo/Redo History, Auto-Layout UI & New Room Presets', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('resolves Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z shortcuts and ignores focused inputs/textareas/modals', () => {
    const div = document.createElement('div');
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    document.body.append(div, input, textarea);

    try {
      expect(resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, target: div }, false, div)).toBe('undo');
      expect(resolveUndoRedoShortcut({ key: 'Z', metaKey: true, target: div }, false, div)).toBe('undo');
      expect(resolveUndoRedoShortcut({ key: 'y', ctrlKey: true, target: div }, false, div)).toBe('redo');
      expect(
        resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, shiftKey: true, target: div }, false, div)
      ).toBe('redo');

      // Ignored inside inputs/textareas or when modal is open
      expect(
        resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, target: input }, false, input)
      ).toBeNull();
      expect(
        resolveUndoRedoShortcut({ key: 'y', ctrlKey: true, target: textarea }, false, textarea)
      ).toBeNull();
      expect(
        resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, target: div }, false, input)
      ).toBeNull();
      expect(
        resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, target: div }, true, div)
      ).toBeNull();
      expect(
        resolveUndoRedoShortcut({ key: 'z', ctrlKey: true, altKey: true, target: div }, false, div)
      ).toBeNull();
    } finally {
      div.remove();
      input.remove();
      textarea.remove();
    }
  });

  it('supports TopBar Undo/Redo buttons and keyboard shortcuts in Furniture mode and Room mode', async () => {
    const templates = listTemplates();

    function UndoHarness() {
      const history = useUndoableState<string>('estanteria');

      useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
          const action = resolveUndoRedoShortcut(e, false);
          if (action === 'undo') {
            e.preventDefault();
            history.undo();
          } else if (action === 'redo') {
            e.preventDefault();
            history.redo();
          }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [history]);

      return (
        <div>
          <TopBar
            templates={templates}
            activeTemplateId={history.state}
            onSelectTemplate={(id) => history.setState(id)}
            unitMode="m"
            onChangeUnitMode={vi.fn()}
            language="es"
            onChangeLanguage={vi.fn()}
            isInspectorOpen
            onToggleInspector={vi.fn()}
            onResetTemplate={vi.fn()}
            onImportJsonFile={vi.fn()}
            onExportJson={vi.fn()}
            onOpenExport={vi.fn()}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onUndo={history.undo}
            onRedo={history.redo}
          />
          <button
            type="button"
            data-testid="switch-to-mesa"
            onClick={() => history.setState('mesa_reuniones')}
          >
            Switch
          </button>
          <input data-testid="dummy-input" type="text" defaultValue="abc" />
        </div>
      );
    }

    await act(async () => {
      root.render(<UndoHarness />);
    });

    const undoBtn = container.querySelector('[data-testid="topbar-undo-btn"]') as HTMLButtonElement;
    const redoBtn = container.querySelector('[data-testid="topbar-redo-btn"]') as HTMLButtonElement;
    const trigger = container.querySelector(
      '[data-testid="template-catalog-trigger"]'
    ) as HTMLButtonElement;

    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);
    expect(trigger.getAttribute('data-active-template')).toBe('estanteria');

    // Mutate state
    await act(async () => {
      (container.querySelector('[data-testid="switch-to-mesa"]') as HTMLButtonElement).click();
    });
    expect(trigger.getAttribute('data-active-template')).toBe('mesa_reuniones');
    expect(undoBtn.disabled).toBe(false);
    expect(redoBtn.disabled).toBe(true);

    // Ctrl+Z while focused inside input must NOT undo workspace state
    const input = container.querySelector('[data-testid="dummy-input"]') as HTMLInputElement;
    input.focus();
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    });
    expect(trigger.getAttribute('data-active-template')).toBe('mesa_reuniones');

    // Blur input -> Ctrl+Z undoes cleanly
    input.blur();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    });
    expect(trigger.getAttribute('data-active-template')).toBe('estanteria');
    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(false);

    // Ctrl+Shift+Z redoes cleanly
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true })
      );
    });
    expect(trigger.getAttribute('data-active-template')).toBe('mesa_reuniones');

    // Click TopBar Undo button directly
    await act(async () => {
      undoBtn.click();
    });
    expect(trigger.getAttribute('data-active-template')).toBe('estanteria');
  });

  it('auto-layouts colliding room in RoomComposerPanel, allows 1-click undo, and loads bath/bedroom/reception presets', async () => {
    function RoomAutoLayoutHarness() {
      const roomHistory = useUndoableState<RoomSceneSpecV1>(() => {
        const base = createDefaultRoomScene('office');
        return {
          ...base,
          instances: [
            { ...base.instances[0], position: [0.65, 0.3, 0] }, // inside door swing & south wall
            { ...base.instances[1], position: [0.85, 0.4, 0] }, // overlapping first item
          ],
        };
      });
      const [selectedId, setSelectedId] = useState<string | null>(
        roomHistory.state.instances[0]?.id ?? null
      );
      const evaluation = evaluateRoomScene(roomHistory.state);

      return (
        <RoomComposerPanel
          scene={roomHistory.state}
          evaluation={evaluation}
          selectedInstanceId={selectedId}
          onSelectInstance={setSelectedId}
          onChangeScene={roomHistory.setState}
          onOpenAddFurnitureCatalog={vi.fn()}
          onUndoRoom={roomHistory.undo}
          canUndoRoom={roomHistory.canUndo}
          language="es"
          unitMode="m"
        />
      );
    }

    await act(async () => {
      root.render(<RoomAutoLayoutHarness />);
    });

    // Initially colliding
    const statusBtn = container.querySelector(
      '[data-testid="room-status-summary-btn"]'
    ) as HTMLButtonElement;
    expect(statusBtn.textContent).toContain('colisión');

    // Click Auto-distribuir
    await act(async () => {
      (container.querySelector('[data-testid="room-auto-layout-btn"]') as HTMLButtonElement).click();
    });

    const feedback = container.querySelector('[data-testid="room-auto-layout-feedback"]');
    expect(feedback).not.toBeNull();
    expect(feedback?.getAttribute('data-improved')).toBe('true');
    expect(statusBtn.textContent).toContain('Espacio válido');

    // Undo auto-layout in 1 click
    await act(async () => {
      (
        container.querySelector('[data-testid="room-auto-layout-undo-btn"]') as HTMLButtonElement
      ).click();
    });
    expect(statusBtn.textContent).toContain('colisión');

    // Load the 3 new starter room presets (bath, bedroom, reception)
    await act(async () => {
      (container.querySelector('[data-testid="room-tab-envelope"]') as HTMLButtonElement).click();
    });

    for (const preset of ['bath', 'bedroom', 'reception'] as const) {
      await act(async () => {
        (
          container.querySelector(`[data-testid="room-preset-${preset}"]`) as HTMLButtonElement
        ).click();
      });
      expect(statusBtn.textContent).toContain('Espacio válido');
    }
  });
});
