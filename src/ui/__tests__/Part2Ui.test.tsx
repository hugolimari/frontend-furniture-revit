// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyIdentityOverride,
  estanteriaTemplate,
  getStudioPresetsForTemplate,
} from '../../core';
import { buildDefaultParams } from '../../services/storage';
import { ExportModal } from '../ExportModal';
import { InspectorPanel } from '../InspectorPanel';

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Part 2 UI: studio presets & editable BIM identity', () => {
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

  it('renders 1-click studio presets and invokes onApplyStudioPreset when clicked', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = estanteriaTemplate.buildModel(resolved, mats);
    const presets = getStudioPresetsForTemplate(estanteriaTemplate.id);
    const onApplyStudioPreset = vi.fn();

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
          studioPresets={presets}
          autoIdentity={{
            typeName: model.typeName,
            description: model.identity.description,
            typeComments: model.identity.typeComments,
          }}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={onApplyStudioPreset}
          onChangeMaterialRgb={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeIdentity={() => {}}
          onResetIdentity={() => {}}
        />
      );
    });

    const presetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Estantería Archivo 2.4m')
    );
    expect(presetBtn).toBeDefined();
    act(() => {
      presetBtn?.click();
    });
    expect(onApplyStudioPreset).toHaveBeenCalledTimes(1);
    expect(onApplyStudioPreset).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'estanteria_archivo_240' })
    );
  });

  it('edits BIM typeName, description, typeComments in Revit tab and resets auto values', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const baseModel = estanteriaTemplate.buildModel(resolved, mats);
    const onChangeIdentity = vi.fn();
    const onResetIdentity = vi.fn();

    act(() => {
      root.render(
        <InspectorPanel
          template={estanteriaTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={[]}
          model={baseModel}
          materialsMap={mats}
          category={estanteriaTemplate.defaultCategory}
          studioPresets={getStudioPresetsForTemplate(estanteriaTemplate.id)}
          autoIdentity={{
            typeName: baseModel.typeName,
            description: baseModel.identity.description,
            typeComments: baseModel.identity.typeComments,
          }}
          identityOverride={{ typeName: 'Tipo Custom 01' }}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeIdentity={onChangeIdentity}
          onResetIdentity={onResetIdentity}
        />
      );
    });

    const revitTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Revit / LOD')
    );
    expect(revitTabBtn).toBeDefined();
    act(() => {
      revitTabBtn?.click();
    });

    expect(container.querySelector('[data-testid="identity-custom-badge"]')).not.toBeNull();

    const typeInput = container.querySelector('#bim-type-name') as HTMLInputElement;
    const descInput = container.querySelector('#bim-description') as HTMLTextAreaElement;
    const commInput = container.querySelector('#bim-type-comments') as HTMLTextAreaElement;
    expect(typeInput.value).toBe('Tipo Custom 01');
    expect(descInput.value).toBe(baseModel.identity.description);
    expect(commInput.value).toBe(baseModel.identity.typeComments);

    act(() => {
      setNativeInputValue(typeInput, 'Estante Principal');
      setNativeInputValue(descInput, 'Descripción oficina');
      setNativeInputValue(commInput, 'Comentario tipo');
    });

    expect(onChangeIdentity).toHaveBeenCalledWith('typeName', 'Estante Principal');
    expect(onChangeIdentity).toHaveBeenCalledWith('description', 'Descripción oficina');
    expect(onChangeIdentity).toHaveBeenCalledWith('typeComments', 'Comentario tipo');

    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Restablecer auto')
    ) as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    act(() => {
      resetBtn.click();
    });
    expect(onResetIdentity).toHaveBeenCalledTimes(1);
  });

  it('displays overridden typeName in ExportModal and embeds overridden BIM metadata in exported .py', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const baseModel = estanteriaTemplate.buildModel(resolved, mats);
    const model = applyIdentityOverride(baseModel, {
      typeName: 'Archivo Central PB-02',
      description: 'Descripción BIM personalizada',
      typeComments: 'Comentario BIM personalizado',
    });

    act(() => {
      root.render(
        <ExportModal isOpen={true} onClose={() => {}} model={model} language="es" />
      );
    });

    expect(container.textContent).toContain('Archivo Central PB-02');
    const preText = container.querySelector('pre')?.textContent ?? '';
    const match = preText.match(/PAYLOAD_B64\s*=\s*\(([\s\S]*?)\)/);
    expect(match).not.toBeNull();
    const b64 = match![1].replace(/["\s]/g, '');
    const decoded = JSON.parse(Buffer.from(b64, 'base64').toString('utf-8')) as {
      typeName: string;
      identity: { description: string; typeComments: string };
    };
    expect(decoded.typeName).toBe('Archivo Central PB-02');
    expect(decoded.identity).toEqual({
      description: 'Descripción BIM personalizada',
      typeComments: 'Comentario BIM personalizado',
    });
  });

  it('shows warning when BIM typeName contains Revit-forbidden characters', () => {
    const rawParams = buildDefaultParams(estanteriaTemplate);
    const { resolved } = estanteriaTemplate.resolveParams(rawParams);
    const mats = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const baseModel = estanteriaTemplate.buildModel(resolved, mats);

    act(() => {
      root.render(
        <InspectorPanel
          template={estanteriaTemplate}
          rawParams={rawParams}
          resolvedParams={resolved}
          notices={[]}
          model={baseModel}
          materialsMap={mats}
          category={estanteriaTemplate.defaultCategory}
          studioPresets={getStudioPresetsForTemplate(estanteriaTemplate.id)}
          autoIdentity={{
            typeName: baseModel.typeName,
            description: baseModel.identity.description,
            typeComments: baseModel.identity.typeComments,
          }}
          identityOverride={{ typeName: 'Estante: VIP' }}
          language="es"
          unitMode="m"
          onChangeParam={() => {}}
          onApplyStudioPreset={() => {}}
          onChangeMaterialRgb={() => {}}
          onResetMaterials={() => {}}
          onChangeCategory={() => {}}
          onChangeIdentity={() => {}}
          onResetIdentity={() => {}}
        />
      );
    });

    const revitTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Revit / LOD')
    );
    act(() => {
      revitTabBtn?.click();
    });

    expect(container.querySelector('[data-testid="type-name-invalid-warning"]')).not.toBeNull();
  });
});
