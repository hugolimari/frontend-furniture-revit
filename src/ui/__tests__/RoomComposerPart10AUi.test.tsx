// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultRoomScene,
  evaluateRoomScene,
  Language,
  listTemplates,
  RoomSceneSpecV1,
} from '../../core';
import { WorkspaceMode } from '../../services/roomStorage';
import { RoomComposerPanel } from '../room';
import { TopBar } from '../TopBar';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Part 10A — KubicBIM Room Composer UI & Mode Switcher', () => {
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

  it('renders bilingual ES/EN mode switcher (Mueble vs Ambiente / Furniture vs Room) in TopBar', async () => {
    const templates = listTemplates();
    const modes: WorkspaceMode[] = [];

    function Harness({ lang }: { lang: Language }) {
      const [mode, setMode] = useState<WorkspaceMode>('furniture');
      return (
        <TopBar
          templates={templates}
          activeTemplateId={templates[0].id}
          onSelectTemplate={vi.fn()}
          unitMode="m"
          onChangeUnitMode={vi.fn()}
          language={lang}
          onChangeLanguage={vi.fn()}
          isInspectorOpen
          onToggleInspector={vi.fn()}
          onResetTemplate={vi.fn()}
          onImportJsonFile={vi.fn()}
          onExportJson={vi.fn()}
          onOpenExport={vi.fn()}
          workspaceMode={mode}
          onChangeWorkspaceMode={(next) => {
            modes.push(next);
            setMode(next);
          }}
          roomName="Sala Demo"
        />
      );
    }

    await act(async () => {
      root.render(<Harness lang="es" />);
    });

    const furnBtn = container.querySelector('[data-testid="mode-furniture-btn"]') as HTMLButtonElement;
    const roomBtn = container.querySelector('[data-testid="mode-room-btn"]') as HTMLButtonElement;
    expect(furnBtn.textContent).toContain('Mueble');
    expect(roomBtn.textContent).toContain('Ambiente');
    expect(furnBtn.getAttribute('aria-pressed')).toBe('true');

    await act(async () => {
      roomBtn.click();
    });

    expect(modes).toEqual(['room']);
    expect(roomBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-testid="topbar-room-name"]')?.textContent).toContain('Sala Demo');

    await act(async () => {
      root.render(<Harness lang="en" />);
    });
    expect(container.querySelector('[data-testid="mode-furniture-btn"]')?.textContent).toContain('Furniture');
    expect(container.querySelector('[data-testid="mode-room-btn"]')?.textContent).toContain('Room');
  });

  it('duplicates, rotates, snaps, edits openings, and updates live collision alerts in RoomComposerPanel', async () => {
    const onOpenAdd = vi.fn();

    function RoomHarness() {
      const [scene, setScene] = useState<RoomSceneSpecV1>(() => createDefaultRoomScene('office'));
      const [selectedId, setSelectedId] = useState<string | null>(scene.instances[0]?.id ?? null);
      const evaluation = evaluateRoomScene(scene);

      return (
        <RoomComposerPanel
          scene={scene}
          evaluation={evaluation}
          selectedInstanceId={selectedId}
          onSelectInstance={setSelectedId}
          onChangeScene={setScene}
          onOpenAddFurnitureCatalog={onOpenAdd}
          language="es"
          unitMode="m"
        />
      );
    }

    await act(async () => {
      root.render(<RoomHarness />);
    });

    // Starts valid with 2 furniture pieces
    expect(container.querySelector('[data-testid="room-status-summary-btn"]')?.textContent).toContain(
      'Espacio válido'
    );

    // Click Add Furniture CTA
    await act(async () => {
      (container.querySelector('[data-testid="room-add-furniture-btn"]') as HTMLButtonElement).click();
    });
    expect(onOpenAdd).toHaveBeenCalledTimes(1);

    // Duplicate selected furniture -> offset +0.4 / -0.4 overlaps or gets close, triggering live alerts!
    await act(async () => {
      (container.querySelector('[data-testid="room-selected-duplicate"]') as HTMLButtonElement).click();
    });
    const listItems = container.querySelectorAll('[data-testid^="room-instance-item-"]');
    expect(listItems.length).toBe(3);

    // Rotate selected piece +90°
    await act(async () => {
      (container.querySelector('[data-testid="room-rotate-right"]') as HTMLButtonElement).click();
    });
    const rotInput = container.querySelector('#room-rotation-deg') as HTMLInputElement;
    expect(rotInput.value).toBe('90');

    // Open Alerts tab and verify collisions are shown when two pieces overlap
    const posX = container.querySelector('#room-pos-x') as HTMLInputElement;
    await act(async () => {
      setInputValue(posX, '2.2');
      posX.blur();
    });
    const posY = container.querySelector('#room-pos-y') as HTMLInputElement;
    await act(async () => {
      setInputValue(posY, '3.825');
      posY.blur();
    });

    await act(async () => {
      (container.querySelector('[data-testid="room-tab-alerts"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="room-collisions-list"]')).not.toBeNull();

    // Delete the colliding duplicate -> back to valid!
    await act(async () => {
      (container.querySelector('[data-testid="room-tab-furniture"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="room-selected-delete"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="room-tab-alerts"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="room-alerts-valid"]')).not.toBeNull();

    // Switch to Envelope tab, add a door and a window opening
    await act(async () => {
      (container.querySelector('[data-testid="room-tab-envelope"]') as HTMLButtonElement).click();
    });
    const beforeOpenings = container.querySelectorAll('[data-testid^="room-opening-card-"]').length;
    await act(async () => {
      (container.querySelector('[data-testid="room-add-door-btn"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="room-add-window-btn"]') as HTMLButtonElement).click();
    });
    const afterOpenings = container.querySelectorAll('[data-testid^="room-opening-card-"]').length;
    expect(afterOpenings).toBe(beforeOpenings + 2);
  });
});
