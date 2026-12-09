// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyIdentityOverride,
  applyOriginMode,
  getStudioPresetsForTemplate,
  lavamanosTemplate,
  ModelIR,
  SHARED_PARAMETERS_FILENAME,
  TypeVariantSpec,
} from '../../core';
import * as exporterService from '../../services/exporter';
import { buildDefaultParams } from '../../services/storage';
import { ViewportHud } from '../../viewport/ViewportHud';
import { ExportModal } from '../ExportModal';
import { InspectorPanel } from '../InspectorPanel';

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Next Level Part 3 UI: Extended BIM Metadata, Shared Parameters, Multi-Type & MEP Connectors', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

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

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('edits extended BIM fields, captures/applies/deletes Multi-Type variants, downloads Shared Parameters, and lists MEP connectors in InspectorPanel', () => {
    const rawParams = buildDefaultParams(lavamanosTemplate);
    const { resolved } = lavamanosTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(lavamanosTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = applyOriginMode(
      lavamanosTemplate.buildModel(resolved, mats),
      'back-center',
      lavamanosTemplate.viewportHint.frontSideLabel
    );

    const existingVariant: TypeVariantSpec = {
      id: 'tv_grafito',
      typeName: 'Lavamanos Grafito',
      visibilityOverrides: { Mostrar_Gabinete_Inferior: false },
      materialOverrides: {
        gabinete: { rgb: [40, 44, 48], shininess: 40, smoothness: 50 },
      },
      identity: { unitCost: 980 },
    };

    const onChangeIdentity = vi.fn();
    const onChangeSharedParametersPath = vi.fn();
    const onAddTypeVariant = vi.fn();
    const onApplyTypeVariant = vi.fn();
    const onDeleteTypeVariant = vi.fn();
    const downloadSpy = vi.spyOn(exporterService, 'downloadTextFile').mockImplementation(() => {});

    act(() => {
      root.render(
        <InspectorPanel
          template={lavamanosTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={[]}
          model={model}
          materialsMap={mats}
          category={lavamanosTemplate.defaultCategory}
          originMode="back-center"
          studioPresets={getStudioPresetsForTemplate(lavamanosTemplate.id)}
          autoIdentity={{
            typeName: model.typeName,
            description: model.identity.description,
            typeComments: model.identity.typeComments,
          }}
          sharedParametersPath="C:\\BIM\\MuebleGen_SharedParameters.txt"
          typeVariants={[existingVariant]}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeOriginMode={() => {}}
          onChangeIdentity={onChangeIdentity}
          onResetIdentity={() => {}}
          onChangeSharedParametersPath={onChangeSharedParametersPath}
          onAddTypeVariant={onAddTypeVariant}
          onApplyTypeVariant={onApplyTypeVariant}
          onDeleteTypeVariant={onDeleteTypeVariant}
        />
      );
    });

    const revitTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Revit / LOD')
    );
    act(() => {
      revitTabBtn?.click();
    });

    // Extended BIM identity inputs
    const mfgInput = container.querySelector('#bim-manufacturer') as HTMLInputElement;
    const costInput = container.querySelector('#bim-unit-cost') as HTMLInputElement;
    const clsInput = container.querySelector('#bim-classification-code') as HTMLInputElement;
    act(() => {
      setNativeInputValue(mfgInput, 'Sanitarios Pro');
      setNativeInputValue(costInput, '1250.5');
      setNativeInputValue(clsInput, '23.40.20.11');
    });
    expect(onChangeIdentity).toHaveBeenCalledWith('manufacturer', 'Sanitarios Pro');
    expect(onChangeIdentity).toHaveBeenCalledWith('unitCost', 1250.5);
    expect(onChangeIdentity).toHaveBeenCalledWith('classificationCode', '23.40.20.11');

    // Multi-Type capture validation (duplicate rejected) & valid capture
    const variantInput = container.querySelector('#type-variant-name') as HTMLInputElement;
    const addBtn = container.querySelector('[data-testid="add-type-variant-btn"]') as HTMLButtonElement;
    act(() => {
      setNativeInputValue(variantInput, 'Lavamanos Grafito');
    });
    act(() => {
      addBtn.click();
    });
    expect(onAddTypeVariant).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="type-variant-error"]')).not.toBeNull();

    act(() => {
      setNativeInputValue(variantInput, 'Lavamanos Blanco Sin Gabinete');
    });
    act(() => {
      addBtn.click();
    });
    expect(onAddTypeVariant).toHaveBeenCalledWith('Lavamanos Blanco Sin Gabinete');

    // Apply & delete existing variant
    const applyBtn = container.querySelector(
      '[data-testid="apply-type-variant-tv_grafito"]'
    ) as HTMLButtonElement;
    const delBtn = container.querySelector(
      '[data-testid="delete-type-variant-tv_grafito"]'
    ) as HTMLButtonElement;
    act(() => {
      applyBtn.click();
      delBtn.click();
    });
    expect(onApplyTypeVariant).toHaveBeenCalledWith(existingVariant);
    expect(onDeleteTypeVariant).toHaveBeenCalledWith('tv_grafito');

    // Shared Parameters download & path edit
    const spPathInput = container.querySelector('#shared-params-path') as HTMLInputElement;
    act(() => {
      setNativeInputValue(spPathInput, 'D:\\Revit\\MuebleGen_SharedParameters.txt');
    });
    expect(onChangeSharedParametersPath).toHaveBeenCalledWith(
      'D:\\Revit\\MuebleGen_SharedParameters.txt'
    );
    const spBtn = container.querySelector(
      '[data-testid="download-shared-params-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      spBtn.click();
    });
    expect(downloadSpy).toHaveBeenCalledWith(
      SHARED_PARAMETERS_FILENAME,
      'text/plain;charset=utf-8',
      expect.stringContaining('MuebleGen_ClassificationCode')
    );

    // MEP connectors list card
    const mepCard = container.querySelector('[data-testid="mep-connectors-card"]');
    expect(mepCard).not.toBeNull();
    expect(mepCard?.textContent).toContain('Ø40mm');
    expect(mepCard?.textContent).toContain('Ø15mm');
  });

  it('renders and toggles MEP connectors button in ViewportHud only when connectors exist', () => {
    const onToggleMep = vi.fn();

    act(() => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.4, 0, 1.58, 0, 0.9]}
          unitMode="m"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          showMep={true}
          mepCount={9}
          onToggleMep={onToggleMep}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });

    const mepBtn = container.querySelector(
      '[data-testid="toggle-mep-connectors"]'
    ) as HTMLButtonElement;
    expect(mepBtn).not.toBeNull();
    expect(mepBtn.textContent).toContain('MEP (9)');
    expect(mepBtn.getAttribute('aria-pressed')).toBe('true');

    act(() => {
      mepBtn.click();
    });
    expect(onToggleMep).toHaveBeenCalledTimes(1);

    // Hidden when mepCount === 0
    act(() => {
      root.render(
        <ViewportHud
          activeBounds={[0, 1.6, 0, 0.4, 0, 2.0]}
          unitMode="m"
          language="es"
          showBounds={true}
          onToggleBounds={() => {}}
          lodMode="all"
          onChangeLodMode={() => {}}
          showWall={false}
          onToggleWall={() => {}}
          showHuman={false}
          onToggleHuman={() => {}}
          showMep={true}
          mepCount={0}
          onToggleMep={onToggleMep}
          selectedPrimitive={null}
          selectedMaterial={null}
          onClearSelection={() => {}}
          hiddenByLodCount={0}
        />
      );
    });
    expect(container.querySelector('[data-testid="toggle-mep-connectors"]')).toBeNull();
  });

  it('displays Multi-Type, MEP, and Shared Parameters summaries in ExportModal and exports deterministic .txt', () => {
    const rawParams = buildDefaultParams(lavamanosTemplate);
    const { resolved } = lavamanosTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(lavamanosTemplate.defaultMaterials.map((m) => [m.id, m]));
    const base = applyIdentityOverride(lavamanosTemplate.buildModel(resolved, mats), {
      manufacturer: 'Estudio Sanitario',
      unitCost: 1450,
      classificationCode: '23.40.20.11',
    });
    const enriched: ModelIR = {
      ...base,
      typeVariants: [{ id: 'tv_1', typeName: 'Lavamanos Sin Gabinete' }],
      sharedParameters: {
        filePath: 'C:\\BIM\\MuebleGen_SharedParameters.txt',
        bindInfoParams: true,
      },
    };
    const downloadSpy = vi.spyOn(exporterService, 'downloadTextFile').mockImplementation(() => {});

    act(() => {
      root.render(
        <ExportModal isOpen={true} onClose={() => {}} model={enriched} language="es" />
      );
    });

    expect(container.querySelector('[data-testid="export-summary-type-variants"]')?.textContent).toContain('2');
    expect(container.querySelector('[data-testid="export-summary-mep"]')?.textContent).toContain('9');
    expect(container.querySelector('[data-testid="export-summary-shared-params"]')).not.toBeNull();

    const spExportBtn = container.querySelector(
      '[data-testid="export-shared-params-btn"]'
    ) as HTMLButtonElement;
    expect(spExportBtn).not.toBeNull();
    act(() => {
      spExportBtn.click();
    });

    expect(downloadSpy).toHaveBeenCalledWith(
      SHARED_PARAMETERS_FILENAME,
      'text/plain;charset=utf-8',
      expect.stringContaining('*META\tVERSION\tMINVERSION')
    );
  });
});
