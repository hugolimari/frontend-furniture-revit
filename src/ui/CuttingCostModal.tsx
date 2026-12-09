import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Layers,
  Lock,
  PenTool,
  Plus,
  RotateCcw,
  Scissors,
  Settings2,
  Trash2,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import {
  clampKerfMm,
  clampSheetDimMm,
  clampTrimMm,
  clampWastePct,
  CommercialSheetSpec,
  computeNestingPlan,
  EdgeBandThickness,
  estimateNestingCost,
  exportNestingCsv,
  exportNestingSvg,
  getHardwareLabel,
  getHardwareUnitLabel,
  HardwareItemKind,
  Language,
  ModelIR,
  NestingAlgorithm,
  NestingConfig,
  ParamValue,
  PlacedPiece,
  PricingConfig,
  resolvePlacedPieceEdges,
  sanitizeOverheadPct,
  sanitizeUnitPrice,
  SUPPORTED_CURRENCIES,
} from '../core';
import { translate } from '../i18n/strings';
import { downloadTextFile } from '../services/exporter';
import { StoredCuttingStudioState } from '../services/nestingStorage';

type CuttingModalTab = 'layout' | 'materials' | 'budget';

interface CuttingCostModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: ModelIR;
  resolvedParams: Record<string, ParamValue>;
  language: Language;
  studioState: StoredCuttingStudioState;
  onChangeStudioState: (
    updater: (prev: StoredCuttingStudioState) => StoredCuttingStudioState
  ) => void;
  onResetStudioState: () => void;
  onApplyUnitCostToBim?: (totalCost: number) => void;
}

