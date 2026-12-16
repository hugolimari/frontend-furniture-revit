// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compileCustomTemplate,
  customCredenzaAlistonadaSpec,
  CustomTemplateSpecV1,
  evaluateCustomTemplatePreview,
  listTemplates,
} from '../../core';
import {
  createBlankCustomTemplateSpec,
  duplicateCustomTemplateSpec,
} from '../../services/customTemplates';
import {
  buildScopeSuggestions,
  createDefaultPart,
  CustomTemplateBuilderPanel,
  extractAutocompleteContext,
  filterSuggestions,
  PartPath,
  validateFormulaInput,
} from '../customBuilder';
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

describe('Part 9B — Visual Custom Template Builder Logic & UI', () => {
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

  it('computes in-scope autocomplete suggestions (params, variables, repeat loop vars, constants, functions) and validates formulas live', () => {
    const preview = evaluateCustomTemplatePreview(customCredenzaAlistonadaSpec);

    // Inside repeat block parts[6].parts[0] ("repisa_${nivel}"), `nivel` and `z_rep` are in scope!
    const { scopeIds, suggestions } = buildScopeSuggestions(customCredenzaAlistonadaSpec, {
      partPath: [6, 0],
      scopeValues: preview.scopeValues,
    });

    expect(scopeIds.has('ancho_total')).toBe(true);
    expect(scopeIds.has('z_base_int')).toBe(true);
    expect(scopeIds.has('nivel')).toBe(true);
    expect(scopeIds.has('z_rep')).toBe(true);

    const ctx = extractAutocompleteContext('ancho_total - esp', 17, 'numeric');
    expect(ctx).toEqual({ prefix: 'esp', replaceStart: 14, replaceEnd: 17 });
    const filtered = filterSuggestions(suggestions, ctx!.prefix);
    expect(filtered.some((s) => s.name === 'espesor_tablero')).toBe(true);

    // Live formula validation
    const okRes = validateFormulaInput('ancho_total - 2 * espesor_tablero', scopeIds, 'numeric', preview.scopeValues);
    expect(okRes.valid).toBe(true);
    expect(okRes.previewValue).toBe('1.756');

    const badRes = validateFormulaInput('variable_inexistente + 1', scopeIds, 'numeric', preview.scopeValues);
    expect(badRes.valid).toBe(false);
    expect(badRes.code).toBe('UNKNOWN_IDENTIFIER');

    // All 8 geometric part factories produce B-Rep-valid defaults
    const allKinds = ['box', 'cylinder', 'polygon', 'stadium', 'arc_band', 'revolve', 'sweep', 'blend'] as const;
    const starter = createBlankCustomTemplateSpec();
    for (const kind of allKinds) {
      const part = createDefaultPart(kind, 'madera', new Set());
      const draft: CustomTemplateSpecV1 = { ...starter, parts: [part] };
      const check = evaluateCustomTemplatePreview(draft);
      expect(check.isValid, `Default factory for ${kind} must be valid`).toBe(true);
    }
  });

  it('supports live formula autocomplete, ExpressionError + B-Rep error isolation, recovery, save, and visual catalog rendering', async () => {
    const onSaveSpy = vi.fn();
    const onExportSpy = vi.fn();

    function TestHarness() {
      const [saved, setSaved] = useState<CustomTemplateSpecV1[]>([]);
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() =>
        createBlankCustomTemplateSpec()
      );
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          savedSpecs={saved}
          draftSpec={draft}
          preview={preview}
          selectedPartPath={selectedPath}
          onSelectPartPath={setSelectedPath}
          onChangeDraftSpec={setDraft}
          onLoadSavedSpec={(id) => {
            const f = saved.find((s) => s.id === id);
            if (f) setDraft(structuredClone(f));
          }}
          onNewBlank={() => setDraft(createBlankCustomTemplateSpec())}
          onDuplicateExample={(ex) => {
            setDraft(duplicateCustomTemplateSpec(ex));
            setSelectedPath([0]);
          }}
          onDuplicateCurrent={() => setDraft(duplicateCustomTemplateSpec(draft))}
          onSaveDraft={() => {
            setSaved((prev) => [...prev.filter((s) => s.id !== draft.id), draft]);
            onSaveSpy(draft);
          }}
          onDeleteSavedSpec={(id) => setSaved((prev) => prev.filter((s) => s.id !== id))}
          onImportJsonFile={() => {}}
          onExportJson={() => onExportSpy(draft)}
          onClose={() => {}}
        />
      );
    }

    await act(async () => {
      root.render(<TestHarness />);
    });

    // 1. Duplicate example credenza from CUSTOM_EXAMPLE_SPECS
    const dupBtn = container.querySelector(
      '[data-testid="builder-dup-example-custom_credenza_alistonada"]'
    ) as HTMLButtonElement;
    expect(dupBtn).not.toBeNull();
    await act(async () => {
      dupBtn.click();
    });

    const status = container.querySelector('[data-testid="builder-validation-status"]')!;
    expect(status.getAttribute('data-valid')).toBe('true');

    // Switch to Expert Mode to edit raw x2 formula with autocomplete
    const expertBtn = container.querySelector(
      '[data-testid="builder-mode-expert"]'
    ) as HTMLButtonElement;
    expect(expertBtn).not.toBeNull();
    await act(async () => {
      expertBtn.click();
    });

    // 2. Introduce ExpressionError in x2 of costado_izq
    const x2Input = container.querySelector('[data-testid="part-field-x2"]') as HTMLInputElement;
    expect(x2Input).not.toBeNull();
    await act(async () => {
      setInputValue(x2Input, 'variable_mala + 1');
    });
    expect(status.getAttribute('data-valid')).toBe('false');
    expect(container.querySelector('[data-testid="part-field-x2-error"]')?.textContent).toContain(
      'UNKNOWN_IDENTIFIER'
    );
    expect(
      (container.querySelector('[data-testid="builder-save-btn"]') as HTMLButtonElement).disabled
    ).toBe(true);

    // 3. Introduce B-Rep error (x2 = 0 -> zero width box on costado_izq)
    await act(async () => {
      setInputValue(x2Input, '0');
    });
    expect(status.getAttribute('data-valid')).toBe('false');
    expect(container.querySelector('[data-testid="builder-brep-error-count"]')?.textContent).toContain(
      'B-Rep: 1'
    );
    expect(
      container.querySelector('[data-testid="builder-part-row-0"]')?.getAttribute('data-has-error')
    ).toBe('true');

    // 4. Fix using autocomplete suggestion (`espesor_tablero`)
    await act(async () => {
      x2Input.focus();
      setInputValue(x2Input, 'espesor_t');
    });
    const suggestion = container.querySelector(
      '[data-testid="part-field-x2-suggestion-espesor_tablero"]'
    ) as HTMLLIElement;
    expect(suggestion).not.toBeNull();
    await act(async () => {
      suggestion.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(x2Input.value).toBe('espesor_tablero');
    expect(status.getAttribute('data-valid')).toBe('true');

    // 5. Save & Export JSON
    const saveBtn = container.querySelector('[data-testid="builder-save-btn"]') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
    await act(async () => {
      saveBtn.click();
    });
    expect(onSaveSpy).toHaveBeenCalledTimes(1);

    const exportBtn = container.querySelector(
      '[data-testid="builder-export-json-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      exportBtn.click();
    });
    expect(onExportSpy).toHaveBeenCalledTimes(1);

    // 6. Verify custom template renders in TemplateCatalogModal alongside the 13 native templates with SVG thumbnail & Propia badge
    const savedSpec = onSaveSpy.mock.calls[0][0] as CustomTemplateSpecV1;
    const compiledCustom = compileCustomTemplate(savedSpec);
    const allTemplates = [...listTemplates(), compiledCustom];
    const customIds = new Set([compiledCustom.id]);
    const onOpenBuilderFromCatalog = vi.fn();

    await act(async () => {
      root.render(
        <TemplateCatalogModal
          isOpen={true}
          onClose={() => {}}
          templates={allTemplates}
          activeTemplateId={compiledCustom.id}
          onSelectTemplate={() => {}}
          language="es"
          unitMode="m"
          customTemplateIds={customIds}
          onOpenCustomBuilder={onOpenBuilderFromCatalog}
        />
      );
    });

    const card = container.querySelector(`[data-testid="catalog-card-${compiledCustom.id}"]`);
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-custom-template')).toBe('true');
    expect(card?.textContent).toContain('Propia');
    expect(container.querySelector(`[data-testid="catalog-thumb-${compiledCustom.id}"]`)).not.toBeNull();

    // Filter to Custom only
    const customFilterBtn = container.querySelector(
      '[data-testid="catalog-env-custom"]'
    ) as HTMLButtonElement;
    expect(customFilterBtn).not.toBeNull();
    await act(async () => {
      customFilterBtn.click();
    });
    expect(container.querySelector('[data-testid="catalog-results-count"]')?.textContent).toContain(
      '1'
    );
  });
});
