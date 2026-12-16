// @vitest-environment jsdom
import { act, useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ARCHITECTURAL_FINISHES,
  CustomTemplateSpecV1,
  evaluateCustomTemplatePreview,
  ParamValue,
  UnitMode,
} from '../../core';
import {
  createBlankCustomTemplateSpec,
  CUSTOM_BUILDER_DRAFT_STORAGE_KEY,
  loadCustomBuilderDraft,
  saveCustomBuilderDraft,
} from '../../services/customTemplates';
import { resolveUndoRedoShortcut, useUndoableState } from '../../services/undoHistory';
import {
  CustomTemplateBuilderPanel,
  degreeInputToRadianExpr,
  PartPath,
  radianExprToDegreeInput,
} from '../customBuilder';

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

describe('Architect Builder Plan — Part 2: Critical Fixes, Units, Angles, Live Test & Finishes', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('converts degrees <-> radians cleanly for literals, constant expressions, and formulas', () => {
    expect(radianExprToDegreeInput(0)).toBe('0');
    expect(radianExprToDegreeInput(Math.PI / 2)).toBe('90');
    expect(radianExprToDegreeInput('-PI * 0.75')).toBe('-135');
    expect(radianExprToDegreeInput('TAU')).toBe('360');
    expect(radianExprToDegreeInput('deg2rad(apertura + 15)')).toBe('apertura + 15');

    expect(degreeInputToRadianExpr('0')).toBe(0);
    expect(Number(degreeInputToRadianExpr('90'))).toBeCloseTo(Math.PI / 2, 6);
    expect(degreeInputToRadianExpr('angulo_puerta')).toBe('deg2rad(angulo_puerta)');
    expect(degreeInputToRadianExpr('deg2rad(45)')).toBe('deg2rad(45)');
  });

  it('displays and edits length params in mm (0.018 m -> 18 mm) and shows FormulaInput mm preview hints', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;

    function UnitHarness({ unitMode }: { unitMode: UnitMode }) {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() => {
        const s = createBlankCustomTemplateSpec();
        // Set espesor default to 0.018 m (18 mm) to test acceptance criterion #1 directly
        s.params = s.params.map((p) => (p.id === 'espesor' ? { ...p, defaultValue: 0.018 } : p));
        return s;
      });
      latestDraft = draft;
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode={unitMode}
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
      root.render(<UnitHarness unitMode="mm" />);
    });

    // Switch to Expert Mode to verify FormulaInput mm preview hint on raw x2 ('espesor' = 0.018 m)
    const expertBtn = container.querySelector('[data-testid="builder-mode-expert"]') as HTMLButtonElement;
    expect(expertBtn).not.toBeNull();
    await act(async () => {
      expertBtn.click();
    });

    const x2Preview = container.querySelector('[data-testid="part-field-x2-preview"]');
    expect(x2Preview?.textContent).toContain('0.018 m (18 mm)');

    // Switch to Params tab
    const paramsTab = container.querySelector('[data-testid="builder-tab-params"]') as HTMLButtonElement;
    await act(async () => {
      paramsTab.click();
    });

    // Param index 3 is `espesor` (defaultValue 0.018 m -> displayed as 18 in mm mode)
    const espesorDefaultInput = container.querySelector(
      '[data-testid="builder-param-default-3"]'
    ) as HTMLInputElement;
    expect(espesorDefaultInput).not.toBeNull();
    expect(espesorDefaultInput.value).toBe('18');
    expect(container.querySelector('[data-testid="builder-param-row-3"]')?.textContent).toContain(
      'Default (mm)'
    );

    // Edit to 25 mm -> stores 0.025 meters in ParamDescriptor
    await act(async () => {
      setInputValue(espesorDefaultInput, '25');
    });
    expect(latestDraft!.params[3].defaultValue).toBe(0.025);

    // Toggle "Es cantidad entera" checkbox -> switches step to >= 1 and drops (mm) scaling
    const isCountCheckbox = container.querySelector(
      '[data-testid="builder-param-iscount-3"]'
    ) as HTMLInputElement;
    await act(async () => {
      isCountCheckbox.click();
    });
    expect(latestDraft!.params[3].step).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('[data-testid="builder-param-row-3"]')?.textContent).not.toContain(
      'Default (mm)'
    );
  });

  it('renames a variable without losing input focus and updates dependent part formulas automatically', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;

    function RenameHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() => createBlankCustomTemplateSpec());
      latestDraft = draft;
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="m"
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
      root.render(<RenameHarness />);
    });

    // Switch to Expert Mode where global formula variables are shown
    await act(async () => {
      (container.querySelector('[data-testid="builder-mode-expert"]') as HTMLButtonElement).click();
    });

    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-params"]') as HTMLButtonElement).click();
    });

    const varInput = container.querySelector(
      '[data-testid="builder-variable-name-0"]'
    ) as HTMLInputElement;
    expect(varInput).not.toBeNull();
    expect(varInput.value).toBe('z_techo_int');

    // Focus and type character-by-character: DOM element must stay identical & focused!
    await act(async () => {
      varInput.focus();
      setInputValue(varInput, 'altura_u');
    });
    expect(document.activeElement).toBe(varInput);

    await act(async () => {
      setInputValue(varInput, 'altura_util');
    });
    expect(document.activeElement).toBe(varInput);

    // Commit with Enter
    await act(async () => {
      varInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    expect(latestDraft!.variables?.altura_util).toBe('alto - espesor');
    expect(latestDraft!.variables?.z_techo_int).toBeUndefined();
    // Dependent parts updated automatically from `z_techo_int` -> `altura_util`
    const firstPart = latestDraft!.parts[0];
    expect(firstPart.kind === 'box' ? firstPart.zFin : '').toBe('altura_util');
    expect(
      container.querySelector('[data-testid="builder-validation-status"]')?.getAttribute('data-valid')
    ).toBe('true');
    // Same DOM input remained mounted and focused!
    expect(container.querySelector('[data-testid="builder-variable-name-0"]')).toBe(varInput);
  });

  it('routes Ctrl+Z / Ctrl+Y to builder draft history without touching workspaceHistory', async () => {
    let wsHistoryRef: ReturnType<typeof useUndoableState<string>> | null = null;
    let draftStateRef: CustomTemplateSpecV1 | null = null;

    function UndoHarness() {
      const workspaceHistory = useUndoableState<string>('workspace_v1');
      const builderHistory = useUndoableState<CustomTemplateSpecV1>(() =>
        createBlankCustomTemplateSpec()
      );
      wsHistoryRef = workspaceHistory;
      draftStateRef = builderHistory.state;
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(builderHistory.state);

      useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
          const action = resolveUndoRedoShortcut(e, false);
          if (!action) return;
          e.preventDefault();
          if (action === 'undo') builderHistory.undo();
          else builderHistory.redo();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [builderHistory]);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="m"
          savedSpecs={[]}
          draftSpec={builderHistory.state}
          preview={preview}
          canUndo={builderHistory.canUndo}
          canRedo={builderHistory.canRedo}
          onUndo={builderHistory.undo}
          onRedo={builderHistory.redo}
          selectedPartPath={selectedPath}
          onSelectPartPath={setSelectedPath}
          onChangeDraftSpec={builderHistory.setState}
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
      root.render(<UndoHarness />);
    });

    expect(draftStateRef!.parts.length).toBe(3);

    // Add a 4th part inside builder
    const addPartBtn = container.querySelector('[data-testid="builder-add-part-btn"]') as HTMLButtonElement;
    await act(async () => {
      addPartBtn.click();
    });
    expect(draftStateRef!.parts.length).toBe(4);
    expect(wsHistoryRef!.state).toBe('workspace_v1');
    expect(wsHistoryRef!.pastCount).toBe(0);

    // Trigger Ctrl+Z -> undoes builder draft back to 3 parts, workspaceHistory untouched
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    });
    expect(draftStateRef!.parts.length).toBe(3);
    expect(wsHistoryRef!.state).toBe('workspace_v1');
    expect(wsHistoryRef!.pastCount).toBe(0);

    // Trigger Ctrl+Y -> redoes builder draft back to 4 parts
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
    });
    expect(draftStateRef!.parts.length).toBe(4);
  });

  it('deforms 3D preview live via "Probar mueble" accordion sliders and resets defaults cleanly', async () => {
    let latestPreviewBounds: [number, number, number, number, number, number] | null = null;

    function LiveTestHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(() => createBlankCustomTemplateSpec());
      const [testParams, setTestParams] = useState<Record<string, ParamValue>>({});
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);

      const merged: Record<string, ParamValue> = {};
      for (const p of draft.params) {
        merged[p.id] = p.id in testParams ? testParams[p.id] : p.defaultValue;
      }
      const preview = evaluateCustomTemplatePreview(draft, merged);
      latestPreviewBounds = preview.previewModel.activeBounds;

      const hasOverrides = draft.params.some(
        (p) => p.id in testParams && testParams[p.id] !== p.defaultValue
      );

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="mm"
          savedSpecs={[]}
          draftSpec={draft}
          preview={preview}
          testParams={merged}
          hasCustomTestParams={hasOverrides}
          onChangeTestParam={(id, val) => setTestParams((prev) => ({ ...prev, [id]: val }))}
          onResetTestParams={() => setTestParams({})}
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
      root.render(<LiveTestHarness />);
    });

    // Initial width is 1.2 m (bounds maxX - minX = 1.2)
    expect(latestPreviewBounds![1] - latestPreviewBounds![0]).toBeCloseTo(1.2, 3);

    // Open accordion & edit width in mm to 2000 mm -> preview stretches to 2.0 m live!
    const details = container.querySelector('[data-testid="builder-test-accordion"]') as HTMLDetailsElement;
    details.open = true;

    const anchoInput = container.querySelector('#builder-test-param-ancho') as HTMLInputElement;
    expect(anchoInput).not.toBeNull();
    expect(anchoInput.value).toBe('1200');

    await act(async () => {
      anchoInput.focus();
      setInputValue(anchoInput, '2000');
      anchoInput.blur();
    });
    expect(latestPreviewBounds![1] - latestPreviewBounds![0]).toBeCloseTo(2.0, 3);

    // Click "Restablecer defaults" -> returns immediately to 1.2 m
    const resetBtn = container.querySelector('[data-testid="builder-test-reset-btn"]') as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(false);
    await act(async () => {
      resetBtn.click();
    });
    expect(latestPreviewBounds![1] - latestPreviewBounds![0]).toBeCloseTo(1.2, 3);
  });

  it('supports degree inputs for rotation/arcs, single-language auto-IDs, ARCHITECTURAL_FINISHES chips, and draft recovery', async () => {
    let latestDraft: CustomTemplateSpecV1 | null = null;

    function FullFeatureHarness() {
      const [draft, setDraft] = useState<CustomTemplateSpecV1>(
        () => loadCustomBuilderDraft() ?? createBlankCustomTemplateSpec()
      );
      latestDraft = draft;
      const [selectedPath, setSelectedPath] = useState<PartPath | null>([0]);
      const preview = evaluateCustomTemplatePreview(draft);

      return (
        <CustomTemplateBuilderPanel
          language="es"
          unitMode="mm"
          savedSpecs={[]}
          draftSpec={draft}
          preview={preview}
          draftNotice="restored"
          selectedPartPath={selectedPath}
          onSelectPartPath={setSelectedPath}
          onChangeDraftSpec={(next) => {
            setDraft(next);
            saveCustomBuilderDraft(next);
          }}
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
      root.render(<FullFeatureHarness />);
    });

    // Draft restored notice is visible
    expect(container.querySelector('[data-testid="builder-draft-notice"]')).not.toBeNull();

    // 1. Add an arc_band part and verify degree inputs (-135° / -45°) + editing to 90° stores PI/2 radians
    const kindSelect = container.querySelector('[data-testid="builder-new-part-kind"]') as HTMLSelectElement;
    await act(async () => {
      kindSelect.value = 'arc_band';
      kindSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      (container.querySelector('[data-testid="builder-add-part-btn"]') as HTMLButtonElement).click();
    });
    const angIniInput = container.querySelector('[data-testid="part-field-angIni"]') as HTMLInputElement;
    expect(angIniInput.value).toBe('-135');
    await act(async () => {
      setInputValue(angIniInput, '90');
    });
    const arcPart = latestDraft!.parts[latestDraft!.parts.length - 1];
    expect(arcPart.kind === 'arc_band' ? Number(arcPart.angIni) : 0).toBeCloseTo(Math.PI / 2, 5);

    // 2. Materials tab: ARCHITECTURAL_FINISHES 1-click chip + collapsed fine-tune sliders
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-materials"]') as HTMLButtonElement).click();
    });
    const fineTuneDetails = container.querySelector(
      '[data-testid="builder-material-finetune-0"]'
    ) as HTMLDetailsElement;
    expect(fineTuneDetails.open).toBe(false);

    const targetPreset = ARCHITECTURAL_FINISHES[0];
    const finishBtn = container.querySelector(
      `[data-testid="builder-finish-0-${targetPreset.id}"]`
    ) as HTMLButtonElement;
    expect(finishBtn).not.toBeNull();
    await act(async () => {
      finishBtn.click();
    });
    expect(latestDraft!.materials[0].rgb).toEqual(targetPreset.rgb);
    expect(latestDraft!.materials[0].shininess).toBe(targetPreset.shininess);
    expect(latestDraft!.materials[0].smoothness).toBe(targetPreset.smoothness);

    // 3. Meta tab: single Name input auto-fills both {es, en} and auto-generates snake_case ID
    await act(async () => {
      (container.querySelector('[data-testid="builder-tab-meta"]') as HTMLButtonElement).click();
    });
    const nameInput = container.querySelector('[data-testid="builder-meta-name"]') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput, 'Mesa Café Roble');
    });
    expect(latestDraft!.label).toEqual({ es: 'Mesa Café Roble', en: 'Mesa Café Roble' });
    expect(latestDraft!.id).toBe('mesa_cafe_roble');

    // 4. Draft persisted in localStorage under the exact key and survives close/reopen
    expect(window.localStorage.getItem(CUSTOM_BUILDER_DRAFT_STORAGE_KEY)).toContain('mesa_cafe_roble');
    const reopened = loadCustomBuilderDraft();
    expect(reopened?.id).toBe('mesa_cafe_roble');
    expect(reopened?.label.es).toBe('Mesa Café Roble');
  });
});
