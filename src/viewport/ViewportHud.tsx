import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Eye,
  Grid3x3,
  Layers,
  Maximize2,
  Palette,
  Plug,
  Ruler,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  ARCHITECTURAL_FINISHES,
  ArchitecturalFinishPreset,
  Bounds3D,
  Language,
  MaterialSpec,
  SolidPrimitive,
  UnitMode,
} from '../core';
import { translate } from '../i18n/strings';
import { ViewportRenderMode } from './proceduralTextures';
import {
  CameraViewMode,
  computeBoundsDimensions,
  formatBoundsDimension,
  getPrimitiveDimensionsMm,
  LodSimulationMode,
} from './viewportHelpers';

export interface ViewportHudBuilderActions {
  selectionKind: 'part' | 'bay';
  baySummary?: {
    bayId: string;
    clearSizeLabel: string;
    contentsLabel: string;
  };
  activeFinishRgb?: readonly [number, number, number];
  deleteLabel: string;
  canDelete: boolean;
  onFocusConfig: () => void;
  onApplyFinishPreset: (preset: ArchitecturalFinishPreset) => void;
  onOpenMaterialsPanel?: () => void;
  onDeleteSelected: () => void;
}

interface ViewportHudProps {
  activeBounds: Bounds3D;
  unitMode: UnitMode;
  language: Language;
  viewMode?: CameraViewMode;
  onSelectViewMode?: (mode: CameraViewMode) => void;
  onFitView?: () => void;
  renderMode?: ViewportRenderMode;
  onChangeRenderMode?: (mode: ViewportRenderMode) => void;
  showBounds: boolean;
  onToggleBounds: () => void;
  lodMode: LodSimulationMode;
  onChangeLodMode: (mode: LodSimulationMode) => void;
  showWall: boolean;
  onToggleWall: () => void;
  showHuman: boolean;
  onToggleHuman: () => void;
  showMep?: boolean;
  mepCount?: number;
  onToggleMep?: () => void;
  selectedPrimitive: SolidPrimitive | null;
  selectedMaterial: MaterialSpec | null;
  onClearSelection: () => void;
  hiddenByLodCount: number;
  errorPrimitiveCount?: number;
  isSelectedError?: boolean;
  builderActions?: ViewportHudBuilderActions | null;
}

const LOD_MODES: Array<{ id: LodSimulationMode; key: string }> = [
  { id: 'all', key: 'viewport.lod.all' },
  { id: 'plan', key: 'viewport.lod.plan' },
  { id: 'coarse', key: 'viewport.lod.coarse' },
];

const CAMERA_VIEW_BUTTONS: Array<{
  id: 'iso' | 'plan' | 'front' | 'back';
  key: string;
  shortcut: string;
}> = [
  { id: 'iso', key: 'topbar.view.iso', shortcut: '1' },
  { id: 'plan', key: 'topbar.view.plan', shortcut: '2' },
  { id: 'front', key: 'topbar.view.front', shortcut: '3' },
  { id: 'back', key: 'topbar.view.back', shortcut: '4' },
];

