// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHITECTURAL_FINISHES,
  collectPrimitiveIdsForModularBay,
  compileCustomTemplate,
  computeNestingPlan,
  createDefaultRoomScene,
  createRoomInstanceFromTemplate,
  CustomTemplateSpecV1,
  evaluateCustomTemplatePreview,
  evaluateRoomScene,
  findFirstModularLeafId,
  listTemplates,
  resolveBayIdForPrimitiveId,
  resolveModularBay3DGuides,
  UnitMode,
} from '../../core';
import {
  createDefaultModularCustomSpec,
  duplicateCustomTemplateSpec,
} from '../../services/customTemplates';
import { buildDefaultMaterialsMap, buildDefaultParams } from '../../services/storage';
import { CustomTemplateBuilderPanel, PartPath } from '../customBuilder';
import { InspectorPanel } from '../InspectorPanel';
import { TemplateCatalogModal } from '../TemplateCatalogModal';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Architect Builder Plan — Part 5: Visual Modular Bay Builder UI & 2D/3D Sync', () => {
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

  it('selects an archetype, splits a bay into 2 columns, assigns drawers left & doors right, switches to mm, saves to catalog, and works across Inspector, Nesting & Room Composer', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;
    let savedList: CustomTemplateSpecV1[] = [];
    let switchUnitMode: ((next: UnitMode) => void) | null = null;
    let simulate3DClick: ((primitiveId: string) => void) | null = null;
    const onSaveSpy = vi.fn();

    function ModularHarness() {
      const [unitMode, setUnitMode] = useState<UnitMode>('m');
      const [saved, setSaved] = useState<CustomTemplateSpecV1[]>([]);
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() =>
        createDefaultModularCustomSpec(new Set(), 'base_cabinet')
      );
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const [selectedBayId, setSelectedBayId] = useState<string | null>(() =>
        draft.modularSpec ? findFirstModularLeafId(draft.modularSpec.rootBay) : null
      );

      switchUnitMode = setUnitMode;
      latestDraft = draft;
      savedList = saved;

      const preview = evaluateCustomTemplatePreview(draft);

      simulate3DClick = (primitiveId: string) => {
        if (!draft.modularSpec) return;
        const matched = resolveBayIdForPrimitiveId(draft.modularSpec, primitiveId);
        if (matched) setSelectedBayId(matched);
      };

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode={unitMode}
          savedSpecs={saved}
          draftSpec={draft}
          preview={preview}
          selectedPartPath={selectedPath}
          onSelectPartPath={setSelectedPath}
          selectedBayId={selectedBayId}
          onSelectBayId={setSelectedBayId}
          onChangeDraftSpec={setDraft}
          onLoadSavedSpec={(id) => {
            const f = saved.find((s) => s.id === id);
            if (f) setDraft(structuredClone(f));
          }}
          onNewBlank={() => {}}
          onDuplicateExample={(ex) => setDraft(duplicateCustomTemplateSpec(ex))}
          onDuplicateCurrent={() => setDraft(duplicateCustomTemplateSpec(draft))}
          onSaveDraft={() => {
            setSaved((prev) => [...prev.filter((s) => s.id !== draft.id), draft]);
            onSaveSpy(draft);
          }}
          onDeleteSavedSpec={(id) => setSaved((prev) => prev.filter((s) => s.id !== id))}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onClose={() => {}}
        />
      );
    }

    await act(async () => {
      root.render(<ModularHarness />);
    });

    // 1. Opens in Modular Wizard mode by default when modularSpec is present
    expect(
      container.querySelector('[data-testid="builder-mode-toggle"]')?.getAttribute('data-mode')
    ).toBe('modular');
    expect(container.querySelector('[data-testid="modular-bay-builder"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="modular-elevation-svg"]')).not.toBeNull();

    // 2. Select "Aéreo" (wall_cabinet) archetype -> single openable root bay ready to split cleanly
    const wallBtn = container.querySelector(
      '[data-testid="modular-archetype-wall_cabinet"]'
    ) as HTMLButtonElement;
    expect(wallBtn).not.toBeNull();
    await act(async () => {
      wallBtn.click();
    });
    expect(latestDraft!.modularSpec?.archetype).toBe('wall_cabinet');

    // Switch width to 1.40 m and height to 0.85 m so 2-column kitchen/closet unit has roomy bays
    await act(async () => {
      switchUnitMode?.('mm');
    });

    const widthInput = container.querySelector('#modular-dim-width') as HTMLInputElement;
    expect(widthInput).not.toBeNull();
    expect(widthInput.value).toBe('800');

    await act(async () => {
      widthInput.focus();
      setInputValue(widthInput, '1400');
      widthInput.blur();
    });
    expect(latestDraft!.modularSpec?.width.default).toBeCloseTo(1.4, 4);

    // Clear opening text in bay inspector reflects mm units!
    expect(
      container.querySelector('[data-testid="modular-bay-clear-size"]')?.textContent
    ).toContain('mm');

    // Name the custom furniture (auto-generates snake_case ID)
    const nameInput = container.querySelector(
      '[data-testid="modular-name-input"]'
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput, 'Mueble Cocina Doble');
    });
    expect(latestDraft!.label).toEqual({
      es: 'Mueble Cocina Doble',
      en: 'Mueble Cocina Doble',
    });
    expect(latestDraft!.id).toBe('mueble_cocina_doble');

    // 3. Split root bay into 2 columns
    const split2Btn = container.querySelector(
      '[data-testid="modular-split-2cols"]'
    ) as HTMLButtonElement;
    await act(async () => {
      split2Btn.click();
    });

    const bayNodes = Array.from(
      container.querySelectorAll('[data-testid^="modular-bay-node-"]')
    );
    expect(bayNodes).toHaveLength(2);
    const leftBayId = bayNodes[0].getAttribute('data-bay-id')!;
    const rightBayId = bayNodes[1].getAttribute('data-bay-id')!;

    // First column is auto-selected; assign 4 Drawers + fixed width 500 mm
    expect(
      container
        .querySelector('[data-testid="modular-bay-inspector"]')
        ?.getAttribute('data-selected-bay-id')
    ).toBe(leftBayId);

    await act(async () => {
      (container.querySelector('[data-testid="modular-front-drawers"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-drawer-count-4"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-sizing-fixed"]') as HTMLButtonElement).click();
    });
    const fixedInput = container.querySelector(
      '[data-testid="modular-sizing-fixed-input"]'
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(fixedInput, '500');
    });

    // 4. Click right bay in the 2D SVG elevation diagram -> assign 2 Doors + 2 Shelves
    await act(async () => {
      bayNodes[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(
      container
        .querySelector('[data-testid="modular-bay-inspector"]')
        ?.getAttribute('data-selected-bay-id')
    ).toBe(rightBayId);

    await act(async () => {
      (container.querySelector('[data-testid="modular-front-door2"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-shelves-inc"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-shelves-inc"]') as HTMLButtonElement).click();
    });
    expect(
      container.querySelector('[data-testid="modular-shelves-count"]')?.textContent
    ).toBe('2');

    // 5. Configure shell (25 mm thickness, plinth base, overlay top) & apply finish chip
    await act(async () => {
      (container.querySelector('[data-testid="modular-base-plinth"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-top-overlay"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-thickness-25"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="modular-finish-role-front"]') as HTMLButtonElement).click();
    });
    const nogalFinish = ARCHITECTURAL_FINISHES.find((f) => f.id === 'nogal') ?? ARCHITECTURAL_FINISHES[0];
    await act(async () => {
      (
        container.querySelector(
          `[data-testid="modular-finish-front-${nogalFinish.id}"]`
        ) as HTMLButtonElement
      ).click();
    });
    expect(latestDraft!.modularSpec?.boardThickness).toBe(0.025);
    expect(latestDraft!.modularSpec?.shell.baseType).toBe('plinth');
    expect(latestDraft!.modularSpec?.shell.topType).toBe('overlay');
    expect(latestDraft!.modularSpec?.materials.frontMaterial.rgb).toEqual(nogalFinish.rgb);

    // 6. Verify 2D <-> 3D selection sync: clicking a 3D drawer from leftBayId selects leftBayId in ModularBayBuilderView!
    const previewNow = evaluateCustomTemplatePreview(latestDraft!);
    expect(previewNow.isValid).toBe(true);
    expect(previewNow.errorPrimitiveIds).toEqual([]);

    const leftPrims = collectPrimitiveIdsForModularBay(
      latestDraft!.modularSpec!,
      leftBayId,
      previewNow.previewModel.primitives.map((p) => p.id)
    );
    expect(leftPrims.some((id) => id.startsWith('cajon_frente__'))).toBe(true);

    const guides = resolveModularBay3DGuides(latestDraft!.modularSpec!, previewNow.resolvedParams);
    expect(guides.some((g) => g.bayId === leftBayId)).toBe(true);
    expect(guides.some((g) => g.bayId === rightBayId)).toBe(true);

    await act(async () => {
      simulate3DClick?.(leftPrims[0]);
    });
    expect(
      container
        .querySelector('[data-testid="modular-bay-inspector"]')
        ?.getAttribute('data-selected-bay-id')
    ).toBe(leftBayId);

    // 7. Save the modular template into the catalog
    const saveBtn = container.querySelector('[data-testid="builder-save-btn"]') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    await act(async () => {
      saveBtn.click();
    });
    expect(onSaveSpy).toHaveBeenCalledTimes(1);
    expect(savedList).toHaveLength(1);

    const savedSpec = savedList[0];
    const compiledTemplate = compileCustomTemplate(savedSpec);

    // 8. Acceptance Criterion #2: Appears in Visual Catalog with SVG thumbnail, keeps elastic sliders in InspectorPanel,
    //    produces exact cutting boards in Cutting & Costs (Nesting 2D), and runs in Room Composer!
    await act(async () => {
      root.render(
        <TemplateCatalogModal
          isOpen={true}
          onClose={() => {}}
          templates={[...listTemplates(), compiledTemplate]}
          activeTemplateId={compiledTemplate.id}
          onSelectTemplate={() => {}}
          language="es"
          unitMode="mm"
          customTemplateIds={new Set([compiledTemplate.id])}
        />
      );
    });
    expect(
      container.querySelector(`[data-testid="catalog-card-${compiledTemplate.id}"]`)
    ).not.toBeNull();
    expect(
      container.querySelector(`[data-testid="catalog-thumb-${compiledTemplate.id}"]`)
    ).not.toBeNull();

    // Render InspectorPanel for the saved modular template -> elastic Ancho/Profundidad/Alto sliders work
    const defParams = buildDefaultParams(compiledTemplate);
    const { resolved, notices } = compiledTemplate.resolveParams(defParams);
    const matsMap = Object.fromEntries(
      compiledTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = compiledTemplate.buildModel(resolved, matsMap, compiledTemplate.defaultCategory);
    const onChangeParamSpy = vi.fn();

    await act(async () => {
      root.render(
        <InspectorPanel
          template={compiledTemplate}
          rawParams={defParams}
          resolvedParams={resolved}
          notices={notices}
          model={model}
          materialsMap={matsMap}
          category={compiledTemplate.defaultCategory}
          originMode="corner"
          studioPresets={[]}
          autoIdentity={{
            typeName: model.typeName,
            description: model.identity.description,
            typeComments: model.identity.typeComments,
          }}
          language="es"
          unitMode="mm"
          onChangeParam={onChangeParamSpy}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onChangeMaterialFinish={() => {}}
          onApplyMaterialPreset={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeOriginMode={() => {}}
          onChangeIdentity={() => {}}
          onResetIdentity={() => {}}
        />
      );
    });
    expect(container.querySelector('#param-ancho')).not.toBeNull();
    expect(container.querySelector('#param-profundidad')).not.toBeNull();
    expect(container.querySelector('#param-alto')).not.toBeNull();

    // Exact cutting plan in Nesting 2D (includes 4 drawer fronts + 2 doors + 2 shelves + gables + plinth)
    const nesting = computeNestingPlan(model);
    expect(nesting.totalPanelPieces).toBeGreaterThanOrEqual(12);
    expect(nesting.totalSheets).toBeGreaterThanOrEqual(1);
    expect(nesting.edgeBanding.thick20NetMeters).toBeGreaterThan(0);

    // Room Composer placement & evaluation succeeds cleanly
    const roomScene = createDefaultRoomScene();
    const roomInst = createRoomInstanceFromTemplate(compiledTemplate, new Set(), {
      position: [1.5, 1.5, 0],
      rotationDeg: 0,
      language: 'es',
    });
    const roomEval = evaluateRoomScene(
      { ...roomScene, instances: [roomInst] },
      (id) => (id === compiledTemplate.id ? compiledTemplate : undefined)
    );
    expect(roomEval.instances).toHaveLength(1);
    expect(roomEval.instances[0].instance.templateId).toBe(compiledTemplate.id);
    expect(buildDefaultMaterialsMap(compiledTemplate).casco).toBeDefined();
  });

  it('unlocks a modular cabinet into free parts (Simple Mode) cleanly without losing geometry', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;

    function UnlockHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() =>
        createDefaultModularCustomSpec(new Set(), 'bookcase')
      );
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      latestDraft = draft;
      const preview = evaluateCustomTemplatePreview(draft);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="mm"
          savedSpecs={[]}
          draftSpec={draft}
          preview={preview}
          selectedPartPath={selectedPath}
          onSelectPartPath={setSelectedPath}
          onChangeDraftSpec={setDraft}
          onLoadSavedSpec={() => {}}
          onNewBlank={() => {}}
          onDuplicateExample={() => {}}
          onDuplicateCurrent={() => {}}
          onSaveDraft={() => {}}
          onDeleteSavedSpec={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onClose={() => {}}
        />
      );
    }

    await act(async () => {
      root.render(<UnlockHarness />);
    });

    const initialPartCount = latestDraft!.parts.length;
    expect(latestDraft!.modularSpec).toBeDefined();

    const unlockBtn = container.querySelector(
      '[data-testid="modular-unlock-free-parts-btn"]'
    ) as HTMLButtonElement;
    expect(unlockBtn).not.toBeNull();
    await act(async () => {
      unlockBtn.click();
    });

    expect(latestDraft!.modularSpec).toBeUndefined();
    expect(latestDraft!.parts.length).toBe(initialPartCount);
    expect(
      container.querySelector('[data-testid="builder-mode-toggle"]')?.getAttribute('data-mode')
    ).toBe('simple');
    expect(
      container.querySelector('[data-testid="builder-validation-status"]')?.getAttribute('data-valid')
    ).toBe('true');
  });
});
