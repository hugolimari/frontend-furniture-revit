import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Box as BoxIcon,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  ADVANCED_MODE_PART_KINDS,
  compileModularCabinetToCustomSpec,
  createAnchoredDefaultBoxPart,
  createAnchoredDefaultCylinderPart,
  createModularArchetypePreset,
  CUSTOM_EXAMPLE_SPECS,
  CustomPartItem,
  CustomPartSpec,
  CustomTemplatePreviewResult,
  CustomTemplateSpecV1,
  detectEnvelopeParams,
  encodePartPathKey,
  findFirstModularLeafId,
  getRevitCategoryLabel,
  inferSimpleRepeatBlock,
  InferredSimpleRepeat,
  Language,
  ParamValue,
  parseCustomTemplateJson,
  RevitCategoryId,
  SIMPLE_MODE_PART_KINDS,
  TEMPLATE_ENVIRONMENTS,
  TemplateEnvironment,
  toSnakeCaseIdentifier,
  UnitMode,
} from '../../core';
import { translate } from '../../i18n/strings';
import { generateUniqueCustomTemplateId } from '../../services/customTemplates';
import { DraggableNumberInput } from '../DraggableNumberInput';
import {
  appendPartItemAtParent,
  buildScopeSuggestions,
  collectAllPartIds,
  createDefaultPart,
  createDefaultRepeatBlock,
  flattenPartTree,
  getPartItemAtPath,
  isIntegerCountParam,
  makeUniqueIdentifier,
  PartPath,
  removePartItemAtPath,
  updatePartItemAtPath,
} from './builderHelpers';
import { FormulaInput } from './FormulaInput';
import { MaterialsAndSymbolicTab } from './MaterialsAndSymbolicTab';
import { ModularBayBuilderView } from './ModularBayBuilderView';
import { ParamsAndLogicTab } from './ParamsAndLogicTab';
import { PartEditorForm } from './PartEditorForm';

type BuilderTab = 'parts' | 'params' | 'materials' | 'meta';
export type BuilderUiMode = 'modular' | 'simple' | 'expert';

interface CustomTemplateBuilderPanelProps {
  language: Language;
  unitMode?: UnitMode;
  initialBuilderMode?: BuilderUiMode;
  savedSpecs: readonly CustomTemplateSpecV1[];
  draftSpec: CustomTemplateSpecV1;
  preview: CustomTemplatePreviewResult;
  testParams?: Record<string, ParamValue>;
  hasCustomTestParams?: boolean;
  onChangeTestParam?: (paramId: string, value: ParamValue) => void;
  onResetTestParams?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  draftNotice?: 'restored' | 'native_choice' | null;
  onDismissDraftNotice?: () => void;
  selectedPartPath: PartPath | null;
  onSelectPartPath: (path: PartPath | null) => void;
  selectedBayId?: string | null;
  onSelectBayId?: (bayId: string | null) => void;
  onActiveModeChange?: (mode: BuilderUiMode) => void;
  onChangeDraftSpec: (next: CustomTemplateSpecV1) => void;
  onLoadSavedSpec: (id: string) => void;
  onNewBlank: () => void;
  onDuplicateExample: (example: CustomTemplateSpecV1) => void;
  onDuplicateCurrent: () => void;
  onSaveDraft: () => void;
  onDeleteSavedSpec: (id: string) => void;
  onImportJsonFile: (file: File) => void | Promise<void>;
  onExportJson: () => void;
  onClose: () => void;
  /** When true, saving inserts the custom furniture directly into the active Room Composer scene. */
  returnToRoom?: boolean;
  /** Optional imperative focus/scroll request triggered from 3D HUD quick actions. */
  focusRequest?: { target: 'config' | 'materials'; seq: number } | null;
}

const REVIT_CATEGORIES: RevitCategoryId[] = [
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
];

const ADDABLE_PART_KINDS: Array<{ kind: CustomPartSpec['kind']; label: string }> = [
  { kind: 'box', label: 'box' },
  { kind: 'cylinder', label: 'cylinder' },
  { kind: 'polygon', label: 'polygon' },
  { kind: 'stadium', label: 'stadium' },
  { kind: 'arc_band', label: 'arc_band' },
  { kind: 'revolve', label: 'revolve' },
  { kind: 'sweep', label: 'sweep' },
  { kind: 'blend', label: 'blend' },
];