export function ViewportHud({
  activeBounds,
  unitMode,
  language,
  viewMode = 'iso',
  onSelectViewMode,
  onFitView,
  renderMode = 'cad',
  onChangeRenderMode,
  showBounds,
  onToggleBounds,
  lodMode,
  onChangeLodMode,
  showWall,
  onToggleWall,
  showHuman,
  onToggleHuman,
  showMep = true,
  mepCount = 0,
  onToggleMep,
  selectedPrimitive,
  selectedMaterial,
  onClearSelection,
  hiddenByLodCount,
  errorPrimitiveCount = 0,
  isSelectedError = false,
  builderActions = null,
}: ViewportHudProps) {
  const [isFinishPickerOpen, setIsFinishPickerOpen] = useState(false);
  const { dx, dy, dz } = computeBoundsDimensions(activeBounds);
  const selectedDims = selectedPrimitive
    ? getPrimitiveDimensionsMm(selectedPrimitive)
    : null;
  const activeSelectionKey = `${selectedPrimitive?.id ?? ''}:${builderActions?.baySummary?.bayId ?? ''}`;

  useEffect(() => {
    setIsFinishPickerOpen(false);
  }, [activeSelectionKey]);

  const showSelectionHud = Boolean(
    (selectedPrimitive && selectedDims) || builderActions?.baySummary
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3">
      {/* Top row: Live Bounds HUD (left) & Selected Piece HUD (right) */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5">
        {showBounds ? (
          <div
            data-testid="live-bounds-hud"
            className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-1 border border-[#2A2F38] bg-[#141619]/90 px-2.5 py-1.5 backdrop-blur-sm"
          >
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'viewport.boundsTitle')}
            </span>
            <div className="font-mono-cad flex items-center gap-2.5 text-[11px] text-[#E5E7EB]">
              <span className="flex items-center gap-1" data-testid="bounds-dim-x">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#EF4444]" />
                <span className="text-[#9CA3AF]">X</span>
                <span>{formatBoundsDimension(dx, unitMode)}</span>
              </span>
              <span className="flex items-center gap-1" data-testid="bounds-dim-y">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#22C55E]" />
                <span className="text-[#9CA3AF]">Y</span>
                <span>{formatBoundsDimension(dy, unitMode)}</span>
              </span>
              <span className="flex items-center gap-1" data-testid="bounds-dim-z">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#3B82F6]" />
                <span className="text-[#9CA3AF]">Z</span>
                <span>{formatBoundsDimension(dz, unitMode)}</span>
              </span>
            </div>
          </div>
        ) : (
          <div />
        )}
        {errorPrimitiveCount > 0 && (
          <div
            role="status"
            data-testid="viewport-brep-error-badge"
            className="pointer-events-auto flex items-center gap-1.5 border border-[#EF4444]/80 bg-[#1F1215]/95 px-2.5 py-1 font-mono-cad text-[11px] text-[#FCA5A5] shadow-md backdrop-blur-sm"
          >
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
            <span>
              {translate(language, 'viewport.brepErrorBadge', { count: errorPrimitiveCount })}
            </span>
          </div>
        )}
        </div>

        <div className="flex flex-col items-end gap-2">
          {onSelectViewMode && (
            <div
              role="toolbar"
              aria-label={translate(language, 'viewport.viewsTitle')}
              data-testid="viewport-camera-bar"
              className="pointer-events-auto flex flex-wrap items-center gap-1 border border-[#2A2F38] bg-[#141619]/88 px-1.5 py-1 shadow-lg backdrop-blur-md"
            >
              <span
                aria-hidden="true"
                className="hidden items-center px-1 text-[#60A5FA] sm:inline-flex"
              >
                <Box className="h-3.5 w-3.5" />
              </span>
              {CAMERA_VIEW_BUTTONS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={viewMode === v.id}
                  title={`${translate(language, v.key)} (${v.shortcut})`}
                  onClick={() => onSelectViewMode(v.id)}
                  className={`border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                    viewMode === v.id
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-transparent bg-transparent text-[#9CA3AF] hover:border-[#2A2F38] hover:bg-[#0E1013] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, v.key)}
                </button>
              ))}
              <button
                type="button"
                data-testid="view-lateral-btn"
                aria-pressed={viewMode === 'left' || viewMode === 'right'}
                title={`${translate(language, 'topbar.view.lateral')} (5)`}
                onClick={() => onSelectViewMode(viewMode === 'left' ? 'right' : 'left')}
                className={`border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                  viewMode === 'left' || viewMode === 'right'
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-transparent bg-transparent text-[#9CA3AF] hover:border-[#2A2F38] hover:bg-[#0E1013] hover:text-[#E5E7EB]'
                }`}
              >
                {translate(language, 'topbar.view.lateral')}
                {(viewMode === 'left' || viewMode === 'right') && (
                  <span className="ml-1 opacity-85">
                    {viewMode === 'left'
                      ? translate(language, 'topbar.view.lateralLeft')
                      : translate(language, 'topbar.view.lateralRight')}
                  </span>
                )}
              </button>
              {onFitView && (
                <button
                  type="button"
                  onClick={onFitView}
                  title={`${translate(language, 'topbar.view.fit')} (F)`}
                  aria-label={translate(language, 'topbar.view.fit')}
                  className="ml-0.5 flex items-center gap-1 border-l border-[#2A2F38] pl-2 pr-1.5 py-0.5 font-mono-cad text-[11px] text-[#9CA3AF] transition-colors hover:text-[#E5E7EB]"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span className="hidden xl:inline">{translate(language, 'topbar.view.fit')}</span>
                </button>
              )}
            </div>
          )}

          {showSelectionHud && (
            <div
              data-testid="selected-piece-hud"
              data-selection-kind={builderActions?.selectionKind ?? 'part'}
              className="pointer-events-auto min-w-[230px] max-w-[300px] border border-[#2563EB]/60 bg-[#141619]/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-[#93C5FD]">
                  {builderActions?.selectionKind === 'bay'
                    ? translate(language, 'viewport.bayHudTitle')
                    : translate(language, 'viewport.pieceHudTitle')}
                </span>
                <button
                  type="button"
                  aria-label={translate(language, 'viewport.pieceClose')}
                  onClick={onClearSelection}
                  className="text-[#9CA3AF] hover:text-[#E5E7EB]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <dl className="mt-1.5 space-y-1 text-[11px]">
                {builderActions?.baySummary && (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#9CA3AF]">ID</dt>
                      <dd className="font-mono-cad truncate text-[#E5E7EB]">
                        {builderActions.baySummary.bayId}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#9CA3AF]">
                        {translate(language, 'viewport.bayContents')}
                      </dt>
                      <dd className="font-mono-cad truncate text-[#E5E7EB]">
                        {builderActions.baySummary.contentsLabel}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#9CA3AF]">
                        {translate(language, 'viewport.bayClearSize')}
                      </dt>
                      <dd className="font-mono-cad text-[#93C5FD]">
                        {builderActions.baySummary.clearSizeLabel}
                      </dd>
                    </div>
                  </>
                )}

                {selectedPrimitive && selectedDims && (
                  <>
                    {!builderActions?.baySummary && (
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[#9CA3AF]">ID</dt>
                        <dd className="font-mono-cad flex items-center gap-1.5 truncate text-[#E5E7EB]">
                          {isSelectedError && (
                            <span className="border border-[#EF4444]/80 bg-[#EF4444]/20 px-1 py-0 text-[9px] font-semibold text-[#FCA5A5]">
                              B-REP
                            </span>
                          )}
                          {selectedPrimitive.isVoid && (
                            <span className="border border-orange-500/60 bg-orange-500/20 px-1 py-0 text-[9px] font-semibold text-orange-300">
                              VOID
                            </span>
                          )}
                          <span className="truncate">{selectedPrimitive.id}</span>
                        </dd>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-[#9CA3AF]">
                        {translate(language, 'viewport.pieceMaterial')}
                      </dt>
                      <dd className="font-mono-cad truncate text-[#E5E7EB]">
                        {selectedPrimitive.materialId}
                        {selectedMaterial ? ` (${selectedMaterial.label[language]})` : ''}
                      </dd>
                    </div>
                    {!builderActions?.baySummary && (
                      <div className="flex items-baseline justify-between gap-2">
                        <dt className="text-[#9CA3AF]">
                          {translate(language, 'viewport.pieceSizeMm')}
                        </dt>
                        <dd className="font-mono-cad text-[#93C5FD]">
                          {selectedDims.dxMm} × {selectedDims.dyMm} × {selectedDims.dzMm} mm
                        </dd>
                      </div>
                    )}
                  </>
                )}
              </dl>

              {builderActions && (
                <div
                  data-testid="hud-builder-quick-actions"
                  className="mt-2 space-y-1.5 border-t border-[#2A2F38] pt-2"
                >
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      data-testid="hud-action-focus-config"
                      onClick={builderActions.onFocusConfig}
                      className="flex min-h-6 flex-1 items-center justify-center gap-1 border border-[#2563EB]/70 bg-[#2563EB]/20 px-2 py-1 font-mono-cad text-[10px] font-medium text-[#BFDBFE] transition-colors hover:bg-[#2563EB] hover:text-white focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                    >
                      <SlidersHorizontal aria-hidden="true" className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {translate(language, 'viewport.hudAction.focusConfig')}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="hud-action-change-finish"
                      aria-expanded={isFinishPickerOpen}
                      onClick={() => setIsFinishPickerOpen((prev) => !prev)}
                      className={`flex min-h-6 items-center gap-1 border px-2 py-1 font-mono-cad text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
                        isFinishPickerOpen
                          ? 'border-[#3B82F6] bg-[#172554] text-white'
                          : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white'
                      }`}
                    >
                      <Palette aria-hidden="true" className="h-3 w-3 shrink-0" />
                      <span>{translate(language, 'viewport.hudAction.changeFinish')}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="hud-action-delete"
                      disabled={!builderActions.canDelete}
                      onClick={builderActions.onDeleteSelected}
                      className="flex min-h-6 items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[10px] text-[#FCA5A5] transition-colors hover:border-[#EF4444] hover:bg-[#EF4444]/20 hover:text-white focus-visible:outline-2 focus-visible:outline-[#EF4444] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 aria-hidden="true" className="h-3 w-3 shrink-0" />
                      <span>{builderActions.deleteLabel}</span>
                    </button>
                  </div>

                  {isFinishPickerOpen && (
                    <div
                      data-testid="hud-finish-picker"
                      className="space-y-1.5 border border-[#2A2F38] bg-[#0E1013] p-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-cad text-[9px] uppercase tracking-wider text-[#9CA3AF]">
                          {translate(language, 'viewport.hudAction.finishPaletteHint')}
                        </span>
                        {builderActions.onOpenMaterialsPanel && (
                          <button
                            type="button"
                            data-testid="hud-action-open-materials"
                            onClick={() => {
                              setIsFinishPickerOpen(false);
                              builderActions.onOpenMaterialsPanel?.();
                            }}
                            className="font-mono-cad text-[9px] text-[#93C5FD] underline-offset-2 hover:underline"
                          >
                            {translate(language, 'viewport.hudAction.openMaterials')}
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ARCHITECTURAL_FINISHES.map((preset) => {
                          const active =
                            builderActions.activeFinishRgb !== undefined &&
                            builderActions.activeFinishRgb[0] === preset.rgb[0] &&
                            builderActions.activeFinishRgb[1] === preset.rgb[1] &&
                            builderActions.activeFinishRgb[2] === preset.rgb[2];
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              aria-pressed={active}
                              data-testid={`hud-finish-chip-${preset.id}`}
                              onClick={() => {
                                builderActions.onApplyFinishPreset(preset);
                                setIsFinishPickerOpen(false);
                              }}
                              className={`flex items-center gap-1 border px-1.5 py-0.5 text-[10px] transition-colors ${
                                active
                                  ? 'border-[#3B82F6] bg-[#172554]/80 text-white'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 border border-white/25"
                                style={{
                                  backgroundColor: `rgb(${preset.rgb[0]}, ${preset.rgb[1]}, ${preset.rgb[2]})`,
                                }}
                              />
                              <span>{preset.label[language]}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom row: Discrete architectural tools (left) & shortcuts hint (right) */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 border border-[#2A2F38] bg-[#141619]/90 px-2 py-1.5 backdrop-blur-sm">
          {onChangeRenderMode && (
            <div className="flex items-center border-r border-[#2A2F38] pr-1.5">
              <span className="mr-1.5 text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                {translate(language, 'viewport.renderModeLabel')}
              </span>
              <div className="flex border border-[#2A2F38] bg-[#0E1013]">
                <button
                  type="button"
                  data-testid="render-mode-cad"
                  aria-pressed={renderMode === 'cad'}
                  onClick={() => onChangeRenderMode('cad')}
                  className={`flex items-center gap-1 px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                    renderMode === 'cad'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  <Grid3x3 className="h-3 w-3" />
                  <span>{translate(language, 'viewport.renderMode.cad')}</span>
                </button>
                <button
                  type="button"
                  data-testid="render-mode-presentation"
                  aria-pressed={renderMode === 'presentation'}
                  onClick={() => onChangeRenderMode('presentation')}
                  className={`flex items-center gap-1 px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                    renderMode === 'presentation'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  <span>{translate(language, 'viewport.renderMode.presentation')}</span>
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            data-testid="toggle-bounds-btn"
            aria-pressed={showBounds}
            onClick={onToggleBounds}
            className={`flex items-center gap-1 border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
              showBounds
                ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#93C5FD]'
                : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <Ruler className="h-3 w-3" />
            <span>{translate(language, 'viewport.toggleBounds')}</span>
          </button>

          <div className="flex items-center border-l border-[#2A2F38] pl-1.5">
            <span className="mr-1.5 flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#9CA3AF]">
              <Layers className="h-3 w-3" />
              {translate(language, 'viewport.lodLabel')}
            </span>
            <div className="flex border border-[#2A2F38] bg-[#0E1013]">
              {LOD_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`lod-mode-${m.id}`}
                  aria-pressed={lodMode === m.id}
                  onClick={() => onChangeLodMode(m.id)}
                  className={`px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                    lodMode === m.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, m.key)}
                </button>
              ))}
            </div>
            {lodMode !== 'all' && (
              <span
                data-testid="lod-hidden-count"
                className="font-mono-cad ml-1.5 text-[10px] text-[#9CA3AF]"
              >
                -{hiddenByLodCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 border-l border-[#2A2F38] pl-1.5">
            <button
              type="button"
              data-testid="toggle-scale-wall"
              aria-pressed={showWall}
              onClick={onToggleWall}
              className={`flex items-center gap-1 border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                showWall
                  ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#93C5FD]'
                  : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>{translate(language, 'viewport.scaleWall')}</span>
            </button>
            <button
              type="button"
              data-testid="toggle-scale-human"
              aria-pressed={showHuman}
              onClick={onToggleHuman}
              className={`flex items-center gap-1 border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                showHuman
                  ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#93C5FD]'
                  : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              <User className="h-3 w-3" />
              <span>{translate(language, 'viewport.scaleHuman')}</span>
            </button>
            {mepCount > 0 && onToggleMep && (
              <button
                type="button"
                data-testid="toggle-mep-connectors"
                aria-pressed={showMep}
                onClick={onToggleMep}
                className={`flex items-center gap-1 border px-2 py-0.5 font-mono-cad text-[11px] transition-colors ${
                  showMep
                    ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#93C5FD]'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                }`}
              >
                <Plug className="h-3 w-3" />
                <span>
                  {translate(language, 'viewport.toggleMep')} ({mepCount})
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="hidden border border-[#2A2F38] bg-[#141619]/75 px-2 py-1 font-mono-cad text-[10px] text-[#9CA3AF] sm:block">
          {translate(language, 'viewport.shortcutsHint')}
        </div>
      </div>
    </div>
  );
}
