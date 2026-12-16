// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  computeNestingPlan,
  customCredenzaAlistonadaSpec,
  CustomTemplateSpecV1,
  evaluateCustomTemplatePreview,
} from '../../core';
import {
  createBlankCustomTemplateSpec,
  duplicateCustomTemplateSpec,
} from '../../services/customTemplates';
import { CustomTemplateBuilderPanel, PartPath } from '../customBuilder';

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

describe('Architect Builder Plan — Part 3: Simple Mode (Size + Anchor, Quick Thickness/Edging, Visual Repeat) & Expert Toggle', () => {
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

  it('lets an architect add an 18 mm board anchored between sides, apply edge banding, repeat 3x in height in Simple Mode, and inspect clean expressions in Expert Mode', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;
    let latestPreview: ReturnType<typeof evaluateCustomTemplatePreview> | null = null;

    function Part3Harness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() => createBlankCustomTemplateSpec());
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);
      latestDraft = draft;
      latestPreview = preview;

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
          onNewBlank={() => setDraft(createBlankCustomTemplateSpec())}
          onDuplicateExample={(ex) => {
            setDraft(duplicateCustomTemplateSpec(ex));
            setSelectedPath([0]);
          }}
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
      root.render(<Part3Harness />);
    });

    // 1. Opens in Simple Mode by default: no raw formulas, no +Repeat code button, no JSON/clampRules/when
    const modeToggle = container.querySelector('[data-testid="builder-mode-toggle"]');
    expect(modeToggle?.getAttribute('data-mode')).toBe('simple');
    expect(container.querySelector('[data-testid="builder-add-repeat-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="part-field-x1"]')).toBeNull();
    expect(container.querySelector('[data-testid="part-field-when"]')).toBeNull();
    expect(container.querySelector('[data-testid="part-field-isVoid"]')).toBeNull();
    expect(container.querySelector('[data-testid="architect-part-editor"]')).not.toBeNull();

    // Architectural vocabulary in part kind dropdown & human role labels
    const kindSelect = container.querySelector('[data-testid="builder-new-part-kind"]') as HTMLSelectElement;
    expect(kindSelect.textContent).toContain('Tablero rectangular');
    expect(kindSelect.textContent).toContain('Barra / Pata cilíndrica');
    expect(kindSelect.textContent).toContain('Cubierta cápsula');
    expect(kindSelect.textContent).toContain('Faldón / Panel curvo');

    const roleSelect = container.querySelector('[data-testid="simple-part-role"]') as HTMLSelectElement;
    expect(roleSelect.textContent).toContain('Tablero de corte (entra a Nesting)');

    // Params tab hides clampRules, global variables, and Revit Binding in Simple Mode
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-params"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="builder-add-clamp-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="builder-add-variable-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="builder-params-simple-hint"]')).not.toBeNull();

    // General tab hides raw JSON editor in Simple Mode
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-meta"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="builder-raw-json"]')).toBeNull();

    // Return to Parts tab and add a new "Tablero rectangular"
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-parts"]') as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('[data-testid="builder-add-part-btn"]') as HTMLButtonElement).click();
    });

    // Pick 18 mm board thickness in 1 click
    const thick18Btn = container.querySelector('[data-testid="simple-thickness-18"]') as HTMLButtonElement;
    expect(thick18Btn).not.toBeNull();
    await act(async () => {
      thick18Btn.click();
    });
    expect(thick18Btn.getAttribute('aria-pressed')).toBe('true');

    // Anchor X "Entre costados" (`stretch_inner`)
    const anchorInnerX = container.querySelector(
      '[data-testid="simple-axis-x-anchor-stretch_inner"]'
    ) as HTMLButtonElement;
    await act(async () => {
      anchorInnerX.click();
    });
    expect(anchorInnerX.getAttribute('aria-pressed')).toBe('true');

    // Select quick edge banding preset: Frente 2 mm + 3x0.45 mm -> impacts Nesting 2D directly
    const edgeBtn = container.querySelector(
      '[data-testid="simple-edge-front_2mm_3_045mm"]'
    ) as HTMLButtonElement;
    await act(async () => {
      edgeBtn.click();
    });
    expect(edgeBtn.getAttribute('aria-pressed')).toBe('true');

    // Flip 1-switch "Repetir esta pieza" ON (defaults to 3 evenly distributed in height Z)
    const repeatSwitch = container.querySelector(
      '[data-testid="simple-repeat-toggle"]'
    ) as HTMLInputElement;
    expect(repeatSwitch.checked).toBe(false);
    await act(async () => {
      repeatSwitch.click();
    });
    expect(repeatSwitch.checked).toBe(true);
    expect(container.querySelector('[data-testid="simple-repeat-controls"]')).not.toBeNull();

    // Confirm 3 shelves generated cleanly, B-Rep valid, with edge banding counted in Nesting 2D
    expect(latestPreview!.isValid).toBe(true);
    expect(latestPreview!.errorPrimitiveIds).toEqual([]);
    const shelfPrims = latestPreview!.previewModel.primitives.filter((p) =>
      p.id.startsWith('tablero_')
    );
    expect(shelfPrims.length).toBe(3);
    for (const s of shelfPrims) {
      expect(s.kind).toBe('box');
      if (s.kind === 'box') {
        expect(s.zFin - s.zIni).toBeCloseTo(0.018, 4);
      }
      expect(s.edgeBanding?.length1).toBe('2mm');
      expect(s.edgeBanding?.width1).toBe('0.45mm');
    }

    const nesting = computeNestingPlan(latestPreview!.previewModel);
    expect(nesting.edgeBanding.thick20NetMeters).toBeGreaterThan(0);
    expect(nesting.edgeBanding.thin045NetMeters).toBeGreaterThan(0);

    // 2. Acceptance Criterion #2: Activate Expert Mode on the exact same furniture -> clean expressions, zero data loss
    const expertBtn = container.querySelector('[data-testid="builder-mode-expert"]') as HTMLButtonElement;
    await act(async () => {
      expertBtn.click();
    });
    expect(modeToggle?.getAttribute('data-mode')).toBe('expert');

    // Expert Mode shows the repeat block with countExpr = 3 & child part with clean formulas
    expect(container.querySelector('[data-testid="part-editor-repeat"]')).not.toBeNull();
    expect((container.querySelector('[data-testid="repeat-block-count"]') as HTMLInputElement).value).toBe('3');

    // Select the inner child part `tablero_${idx}` in Expert Mode to inspect its clean generated expressions
    const childRowBtn = container.querySelector(
      '[data-testid="builder-part-row-3.0"] button'
    ) as HTMLButtonElement;
    expect(childRowBtn).not.toBeNull();
    await act(async () => {
      childRowBtn.click();
    });
    expect((container.querySelector('[data-testid="part-field-x1"]') as HTMLInputElement).value).toBe(
      'espesor'
    );
    expect((container.querySelector('[data-testid="part-field-x2"]') as HTMLInputElement).value).toBe(
      'ancho - espesor'
    );

    // Expert Mode also restores raw JSON in General/JSON tab
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-meta"]') as HTMLButtonElement).click();
    });
    expect(container.querySelector('[data-testid="builder-raw-json"]')).not.toBeNull();

    // Switch back to Simple Mode and return to Parts tab: child selection transparently resolves to unified simple repeat editor!
    await act(async () => {
      (container.querySelector('[data-testid="builder-mode-simple"]') as HTMLButtonElement).click();
      (container.querySelector('[data-testid="builder-tab-parts"]') as HTMLButtonElement).click();
    });
    const repeatSwitchBack = container.querySelector(
      '[data-testid="simple-repeat-toggle"]'
    ) as HTMLInputElement;
    expect(repeatSwitchBack.checked).toBe(true);

    // Turning Repeat OFF restores a single clean board without `${idx}`
    await act(async () => {
      repeatSwitchBack.click();
    });
    const unwrappedPart = latestDraft!.parts[3];
    expect(unwrappedPart.kind).toBe('box');
    if (unwrappedPart.kind === 'box') {
      expect(unwrappedPart.id).toBe('tablero');
    }
    expect(latestPreview!.isValid).toBe(true);
  });

  it('shows advanced formula notice for custom expressions with 1-click switch to Expert Mode or convert to visual anchor', async () => {
    function AdvancedNoticeHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() =>
        duplicateCustomTemplateSpec(customCredenzaAlistonadaSpec)
      );
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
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
      root.render(<AdvancedNoticeHarness />);
    });

    // costado_izq in credenza depends on `alto_base`, so Simple Mode shows the advanced formula notice
    expect(container.querySelector('[data-testid="simple-advanced-formula-notice"]')).not.toBeNull();

    // Clicking "Convertir a anclaje visual" converts it into valid visual Size+Anchor controls
    const convertBtn = container.querySelector(
      '[data-testid="simple-convert-anchor-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      convertBtn.click();
    });
    expect(container.querySelector('[data-testid="simple-advanced-formula-notice"]')).toBeNull();
    expect(container.querySelector('[data-testid="simple-axis-x"]')).not.toBeNull();
    expect(
      container.querySelector('[data-testid="builder-validation-status"]')?.getAttribute('data-valid')
    ).toBe('true');

    // Select a complex repeat block (`bloque_repisas` at index 6) -> shows advanced repeat notice with Expert Mode shortcut
    const repeatRowBtn = container.querySelector(
      '[data-testid="builder-part-row-6"] button'
    ) as HTMLButtonElement;
    await act(async () => {
      repeatRowBtn.click();
    });
    expect(container.querySelector('[data-testid="simple-advanced-repeat-notice"]')).not.toBeNull();

    const openExpertBtn = container.querySelector(
      '[data-testid="simple-open-expert-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      openExpertBtn.click();
    });
    expect(
      container.querySelector('[data-testid="builder-mode-toggle"]')?.getAttribute('data-mode')
    ).toBe('expert');
    expect(container.querySelector('[data-testid="part-editor-repeat"]')).not.toBeNull();
  });

  it('supports anchored horizontal cylinder creation & editing in Simple Mode with valid B-Rep preview', async () => {
    let latestPreview: ReturnType<typeof evaluateCustomTemplatePreview> | null = null;

    function CylinderHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() => createBlankCustomTemplateSpec());
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);
      latestPreview = preview;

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
      root.render(<CylinderHarness />);
    });

    const kindSelect = container.querySelector('[data-testid="builder-new-part-kind"]') as HTMLSelectElement;
    await act(async () => {
      kindSelect.value = 'cylinder';
      kindSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector('[data-testid="builder-add-part-btn"]') as HTMLButtonElement).click();
    });

    // Change cylinder orientation to Horizontal X (e.g. hanging rail), diameter 25 mm, stretch_inner
    const axisSelect = container.querySelector('[data-testid="simple-cyl-axis"]') as HTMLSelectElement;
    expect(axisSelect).not.toBeNull();
    await act(async () => {
      axisSelect.value = 'X';
      axisSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const diamInput = container.querySelector('[data-testid="simple-cyl-diameter"]') as HTMLInputElement;
    await act(async () => {
      setInputValue(diamInput, '25');
    });
    await act(async () => {
      (
        container.querySelector('[data-testid="simple-axis-x-anchor-stretch_inner"]') as HTMLButtonElement
      ).click();
    });

    expect(latestPreview!.isValid).toBe(true);
    const bar = latestPreview!.previewModel.primitives.find((p) => p.id.startsWith('barra'));
    expect(bar?.kind).toBe('cylinder');
    if (bar?.kind === 'cylinder') {
      expect(bar.axis).toBe('X');
      expect(bar.radius).toBeCloseTo(0.0125, 4);
    }
  });
});