export function CustomTemplateBuilderPanel({
  language,
  unitMode = 'm',
  initialBuilderMode,
  savedSpecs,
  draftSpec,
  preview,
  testParams,
  hasCustomTestParams = false,
  onChangeTestParam,
  onResetTestParams,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  draftNotice = null,
  onDismissDraftNotice,
  selectedPartPath,
  onSelectPartPath,
  selectedBayId: externalSelectedBayId,
  onSelectBayId: externalOnSelectBayId,
  onActiveModeChange,
  onChangeDraftSpec,
  onLoadSavedSpec,
  onNewBlank,
  onDuplicateExample,
  onDuplicateCurrent,
  onSaveDraft,
  onDeleteSavedSpec,
  onImportJsonFile,
  onExportJson,
  onClose,
  returnToRoom = false,
  focusRequest = null,
}: CustomTemplateBuilderPanelProps) {
  const [builderMode, setBuilderMode] = useState<BuilderUiMode>(() => {
    if (initialBuilderMode) return initialBuilderMode;
    return draftSpec.modularSpec ? 'modular' : 'simple';
  });
  const [internalSelectedBayId, setInternalSelectedBayId] = useState<string | null>(() =>
    draftSpec.modularSpec ? findFirstModularLeafId(draftSpec.modularSpec.rootBay) : null
  );
  const [activeTab, setActiveTab] = useState<BuilderTab>('parts');
  const [newPartKind, setNewPartKind] = useState<CustomPartSpec['kind']>('box');
  const [rawJsonText, setRawJsonText] = useState(() => JSON.stringify(draftSpec, null, 2));
  const [rawJsonError, setRawJsonError] = useState<string | null>(null);
  const [manualIdLocked, setManualIdLocked] = useState(false);
  const lastAutoIdRef = useRef<string | null>(null);
  const prevSpecIdRef = useRef<string>(draftSpec.id);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const otherLang: Language = language === 'es' ? 'en' : 'es';
  const hasModularSpec = Boolean(draftSpec.modularSpec);
  const isModularMode = builderMode === 'modular' && hasModularSpec;
  const isSimpleMode = builderMode === 'simple';
  const freePartsMode: 'simple' | 'expert' = builderMode === 'expert' ? 'expert' : 'simple';

  const activeSelectedBayId =
    externalSelectedBayId !== undefined ? externalSelectedBayId : internalSelectedBayId;
  const handleSelectBay = (bayId: string | null) => {
    setInternalSelectedBayId(bayId);
    externalOnSelectBayId?.(bayId);
  };

  useEffect(() => {
    onActiveModeChange?.(isModularMode ? 'modular' : freePartsMode);
  }, [isModularMode, freePartsMode, onActiveModeChange]);

  useEffect(() => {
    const idChanged = prevSpecIdRef.current !== draftSpec.id;
    prevSpecIdRef.current = draftSpec.id;
    if (!draftSpec.modularSpec && builderMode === 'modular') {
      setBuilderMode('simple');
    } else if (idChanged && draftSpec.modularSpec) {
      setBuilderMode('modular');
      handleSelectBay(findFirstModularLeafId(draftSpec.modularSpec.rootBay));
    }
  }, [draftSpec.id, draftSpec.modularSpec, builderMode]);

  useEffect(() => {
    if (draftSpec.id !== lastAutoIdRef.current) {
      setManualIdLocked(false);
      lastAutoIdRef.current = null;
    }
  }, [draftSpec.id]);

  // Any manual edit in Simple/Expert mode detaches `modularSpec` so compiled parts never drift out of sync
  const handleFreePartsChangeDraftSpec = (next: CustomTemplateSpecV1) => {
    if (next.modularSpec) {
      const { modularSpec: _detached, ...freeSpec } = next;
      onChangeDraftSpec(freeSpec);
      return;
    }
    onChangeDraftSpec(next);
  };

  const handleUnlockModularToFreeParts = () => {
    if (draftSpec.modularSpec) {
      const { modularSpec: _detached, ...freeSpec } = draftSpec;
      onChangeDraftSpec(freeSpec);
    }
    setBuilderMode('simple');
    setActiveTab('parts');
  };

  const handleEnterModularMode = () => {
    if (draftSpec.modularSpec) {
      setBuilderMode('modular');
      if (!activeSelectedBayId) {
        handleSelectBay(findFirstModularLeafId(draftSpec.modularSpec.rootBay));
      }
      return;
    }
    const existingIds = new Set(savedSpecs.map((s) => s.id));
    const nextId = generateUniqueCustomTemplateId('modular_base_cabinet', existingIds);
    const freshModular = createModularArchetypePreset('base_cabinet', nextId);
    const compiled = compileModularCabinetToCustomSpec(freshModular);
    onChangeDraftSpec(compiled);
    handleSelectBay(findFirstModularLeafId(freshModular.rootBay));
    setBuilderMode('modular');
  };

  useEffect(() => {
    if (activeTab === 'meta') {
      setRawJsonText(JSON.stringify(draftSpec, null, 2));
      setRawJsonError(null);
    }
  }, [activeTab, draftSpec]);

  useEffect(() => {
    if (!focusRequest || focusRequest.seq <= 0) return;
    if (focusRequest.target === 'materials' && !isModularMode) {
      setActiveTab('materials');
    } else if (focusRequest.target === 'config' && !isModularMode) {
      setActiveTab('parts');
    }
    const rafId = window.requestAnimationFrame(() => {
      const root = panelRef.current;
      if (!root) return;
      const selector =
        focusRequest.target === 'materials'
          ? isModularMode
            ? '[data-testid="modular-finishes-section"]'
            : '[data-testid="builder-tab-materials"]'
          : isModularMode
            ? '[data-testid="modular-bay-inspector"]'
            : '[data-testid="builder-parts-tab"]';
      const el = root.querySelector(selector) as HTMLElement | null;
      if (el) {
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        if (el.tabIndex >= -1 && focusRequest.target === 'config' && isModularMode) {
          el.focus({ preventScroll: true });
        }
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [focusRequest, isModularMode]);

  const envelope = useMemo(() => detectEnvelopeParams(draftSpec), [draftSpec]);
  const flattenedParts = useMemo(() => flattenPartTree(draftSpec.parts), [draftSpec.parts]);

  const simpleRepeatMap = useMemo(() => {
    const map = new Map<string, InferredSimpleRepeat>();
    for (const node of flattenedParts) {
      if (node.item.kind === 'repeat') {
        const inferred = inferSimpleRepeatBlock(node.item, envelope, draftSpec.variables);
        if (inferred) {
          map.set(node.pathKey, inferred);
        }
      }
    }
    return map;
  }, [flattenedParts, envelope, draftSpec.variables]);

  // In Simple Mode, hide the internal single child row of recognized simple repeats
  const visibleParts = useMemo(() => {
    if (!isSimpleMode) return flattenedParts;
    return flattenedParts.filter((node) => {
      if (node.path.length <= 1) return true;
      const parentKey = encodePartPathKey(node.path.slice(0, -1));
      return !simpleRepeatMap.has(parentKey);
    });
  }, [flattenedParts, isSimpleMode, simpleRepeatMap]);

  // If 3D click selected a child inside a recognized simple repeat, edit the parent repeat cleanly in Simple Mode
  const effectiveSelectedPath: PartPath | null = useMemo(() => {
    if (!selectedPartPath) return null;
    if (isSimpleMode && selectedPartPath.length > 1) {
      const parentPath = selectedPartPath.slice(0, -1);
      if (simpleRepeatMap.has(encodePartPathKey(parentPath))) {
        return parentPath;
      }
    }
    return selectedPartPath;
  }, [selectedPartPath, isSimpleMode, simpleRepeatMap]);

  const selectedPathKey = effectiveSelectedPath ? encodePartPathKey(effectiveSelectedPath) : null;
  const selectedItem: CustomPartItem | null = useMemo(
    () => (effectiveSelectedPath ? getPartItemAtPath(draftSpec.parts, effectiveSelectedPath) : null),
    [draftSpec.parts, effectiveSelectedPath]
  );

  // Determine which part paths currently have diagnostics or B-Rep errors
  const errorPathKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const d of preview.diagnostics) {
      if (d.partPath) {
        keys.add(encodePartPathKey(d.partPath));
      } else if (d.primitiveId && preview.primitiveToPartPath[d.primitiveId]) {
        keys.add(preview.primitiveToPartPath[d.primitiveId]);
      }
    }
    for (const pid of preview.errorPrimitiveIds) {
      const pk = preview.primitiveToPartPath[pid];
      if (pk) keys.add(pk);
    }
    return keys;
  }, [preview.diagnostics, preview.errorPrimitiveIds, preview.primitiveToPartPath]);

  const selectedPartDiagnostics = useMemo(() => {
    if (!selectedPathKey) return [];
    const childKey =
      isSimpleMode && simpleRepeatMap.has(selectedPathKey) ? `${selectedPathKey}.0` : null;
    const generatedIds = new Set([
      ...(preview.partPathToPrimitives[selectedPathKey] ?? []),
      ...(childKey ? preview.partPathToPrimitives[childKey] ?? [] : []),
    ]);
    return preview.diagnostics.filter((d) => {
      if (d.partPath) {
        const key = encodePartPathKey(d.partPath);
        if (key === selectedPathKey || (childKey && key === childKey)) return true;
      }
      if (d.primitiveId && generatedIds.has(d.primitiveId)) return true;
      return false;
    });
  }, [preview.diagnostics, preview.partPathToPrimitives, selectedPathKey, isSimpleMode, simpleRepeatMap]);

  const isSavedSpec = savedSpecs.some((s) => s.id === draftSpec.id);
  const existingSavedIds = useMemo(() => new Set(savedSpecs.map((s) => s.id)), [savedSpecs]);
  const defaultMatId = draftSpec.materials[0]?.id ?? 'madera';
  const metaScope = useMemo(
    () => buildScopeSuggestions(draftSpec, { scopeValues: preview.scopeValues }),
    [draftSpec, preview.scopeValues]
  );

  const handleAddRootPart = (kind: CustomPartSpec['kind']) => {
    const existingIds = collectAllPartIds(draftSpec.parts);
    let newPart: CustomPartSpec;
    if (isSimpleMode && kind === 'box') {
      const id = makeUniqueIdentifier('tablero', existingIds);
      newPart = createAnchoredDefaultBoxPart(id, defaultMatId, envelope);
    } else if (isSimpleMode && kind === 'cylinder') {
      const id = makeUniqueIdentifier('barra', existingIds);
      newPart = createAnchoredDefaultCylinderPart(id, defaultMatId, envelope);
    } else {
      newPart = createDefaultPart(kind, defaultMatId, existingIds);
    }
    const { parts, newPath } = appendPartItemAtParent(draftSpec.parts, [], newPart);
    handleFreePartsChangeDraftSpec({ ...draftSpec, parts });
    onSelectPartPath(newPath);
  };

  const handleAddRepeatBlock = () => {
    const existingIds = collectAllPartIds(draftSpec.parts);
    const block = createDefaultRepeatBlock(defaultMatId, existingIds, metaScope.scopeIds);
    const { parts, newPath } = appendPartItemAtParent(draftSpec.parts, [], block);
    handleFreePartsChangeDraftSpec({ ...draftSpec, parts });
    onSelectPartPath(newPath);
  };

  const handleAddChildPart = (parentPath: PartPath, kind: CustomPartSpec['kind']) => {
    const existingIds = collectAllPartIds(draftSpec.parts);
    const newPart = createDefaultPart(kind, defaultMatId, existingIds);
    const { parts, newPath } = appendPartItemAtParent(draftSpec.parts, parentPath, newPart);
    handleFreePartsChangeDraftSpec({ ...draftSpec, parts });
    onSelectPartPath(newPath);
  };

  const handleUpdateSelectedItem = (nextItem: CustomPartItem) => {
    if (!effectiveSelectedPath) return;
    const nextParts = updatePartItemAtPath(draftSpec.parts, effectiveSelectedPath, () => nextItem);
    handleFreePartsChangeDraftSpec({ ...draftSpec, parts: nextParts });
  };

  const handleDeletePartAtPath = (path: PartPath) => {
    const nextParts = removePartItemAtPath(draftSpec.parts, path);
    handleFreePartsChangeDraftSpec({ ...draftSpec, parts: nextParts });
    if (selectedPathKey === encodePartPathKey(path)) {
      onSelectPartPath(nextParts.length > 0 ? [0] : null);
    }
  };

  const handleApplyRawJson = () => {
    const res = parseCustomTemplateJson(rawJsonText);
    if (!res.ok) {
      setRawJsonError(`[${res.error.code}] ${res.error.path}: ${res.error.message}`);
      return;
    }
    setRawJsonError(null);
    onChangeDraftSpec(res.spec);
  };

  return (
    <aside
      ref={panelRef}
      data-testid="custom-builder-panel"
      aria-label={translate(language, 'builder.title')}
      className="flex h-full w-[440px] max-w-[92vw] shrink-0 flex-col border-l border-[#2A2F38] bg-[#141619] text-[#E5E7EB] lg:w-[500px]"
    >
      {/* Header */}
      <div className="space-y-2 border-b border-[#2A2F38] px-3.5 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Blocks className="h-4 w-4 shrink-0 text-[#60A5FA]" />
              <h2 className="truncate font-mono-cad text-xs font-semibold uppercase tracking-wide text-[#F9FAFB]">
                {translate(language, 'builder.title')}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
              {translate(language, 'builder.subtitle')}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {onUndo && onRedo && (
              <>
                <button
                  type="button"
                  data-testid="builder-undo-btn"
                  disabled={!canUndo}
                  aria-label={translate(language, 'topbar.undo')}
                  title={translate(language, 'topbar.undoTitle')}
                  onClick={onUndo}
                  className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="builder-redo-btn"
                  disabled={!canRedo}
                  aria-label={translate(language, 'topbar.redo')}
                  title={translate(language, 'topbar.redoTitle')}
                  onClick={onRedo}
                  className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              data-testid="builder-close-btn"
              aria-label={translate(language, 'builder.close')}
              onClick={onClose}
              className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#E5E7EB]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modular Wizard / Simple Mode / Expert Mode Toggle */}
        <div
          role="group"
          aria-label={translate(language, 'builder.mode.label')}
          data-testid="builder-mode-toggle"
          data-mode={isModularMode ? 'modular' : freePartsMode}
          className="grid grid-cols-3 border border-[#2A2F38] bg-[#0E1013] p-0.5"
        >
          <button
            type="button"
            aria-pressed={isModularMode}
            data-testid="builder-mode-modular"
            onClick={handleEnterModularMode}
            className={`px-1.5 py-1 font-mono-cad text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
              isModularMode
                ? 'bg-[#2563EB] text-white'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {translate(language, 'builder.mode.modular')}
          </button>
          <button
            type="button"
            aria-pressed={!isModularMode && isSimpleMode}
            data-testid="builder-mode-simple"
            onClick={() => setBuilderMode('simple')}
            className={`px-1.5 py-1 font-mono-cad text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
              !isModularMode && isSimpleMode
                ? 'bg-[#2563EB] text-white'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {translate(language, 'builder.mode.simple')}
          </button>
          <button
            type="button"
            aria-pressed={!isModularMode && !isSimpleMode}
            data-testid="builder-mode-expert"
            onClick={() => setBuilderMode('expert')}
            className={`px-1.5 py-1 font-mono-cad text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
              !isModularMode && !isSimpleMode
                ? 'bg-[#2563EB] text-white'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {translate(language, 'builder.mode.expert')}
          </button>
        </div>
      </div>

      {/* Room Return Context Strip */}
      {returnToRoom && (
        <div
          role="status"
          data-testid="builder-room-return-strip"
          className="border-b border-[#8B5CF6]/50 bg-[#1B1530] px-3.5 py-1.5 text-[11px] text-[#DDD6FE]"
        >
          {translate(language, 'builder.roomReturnHint')}
        </div>
      )}

      {/* Resumed Draft / Native Template Quick-Choice Notice */}
      {draftNotice && (
        <div
          role="status"
          data-testid="builder-draft-notice"
          data-notice-kind={draftNotice}
          className="space-y-1.5 border-b border-[#2563EB]/40 bg-[#101A2E] px-3.5 py-2 text-[11px] text-[#DBEAFE]"
        >
          <div className="flex items-start justify-between gap-2">
            <span>
              {translate(
                language,
                draftNotice === 'restored' ? 'builder.draft.restored' : 'builder.draft.nativeChoice'
              )}
            </span>
            {onDismissDraftNotice && (
              <button
                type="button"
                aria-label={translate(language, 'builder.draft.dismiss')}
                onClick={onDismissDraftNotice}
                className="shrink-0 text-[#93C5FD] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="builder-notice-new-btn"
              onClick={onNewBlank}
              className="border border-[#3B82F6]/60 bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#60A5FA] hover:text-white"
            >
              {translate(language, 'builder.newBlank')}
            </button>
            {CUSTOM_EXAMPLE_SPECS[0] && (
              <button
                type="button"
                data-testid="builder-notice-example-btn"
                onClick={() => onDuplicateExample(CUSTOM_EXAMPLE_SPECS[0])}
                className="border border-[#3B82F6]/60 bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#60A5FA] hover:text-white"
              >
                {translate(language, 'builder.duplicateFromExample')}
              </button>
            )}
            {savedSpecs.length > 0 && (
              <button
                type="button"
                data-testid="builder-notice-saved-btn"
                onClick={() => onLoadSavedSpec(savedSpecs[0].id)}
                className="border border-[#3B82F6]/60 bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#60A5FA] hover:text-white"
              >
                {translate(language, 'builder.draft.editSaved')} ({savedSpecs.length})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Template Lifecycle Toolbar: Saved Select + New / Duplicate Examples + Import/Export/Save */}
      <div className="space-y-2 border-b border-[#2A2F38] bg-[#0E1013] px-3.5 py-2.5">
        <input
          ref={fileInputRef}
          type="file"
          data-testid="builder-import-json-input"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void onImportJsonFile(file);
            e.target.value = '';
          }}
        />

        <div className="flex items-center gap-1.5">
          <label htmlFor="builder-saved-select" className="sr-only">
            {translate(language, 'builder.selectTemplate')}
          </label>
          <select
            id="builder-saved-select"
            data-testid="builder-saved-select"
            value={isSavedSpec ? draftSpec.id : '__draft__'}
            onChange={(e) => {
              if (e.target.value !== '__draft__') {
                onLoadSavedSpec(e.target.value);
              }
            }}
            className="min-w-0 flex-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {!isSavedSpec && (
              <option value="__draft__">
                * {draftSpec.label[language] || draftSpec.id} (Draft)
              </option>
            )}
            {savedSpecs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label[language]} ({s.id})
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="builder-new-blank-btn"
            title={translate(language, 'builder.newBlank')}
            onClick={onNewBlank}
            className="flex shrink-0 items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[10px] text-[#E5E7EB] hover:border-[#2563EB]"
          >
            <FilePlus2 className="h-3 w-3 text-[#60A5FA]" />
            <span>{translate(language, 'builder.newBlank')}</span>
          </button>
        </div>

        {/* Duplicate from CUSTOM_EXAMPLE_SPECS or Current */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.duplicateFromExample')}:
          </span>
          {CUSTOM_EXAMPLE_SPECS.map((example) => (
            <button
              key={example.id}
              type="button"
              data-testid={`builder-dup-example-${example.id}`}
              onClick={() => onDuplicateExample(example)}
              className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB] hover:text-white"
            >
              <Copy className="h-2.5 w-2.5" />
              <span className="max-w-[140px] truncate">{example.label[language]}</span>
            </button>
          ))}
        </div>

        {/* Studio JSON Import/Export + Duplicate + Delete + Save */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid="builder-import-json-btn"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white"
            >
              <Upload className="h-3 w-3 text-[#60A5FA]" />
              {translate(language, 'builder.importJson')}
            </button>
            <button
              type="button"
              data-testid="builder-export-json-btn"
              disabled={!preview.isValid}
              title={
                preview.isValid
                  ? translate(language, 'builder.exportJson')
                  : translate(language, 'builder.exportInvalidHint')
              }
              onClick={onExportJson}
              className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Download className="h-3 w-3 text-[#60A5FA]" />
              {translate(language, 'builder.exportJson')}
            </button>
            <button
              type="button"
              data-testid="builder-duplicate-current-btn"
              title={translate(language, 'builder.duplicateCurrent')}
              onClick={onDuplicateCurrent}
              className="border border-[#2A2F38] bg-[#141619] p-1 text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
            >
              <Copy className="h-3 w-3" />
            </button>
            {isSavedSpec && (
              <button
                type="button"
                data-testid="builder-delete-btn"
                title={translate(language, 'builder.deleteTemplate')}
                onClick={() => onDeleteSavedSpec(draftSpec.id)}
                className="border border-[#2A2F38] bg-[#141619] p-1 text-[#9CA3AF] hover:border-[#EF4444] hover:text-[#FCA5A5]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            data-testid="builder-save-btn"
            data-return-to-room={returnToRoom ? 'true' : 'false'}
            disabled={!preview.isValid}
            onClick={onSaveDraft}
            className="flex items-center gap-1.5 border border-[#3B82F6] bg-[#2563EB] px-2.5 py-1 font-mono-cad text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Save className="h-3.5 w-3.5" />
            {translate(
              language,
              returnToRoom ? 'builder.saveAndPlaceInRoom' : 'builder.saveApply'
            )}
          </button>
        </div>
      </div>

      {/* Live Validation & Diagnostics Strip */}
      <div
        data-testid="builder-validation-status"
        data-valid={preview.isValid ? 'true' : 'false'}
        data-error-count={preview.diagnostics.length}
        className={`border-b px-3.5 py-2 text-[11px] ${
          preview.isValid
            ? 'border-[#2A2F38] bg-[#0F1B16] text-[#86EFAC]'
            : 'border-[#EF4444]/60 bg-[#1F1215] text-[#FCA5A5]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 font-mono-cad">
          <span className="flex items-center gap-1.5 font-semibold">
            {preview.isValid ? (
              <>
                <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5 text-[#22C55E]" />
                {translate(language, 'builder.statusValid', {
                  count: preview.previewModel.primitives.length,
                })}
              </>
            ) : (
              <>
                <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 text-[#EF4444]" />
                {translate(language, 'builder.statusErrors', {
                  count: preview.diagnostics.length,
                })}
              </>
            )}
          </span>
          {preview.errorPrimitiveIds.length > 0 && (
            <span
              data-testid="builder-brep-error-count"
              className="border border-[#EF4444]/70 bg-[#EF4444]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#FECACA]"
            >
              B-Rep: {preview.errorPrimitiveIds.length}
            </span>
          )}
        </div>

        {!preview.isValid && preview.diagnostics.length > 0 && (
          <ul
            data-testid="builder-diagnostics-list"
            className="mt-1.5 max-h-24 space-y-1 overflow-y-auto border-t border-[#EF4444]/30 pt-1.5 text-[10px]"
          >
            {preview.diagnostics.slice(0, 6).map((diag, i) => {
              const targetPartPath =
                diag.partPath ??
                (diag.primitiveId && preview.primitiveToPartPath[diag.primitiveId]
                  ? preview.primitiveToPartPath[diag.primitiveId].split('.').map(Number)
                  : undefined);
              return (
                <li key={i} className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words">
                    <strong className="font-mono-cad">[{diag.code}]</strong> {diag.message}
                  </span>
                  {targetPartPath && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('parts');
                        onSelectPartPath(targetPartPath);
                      }}
                      className="shrink-0 border border-[#EF4444]/60 bg-[#0E1013] px-1.5 py-0 font-mono-cad text-[9px] text-[#FECACA] hover:bg-[#EF4444]/20"
                    >
                      Ir
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Live Interactive "Probar mueble (Vista previa)" Accordion */}
      <details
        data-testid="builder-test-accordion"
        className="group border-b border-[#2A2F38] bg-[#101318]"
      >
        <summary
          data-testid="builder-test-accordion-summary"
          className="flex cursor-pointer list-none items-center gap-1.5 px-3.5 py-2 font-mono-cad text-[11px] font-medium text-[#DBEAFE] select-none hover:bg-[#171C24] [&::-webkit-details-marker]:hidden"
        >
          <ChevronRight
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[#60A5FA] transition-transform group-open:rotate-90"
          />
          <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
          <span className="truncate">{translate(language, 'builder.test.title')}</span>
          {hasCustomTestParams && (
            <span className="ml-auto shrink-0 border border-[#2563EB]/60 bg-[#2563EB]/20 px-1.5 py-0 text-[9px] text-[#93C5FD]">
              LIVE
            </span>
          )}
        </summary>

        <div className="space-y-2 border-t border-[#2A2F38]/80 bg-[#0E1013]/80 px-3.5 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-[#9CA3AF]">
              {translate(language, 'builder.test.hint')}
            </span>
            {onResetTestParams && (
              <button
                type="button"
                data-testid="builder-test-reset-btn"
                disabled={!hasCustomTestParams}
                onClick={onResetTestParams}
                className="flex shrink-0 items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                {translate(language, 'builder.test.reset')}
              </button>
            )}
          </div>

          {draftSpec.params.length === 0 ? (
            <p className="text-[11px] text-[#9CA3AF]">
              {translate(language, 'builder.test.empty')}
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto pr-1">
              {draftSpec.params.map((desc) => {
                const rawVal = testParams?.[desc.id] ?? desc.defaultValue;
                const resolvedVal = preview.resolvedParams[desc.id] ?? rawVal;

                if (desc.kind === 'number') {
                  const isCount = isIntegerCountParam(desc, draftSpec);
                  return (
                    <DraggableNumberInput
                      key={desc.id}
                      id={`builder-test-param-${desc.id}`}
                      label={desc.label[language] || desc.id}
                      value={Number(rawVal)}
                      appliedValue={
                        typeof resolvedVal === 'number' ? Number(resolvedVal) : undefined
                      }
                      min={desc.min ?? 0.01}
                      max={desc.max ?? 10}
                      step={desc.step ?? 0.05}
                      isCount={isCount}
                      unitMode={unitMode}
                      language={language}
                      onChange={(next) => onChangeTestParam?.(desc.id, next)}
                    />
                  );
                }

                if (desc.kind === 'boolean') {
                  return (
                    <label
                      key={desc.id}
                      className="flex cursor-pointer items-center justify-between border-b border-[#2A2F38] py-2 text-xs text-[#D1D5DB] last:border-b-0"
                    >
                      <span>{desc.label[language] || desc.id}</span>
                      <input
                        type="checkbox"
                        data-testid={`builder-test-param-${desc.id}`}
                        checked={Boolean(rawVal)}
                        onChange={(e) => onChangeTestParam?.(desc.id, e.target.checked)}
                        className="h-4 w-4 cursor-pointer accent-[#2563EB]"
                      />
                    </label>
                  );
                }

                return (
                  <div
                    key={desc.id}
                    className="flex items-center justify-between border-b border-[#2A2F38] py-2 text-xs last:border-b-0"
                  >
                    <label htmlFor={`builder-test-param-${desc.id}`} className="text-[#D1D5DB]">
                      {desc.label[language] || desc.id}
                    </label>
                    <select
                      id={`builder-test-param-${desc.id}`}
                      data-testid={`builder-test-param-${desc.id}`}
                      value={String(rawVal)}
                      onChange={(e) => onChangeTestParam?.(desc.id, e.target.value)}
                      className="border border-[#2A2F38] bg-[#141619] px-2 py-1 text-xs text-[#E5E7EB]"
                    >
                      {(desc.options ?? []).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label[language] || opt.value}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </details>

      {isModularMode && draftSpec.modularSpec ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          <ModularBayBuilderView
            language={language}
            unitMode={unitMode}
            modular={draftSpec.modularSpec}
            resolvedParams={preview.resolvedParams}
            isSavedSpec={isSavedSpec}
            existingSavedIds={existingSavedIds}
            selectedBayId={activeSelectedBayId}
            onSelectBayId={(bayId) => handleSelectBay(bayId)}
            onChangeCompiledSpec={onChangeDraftSpec}
            onUnlockToFreeParts={handleUnlockModularToFreeParts}
          />
        </div>
      ) : (
        <>
          {/* Section Tabs */}
          <div
            role="tablist"
            aria-label={translate(language, 'builder.title')}
            className="grid grid-cols-4 border-b border-[#2A2F38] bg-[#0E1013]"
          >
        {(
          [
            { id: 'parts', labelKey: 'builder.tab.parts' },
            { id: 'params', labelKey: 'builder.tab.params' },
            { id: 'materials', labelKey: 'builder.tab.materials' },
            { id: 'meta', labelKey: isSimpleMode ? 'builder.tab.metaSimple' : 'builder.tab.meta' },
          ] as Array<{ id: BuilderTab; labelKey: string }>
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`builder-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 px-2 py-2 font-mono-cad text-[11px] font-medium transition-colors ${
                active
                  ? 'border-[#2563EB] bg-[#141619] text-white'
                  : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              {translate(language, tab.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {activeTab === 'parts' && (
          <div className="space-y-3" data-testid="builder-parts-tab">
            {/* Parts Tree Header & Add Controls */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                  {translate(language, 'builder.parts.title')} ({visibleParts.length})
                </h3>
                <div className="flex items-center gap-1">
                  <select
                    aria-label={translate(language, 'builder.parts.kind')}
                    data-testid="builder-new-part-kind"
                    value={newPartKind}
                    onChange={(e) => setNewPartKind(e.target.value as CustomPartSpec['kind'])}
                    className="max-w-[165px] border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#E5E7EB]"
                  >
                    {isSimpleMode ? (
                      <>
                        {SIMPLE_MODE_PART_KINDS.map((kind) => (
                          <option key={kind} value={kind}>
                            {translate(language, `builder.kind.${kind}`)}
                          </option>
                        ))}
                        <optgroup label={translate(language, 'builder.kind.advancedGroup')}>
                          {ADVANCED_MODE_PART_KINDS.map((kind) => (
                            <option key={kind} value={kind}>
                              {translate(language, `builder.kind.${kind}`)}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    ) : (
                      ADDABLE_PART_KINDS.map((k) => (
                        <option key={k.kind} value={k.kind}>
                          {k.label}
                        </option>
                      ))
                    )}
                  </select>
                  <button
                    type="button"
                    data-testid="builder-add-part-btn"
                    onClick={() => handleAddRootPart(newPartKind)}
                    className="flex items-center gap-0.5 border border-[#2563EB] bg-[#2563EB]/20 px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:bg-[#2563EB]/35"
                  >
                    <Plus className="h-3 w-3" />
                    {translate(language, 'builder.parts.addPart')}
                  </button>
                  {!isSimpleMode && (
                    <button
                      type="button"
                      data-testid="builder-add-repeat-btn"
                      onClick={handleAddRepeatBlock}
                      className="border border-[#F59E0B]/60 bg-[#F59E0B]/15 px-2 py-0.5 font-mono-cad text-[10px] text-[#FCD34D] hover:bg-[#F59E0B]/25"
                    >
                      {translate(language, 'builder.parts.addRepeat')}
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[10px] text-[#9CA3AF]">
                {translate(language, 'builder.click3dHint')}
              </p>

              {/* Hierarchical Parts List */}
              {visibleParts.length === 0 ? (
                <div className="border border-[#2A2F38] bg-[#0E1013] p-4 text-center text-xs text-[#9CA3AF]">
                  {translate(language, 'builder.parts.empty')}
                </div>
              ) : (
                <div
                  data-testid="builder-parts-list"
                  className="max-h-48 space-y-1 overflow-y-auto border border-[#2A2F38] bg-[#0E1013] p-1.5"
                >
                  {visibleParts.map((node) => {
                    const isSelected = selectedPathKey === node.pathKey;
                    const simpleRep = isSimpleMode ? simpleRepeatMap.get(node.pathKey) : undefined;
                    const hasErr =
                      errorPathKeys.has(node.pathKey) ||
                      (Boolean(simpleRep) && errorPathKeys.has(`${node.pathKey}.0`));
                    const item = node.item;
                    const isRepeat = item.kind === 'repeat';
                    const title = simpleRep
                      ? simpleRep.baseId
                      : isRepeat
                        ? item.id || `repeat(${item.repeat.varName})`
                        : item.id;
                    const badge = simpleRep
                      ? simpleRep.repeat.count.mode === 'fixed'
                        ? `×${simpleRep.repeat.count.count}`
                        : `×${simpleRep.repeat.count.paramId}`
                      : isRepeat
                        ? `repeat:${item.repeat.varName}`
                        : isSimpleMode
                          ? translate(language, `builder.kind.${item.kind}`)
                          : item.kind;
                    const isVoidPart = item.kind !== 'repeat' && Boolean(item.isVoid);

                    return (
                      <div
                        key={node.pathKey}
                        data-testid={`builder-part-row-${node.pathKey}`}
                        data-part-id={title}
                        data-selected={isSelected ? 'true' : 'false'}
                        data-has-error={hasErr ? 'true' : 'false'}
                        style={{ paddingLeft: `${node.depth * 14 + 6}px` }}
                        className={`flex items-center justify-between gap-1.5 border pr-1.5 py-1 transition-colors ${
                          hasErr
                            ? isSelected
                              ? 'border-[#EF4444] bg-[#3B151B] text-[#FECACA]'
                              : 'border-[#EF4444]/60 bg-[#1F1215] text-[#FCA5A5]'
                            : isSelected
                              ? 'border-[#2563EB] bg-[#172033] text-white'
                              : 'border-transparent bg-[#141619] text-[#D1D5DB] hover:border-[#2A2F38]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectPartPath(node.path)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          {hasErr ? (
                            <AlertTriangle className="h-3 w-3 shrink-0 text-[#EF4444]" />
                          ) : isRepeat ? (
                            <Repeat className="h-3 w-3 shrink-0 text-[#FCD34D]" />
                          ) : (
                            <BoxIcon className="h-3 w-3 shrink-0 text-[#60A5FA]" />
                          )}
                          <span className="truncate font-mono-cad text-[11px] font-medium">
                            {title}
                          </span>
                          {isVoidPart && (
                            <span className="shrink-0 border border-orange-500/60 bg-orange-500/20 px-1 font-mono-cad text-[9px] text-orange-300">
                              VOID
                            </span>
                          )}
                          <span className="ml-auto shrink-0 font-mono-cad text-[9px] uppercase text-[#9CA3AF]">
                            {badge}
                          </span>
                        </button>

                        <button
                          type="button"
                          aria-label={`Delete ${title}`}
                          onClick={() => handleDeletePartAtPath(node.path)}
                          className="p-0.5 text-[#6B7280] hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Selected Part Form */}
            <div className="border-t border-[#2A2F38] pt-3">
              {selectedItem && effectiveSelectedPath ? (
                <PartEditorForm
                  spec={draftSpec}
                  item={selectedItem}
                  partPath={effectiveSelectedPath}
                  language={language}
                  unitMode={unitMode}
                  builderMode={freePartsMode}
                  scopeValues={preview.scopeValues}
                  partDiagnostics={selectedPartDiagnostics}
                  onChangeItem={handleUpdateSelectedItem}
                  onAddChildPart={handleAddChildPart}
                  onSwitchToExpert={() => setBuilderMode('expert')}
                />
              ) : (
                <p className="border border-[#2A2F38] bg-[#0E1013] p-3 text-center text-xs text-[#9CA3AF]">
                  {translate(language, 'builder.parts.selectHint')}
                </p>
              )}
            </div>
          </div>
        )}

        {activeTab === 'params' && (
          <ParamsAndLogicTab
            spec={draftSpec}
            language={language}
            unitMode={unitMode}
            builderMode={freePartsMode}
            scopeValues={preview.scopeValues}
            onChangeSpec={handleFreePartsChangeDraftSpec}
          />
        )}

        {activeTab === 'materials' && (
          <MaterialsAndSymbolicTab
            spec={draftSpec}
            language={language}
            unitMode={unitMode}
            scopeValues={preview.scopeValues}
            onChangeSpec={handleFreePartsChangeDraftSpec}
          />
        )}

        {activeTab === 'meta' && (
          <div className="space-y-4" data-testid="builder-meta-tab">
            <section className="space-y-2">
              <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                {translate(language, 'builder.meta.title')}
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <label className="col-span-2 flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    {translate(language, 'builder.meta.name')}
                  </span>
                  <input
                    type="text"
                    data-testid="builder-meta-name"
                    value={draftSpec.label[language]}
                    onChange={(e) => {
                      const val = e.target.value;
                      let nextId = draftSpec.id;
                      const canAutoId =
                        !isSavedSpec &&
                        !manualIdLocked &&
                        (draftSpec.id.startsWith('custom_mueble') ||
                          draftSpec.id === lastAutoIdRef.current);
                      if (canAutoId && val.trim().length > 0) {
                        const existingIds = new Set(savedSpecs.map((s) => s.id));
                        const slug = generateUniqueCustomTemplateId(
                          toSnakeCaseIdentifier(val, 'custom_mueble'),
                          existingIds
                        );
                        nextId = slug;
                        lastAutoIdRef.current = slug;
                      }
                      onChangeDraftSpec({
                        ...draftSpec,
                        id: nextId,
                        label: { es: val, en: val },
                      });
                    }}
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Ambiente</span>
                  <select
                    value={draftSpec.environment ?? 'hogar'}
                    onChange={(e) =>
                      onChangeDraftSpec({
                        ...draftSpec,
                        environment: e.target.value as TemplateEnvironment,
                      })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                  >
                    {TEMPLATE_ENVIRONMENTS.map((env) => (
                      <option key={env.id} value={env.id}>
                        {env.label[language]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-0.5">
                  <span
                    title="BuiltInCategory"
                    className="font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.categoryLabel')}
                  </span>
                  <select
                    value={draftSpec.defaultCategory}
                    title={draftSpec.defaultCategory}
                    onChange={(e) =>
                      onChangeDraftSpec({
                        ...draftSpec,
                        defaultCategory: e.target.value as RevitCategoryId,
                      })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                  >
                    {REVIT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {getRevitCategoryLabel(cat, language)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="col-span-2 flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    {translate(language, 'builder.meta.description')}
                  </span>
                  <input
                    type="text"
                    data-testid="builder-meta-description"
                    value={draftSpec.description[language]}
                    onChange={(e) => {
                      const val = e.target.value;
                      onChangeDraftSpec({
                        ...draftSpec,
                        description: { es: val, en: val },
                      });
                    }}
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB]"
                  />
                </label>

                {/* Collapsible Technical ID & Second Language */}
                <details
                  data-testid="builder-meta-advanced-details"
                  className="col-span-2 border border-[#2A2F38] bg-[#0E1013]/60 p-2 text-[10px] text-[#9CA3AF]"
                >
                  <summary
                    data-testid="builder-meta-advanced-summary"
                    className="flex cursor-pointer select-none items-center justify-between gap-2 font-mono-cad text-[10px] text-[#9CA3AF] hover:text-[#E5E7EB]"
                  >
                    <span>{translate(language, 'builder.meta.advancedToggle')}</span>
                    <span className="truncate font-mono-cad text-[10px] text-[#60A5FA]">
                      {draftSpec.id}
                    </span>
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="col-span-2 flex flex-col gap-0.5">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Template ID</span>
                      <input
                        type="text"
                        data-testid="builder-meta-id"
                        value={draftSpec.id}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        onChange={(e) => {
                          setManualIdLocked(true);
                          lastAutoIdRef.current = null;
                          onChangeDraftSpec({ ...draftSpec, id: e.target.value });
                        }}
                        className="border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB]"
                      />
                    </label>
                    <label className="col-span-2 flex flex-col gap-0.5">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'builder.meta.otherLangName')}
                      </span>
                      <input
                        type="text"
                        data-testid={`builder-meta-label-${otherLang}`}
                        value={draftSpec.label[otherLang]}
                        onChange={(e) =>
                          onChangeDraftSpec({
                            ...draftSpec,
                            label: { ...draftSpec.label, [otherLang]: e.target.value },
                          })
                        }
                        className="border border-[#2A2F38] bg-[#141619] px-2 py-1 text-xs text-[#E5E7EB]"
                      />
                    </label>
                    <label className="col-span-2 flex flex-col gap-0.5">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'builder.meta.otherLangDesc')}
                      </span>
                      <input
                        type="text"
                        value={draftSpec.description[otherLang]}
                        onChange={(e) =>
                          onChangeDraftSpec({
                            ...draftSpec,
                            description: { ...draftSpec.description, [otherLang]: e.target.value },
                          })
                        }
                        className="border border-[#2A2F38] bg-[#141619] px-2 py-1 text-xs text-[#E5E7EB]"
                      />
                    </label>
                  </div>
                </details>
              </div>

              {!isSimpleMode && (
                <FormulaInput
                  label="BIM Type Name (supports ${var})"
                  value={draftSpec.identity?.typeName ?? ''}
                  mode="template"
                  allowEmpty
                  onChangeText={(typeName) =>
                    onChangeDraftSpec({
                      ...draftSpec,
                      identity: {
                        ...(draftSpec.identity ?? {}),
                        typeName: typeName || undefined,
                      },
                    })
                  }
                  scopeIds={metaScope.scopeIds}
                  suggestions={metaScope.suggestions}
                  scopeValues={preview.scopeValues}
                  compact
                />
              )}
            </section>

            {/* Raw CustomTemplateSpecV1 JSON Editor (Expert Mode only) */}
            {!isSimpleMode && (
              <section className="space-y-2 border-t border-[#2A2F38] pt-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {translate(language, 'builder.meta.rawJsonTitle')}
                  </h3>
                  <button
                    type="button"
                    data-testid="builder-apply-json-btn"
                    onClick={handleApplyRawJson}
                    className="border border-[#2563EB] bg-[#2563EB]/20 px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:bg-[#2563EB]/35"
                  >
                    {translate(language, 'builder.meta.applyJson')}
                  </button>
                </div>
                <textarea
                  data-testid="builder-raw-json"
                  rows={12}
                  value={rawJsonText}
                  spellCheck={false}
                  onChange={(e) => setRawJsonText(e.target.value)}
                  className="w-full resize-y border border-[#2A2F38] bg-[#0E1013] p-2 font-mono-cad text-[10px] leading-relaxed text-[#D1D5DB] focus:border-[#2563EB] focus:outline-none"
                />
                {rawJsonError && (
                  <p
                    role="alert"
                    data-testid="builder-raw-json-error"
                    className="border border-[#EF4444]/60 bg-[#1F1215] p-2 font-mono-cad text-[10px] text-[#FCA5A5]"
                  >
                    {rawJsonError}
                  </p>
                )}
              </section>
            )}
          </div>
        )}
      </div>
        </>
      )}
    </aside>
  );
}