function formatMoney(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

function formatEdgeShort(band: EdgeBandThickness | null): string {
  return band ?? '—';
}

export function CuttingCostModal({
  isOpen,
  onClose,
  model,
  resolvedParams,
  language,
  studioState,
  onChangeStudioState,
  onResetStudioState,
  onApplyUnitCostToBim,
}: CuttingCostModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [activeTab, setActiveTab] = useState<CuttingModalTab>('layout');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>('');
  const [selectedSheetIndex, setSelectedSheetIndex] = useState<number>(0);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [showCatalogEditor, setShowCatalogEditor] = useState(false);
  const [customSheetName, setCustomSheetName] = useState('');
  const [customSheetLen, setCustomSheetLen] = useState('2440');
  const [customSheetWid, setCustomSheetWid] = useState('1220');
  const [bimApplied, setBimApplied] = useState(false);

  // Lazy computation while modal is open
  const plan = useMemo(() => {
    if (!isOpen) return null;
    return computeNestingPlan(model, studioState.nesting, resolvedParams);
  }, [isOpen, model, studioState.nesting, resolvedParams]);

  const estimate = useMemo(() => {
    if (!plan) return null;
    return estimateNestingCost(plan, studioState.pricing, language);
  }, [plan, studioState.pricing, language]);

  // Synchronize selected group & sheet bounds when plan updates
  useEffect(() => {
    if (!plan || plan.groups.length === 0) {
      setSelectedGroupKey('');
      setSelectedSheetIndex(0);
      setSelectedPieceId(null);
      return;
    }
    const found = plan.groups.find((g) => g.groupKey === selectedGroupKey);
    const activeGroup = found ?? plan.groups[0];
    if (!found) {
      setSelectedGroupKey(activeGroup.groupKey);
      setSelectedSheetIndex(0);
      setSelectedPieceId(null);
    } else if (selectedSheetIndex >= activeGroup.sheets.length) {
      setSelectedSheetIndex(Math.max(0, activeGroup.sheets.length - 1));
      setSelectedPieceId(null);
    }
  }, [plan, selectedGroupKey, selectedSheetIndex]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setBimApplied(false);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const updateNesting = (updater: (prev: NestingConfig) => NestingConfig) => {
    onChangeStudioState((prev) => ({
      ...prev,
      nesting: updater(prev.nesting),
    }));
  };

  const updatePricing = (updater: (prev: PricingConfig) => PricingConfig) => {
    setBimApplied(false);
    onChangeStudioState((prev) => ({
      ...prev,
      pricing: updater(prev.pricing),
    }));
  };

  const activeGroup = useMemo(() => {
    if (!plan || plan.groups.length === 0) return null;
    return plan.groups.find((g) => g.groupKey === selectedGroupKey) ?? plan.groups[0];
  }, [plan, selectedGroupKey]);

  const activeSheet = useMemo(() => {
    if (!activeGroup || activeGroup.sheets.length === 0) return null;
    const safeIdx = Math.min(selectedSheetIndex, activeGroup.sheets.length - 1);
    return activeGroup.sheets[safeIdx] ?? null;
  }, [activeGroup, selectedSheetIndex]);

  const selectedPiece: PlacedPiece | null = useMemo(() => {
    if (!activeSheet || !selectedPieceId) return null;
    return activeSheet.placements.find((p) => p.pieceId === selectedPieceId) ?? null;
  }, [activeSheet, selectedPieceId]);

  const handleToggleMaterialGrain = (materialId: string, currentLocked: boolean) => {
    updateNesting((prev) => ({
      ...prev,
      respectGrainByMaterial: {
        ...(prev.respectGrainByMaterial ?? {}),
        [materialId]: !currentLocked,
      },
    }));
  };

  const handleUpdateCatalogSheetDim = (
    sheetId: string,
    field: 'lengthMm' | 'widthMm',
    rawVal: string
  ) => {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    updateNesting((prev) => ({
      ...prev,
      sheetCatalog: prev.sheetCatalog.map((s) => {
        if (s.id !== sheetId) return s;
        const nextLen =
          field === 'lengthMm' ? clampSheetDimMm(parsed, s.lengthMm) : s.lengthMm;
        const nextWid =
          field === 'widthMm' ? clampSheetDimMm(parsed, s.widthMm) : s.widthMm;
        return {
          ...s,
          lengthMm: nextLen,
          widthMm: nextWid,
        };
      }),
    }));
  };

  const handleAddCustomSheet = () => {
    const lengthMm = clampSheetDimMm(Number(customSheetLen), 2440);
    const widthMm = clampSheetDimMm(Number(customSheetWid), 1220);
    const trimmedName = customSheetName.trim() || `${lengthMm} × ${widthMm} mm`;
    const newId = `sheet_custom_${Date.now().toString(36)}_${lengthMm}x${widthMm}`;
    const newSpec: CommercialSheetSpec = {
      id: newId,
      name: { es: trimmedName, en: trimmedName },
      lengthMm,
      widthMm,
      isCustom: true,
    };
    updateNesting((prev) => ({
      ...prev,
      sheetCatalog: [...prev.sheetCatalog, newSpec],
      defaultSheetId: newId,
    }));
    setCustomSheetName('');
  };

  const handleRemoveCustomSheet = (sheetId: string) => {
    updateNesting((prev) => {
      const nextCatalog = prev.sheetCatalog.filter((s) => s.id !== sheetId);
      if (nextCatalog.length === 0) return prev;
      const nextDefault =
        prev.defaultSheetId === sheetId ? nextCatalog[0].id : prev.defaultSheetId;
      const nextByGroup: Record<string, string> = {};
      for (const [gk, sid] of Object.entries(prev.sheetIdByGroupKey ?? {})) {
        if (sid !== sheetId) nextByGroup[gk] = sid;
      }
      return {
        ...prev,
        sheetCatalog: nextCatalog,
        defaultSheetId: nextDefault,
        sheetIdByGroupKey: nextByGroup,
      };
    });
  };

  const handleExportCsv = () => {
    if (!plan || !estimate) return;
    const csv = exportNestingCsv(plan, estimate, language);
    downloadTextFile(`${model.templateId}_corte_costos.csv`, 'text/csv;charset=utf-8', csv);
  };

  const handleExportSvg = (singleSheetOnly: boolean) => {
    if (!plan) return;
    const svg = exportNestingSvg(plan, {
      language,
      ...(singleSheetOnly && activeGroup && activeSheet
        ? { groupKey: activeGroup.groupKey, sheetIndex: activeSheet.sheetIndex }
        : {}),
    });
    const suffix =
      singleSheetOnly && activeSheet ? `_plancha_${activeSheet.sheetIndex + 1}` : '_plano_corte';
    downloadTextFile(
      `${model.templateId}${suffix}.svg`,
      'image/svg+xml;charset=utf-8',
      svg
    );
  };

  const handleApplyToBim = () => {
    if (!estimate || !onApplyUnitCostToBim) return;
    onApplyUnitCostToBim(estimate.grandTotal);
    setBimApplied(true);
  };

  // Interactive SVG geometry scale
  const svgDrawW = 760;
  const svgPadX = 20;
  const svgPadY = 20;
  const svgScale = activeSheet ? svgDrawW / activeSheet.sheetSpec.lengthMm : 1;
  const svgDrawH = activeSheet ? activeSheet.sheetSpec.widthMm * svgScale : 320;
  const svgViewW = svgDrawW + svgPadX * 2;
  const svgViewH = svgDrawH + svgPadY * 2;

  return (
    <dialog
      ref={dialogRef}
      data-testid="cutting-cost-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="cutting-cost-modal-title"
      onClose={onClose}
      className="m-auto max-h-[92vh] w-[min(1120px,96vw)] overflow-hidden border border-[#2A2F38] bg-[#141619] p-0 text-[#E5E7EB] open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Scissors className="h-4 w-4 shrink-0 text-[#60A5FA]" />
            <h1 id="cutting-cost-modal-title" className="font-mono-cad truncate text-sm font-semibold">
              {translate(language, 'cutting.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            {model.typeName} · {translate(language, 'cutting.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="cutting-export-csv-btn"
            onClick={handleExportCsv}
            disabled={!plan}
            className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-45"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#60A5FA]" />
            {translate(language, 'cutting.exportCsv')}
          </button>

          <button
            type="button"
            data-testid="cutting-export-svg-all-btn"
            onClick={() => handleExportSvg(false)}
            disabled={!plan || plan.totalSheets === 0}
            className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-2.5 py-1.5 font-mono-cad text-[11px] font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-45"
          >
            <Download className="h-3.5 w-3.5" />
            {translate(language, 'cutting.exportSvgAll')}
          </button>

          <button
            type="button"
            onClick={onResetStudioState}
            title={translate(language, 'cutting.resetDefaults')}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1.5 font-mono-cad text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{translate(language, 'cutting.resetDefaults')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={translate(language, 'cutting.close')}
            className="border border-[#2A2F38] bg-[#0E1013] p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      {plan && estimate && (
        <div className="grid grid-cols-2 gap-px border-b border-[#2A2F38] bg-[#2A2F38] sm:grid-cols-3 lg:grid-cols-6">
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.sheets')}
            </span>
            <strong data-testid="kpi-total-sheets" className="font-mono-cad text-sm text-[#E5E7EB]">
              {plan.totalSheets}
            </strong>
          </div>
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.pieces')}
            </span>
            <strong data-testid="kpi-total-pieces" className="font-mono-cad text-sm text-[#E5E7EB]">
              {plan.totalPlacedPieces}/{plan.totalPanelPieces}
            </strong>
          </div>
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.yield')}
            </span>
            <strong data-testid="kpi-yield-pct" className="font-mono-cad text-sm text-[#4ADE80]">
              {plan.overallUtilizationPct.toFixed(1)}%
            </strong>
          </div>
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.waste')}
            </span>
            <strong data-testid="kpi-waste-pct" className="font-mono-cad text-sm text-[#FBBF24]">
              {plan.overallWastePct.toFixed(1)}%
            </strong>
          </div>
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.edgeBand')}
            </span>
            <strong data-testid="kpi-edge-meters" className="font-mono-cad text-sm text-[#93C5FD]">
              {plan.edgeBanding.totalGrossMeters.toFixed(2)} m
            </strong>
          </div>
          <div className="bg-[#0E1013] px-3 py-2">
            <span className="block text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'cutting.kpi.totalCost')}
            </span>
            <strong data-testid="kpi-grand-total" className="font-mono-cad text-sm text-[#60A5FA]">
              {formatMoney(estimate.grandTotal, estimate.currency)}
            </strong>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-[#2A2F38] bg-[#141619] px-4">
        {(
          [
            { id: 'layout', key: 'cutting.tab.layout', Icon: Layers },
            { id: 'materials', key: 'cutting.tab.materials', Icon: Wrench },
            { id: 'budget', key: 'cutting.tab.budget', Icon: Calculator },
          ] as const
        ).map(({ id, key, Icon }, idx) => (
          <button
            key={id}
            type="button"
            autoFocus={idx === 0}
            data-testid={`cutting-tab-${id}`}
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 border-b-2 px-3 py-2 font-mono-cad text-xs transition-colors ${
              activeTab === id
                ? 'border-[#2563EB] text-[#E5E7EB]'
                : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {translate(language, key)}
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {plan && estimate && activeTab === 'layout' && (
          <div className="space-y-3">
            {/* Cutting Parameters Bar */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <div className="lg:col-span-2">
                  <label
                    htmlFor="cutting-sheet-select"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.sheetFormat')}
                  </label>
                  <div className="mt-1 flex gap-1.5">
                    <select
                      id="cutting-sheet-select"
                      value={studioState.nesting.defaultSheetId}
                      onChange={(e) =>
                        updateNesting((prev) => ({
                          ...prev,
                          defaultSheetId: e.target.value,
                        }))
                      }
                      className="min-w-0 flex-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                    >
                      {studioState.nesting.sheetCatalog.map((sheet) => (
                        <option key={sheet.id} value={sheet.id}>
                          {sheet.name[language]} ({sheet.lengthMm}×{sheet.widthMm})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-testid="toggle-catalog-editor-btn"
                      aria-expanded={showCatalogEditor}
                      onClick={() => setShowCatalogEditor((v) => !v)}
                      title={translate(language, 'cutting.editCatalog')}
                      className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[11px] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cutting-kerf-input"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.kerfLabel')}
                  </label>
                  <input
                    id="cutting-kerf-input"
                    type="number"
                    min={0}
                    max={20}
                    step={0.5}
                    value={studioState.nesting.kerfMm}
                    onChange={(e) =>
                      updateNesting((prev) => ({
                        ...prev,
                        kerfMm: clampKerfMm(Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cutting-trim-input"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.trimLabel')}
                  </label>
                  <input
                    id="cutting-trim-input"
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={studioState.nesting.trimMm}
                    onChange={(e) =>
                      updateNesting((prev) => ({
                        ...prev,
                        trimMm: clampTrimMm(Number(e.target.value)),
                      }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cutting-algorithm-select"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.algorithmLabel')}
                  </label>
                  <select
                    id="cutting-algorithm-select"
                    value={studioState.nesting.algorithm}
                    onChange={(e) =>
                      updateNesting((prev) => ({
                        ...prev,
                        algorithm: e.target.value as NestingAlgorithm,
                      }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value="maxrects">
                      {translate(language, 'cutting.algorithm.maxrects')}
                    </option>
                    <option value="guillotine">
                      {translate(language, 'cutting.algorithm.guillotine')}
                    </option>
                  </select>
                </div>
              </div>

              {/* Editable Sheet Catalog Drawer */}
              {showCatalogEditor && (
                <div
                  data-testid="sheet-catalog-editor"
                  className="mt-3 space-y-2.5 border-t border-[#2A2F38] pt-3"
                >
                  <h2 className="font-mono-cad text-[11px] font-semibold text-[#93C5FD]">
                    {translate(language, 'cutting.editCatalog')}
                  </h2>

                  <div className="space-y-1.5">
                    {studioState.nesting.sheetCatalog.map((sheet) => (
                      <div
                        key={sheet.id}
                        className="flex flex-wrap items-center gap-2 border border-[#2A2F38] bg-[#141619] px-2.5 py-1.5 text-xs"
                      >
                        <span className="min-w-[160px] flex-1 font-mono-cad text-[11px] text-[#E5E7EB]">
                          {sheet.name[language]}
                        </span>
                        <label className="flex items-center gap-1 font-mono-cad text-[10px] text-[#9CA3AF]">
                          L:
                          <input
                            type="number"
                            min={300}
                            max={6000}
                            step={10}
                            value={sheet.lengthMm}
                            onChange={(e) =>
                              handleUpdateCatalogSheetDim(sheet.id, 'lengthMm', e.target.value)
                            }
                            className="w-20 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 text-xs text-[#E5E7EB]"
                          />
                        </label>
                        <label className="flex items-center gap-1 font-mono-cad text-[10px] text-[#9CA3AF]">
                          A:
                          <input
                            type="number"
                            min={300}
                            max={6000}
                            step={10}
                            value={sheet.widthMm}
                            onChange={(e) =>
                              handleUpdateCatalogSheetDim(sheet.id, 'widthMm', e.target.value)
                            }
                            className="w-20 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 text-xs text-[#E5E7EB]"
                          />
                        </label>
                        {sheet.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomSheet(sheet.id)}
                            aria-label={translate(language, 'cutting.removeSheetBtn')}
                            className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#FCA5A5] hover:border-[#EF4444]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-end gap-2 border border-dashed border-[#2A2F38] bg-[#141619]/60 p-2">
                    <div className="min-w-[140px] flex-1">
                      <label
                        htmlFor="custom-sheet-name"
                        className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                      >
                        {translate(language, 'cutting.customSheetName')}
                      </label>
                      <input
                        id="custom-sheet-name"
                        type="text"
                        value={customSheetName}
                        placeholder="MDF 2500×1250"
                        onChange={(e) => setCustomSheetName(e.target.value)}
                        className="mt-0.5 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="custom-sheet-length"
                        className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                      >
                        {translate(language, 'cutting.customSheetLength')}
                      </label>
                      <input
                        id="custom-sheet-length"
                        type="number"
                        min={300}
                        max={6000}
                        step={10}
                        value={customSheetLen}
                        onChange={(e) => setCustomSheetLen(e.target.value)}
                        className="mt-0.5 w-24 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="custom-sheet-width"
                        className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                      >
                        {translate(language, 'cutting.customSheetWidth')}
                      </label>
                      <input
                        id="custom-sheet-width"
                        type="number"
                        min={300}
                        max={6000}
                        step={10}
                        value={customSheetWid}
                        onChange={(e) => setCustomSheetWid(e.target.value)}
                        className="mt-0.5 w-24 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB]"
                      />
                    </div>
                    <button
                      type="button"
                      data-testid="add-custom-sheet-btn"
                      onClick={handleAddCustomSheet}
                      className="flex items-center gap-1 border border-[#2563EB] bg-[#2563EB] px-2.5 py-1 font-mono-cad text-xs text-white hover:bg-[#1D4ED8]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {translate(language, 'cutting.addSheetBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {plan.groups.length === 0 ? (
              <div className="border border-[#2A2F38] bg-[#0E1013] p-6 text-center text-xs text-[#9CA3AF]">
                {translate(language, 'cutting.noPanels')}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {/* Left Column: Material + Thickness Groups */}
                <div className="space-y-2 lg:col-span-4">
                  <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {translate(language, 'cutting.groupsTitle')}
                  </h2>

                  <div className="space-y-1.5">
                    {plan.groups.map((grp) => {
                      const isSelected = activeGroup?.groupKey === grp.groupKey;
                      const [r, g, b] = grp.materialRgb;
                      return (
                        <div
                          key={grp.groupKey}
                          data-testid={`nesting-group-${grp.groupKey}`}
                          className={`border p-2.5 transition-colors ${
                            isSelected
                              ? 'border-[#2563EB] bg-[#2563EB]/10'
                              : 'border-[#2A2F38] bg-[#0E1013] hover:border-[#4B5563]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedGroupKey(grp.groupKey);
                              setSelectedSheetIndex(0);
                              setSelectedPieceId(null);
                            }}
                            className="w-full text-left"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="h-3 w-3 shrink-0 border border-white/25"
                                  style={{ backgroundColor: `rgb(${r}, ${g}, ${b})` }}
                                />
                                <span className="truncate text-xs font-medium text-[#E5E7EB]">
                                  {grp.materialName}
                                </span>
                              </span>
                              <span className="font-mono-cad shrink-0 border border-[#2A2F38] bg-[#141619] px-1.5 py-0.5 text-[10px] text-[#93C5FD]">
                                {grp.thicknessMm} mm
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-mono-cad text-[11px] text-[#9CA3AF]">
                              <span>
                                {grp.sheetCount}{' '}
                                {language === 'es' ? 'plancha(s)' : 'sheet(s)'} · {grp.pieceCount}{' '}
                                {language === 'es' ? 'pzas' : 'pcs'}
                              </span>
                              <span className="text-[#4ADE80]">
                                {grp.utilizationPct.toFixed(1)}%
                              </span>
                            </div>
                          </button>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#2A2F38]/80 pt-2">
                            <button
                              type="button"
                              data-testid={`grain-toggle-${grp.materialId}`}
                              aria-pressed={grp.grainLocked}
                              onClick={() =>
                                handleToggleMaterialGrain(grp.materialId, grp.grainLocked)
                              }
                              className={`flex items-center gap-1 border px-1.5 py-0.5 font-mono-cad text-[10px] transition-colors ${
                                grp.grainLocked
                                  ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#FCD34D]'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF] hover:text-[#E5E7EB]'
                              }`}
                            >
                              {grp.grainLocked ? (
                                <Lock className="h-3 w-3" />
                              ) : (
                                <Unlock className="h-3 w-3" />
                              )}
                              {grp.grainLocked
                                ? translate(language, 'cutting.grainLocked')
                                : translate(language, 'cutting.grainFree')}
                            </button>

                            {grp.unplaced.length > 0 && (
                              <span className="inline-flex items-center gap-1 font-mono-cad text-[10px] text-[#FCA5A5]">
                                <AlertTriangle className="h-3 w-3" />
                                {grp.unplaced.length}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Interactive SVG Viewer & Piece Inspector */}
                <div className="space-y-2.5 lg:col-span-8">
                  {activeGroup && activeGroup.unplaced.length > 0 && (
                    <div
                      role="status"
                      data-testid="unplaced-warning-banner"
                      className="flex items-start gap-2 border border-[#F59E0B]/60 bg-[#F59E0B]/10 p-2.5 text-xs text-[#FDE68A]"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                      <div>
                        <p>
                          {translate(language, 'cutting.unplacedWarning', {
                            count: activeGroup.unplaced.length,
                            usable: `${activeGroup.sheetSpec.lengthMm - 2 * studioState.nesting.trimMm}×${
                              activeGroup.sheetSpec.widthMm - 2 * studioState.nesting.trimMm
                            } mm`,
                          })}
                        </p>
                        <p className="mt-1 font-mono-cad text-[10px] text-[#FCD34D]">
                          {activeGroup.unplaced
                            .map((u) => `${u.pieceId} (${u.lengthMm}×${u.widthMm} mm)`)
                            .join(', ')}
                        </p>
                      </div>
                    </div>
                  )}

                  {activeGroup && activeSheet && (
                    <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2">
                        <div className="font-mono-cad text-xs">
                          <span className="font-semibold text-[#E5E7EB]">
                            {activeGroup.materialName} ({activeGroup.thicknessMm} mm)
                          </span>
                          <span className="ml-2 text-[#9CA3AF]">
                            {activeSheet.sheetSpec.lengthMm}×{activeSheet.sheetSpec.widthMm} mm ·{' '}
                            <span className="text-[#4ADE80]">
                              {activeSheet.utilizationPct.toFixed(1)}%
                            </span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`${activeGroup.materialName} ${translate(language, 'cutting.sheetFormat')}`}
                            data-testid="active-group-sheet-select"
                            value={activeGroup.sheetSpec.id}
                            onChange={(e) => {
                              const nextSheetId = e.target.value;
                              const targetGroupKey = activeGroup.groupKey;
                              updateNesting((prev) => ({
                                ...prev,
                                sheetIdByGroupKey: {
                                  ...(prev.sheetIdByGroupKey ?? {}),
                                  [targetGroupKey]: nextSheetId,
                                },
                              }));
                            }}
                            className="border border-[#2A2F38] bg-[#141619] px-1.5 py-1 font-mono-cad text-[10px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                          >
                            {studioState.nesting.sheetCatalog.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.lengthMm}×{s.widthMm} mm
                              </option>
                            ))}
                          </select>

                          {activeGroup.sheetCount > 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={selectedSheetIndex <= 0}
                                onClick={() => {
                                  setSelectedSheetIndex((idx) => Math.max(0, idx - 1));
                                  setSelectedPieceId(null);
                                }}
                                aria-label={translate(language, 'cutting.prevSheet')}
                                className="border border-[#2A2F38] bg-[#141619] p-1 text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-35"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </button>
                              <span className="font-mono-cad px-1.5 text-[11px] text-[#D1D5DB]">
                                {translate(language, 'cutting.sheetCounter', {
                                  current: activeSheet.sheetIndex + 1,
                                  total: activeGroup.sheetCount,
                                })}
                              </span>
                              <button
                                type="button"
                                disabled={selectedSheetIndex >= activeGroup.sheetCount - 1}
                                onClick={() => {
                                  setSelectedSheetIndex((idx) =>
                                    Math.min(activeGroup.sheetCount - 1, idx + 1)
                                  );
                                  setSelectedPieceId(null);
                                }}
                                aria-label={translate(language, 'cutting.nextSheet')}
                                className="border border-[#2A2F38] bg-[#141619] p-1 text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-35"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            data-testid="cutting-export-svg-sheet-btn"
                            onClick={() => handleExportSvg(true)}
                            className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[11px] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
                          >
                            <PenTool className="h-3 w-3" />
                            {translate(language, 'cutting.exportSvgSheet')}
                          </button>
                        </div>
                      </div>

                      {/* Interactive SVG Board */}
                      <div className="mt-2.5 overflow-x-auto bg-[#0A0C10] p-1">
                        <svg
                          data-testid="cutting-svg-viewer"
                          viewBox={`0 0 ${svgViewW} ${Math.ceil(svgViewH)}`}
                          className="h-auto w-full select-none"
                          role="img"
                          aria-label={`${activeGroup.materialName} ${activeSheet.sheetSpec.lengthMm}x${activeSheet.sheetSpec.widthMm}mm`}
                        >
                          {/* Commercial sheet outer boundary */}
                          <rect
                            x={svgPadX}
                            y={svgPadY}
                            width={svgDrawW}
                            height={svgDrawH}
                            fill="#141820"
                            stroke="#6B7280"
                            strokeWidth={1.5}
                          />

                          {/* Usable inner area after perimeter trim */}
                          <rect
                            x={svgPadX + activeSheet.usableXMinMm * svgScale}
                            y={svgPadY + activeSheet.usableYMinMm * svgScale}
                            width={activeSheet.usableLengthMm * svgScale}
                            height={activeSheet.usableWidthMm * svgScale}
                            fill="#0F131A"
                            stroke="#3B82F6"
                            strokeWidth={0.9}
                            strokeDasharray="5 3"
                          />

                          {/* Placed pieces */}
                          {activeSheet.placements.map((p) => {
                            const px = svgPadX + p.xMm * svgScale;
                            const py =
                              svgPadY +
                              (activeSheet.sheetSpec.widthMm - p.yMm - p.placedWidthMm) * svgScale;
                            const pw = p.placedLengthMm * svgScale;
                            const ph = p.placedWidthMm * svgScale;
                            const isPieceSelected = selectedPieceId === p.pieceId;
                            const [r, g, b] = activeGroup.materialRgb;
                            const edges = resolvePlacedPieceEdges(p);
                            const showName = pw >= 48 && ph >= 24;
                            const showDim = pw >= 34 && ph >= 14;

                            return (
                              <g
                                key={p.pieceId}
                                data-testid={`svg-piece-${p.pieceId}`}
                                role="button"
                                tabIndex={0}
                                onClick={() => setSelectedPieceId(p.pieceId)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedPieceId(p.pieceId);
                                  }
                                }}
                                className="cursor-pointer focus:outline-none"
                              >
                                <title>
                                  {`${p.pieceId} · ${p.placedLengthMm}×${p.placedWidthMm} mm @ (${p.xMm}, ${p.yMm}) mm${
                                    p.rotated ? ' [90°]' : ''
                                  }`}
                                </title>
                                <rect
                                  x={px}
                                  y={py}
                                  width={pw}
                                  height={ph}
                                  fill={
                                    isPieceSelected
                                      ? 'rgba(37, 99, 235, 0.42)'
                                      : `rgba(${r}, ${g}, ${b}, 0.28)`
                                  }
                                  stroke={isPieceSelected ? '#60A5FA' : '#E5E7EB'}
                                  strokeWidth={isPieceSelected ? 2 : 0.9}
                                />

                                {/* Edge banding indicators */}
                                {edges.bottom && (
                                  <line
                                    x1={px}
                                    y1={py + ph}
                                    x2={px + pw}
                                    y2={py + ph}
                                    stroke={edges.bottom === '2mm' ? '#F59E0B' : '#38BDF8'}
                                    strokeWidth={edges.bottom === '2mm' ? 2.6 : 1.4}
                                    strokeDasharray={edges.bottom === '2mm' ? undefined : '4 2'}
                                  />
                                )}
                                {edges.top && (
                                  <line
                                    x1={px}
                                    y1={py}
                                    x2={px + pw}
                                    y2={py}
                                    stroke={edges.top === '2mm' ? '#F59E0B' : '#38BDF8'}
                                    strokeWidth={edges.top === '2mm' ? 2.6 : 1.4}
                                    strokeDasharray={edges.top === '2mm' ? undefined : '4 2'}
                                  />
                                )}
                                {edges.left && (
                                  <line
                                    x1={px}
                                    y1={py}
                                    x2={px}
                                    y2={py + ph}
                                    stroke={edges.left === '2mm' ? '#F59E0B' : '#38BDF8'}
                                    strokeWidth={edges.left === '2mm' ? 2.6 : 1.4}
                                    strokeDasharray={edges.left === '2mm' ? undefined : '4 2'}
                                  />
                                )}
                                {edges.right && (
                                  <line
                                    x1={px + pw}
                                    y1={py}
                                    x2={px + pw}
                                    y2={py + ph}
                                    stroke={edges.right === '2mm' ? '#F59E0B' : '#38BDF8'}
                                    strokeWidth={edges.right === '2mm' ? 2.6 : 1.4}
                                    strokeDasharray={edges.right === '2mm' ? undefined : '4 2'}
                                  />
                                )}

                                {showName && (
                                  <text
                                    x={px + pw * 0.5}
                                    y={py + ph * 0.5 - 3}
                                    textAnchor="middle"
                                    fill="#F9FAFB"
                                    fontSize={9.5}
                                    fontFamily="ui-monospace, Consolas, monospace"
                                    pointerEvents="none"
                                  >
                                    {p.pieceId.slice(0, 18)}
                                  </text>
                                )}
                                {showDim && (
                                  <text
                                    x={px + pw * 0.5}
                                    y={py + ph * 0.5 + (showName ? 9 : 3)}
                                    textAnchor="middle"
                                    fill="#93C5FD"
                                    fontSize={8.5}
                                    fontFamily="ui-monospace, Consolas, monospace"
                                    pointerEvents="none"
                                  >
                                    {p.placedLengthMm}×{p.placedWidthMm}
                                    {p.rotated ? ' ↻' : ''}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </svg>
                      </div>

                      <p className="mt-1.5 font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'cutting.edgeLegend')}
                      </p>

                      {/* Selected Piece Inspector */}
                      <div
                        data-testid="cutting-piece-inspector"
                        className="mt-2.5 border border-[#2A2F38] bg-[#141619] px-3 py-2 text-xs"
                      >
                        {selectedPiece ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono-cad text-[11px]">
                            <strong className="text-[#93C5FD]">{selectedPiece.pieceId}</strong>
                            <span>
                              {translate(language, 'cutting.pieceCoords')}:{' '}
                              <span className="text-[#E5E7EB]">
                                ({selectedPiece.xMm}, {selectedPiece.yMm}) mm
                              </span>
                            </span>
                            <span>
                              {translate(language, 'cutting.pieceDims')}:{' '}
                              <span className="text-[#E5E7EB]">
                                {selectedPiece.placedLengthMm}×{selectedPiece.placedWidthMm} mm
                              </span>
                            </span>
                            <span>
                              {translate(language, 'cutting.pieceRotation')}:{' '}
                              <span className="text-[#E5E7EB]">
                                {selectedPiece.rotated
                                  ? translate(language, 'cutting.rotatedYes')
                                  : translate(language, 'cutting.rotatedNo')}
                              </span>
                            </span>
                            <span>
                              {translate(language, 'cutting.pieceEdges')}:{' '}
                              <span className="text-[#FCD34D]">
                                {formatEdgeShort(selectedPiece.edgeBanding.length1)} /{' '}
                                {formatEdgeShort(selectedPiece.edgeBanding.length2)} /{' '}
                                {formatEdgeShort(selectedPiece.edgeBanding.width1)} /{' '}
                                {formatEdgeShort(selectedPiece.edgeBanding.width2)}
                              </span>
                            </span>
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#9CA3AF]">
                            {translate(language, 'cutting.pieceInspectorEmpty')}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Edge Banding & Hardware */}
        {plan && estimate && activeTab === 'materials' && (
          <div className="space-y-4">
            {/* Edge Banding Card */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                  {translate(language, 'cutting.edgeBandingTitle')}
                </h2>
                <label className="flex items-center gap-2 font-mono-cad text-[11px] text-[#9CA3AF]">
                  <span>{translate(language, 'cutting.edgeWastePct')}</span>
                  <input
                    id="cutting-edge-waste"
                    type="number"
                    min={0}
                    max={50}
                    step={1}
                    value={studioState.nesting.edgeBandWastePct}
                    onChange={(e) =>
                      updateNesting((prev) => ({
                        ...prev,
                        edgeBandWastePct: clampWastePct(Number(e.target.value)),
                      }))
                    }
                    className="w-16 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </label>
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="border border-[#2A2F38] bg-[#141619] p-2.5">
                  <span className="block font-mono-cad text-[10px] uppercase text-[#38BDF8]">
                    {translate(language, 'cutting.edgeThin045')}
                  </span>
                  <div className="mt-1 flex items-baseline justify-between font-mono-cad">
                    <span className="text-xs text-[#9CA3AF]">
                      {translate(language, 'cutting.edgeNet')}:{' '}
                      {plan.edgeBanding.thin045NetMeters.toFixed(2)} m
                    </span>
                    <strong data-testid="edge-045-gross" className="text-sm text-[#E5E7EB]">
                      {plan.edgeBanding.thin045GrossMeters.toFixed(2)} m
                    </strong>
                  </div>
                </div>

                <div className="border border-[#2A2F38] bg-[#141619] p-2.5">
                  <span className="block font-mono-cad text-[10px] uppercase text-[#F59E0B]">
                    {translate(language, 'cutting.edgeThick20')}
                  </span>
                  <div className="mt-1 flex items-baseline justify-between font-mono-cad">
                    <span className="text-xs text-[#9CA3AF]">
                      {translate(language, 'cutting.edgeNet')}:{' '}
                      {plan.edgeBanding.thick20NetMeters.toFixed(2)} m
                    </span>
                    <strong data-testid="edge-20-gross" className="text-sm text-[#E5E7EB]">
                      {plan.edgeBanding.thick20GrossMeters.toFixed(2)} m
                    </strong>
                  </div>
                </div>
              </div>

              {plan.edgeBanding.byMaterial.length === 0 ? (
                <p className="mt-2.5 text-xs text-[#9CA3AF]">
                  {translate(language, 'cutting.edgeNone')}
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono-cad text-xs">
                    <thead>
                      <tr className="border-b border-[#2A2F38] text-[10px] uppercase text-[#9CA3AF]">
                        <th className="py-1.5 pr-2">{translate(language, 'cutting.colMaterial')}</th>
                        <th className="px-2 py-1.5 text-right">0.45 mm ({translate(language, 'cutting.edgeNet')})</th>
                        <th className="px-2 py-1.5 text-right">0.45 mm ({translate(language, 'cutting.edgeGross')})</th>
                        <th className="px-2 py-1.5 text-right">2 mm ({translate(language, 'cutting.edgeNet')})</th>
                        <th className="pl-2 py-1.5 text-right">2 mm ({translate(language, 'cutting.edgeGross')})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.edgeBanding.byMaterial.map((m) => (
                        <tr key={m.materialId} className="border-b border-[#2A2F38]/60">
                          <td className="py-1.5 pr-2 text-[#E5E7EB]">{m.materialName}</td>
                          <td className="px-2 py-1.5 text-right text-[#9CA3AF]">
                            {m.thin045NetMeters.toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-right text-[#38BDF8]">
                            {m.thin045GrossMeters.toFixed(2)}
                          </td>
                          <td className="px-2 py-1.5 text-right text-[#9CA3AF]">
                            {m.thick20NetMeters.toFixed(2)}
                          </td>
                          <td className="pl-2 py-1.5 text-right text-[#F59E0B]">
                            {m.thick20GrossMeters.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Hardware Auto-Count Card */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                  {translate(language, 'cutting.hardwareTitle')}
                </h2>
                <span className="font-mono-cad text-[11px] text-[#9CA3AF]">
                  {translate(language, 'cutting.hardwareDoorsDrawers', {
                    doors: plan.hardware.doorCount,
                    drawers: plan.hardware.drawerCount,
                  })}
                </span>
              </div>

              {plan.hardware.items.length === 0 ? (
                <p className="mt-2.5 text-xs text-[#9CA3AF]">
                  {translate(language, 'cutting.hardwareEmpty')}
                </p>
              ) : (
                <div className="mt-2.5 overflow-x-auto">
                  <table
                    data-testid="hardware-summary-table"
                    className="w-full border-collapse text-left font-mono-cad text-xs"
                  >
                    <thead>
                      <tr className="border-b border-[#2A2F38] text-[10px] uppercase text-[#9CA3AF]">
                        <th className="py-1.5 pr-2">{translate(language, 'cutting.colItem')}</th>
                        <th className="px-2 py-1.5 text-right">{translate(language, 'cutting.colQty')}</th>
                        <th className="px-2 py-1.5">{translate(language, 'cutting.colUnit')}</th>
                        <th className="pl-2 py-1.5">{translate(language, 'cutting.colBasis')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.hardware.items.map((hw) => (
                        <tr
                          key={hw.kind}
                          data-testid={`hw-row-${hw.kind}`}
                          className="border-b border-[#2A2F38]/60"
                        >
                          <td className="py-1.5 pr-2 text-[#E5E7EB]">
                            {getHardwareLabel(hw.kind, language)}
                          </td>
                          <td className="px-2 py-1.5 text-right font-semibold text-[#60A5FA]">
                            {hw.quantity}
                          </td>
                          <td className="px-2 py-1.5 text-[#9CA3AF]">
                            {getHardwareUnitLabel(hw.unit, language)}
                          </td>
                          <td className="pl-2 py-1.5 text-[11px] text-[#9CA3AF]">
                            {hw.basis[language]}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Cost Estimator */}
        {plan && estimate && activeTab === 'budget' && (
          <div className="space-y-4">
            {/* Global Currency & Markup */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                  {translate(language, 'cutting.budgetTitle')}
                </h2>
                {onApplyUnitCostToBim && (
                  <button
                    type="button"
                    data-testid="apply-bim-cost-btn"
                    onClick={handleApplyToBim}
                    className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB]/15 px-2.5 py-1 font-mono-cad text-[11px] text-[#93C5FD] hover:bg-[#2563EB] hover:text-white"
                  >
                    {bimApplied && <Check className="h-3.5 w-3.5 text-[#4ADE80]" />}
                    {bimApplied
                      ? translate(language, 'cutting.appliedToBimCost')
                      : translate(language, 'cutting.applyToBimCost')}
                  </button>
                )}
              </div>

              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="budget-currency"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.currencyLabel')}
                  </label>
                  <select
                    id="budget-currency"
                    value={studioState.pricing.currency}
                    onChange={(e) =>
                      updatePricing((prev) => ({ ...prev, currency: e.target.value }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="budget-default-sheet-price"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.defaultSheetPrice')} ({studioState.pricing.currency})
                  </label>
                  <input
                    id="budget-default-sheet-price"
                    type="number"
                    min={0}
                    step={1}
                    value={studioState.pricing.defaultSheetPrice}
                    onChange={(e) =>
                      updatePricing((prev) => ({
                        ...prev,
                        defaultSheetPrice: sanitizeUnitPrice(
                          Number(e.target.value),
                          prev.defaultSheetPrice
                        ),
                      }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="budget-overhead-pct"
                    className="block font-mono-cad text-[10px] uppercase text-[#9CA3AF]"
                  >
                    {translate(language, 'cutting.overheadPctLabel')}
                  </label>
                  <input
                    id="budget-overhead-pct"
                    type="number"
                    min={0}
                    max={200}
                    step={1}
                    value={studioState.pricing.laborAndOverheadPct}
                    onChange={(e) =>
                      updatePricing((prev) => ({
                        ...prev,
                        laborAndOverheadPct: sanitizeOverheadPct(
                          Number(e.target.value),
                          prev.laborAndOverheadPct
                        ),
                      }))
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Editable Unit Price Table */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <h3 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                {translate(language, 'cutting.unitPricesTitle')}
              </h3>

              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full border-collapse text-left font-mono-cad text-xs">
                  <thead>
                    <tr className="border-b border-[#2A2F38] text-[10px] uppercase text-[#9CA3AF]">
                      <th className="py-1.5 pr-2">{translate(language, 'cutting.colItem')}</th>
                      <th className="px-2 py-1.5 text-right">{translate(language, 'cutting.colQty')}</th>
                      <th className="px-2 py-1.5">{translate(language, 'cutting.colUnit')}</th>
                      <th className="px-2 py-1.5 text-right">
                        {translate(language, 'cutting.colUnitPrice')} ({estimate.currency})
                      </th>
                      <th className="pl-2 py-1.5 text-right">
                        {translate(language, 'cutting.colSubtotal')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.groups.map((grp) => {
                      if (grp.sheetCount <= 0) return null;
                      const currentPrice =
                        grp.groupKey in studioState.pricing.sheetPriceByGroupKey
                          ? studioState.pricing.sheetPriceByGroupKey[grp.groupKey]
                          : studioState.pricing.defaultSheetPrice;
                      return (
                        <tr key={`sheet::${grp.groupKey}`} className="border-b border-[#2A2F38]/60">
                          <td className="py-1.5 pr-2 text-[#E5E7EB]">
                            {grp.materialName} ({grp.thicknessMm} mm · {grp.sheetSpec.lengthMm}×
                            {grp.sheetSpec.widthMm})
                          </td>
                          <td className="px-2 py-1.5 text-right">{grp.sheetCount}</td>
                          <td className="px-2 py-1.5 text-[#9CA3AF]">
                            {language === 'es' ? 'plancha' : 'sheet'}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              min={0}
                              step={0.5}
                              data-testid={`price-sheet-${grp.groupKey}`}
                              aria-label={`${grp.materialName} ${translate(language, 'cutting.pricePerSheet')}`}
                              value={currentPrice}
                              onChange={(e) => {
                                const nextVal = sanitizeUnitPrice(
                                  Number(e.target.value),
                                  currentPrice
                                );
                                updatePricing((prev) => ({
                                  ...prev,
                                  sheetPriceByGroupKey: {
                                    ...prev.sheetPriceByGroupKey,
                                    [grp.groupKey]: nextVal,
                                  },
                                }));
                              }}
                              className="w-24 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                            />
                          </td>
                          <td className="pl-2 py-1.5 text-right text-[#E5E7EB]">
                            {formatMoney(grp.sheetCount * currentPrice, estimate.currency)}
                          </td>
                        </tr>
                      );
                    })}

                    {plan.edgeBanding.thin045GrossMeters > 0 && (
                      <tr className="border-b border-[#2A2F38]/60">
                        <td className="py-1.5 pr-2 text-[#E5E7EB]">
                          {translate(language, 'cutting.edgeThin045')} (+
                          {plan.edgeBanding.wastePct}%)
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {plan.edgeBanding.thin045GrossMeters.toFixed(2)}
                        </td>
                        <td className="px-2 py-1.5 text-[#9CA3AF]">m</td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            id="price-edge-045"
                            type="number"
                            min={0}
                            step={0.05}
                            aria-label={translate(language, 'cutting.edgeThin045')}
                            value={studioState.pricing.edgeBand045PricePerM}
                            onChange={(e) =>
                              updatePricing((prev) => ({
                                ...prev,
                                edgeBand045PricePerM: sanitizeUnitPrice(
                                  Number(e.target.value),
                                  prev.edgeBand045PricePerM
                                ),
                              }))
                            }
                            className="w-24 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                        <td className="pl-2 py-1.5 text-right text-[#E5E7EB]">
                          {formatMoney(
                            plan.edgeBanding.thin045GrossMeters *
                              studioState.pricing.edgeBand045PricePerM,
                            estimate.currency
                          )}
                        </td>
                      </tr>
                    )}

                    {plan.edgeBanding.thick20GrossMeters > 0 && (
                      <tr className="border-b border-[#2A2F38]/60">
                        <td className="py-1.5 pr-2 text-[#E5E7EB]">
                          {translate(language, 'cutting.edgeThick20')} (+
                          {plan.edgeBanding.wastePct}%)
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {plan.edgeBanding.thick20GrossMeters.toFixed(2)}
                        </td>
                        <td className="px-2 py-1.5 text-[#9CA3AF]">m</td>
                        <td className="px-2 py-1.5 text-right">
                          <input
                            id="price-edge-20"
                            type="number"
                            min={0}
                            step={0.05}
                            aria-label={translate(language, 'cutting.edgeThick20')}
                            value={studioState.pricing.edgeBand20PricePerM}
                            onChange={(e) =>
                              updatePricing((prev) => ({
                                ...prev,
                                edgeBand20PricePerM: sanitizeUnitPrice(
                                  Number(e.target.value),
                                  prev.edgeBand20PricePerM
                                ),
                              }))
                            }
                            className="w-24 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                          />
                        </td>
                        <td className="pl-2 py-1.5 text-right text-[#E5E7EB]">
                          {formatMoney(
                            plan.edgeBanding.thick20GrossMeters *
                              studioState.pricing.edgeBand20PricePerM,
                            estimate.currency
                          )}
                        </td>
                      </tr>
                    )}

                    {plan.hardware.items.map((hw) => {
                      const currentPrice = studioState.pricing.hardwareUnitPrices[hw.kind] ?? 0;
                      return (
                        <tr key={`hw::${hw.kind}`} className="border-b border-[#2A2F38]/60">
                          <td className="py-1.5 pr-2 text-[#E5E7EB]">
                            {getHardwareLabel(hw.kind, language)}
                          </td>
                          <td className="px-2 py-1.5 text-right">{hw.quantity}</td>
                          <td className="px-2 py-1.5 text-[#9CA3AF]">
                            {getHardwareUnitLabel(hw.unit, language)}
                          </td>
                          <td className="px-2 py-1.5 text-right">
                            <input
                              type="number"
                              min={0}
                              step={0.5}
                              data-testid={`price-hw-${hw.kind}`}
                              aria-label={`${getHardwareLabel(hw.kind, language)} ${translate(language, 'cutting.pricePerUnit')}`}
                              value={currentPrice}
                              onChange={(e) => {
                                const nextVal = sanitizeUnitPrice(
                                  Number(e.target.value),
                                  currentPrice
                                );
                                updatePricing((prev) => ({
                                  ...prev,
                                  hardwareUnitPrices: {
                                    ...prev.hardwareUnitPrices,
                                    [hw.kind as HardwareItemKind]: nextVal,
                                  },
                                }));
                              }}
                              className="w-24 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                            />
                          </td>
                          <td className="pl-2 py-1.5 text-right text-[#E5E7EB]">
                            {formatMoney(hw.quantity * currentPrice, estimate.currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="mt-3 ml-auto max-w-sm space-y-1 border-t border-[#2A2F38] pt-2.5 font-mono-cad text-xs">
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>{translate(language, 'cutting.boardsSubtotal')}</span>
                  <span>{formatMoney(estimate.boardsSubtotal, estimate.currency)}</span>
                </div>
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>{translate(language, 'cutting.edgeSubtotal')}</span>
                  <span>{formatMoney(estimate.edgeBandingSubtotal, estimate.currency)}</span>
                </div>
                <div className="flex justify-between text-[#9CA3AF]">
                  <span>{translate(language, 'cutting.hardwareSubtotal')}</span>
                  <span>{formatMoney(estimate.hardwareSubtotal, estimate.currency)}</span>
                </div>
                {estimate.laborAndOverheadPct > 0 && (
                  <div className="flex justify-between text-[#9CA3AF]">
                    <span>
                      {translate(language, 'cutting.overheadAmount')} (
                      {estimate.laborAndOverheadPct}%)
                    </span>
                    <span>{formatMoney(estimate.laborAndOverheadAmount, estimate.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#2A2F38] pt-1.5 text-sm font-semibold text-[#60A5FA]">
                  <span>{translate(language, 'cutting.grandTotal')}</span>
                  <span data-testid="budget-grand-total">
                    {formatMoney(estimate.grandTotal, estimate.currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
