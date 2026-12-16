// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyOriginMode,
  estanteriaTemplate,
  getStudioPresetsForTemplate,
  ModelIR,
} from '../../core';
import { buildDefaultParams } from '../../services/storage';
import { ExportModal } from '../ExportModal';
import { InspectorPanel } from '../InspectorPanel';

describe('Next Level Part 2 UI: Revit 2024–2027 Pro (originMode & editable material parameters)', () => {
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

  it('renders insertion point switcher and editable material parameters list in Revit / BIM tab', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = applyOriginMode(
      estanteriaTemplate.buildModel(resolved, mats),
      'back-center',
      estanteriaTemplate.viewportHint.frontSideLabel
    );
    const onChangeOriginMode = vi.fn();

    act(() => {
      root.render(
        <InspectorPanel
          template={estanteriaTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={[]}
          model={model}
          materialsMap={mats}
          category={estanteriaTemplate.defaultCategory}
          originMode="back-center"
          studioPresets={getStudioPresetsForTemplate(estanteriaTemplate.id)}
          autoIdentity={{
            typeName: model.typeName,
            description: model.identity.description,
            typeComments: model.identity.typeComments,
          }}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeOriginMode={onChangeOriginMode}
          onChangeIdentity={() => {}}
          onResetIdentity={() => {}}
        />
      );
    });

    const revitTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Revit / BIM')
    );
    expect(revitTabBtn).toBeDefined();
    act(() => {
      revitTabBtn?.click();
    });

    const cornerBtn = container.querySelector('[data-testid="origin-mode-corner"]') as HTMLButtonElement;
    const backCenterBtn = container.querySelector(
      '[data-testid="origin-mode-back-center"]'
    ) as HTMLButtonElement;
    const centerBtn = container.querySelector('[data-testid="origin-mode-center"]') as HTMLButtonElement;

    expect(cornerBtn).not.toBeNull();
    expect(backCenterBtn).not.toBeNull();
    expect(centerBtn).not.toBeNull();
    expect(backCenterBtn.getAttribute('aria-pressed')).toBe('true');
    expect(cornerBtn.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      centerBtn.click();
    });
    expect(onChangeOriginMode).toHaveBeenCalledWith('center');

    // Editable Material Parameters card lists Mat_* names and keeps technical Revit scope in tooltip
    const matParamsCard = container.querySelector('[data-testid="revit-material-params-card"]');
    expect(matParamsCard).not.toBeNull();
    expect(matParamsCard?.textContent).toContain('Mat_Estructura');
    expect(matParamsCard?.querySelector('p')?.getAttribute('title')).toContain(
      'GroupTypeId.Materials'
    );
  });

  it('shows Revit 2024–2027 summary with active originMode and embeds shifted bounds & Pro kernel in ExportModal', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const shifted = applyOriginMode(
      estanteriaTemplate.buildModel(resolved, mats),
      'back-center',
      estanteriaTemplate.viewportHint.frontSideLabel
    );

    act(() => {
      root.render(
        <ExportModal isOpen={true} onClose={() => {}} model={shifted} language="es" />
      );
    });

    expect(container.textContent).toContain('Revit 2024–2027');
    expect(container.textContent).toContain('Centro posterior');

    const preText = container.querySelector('pre')?.textContent ?? '';
    expect(preText).toContain('GroupTypeId.Materials');
    expect(preText).toContain('SpecTypeId.Reference.Material');
    expect(preText).toContain('RP_IS_REFERENCE_STRONG = 13');
    expect(preText).toContain('"MG_Ref_Superior"');

    const match = preText.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
    expect(match).not.toBeNull();
    const b64 = match![1].replace(/["\s]/g, '');
    const decoded = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as ModelIR;
    expect(decoded.originMode).toBe('back-center');
    expect(decoded.activeBounds[0]).toBeCloseTo(-0.8, 3);
    expect(decoded.activeBounds[1]).toBeCloseTo(0.8, 3);
    expect(decoded.activeBounds[3]).toBeCloseTo(0, 3);
  });
});
