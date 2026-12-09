// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { estanteriaTemplate } from '../../core/templates/estanteria';
import { buildDefaultParams } from '../../services/storage';
import { DraggableNumberInput } from '../DraggableNumberInput';
import { ExportModal } from '../ExportModal';
import { TopBar } from '../TopBar';

describe('Part 1 UI enhancements', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    // jsdom does not implement HTMLDialogElement.showModal/close natively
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

  it('shows custom override badge only when value is outside [min, max] without clamping', () => {
    const onChange = vi.fn();

    act(() => {
      root.render(
        <DraggableNumberInput
          id="p-width"
          label="Ancho"
          value={5.5}
          appliedValue={5.5}
          min={0.6}
          max={3.0}
          step={0.05}
          unitMode="m"
          language="es"
          onChange={onChange}
        />
      );
    });

    const badge = container.querySelector('[data-testid="custom-override-badge"]');
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toBe('Manual');

    act(() => {
      root.render(
        <DraggableNumberInput
          id="p-width"
          label="Ancho"
          value={5.5}
          appliedValue={3.0}
          min={0.6}
          max={3.0}
          step={0.05}
          unitMode="m"
          language="es"
          onChange={onChange}
        />
      );
    });

    expect(container.querySelector('[data-testid="custom-override-badge"]')).toBeNull();
    expect(container.textContent).toContain('3m');
  });

  it('toggles inspector and triggers actions from compact TopBar menu', () => {
    const onToggleInspector = vi.fn();
    const onExportJson = vi.fn();
    const onResetTemplate = vi.fn();

    act(() => {
      root.render(
        <TopBar
          templates={[estanteriaTemplate]}
          activeTemplateId={estanteriaTemplate.id}
          onSelectTemplate={() => {}}
          viewMode="iso"
          onSelectViewMode={() => {}}
          onFitView={() => {}}
          unitMode="m"
          onChangeUnitMode={() => {}}
          language="es"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={onToggleInspector}
          onResetTemplate={onResetTemplate}
          onImportJsonFile={() => {}}
          onExportJson={onExportJson}
          onOpenExport={() => {}}
        />
      );
    });

    const toggleBtn = container.querySelector(
      'button[aria-label="Mostrar u ocultar panel lateral"]'
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();
    act(() => {
      toggleBtn?.click();
    });
    expect(onToggleInspector).toHaveBeenCalledTimes(1);

    const menuTrigger = container.querySelector(
      'button[aria-haspopup="menu"]'
    ) as HTMLButtonElement | null;
    expect(menuTrigger).not.toBeNull();
    act(() => {
      menuTrigger?.click();
    });

    const saveMenuItem = Array.from(container.querySelectorAll('[role="menuitem"]')).find((el) =>
      el.textContent?.includes('Guardar JSON')
    ) as HTMLButtonElement | undefined;
    expect(saveMenuItem).toBeDefined();
    act(() => {
      saveMenuItem?.click();
    });
    expect(onExportJson).toHaveBeenCalledTimes(1);
  });

  it('renders ExportModal with architect summary first and Python code collapsed by default', () => {
    const { resolved } = estanteriaTemplate.resolveParams(buildDefaultParams(estanteriaTemplate));
    const matMap = Object.fromEntries(
      estanteriaTemplate.defaultMaterials.map((m) => [m.id, m])
    );
    const model = estanteriaTemplate.buildModel(resolved, matMap);

    act(() => {
      root.render(
        <ExportModal isOpen={true} onClose={() => {}} model={model} language="es" />
      );
    });

    expect(container.textContent).toContain('Resumen de familia lista para Revit 2024–2027');
    expect(container.textContent).toContain(model.typeName);
    expect(container.textContent).toContain('1. Descarga o copia el .py');

    const detailsList = Array.from(container.querySelectorAll('details'));
    expect(detailsList.length).toBe(2);
    expect(detailsList.every((d) => !d.open)).toBe(true);
    expect(container.querySelector('pre')?.textContent).toContain('PAYLOAD_B64');
  });

  it('discards edited value when Escape is pressed inside DraggableNumberInput', () => {
    const onChange = vi.fn();

    act(() => {
      root.render(
        <DraggableNumberInput
          id="p-esc"
          label="Ancho"
          value={1.6}
          appliedValue={1.6}
          min={0.6}
          max={3.0}
          step={0.05}
          unitMode="m"
          language="es"
          onChange={onChange}
        />
      );
    });

    const input = container.querySelector('#p-esc') as HTMLInputElement;
    act(() => {
      input.focus();
    });

    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setter?.call(input, '9.99');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(input.value).toBe('9.99');

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      input.blur();
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('1.6');
  });
});
