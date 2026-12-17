// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHITECTURAL_FINISHES,
  compileCustomTemplate,
  evaluateCustomTemplatePreview,
  listTemplates,
  SolidPrimitive,
} from '../../core';
import { createDefaultModularCustomSpec } from '../../services/customTemplates';
import { CustomTemplateBuilderPanel } from '../customBuilder';
import { TemplateCatalogModal } from '../TemplateCatalogModal';
import { ViewportHud } from '../../viewport/ViewportHud';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Architect Builder Plan — Part 6: Catalog ↔ Builder ↔ Room Integration & 3D HUD Quick Actions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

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

  it('renders featured "+ Crear mueble a medida" first card and custom quick actions (Editar diseño, Duplicar, Eliminar) in TemplateCatalogModal', async () => {
    const customSpec = createDefaultModularCustomSpec(new Set(), 'credenza');
    const customTemplate = compileCustomTemplate(customSpec);
    const allTemplates = [...listTemplates(), customTemplate];

    const onClose = vi.fn();
    const onSelectTemplate = vi.fn();
    const onCreateCustomFurniture = vi.fn();
    const onOpenCustomBuilder = vi.fn();
    const onDuplicateCustomTemplate = vi.fn();
    const onDeleteCustomTemplate = vi.fn();

    await act(async () => {
      root.render(
        <TemplateCatalogModal
          isOpen={true}
          onClose={onClose}
          templates={allTemplates}
          activeTemplateId="estanteria"
          onSelectTemplate={onSelectTemplate}
          language="es"
          unitMode="mm"
          customTemplateIds={new Set([customTemplate.id])}
          onCreateCustomFurniture={onCreateCustomFurniture}
          onOpenCustomBuilder={onOpenCustomBuilder}
          onDuplicateCustomTemplate={onDuplicateCustomTemplate}
          onDeleteCustomTemplate={onDeleteCustomTemplate}
        />
      );
    });

    const grid = container.querySelector('[data-testid="catalog-grid"]')!;
    const createCard = grid.querySelector(
      '[data-testid="catalog-create-custom-card"]'
    ) as HTMLButtonElement;
    expect(createCard).not.toBeNull();
    expect(createCard.textContent).toContain('+ Crear mueble a medida');
    // First card inside the grid is the featured create-custom card
    expect(grid.firstElementChild?.contains(createCard)).toBe(true);

    // Custom card exposes Editar diseño, Duplicar & Eliminar; native cards do not
    expect(container.querySelector('[data-testid="catalog-custom-actions-estanteria"]')).toBeNull();
    const customActions = container.querySelector(
      `[data-testid="catalog-custom-actions-${customTemplate.id}"]`
    );
    expect(customActions).not.toBeNull();

    const editBtn = container.querySelector(
      `[data-testid="catalog-edit-custom-${customTemplate.id}"]`
    ) as HTMLButtonElement;
    const dupBtn = container.querySelector(
      `[data-testid="catalog-duplicate-custom-${customTemplate.id}"]`
    ) as HTMLButtonElement;
    const delBtn = container.querySelector(
      `[data-testid="catalog-delete-custom-${customTemplate.id}"]`
    ) as HTMLButtonElement;
    expect(editBtn.textContent).toContain('Editar diseño');
    expect(dupBtn.textContent).toContain('Duplicar');
    expect(delBtn.textContent).toContain('Eliminar');

    await act(async () => {
      dupBtn.click();
    });
    expect(onDuplicateCustomTemplate).toHaveBeenCalledWith(customTemplate.id);

    await act(async () => {
      delBtn.click();
    });
    expect(onDeleteCustomTemplate).toHaveBeenCalledWith(customTemplate.id);

    await act(async () => {
      editBtn.click();
    });
    expect(onOpenCustomBuilder).toHaveBeenCalledWith(customTemplate.id);

    await act(async () => {
      createCard.click();
    });
    expect(onCreateCustomFurniture).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('shows room-specific copy in TemplateCatalogModal when opened from Room Composer and shows "Guardar y colocar en sala" in builder', async () => {
    const draft = createDefaultModularCustomSpec(new Set(), 'base_cabinet');
    const preview = evaluateCustomTemplatePreview(draft);

    await act(async () => {
      root.render(
        <TemplateCatalogModal
          isOpen={true}
          onClose={() => {}}
          templates={listTemplates()}
          activeTemplateId=""
          onSelectTemplate={() => {}}
          language="es"
          unitMode="mm"
          isRoomPicker={true}
          onCreateCustomFurniture={() => {}}
        />
      );
    });

    const createCard = container.querySelector(
      '[data-testid="catalog-create-custom-card"]'
    ) as HTMLButtonElement;
    expect(createCard.getAttribute('data-room-picker')).toBe('true');
    expect(createCard.textContent).toContain('colócalo automáticamente en esta sala');

    await act(async () => {
      root.render(
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="mm"
          savedSpecs={[]}
          draftSpec={draft}
          preview={preview}
          selectedPartPath={[0]}
          onSelectPartPath={() => {}}
          onChangeDraftSpec={() => {}}
          onLoadSavedSpec={() => {}}
          onNewBlank={() => {}}
          onDuplicateExample={() => {}}
          onDuplicateCurrent={() => {}}
          onSaveDraft={() => {}}
          onDeleteSavedSpec={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onClose={() => {}}
          returnToRoom={true}
        />
      );
    });

    expect(container.querySelector('[data-testid="builder-room-return-strip"]')).not.toBeNull();
    const saveBtn = container.querySelector('[data-testid="builder-save-btn"]') as HTMLButtonElement;
    expect(saveBtn.getAttribute('data-return-to-room')).toBe('true');
    expect(saveBtn.textContent).toContain('Guardar y colocar en sala');
  });

  it('renders 3D HUD contextual builder quick actions for selected bay and part (focus config, 1-click finish picker, delete/clear)', async () => {
    const onFocusConfig = vi.fn();
    const onApplyFinishPreset = vi.fn();
    const onOpenMaterialsPanel = vi.fn();
    const onDeleteSelected = vi.fn();

    // Case 1: Empty open modular bay (selectedPrimitive = null, baySummary provided)
    await act(async () => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.2, 0, 0.55, 0, 0.85]}
          unitMode="mm"
          language="es"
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
          builderActions={{
            selectionKind: 'bay',
            baySummary: {
              bayId: 'col_1',
              clearSizeLabel: '573 × 714 mm',
              contentsLabel: 'Abierto · vacío',
            },
            activeFinishRgb: ARCHITECTURAL_FINISHES[0].rgb,
            deleteLabel: 'Fusionar vano',
            canDelete: true,
            onFocusConfig,
            onApplyFinishPreset,
            onOpenMaterialsPanel,
            onDeleteSelected,
          }}
        />
      );
    });

    const hudCard = container.querySelector('[data-testid="selected-piece-hud"]')!;
    expect(hudCard).not.toBeNull();
    expect(hudCard.getAttribute('data-selection-kind')).toBe('bay');
    expect(hudCard.textContent).toContain('Vano seleccionado');
    expect(hudCard.textContent).toContain('col_1');
    expect(hudCard.textContent).toContain('573 × 714 mm');

    // Focus config button
    await act(async () => {
      (container.querySelector('[data-testid="hud-action-focus-config"]') as HTMLButtonElement).click();
    });
    expect(onFocusConfig).toHaveBeenCalledTimes(1);

    // Quick Finish 1-click swatch picker
    const finishBtn = container.querySelector(
      '[data-testid="hud-action-change-finish"]'
    ) as HTMLButtonElement;
    expect(container.querySelector('[data-testid="hud-finish-picker"]')).toBeNull();
    await act(async () => {
      finishBtn.click();
    });
    expect(container.querySelector('[data-testid="hud-finish-picker"]')).not.toBeNull();

    const nogal = ARCHITECTURAL_FINISHES.find((f) => f.id === 'nogal') ?? ARCHITECTURAL_FINISHES[1];
    await act(async () => {
      (
        container.querySelector(`[data-testid="hud-finish-chip-${nogal.id}"]`) as HTMLButtonElement
      ).click();
    });
    expect(onApplyFinishPreset).toHaveBeenCalledWith(nogal);
    // Picker closes after selection
    expect(container.querySelector('[data-testid="hud-finish-picker"]')).toBeNull();

    // Delete/Merge button
    await act(async () => {
      (container.querySelector('[data-testid="hud-action-delete"]') as HTMLButtonElement).click();
    });
    expect(onDeleteSelected).toHaveBeenCalledTimes(1);

    // Case 2: Free part selected in Simple/Expert mode
    const samplePart: SolidPrimitive = {
      kind: 'box',
      id: 'repisa_1',
      x1: 0.018,
      x2: 0.982,
      y1: 0.02,
      y2: 0.36,
      zIni: 0.4,
      zFin: 0.418,
      materialId: 'casco',
      partRole: 'panel',
      lod: { coarse: true, medium: true, fine: true, plan: true },
    };

    await act(async () => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.0, 0, 0.4, 0, 0.9]}
          unitMode="mm"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          selectedPrimitive={samplePart}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
          builderActions={{
            selectionKind: 'part',
            deleteLabel: 'Eliminar pieza',
            canDelete: true,
            onFocusConfig,
            onApplyFinishPreset,
            onOpenMaterialsPanel,
            onDeleteSelected,
          }}
        />
      );
    });

    expect(container.querySelector('[data-testid="selected-piece-hud"]')?.textContent).toContain(
      'repisa_1'
    );
    expect(container.querySelector('[data-testid="hud-action-delete"]')?.textContent).toContain(
      'Eliminar pieza'
    );
  });
});
