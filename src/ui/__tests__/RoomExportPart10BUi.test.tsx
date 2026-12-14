// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultRoomScene,
  evaluateRoomScene,
  listTemplates,
} from '../../core';
import * as exporterModule from '../../services/exporter';
import { RoomExportModal } from '../room';
import { TopBar } from '../TopBar';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Part 10B — Bilingual Room Export Modal & TopBar Room Export CTA', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    // jsdom <dialog> shim for showModal/close
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('switches TopBar primary export button to Exportar Ambiente / Export Room in room mode', async () => {
    const templates = listTemplates();
    const onOpenSingle = vi.fn();
    const onOpenRoom = vi.fn();

    await act(async () => {
      root.render(
        <TopBar
          templates={templates}
          activeTemplateId={templates[0].id}
          onSelectTemplate={vi.fn()}
          unitMode="m"
          language="es"
          onChangeUnitMode={vi.fn()}
          onChangeLanguage={vi.fn()}
          isInspectorOpen
          onToggleInspector={vi.fn()}
          onResetTemplate={vi.fn()}
          onImportJsonFile={vi.fn()}
          onExportJson={vi.fn()}
          onOpenExport={onOpenSingle}
          workspaceMode="room"
          onChangeWorkspaceMode={vi.fn()}
          onOpenRoomExport={onOpenRoom}
          roomName="Oficina Central"
        />
      );
    });

    const btn = container.querySelector('[data-testid="topbar-export-btn"]') as HTMLButtonElement;
    expect(btn.textContent).toContain('Exportar Ambiente');

    await act(async () => {
      btn.click();
    });
    expect(onOpenRoom).toHaveBeenCalledTimes(1);
    expect(onOpenSingle).not.toHaveBeenCalled();

    // Switch to EN
    await act(async () => {
      root.render(
        <TopBar
          templates={templates}
          activeTemplateId={templates[0].id}
          onSelectTemplate={vi.fn()}
          unitMode="m"
          language="en"
          onChangeUnitMode={vi.fn()}
          onChangeLanguage={vi.fn()}
          isInspectorOpen
          onToggleInspector={vi.fn()}
          onResetTemplate={vi.fn()}
          onImportJsonFile={vi.fn()}
          onExportJson={vi.fn()}
          onOpenExport={onOpenSingle}
          workspaceMode="room"
          onChangeWorkspaceMode={vi.fn()}
          onOpenRoomExport={onOpenRoom}
          roomName="Central Office"
        />
      );
    });
    expect(btn.textContent).toContain('Export Room');
  });

  it('renders RoomExportModal tabs, live consolidated BOM/Nesting KPIs, SVG preview, and triggers .zip download', async () => {
    const downloadBinSpy = vi
      .spyOn(exporterModule, 'downloadBinaryFile')
      .mockImplementation(() => {});
    const downloadTextSpy = vi
      .spyOn(exporterModule, 'downloadTextFile')
      .mockImplementation(() => {});

    const scene = createDefaultRoomScene('office');
    const evaluation = evaluateRoomScene(scene);

    await act(async () => {
      root.render(
        <RoomExportModal
          isOpen
          onClose={vi.fn()}
          scene={scene}
          evaluation={evaluation}
          language="es"
          unitMode="m"
        />
      );
    });

    expect(container.querySelector('[data-testid="room-export-row-M01"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="room-export-row-M02"]')).not.toBeNull();

    // Toggle architectural floorplan SVG preview
    const previewToggle = container.querySelector(
      '[data-testid="room-export-preview-toggle"]'
    ) as HTMLButtonElement;
    await act(async () => {
      previewToggle.click();
    });
    expect(container.querySelector('[data-testid="room-export-svg-preview"] svg')).not.toBeNull();

    // Trigger individual SVG download
    const svgBtn = container.querySelector(
      '[data-testid="room-download-svg-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      svgBtn.click();
    });
    expect(downloadTextSpy).toHaveBeenCalledWith(
      expect.stringMatching(/_plan\.svg$/),
      'image/svg+xml;charset=utf-8',
      expect.stringContaining('<svg ')
    );

    // Trigger full .zip bundle download
    const zipBtn = container.querySelector(
      '[data-testid="room-export-zip-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      zipBtn.click();
    });
    await vi.waitFor(
      () => {
        expect(downloadBinSpy).toHaveBeenCalledWith(
          expect.stringMatching(/_kubicbim_ambiente\.zip$/),
          'application/zip',
          expect.any(Uint8Array)
        );
      },
      { timeout: 10000 }
    );
    await vi.waitFor(() => {
      expect(
        container.querySelector('[data-testid="room-export-status"]')?.getAttribute('data-status-kind')
      ).toBe('ok');
    });

    // Switch to Consolidated BOM / Nesting / Budget tab
    const prodTab = container.querySelector(
      '[data-testid="room-export-tab-production"]'
    ) as HTMLButtonElement;
    await act(async () => {
      prodTab.click();
    });

    const pieces = Number(container.querySelector('[data-testid="room-kpi-pieces"]')?.textContent);
    const sheets = Number(container.querySelector('[data-testid="room-kpi-sheets"]')?.textContent);
    expect(pieces).toBeGreaterThan(0);
    expect(sheets).toBeGreaterThan(0);
    expect(container.querySelector('[data-testid="room-kpi-budget"]')?.textContent).toContain('USD');
  });
});
