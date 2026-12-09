// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closetVestidorTemplate, estanteriaTemplate, Language } from '../../core';
import * as exporterService from '../../services/exporter';
import {
  createDefaultCuttingStudioState,
  StoredCuttingStudioState,
} from '../../services/nestingStorage';
import { buildDefaultParams } from '../../services/storage';
import { CuttingCostModal } from '../CuttingCostModal';
import { TopBar } from '../TopBar';

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function setNativeSelectValue(select: HTMLSelectElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  proto?.set?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function Harness({
  language = 'es',
  onApplyUnitCostToBim,
}: {
  language?: Language;
  onApplyUnitCostToBim?: (cost: number) => void;
}) {
  const [studioState, setStudioState] = useState<StoredCuttingStudioState>(() =>
    createDefaultCuttingStudioState()
  );
  const raw = {
    ...buildDefaultParams(closetVestidorTemplate),
    Mostrar_Puertas: true,
  };
  const { resolved } = closetVestidorTemplate.resolveParams(raw);
  const mats = Object.fromEntries(closetVestidorTemplate.defaultMaterials.map((m) => [m.id, m]));
  const model = closetVestidorTemplate.buildModel(resolved, mats);

  return (
    <CuttingCostModal
      isOpen={true}
      onClose={() => {}}
      model={model}
      resolvedParams={resolved}
      language={language}
      studioState={studioState}
      onChangeStudioState={setStudioState}
      onResetStudioState={() => setStudioState(createDefaultCuttingStudioState())}
      onApplyUnitCostToBim={onApplyUnitCostToBim}
    />
  );
}

describe('Next Level Part 5 UI: Cutting & Costs Optimizer Modal (Nesting 2D, Edge Banding, Hardware & Budget)', () => {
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

  it('renders TopBar "Corte y Costos" button in ES and EN and triggers onOpenCutting', () => {
    const onOpenCutting = vi.fn();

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
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onOpenCutting={onOpenCutting}
        />
      );
    });

    const btn = container.querySelector('[data-testid="topbar-cutting-btn"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.textContent).toContain('Corte y Costos');

    act(() => {
      btn.click();
    });
    expect(onOpenCutting).toHaveBeenCalledTimes(1);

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
          language="en"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onOpenCutting={onOpenCutting}
        />
      );
    });

    expect(btn.textContent).toContain('Cutting & Costs');
  });

  it('renders interactive SVG layout, inspects clicked piece, toggles grain, adds custom sheet, edits prices, and exports CSV/SVG', () => {
    const downloadSpy = vi.spyOn(exporterService, 'downloadTextFile').mockImplementation(() => {});
    const onApplyBimCost = vi.fn();

    act(() => {
      root.render(<Harness language="es" onApplyUnitCostToBim={onApplyBimCost} />);
    });

    // KPI strip & SVG viewer visible
    expect(container.querySelector('[data-testid="kpi-total-sheets"]')?.textContent).not.toBe('0');
    const svg = container.querySelector('[data-testid="cutting-svg-viewer"]');
    expect(svg).not.toBeNull();

    // Click first SVG piece to inspect exact coordinates & edge banding
    const firstPiece = svg!.querySelector('[data-testid^="svg-piece-"]') as SVGGElement;
    expect(firstPiece).not.toBeNull();
    act(() => {
      firstPiece.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    const inspector = container.querySelector('[data-testid="cutting-piece-inspector"]');
    expect(inspector?.textContent).toContain('mm');

    // Toggle grain direction lock on casco material
    const grainBtn = container.querySelector('[data-testid="grain-toggle-casco"]') as HTMLButtonElement;
    expect(grainBtn).not.toBeNull();
    const initialPressed = grainBtn.getAttribute('aria-pressed');
    act(() => {
      grainBtn.click();
    });
    expect(grainBtn.getAttribute('aria-pressed')).not.toBe(initialPressed);

    // Open commercial sheet catalog editor & add custom sheet
    const catalogBtn = container.querySelector(
      '[data-testid="toggle-catalog-editor-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      catalogBtn.click();
    });
    expect(container.querySelector('[data-testid="sheet-catalog-editor"]')).not.toBeNull();
    const nameInput = container.querySelector('#custom-sheet-name') as HTMLInputElement;
    const lenInput = container.querySelector('#custom-sheet-length') as HTMLInputElement;
    const widInput = container.querySelector('#custom-sheet-width') as HTMLInputElement;
    act(() => {
      setNativeInputValue(nameInput, 'Triplay 2500x1250');
      setNativeInputValue(lenInput, '2500');
      setNativeInputValue(widInput, '1250');
    });
    const addSheetBtn = container.querySelector(
      '[data-testid="add-custom-sheet-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      addSheetBtn.click();
    });
    const sheetSelect = container.querySelector('#cutting-sheet-select') as HTMLSelectElement;
    expect(sheetSelect.textContent).toContain('Triplay 2500x1250');

    // Switch to Materials & Hardware tab
    const materialsTab = container.querySelector(
      '[data-testid="cutting-tab-materials"]'
    ) as HTMLButtonElement;
    act(() => {
      materialsTab.click();
    });
    expect(container.querySelector('[data-testid="edge-045-gross"]')?.textContent).toContain('m');
    expect(container.querySelector('[data-testid="edge-20-gross"]')?.textContent).toContain('m');
    expect(container.querySelector('[data-testid="hw-row-pulls"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="hw-row-hinges"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="hw-row-drawer_slides"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="hw-row-hanging_rods"]')).not.toBeNull();

    // Switch to Budget tab, change currency & default sheet price, verify grand total updates
    const budgetTab = container.querySelector(
      '[data-testid="cutting-tab-budget"]'
    ) as HTMLButtonElement;
    act(() => {
      budgetTab.click();
    });
    const initialTotal = container.querySelector('[data-testid="budget-grand-total"]')?.textContent;
    const currencySelect = container.querySelector('#budget-currency') as HTMLSelectElement;
    const defaultPriceInput = container.querySelector(
      '#budget-default-sheet-price'
    ) as HTMLInputElement;
    act(() => {
      setNativeSelectValue(currencySelect, 'MXN');
      setNativeInputValue(defaultPriceInput, '950');
    });
    const updatedTotal = container.querySelector('[data-testid="budget-grand-total"]')?.textContent;
    expect(updatedTotal).toContain('MXN');
    expect(updatedTotal).not.toBe(initialTotal);

    // Apply estimated total to BIM unitCost
    const applyBimBtn = container.querySelector(
      '[data-testid="apply-bim-cost-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      applyBimBtn.click();
    });
    expect(onApplyBimCost).toHaveBeenCalledTimes(1);
    expect(onApplyBimCost.mock.calls[0][0]).toBeGreaterThan(0);

    // Export CSV & SVG
    const csvBtn = container.querySelector('[data-testid="cutting-export-csv-btn"]') as HTMLButtonElement;
    const svgBtn = container.querySelector('[data-testid="cutting-export-svg-all-btn"]') as HTMLButtonElement;
    act(() => {
      csvBtn.click();
      svgBtn.click();
    });
    expect(downloadSpy).toHaveBeenCalledTimes(2);
    expect(downloadSpy.mock.calls[0][0]).toBe('closet_vestidor_corte_costos.csv');
    expect(downloadSpy.mock.calls[0][2]).toContain('CUT_PIECE');
    expect(downloadSpy.mock.calls[1][0]).toBe('closet_vestidor_plano_corte.svg');
    expect(downloadSpy.mock.calls[1][2]).toContain('<svg ');
  });
});
