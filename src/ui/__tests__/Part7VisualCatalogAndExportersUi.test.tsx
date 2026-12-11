// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { estanteriaTemplate, listTemplates } from '../../core';
import * as exporterService from '../../services/exporter';
import { ExportModal } from '../ExportModal';
import { TemplateCatalogModal } from '../TemplateCatalogModal';
import { TopBar } from '../TopBar';
import { ViewportHud } from '../../viewport/ViewportHud';
import { ViewportRenderMode } from '../../viewport/proceduralTextures';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function buildDefaultEstanteria() {
  const raw = Object.fromEntries(estanteriaTemplate.params.map((p) => [p.id, p.defaultValue]));
  const { resolved } = estanteriaTemplate.resolveParams(raw);
  const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
  return estanteriaTemplate.buildModel(resolved, mats, estanteriaTemplate.defaultCategory);
}

describe('Part 7 — Visual Catalog, Presentation Mode HUD, and USDZ/IFC Export UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    // jsdom <dialog> polyfill for showModal/close
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('replaces TopBar <select> with accessible visual catalog trigger and filters/selects templates with SVG thumbnails', async () => {
    const templates = listTemplates();
    const onSelectTemplate = vi.fn();
    let open = false;

    const renderView = async () => {
      await act(async () => {
        root.render(
          <>
            <TopBar
              templates={templates}
              activeTemplateId="estanteria"
              onSelectTemplate={onSelectTemplate}
              viewMode="iso"
              onSelectViewMode={() => {}}
              onFitView={() => {}}
              unitMode="m"
              onChangeUnitMode={() => {}}
              language="es"
              onChangeLanguage={() => {}}
              isInspectorOpen={true}
              onToggleInspector={() => {}}
              onResetTemplate={() => {}}
              onImportJsonFile={() => {}}
              onExportJson={() => {}}
              onOpenCatalog={() => {
                open = true;
              }}
              onOpenExport={() => {}}
            />
            <TemplateCatalogModal
              isOpen={open}
              onClose={() => {
                open = false;
              }}
              templates={templates}
              activeTemplateId="estanteria"
              onSelectTemplate={onSelectTemplate}
              language="es"
              unitMode="m"
            />
          </>
        );
      });
    };

    await renderView();

    // Old <select> is gone; visual catalog trigger button is present
    expect(container.querySelector('#template-select')).toBeNull();
    const trigger = container.querySelector(
      '[data-testid="template-catalog-trigger"]'
    ) as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('data-active-template')).toBe('estanteria');

    // Open catalog
    await act(async () => {
      trigger.click();
    });
    await renderView();

    const modal = container.querySelector('[data-testid="template-catalog-modal"]') as HTMLDialogElement;
    expect(modal.hasAttribute('open')).toBe(true);

    // Every template card renders an inline SVG thumbnail
    expect(modal.querySelectorAll('[data-testid^="catalog-card-"]').length).toBe(templates.length);
    const thumbSvg = modal.querySelector('[data-testid="catalog-thumb-lavamanos"]');
    expect(thumbSvg?.tagName.toLowerCase()).toBe('svg');
    expect(thumbSvg?.querySelectorAll('polygon').length).toBeGreaterThan(1);

    // Filter by environment: Cocina
    const kitchenFilter = modal.querySelector(
      '[data-testid="catalog-env-cocina"]'
    ) as HTMLButtonElement;
    await act(async () => {
      kitchenFilter.click();
    });
    expect(kitchenFilter.getAttribute('aria-pressed')).toBe('true');
    expect(modal.querySelectorAll('[data-testid^="catalog-card-"]').length).toBe(2);

    // Live search within Cocina for "isla"
    const searchInput = modal.querySelector(
      '[data-testid="catalog-search-input"]'
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(searchInput, 'isla');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(modal.querySelectorAll('[data-testid^="catalog-card-"]').length).toBe(1);

    // Click Isla de Cocina card -> calls onSelectTemplate & closes catalog
    const islaCard = modal.querySelector('[data-testid="catalog-card-isla_cocina"]') as HTMLButtonElement;
    await act(async () => {
      islaCard.click();
    });
    expect(onSelectTemplate).toHaveBeenCalledWith('isla_cocina');
    expect(open).toBe(false);
  });

  it('toggles CAD vs Presentation render mode in ViewportHud in both ES and EN', async () => {
    let mode: ViewportRenderMode = 'cad';
    const onChangeRenderMode = vi.fn((next: ViewportRenderMode) => {
      mode = next;
    });

    const renderHud = async (language: 'es' | 'en') => {
      await act(async () => {
        root.render(
          <ViewportHud
            activeBounds={[0, 1.6, 0, 0.38, 0, 2.1]}
            unitMode="m"
            language={language}
            renderMode={mode}
            onChangeRenderMode={onChangeRenderMode}
            showBounds={true}
            onToggleBounds={() => {}}
            lodMode="all"
            onChangeLodMode={() => {}}
            showWall={false}
            onToggleWall={() => {}}
            showHuman={false}
            onToggleHuman={() => {}}
            selectedPrimitive={null}
            selectedMaterial={null}
            onClearSelection={() => {}}
            hiddenByLodCount={0}
          />
        );
      });
    };

    await renderHud('es');
    const cadBtn = container.querySelector('[data-testid="render-mode-cad"]') as HTMLButtonElement;
    const presBtn = container.querySelector(
      '[data-testid="render-mode-presentation"]'
    ) as HTMLButtonElement;
    expect(cadBtn.getAttribute('aria-pressed')).toBe('true');
    expect(presBtn.getAttribute('aria-pressed')).toBe('false');
    expect(presBtn.textContent).toContain('Presentación');

    await act(async () => {
      presBtn.click();
    });
    expect(onChangeRenderMode).toHaveBeenCalledWith('presentation');

    await renderHud('en');
    expect(
      container.querySelector('[data-testid="render-mode-presentation"]')?.getAttribute('aria-pressed')
    ).toBe('true');
    expect(
      container.querySelector('[data-testid="render-mode-presentation"]')?.textContent
    ).toContain('Presentation');
  });

  it('exports lazy-loaded .USDZ and .IFC files from ExportModal', async () => {
    const model = buildDefaultEstanteria();
    const binSpy = vi.spyOn(exporterService, 'downloadBinaryFile').mockImplementation(() => {});
    const txtSpy = vi.spyOn(exporterService, 'downloadTextFile').mockImplementation(() => {});

    await act(async () => {
      root.render(
        <ExportModal isOpen={true} onClose={() => {}} model={model} language="es" unitMode="m" />
      );
    });

    const usdzBtn = container.querySelector('[data-testid="export-usdz-btn"]') as HTMLButtonElement;
    const ifcBtn = container.querySelector('[data-testid="export-ifc-btn"]') as HTMLButtonElement;
    expect(usdzBtn).not.toBeNull();
    expect(ifcBtn).not.toBeNull();

    await act(async () => {
      usdzBtn.click();
      await vi.waitFor(
        () => {
          expect(binSpy).toHaveBeenCalledWith(
            'estanteria_mueblegen.usdz',
            'model/vnd.usdz+zip',
            expect.anything()
          );
        },
        { timeout: 5000 }
      );
    });
    const usdzPayload = binSpy.mock.calls[0]?.[2];
    expect(usdzPayload).toBeDefined();
    expect((usdzPayload as Uint8Array).byteLength).toBeGreaterThan(200);

    await act(async () => {
      ifcBtn.click();
      await vi.waitFor(
        () => {
          expect(txtSpy).toHaveBeenCalledWith(
            'estanteria_mueblegen.ifc',
            'application/x-step;charset=utf-8',
            expect.stringContaining("FILE_SCHEMA(('IFC4'));")
          );
        },
        { timeout: 5000 }
      );
    });
  });
});
