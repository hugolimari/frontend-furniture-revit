import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Blocks,
  Box,
  Check,
  ChevronDown,
  Download,
  Home,
  LayoutGrid,
  Link2,
  PanelRightClose,
  PanelRightOpen,
  PlugZap,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Settings,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  getTemplateEnvironment,
  getTemplateEnvironmentLabel,
  Language,
  TemplateDefinition,
  UnitMode,
} from '../core';
import { translate } from '../i18n/strings';
import { BridgeConnectionStatus } from '../services/revitBridge';
import { WorkspaceMode } from '../services/roomStorage';
import { CameraViewMode } from '../viewport/ViewportControls';

const LazyTemplateCatalogModal = lazy(() =>
  import('./TemplateCatalogModal').then((m) => ({ default: m.TemplateCatalogModal }))
);

interface TopBarProps {
  templates: TemplateDefinition[];
  activeTemplateId: string;
  onSelectTemplate: (id: string) => void;
  /** Optional for backwards compatibility; camera views now live inside the 3D Viewport HUD. */
  viewMode?: CameraViewMode;
  onSelectViewMode?: (mode: CameraViewMode) => void;
  onFitView?: () => void;
  unitMode: UnitMode;
  onChangeUnitMode: (mode: UnitMode) => void;
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
  onResetTemplate: () => void;
  onImportJsonFile: (file: File) => void;
  onExportJson: () => void;
  onOpenExport: () => void;
  onOpenCatalog?: () => void;
  onOpenCutting?: () => void;
  isCustomBuilderOpen?: boolean;
  onToggleCustomBuilder?: () => void;
  onCopyShareLink?: () => void | Promise<void>;
  shareCopyState?: 'idle' | 'copied' | 'failed';
  shareAnnouncement?: string;
  bridgeStatus?: BridgeConnectionStatus;
  bridgeRevitVersion?: string;
  onOpenBridge?: () => void;
  workspaceMode?: WorkspaceMode;
  onChangeWorkspaceMode?: (mode: WorkspaceMode) => void;
  roomName?: string;
  onAddRoomFurniture?: () => void;
  onOpenRoomExport?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

function KubicBrandMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polygon
        points="12,2 21,7 12,12 3,7"
        fill="#3B82F6"
        fillOpacity="0.28"
        stroke="#60A5FA"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <polygon
        points="3,7 12,12 12,22 3,17"
        fill="#1E293B"
        stroke="#94A3B8"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <polygon
        points="21,7 12,12 12,22 21,17"
        fill="#2563EB"
        fillOpacity="0.55"
        stroke="#93C5FD"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TopBar({
  templates,
  activeTemplateId,
  onSelectTemplate,
  unitMode,
  onChangeUnitMode,
  language,
  onChangeLanguage,
  isInspectorOpen,
  onToggleInspector,
  onResetTemplate,
  onImportJsonFile,
  onExportJson,
  onOpenExport,
  onOpenCatalog,
  onOpenCutting,
  isCustomBuilderOpen = false,
  onToggleCustomBuilder,
  onCopyShareLink,
  shareCopyState = 'idle',
  shareAnnouncement = '',
  bridgeStatus = 'offline',
  bridgeRevitVersion,
  onOpenBridge,
  workspaceMode = 'furniture',
  onChangeWorkspaceMode,
  roomName,
  onAddRoomFurniture,
  onOpenRoomExport,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [internalCatalogOpen, setInternalCatalogOpen] = useState(false);

  const activeTemplate =
    templates.find((tpl) => tpl.id === activeTemplateId) ?? templates[0];
  const activeEnvLabel = activeTemplate
    ? getTemplateEnvironmentLabel(getTemplateEnvironment(activeTemplate), language)
    : '';

  useEffect(() => {
    if (!settingsOpen) return;
    const handlePointerDown = (e: globalThis.PointerEvent) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [settingsOpen]);

  return (
    <header className="flex h-[48px] shrink-0 items-center justify-between gap-2 border-b border-[#2A2F38] bg-[#141619] px-3">
      {/* Left: KubicBIM Identity + Visual Template Catalog Trigger */}
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
        <div className="flex shrink-0 items-center gap-2" data-testid="brand-wordmark">
          <KubicBrandMark />
          <span className="font-brand text-[15px] font-bold tracking-tight text-[#F9FAFB]">
            Kubic<span className="font-semibold text-[#60A5FA]">BIM</span>
          </span>
          <span className="hidden rounded-sm border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[9px] uppercase tracking-wider text-[#9CA3AF] 2xl:inline">
            Revit 24–27
          </span>
        </div>

        {onChangeWorkspaceMode && (
          <div
            role="group"
            aria-label={translate(language, 'topbar.modeLabel')}
            data-testid="workspace-mode-switcher"
            className="flex shrink-0 items-center border border-[#2A2F38] bg-[#0E1013]"
          >
            <button
              type="button"
              data-testid="mode-furniture-btn"
              aria-pressed={workspaceMode === 'furniture'}
              onClick={() => onChangeWorkspaceMode('furniture')}
              className={`flex items-center gap-1 px-2 py-1 font-mono-cad text-[11px] transition-colors ${
                workspaceMode === 'furniture'
                  ? 'bg-[#2563EB] font-semibold text-white'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              <Box aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{translate(language, 'topbar.mode.furniture')}</span>
            </button>
            <button
              type="button"
              data-testid="mode-room-btn"
              aria-pressed={workspaceMode === 'room'}
              onClick={() => onChangeWorkspaceMode('room')}
              className={`flex items-center gap-1 px-2 py-1 font-mono-cad text-[11px] transition-colors ${
                workspaceMode === 'room'
                  ? 'bg-[#2563EB] font-semibold text-white'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              <Home aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span>{translate(language, 'topbar.mode.room')}</span>
            </button>
          </div>
        )}

        <div className="flex min-w-0 items-center gap-1.5 border-l border-[#2A2F38] pl-2">
          {workspaceMode === 'room' ? (
            <div className="flex min-w-0 items-center gap-2">
              <span
                data-testid="topbar-room-name"
                className="truncate font-mono-cad text-xs font-medium text-[#E5E7EB]"
              >
                {roomName ?? translate(language, 'room.title')}
              </span>
              {onAddRoomFurniture && (
                <button
                  type="button"
                  data-testid="topbar-room-add-btn"
                  onClick={onAddRoomFurniture}
                  className="flex shrink-0 items-center gap-1 border border-[#2563EB]/70 bg-[#2563EB]/20 px-2 py-1 font-mono-cad text-[11px] text-[#DBEAFE] transition-colors hover:bg-[#2563EB]/35"
                >
                  <Plus className="h-3 w-3" />
                  <span className="hidden xl:inline">{translate(language, 'room.addFurniture')}</span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              data-testid="template-catalog-trigger"
              data-active-template={activeTemplateId}
              aria-haspopup="dialog"
              aria-label={`${translate(language, 'topbar.openCatalog')}: ${activeTemplate?.label[language] ?? activeTemplateId}`}
              title={translate(language, 'topbar.openCatalog')}
              onClick={() => {
                if (onOpenCatalog) {
                  onOpenCatalog();
                } else {
                  setInternalCatalogOpen(true);
                }
              }}
              className="flex min-w-0 max-w-[180px] items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-1.5 text-left text-xs text-[#E5E7EB] transition-colors hover:border-[#2563EB] focus:border-[#2563EB] focus:outline-none sm:max-w-[210px] xl:max-w-[260px]"
            >
              <LayoutGrid aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
              <span className="truncate font-medium">
                {activeTemplate?.label[language] ?? activeTemplateId}
              </span>
              {activeEnvLabel && (
                <span className="hidden shrink-0 border border-[#2A2F38] bg-[#141619] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#9CA3AF] 2xl:inline">
                  {activeEnvLabel}
                </span>
              )}
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Secondary utilities + Settings gear + Protagonist Revit/Export CTAs */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportJsonFile(file);
            }
            e.target.value = '';
          }}
        />

        {(onUndo || onRedo) && (
          <div
            role="group"
            aria-label={`${translate(language, 'topbar.undo')} / ${translate(language, 'topbar.redo')}`}
            className="flex items-center border border-[#2A2F38] bg-[#0E1013]"
          >
            <button
              type="button"
              data-testid="topbar-undo-btn"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={translate(language, 'topbar.undoTitle')}
              title={translate(language, 'topbar.undoTitle')}
              className="flex items-center px-1.5 py-1.5 text-[#D1D5DB] transition-colors hover:bg-[#1E242E] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Undo2 aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              data-testid="topbar-redo-btn"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label={translate(language, 'topbar.redoTitle')}
              title={translate(language, 'topbar.redoTitle')}
              className="flex items-center border-l border-[#2A2F38] px-1.5 py-1.5 text-[#D1D5DB] transition-colors hover:bg-[#1E242E] hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <Redo2 aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {onToggleCustomBuilder && (
          <button
            type="button"
            data-testid="topbar-custom-builder-btn"
            aria-pressed={isCustomBuilderOpen}
            onClick={onToggleCustomBuilder}
            title={translate(language, 'topbar.customBuilderTooltip')}
            className={`flex items-center gap-1.5 border px-2 py-1.5 font-mono-cad text-[11px] transition-colors sm:px-2.5 ${
              isCustomBuilderOpen
                ? 'border-[#2563EB] bg-[#2563EB]/25 text-[#DBEAFE]'
                : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white'
            }`}
          >
            <Blocks className="h-3.5 w-3.5 text-[#A78BFA]" />
            <span className="hidden xl:inline">{translate(language, 'topbar.customBuilder')}</span>
          </button>
        )}

        {onOpenCutting && (
          <button
            type="button"
            data-testid="topbar-cutting-btn"
            onClick={onOpenCutting}
            title={translate(language, 'topbar.cuttingCosts')}
            className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-1.5 font-mono-cad text-[11px] text-[#D1D5DB] transition-colors hover:border-[#2563EB] hover:text-white sm:px-2.5"
          >
            <Scissors className="h-3.5 w-3.5 text-[#60A5FA]" />
            <span className="hidden xl:inline">{translate(language, 'topbar.cuttingCosts')}</span>
          </button>
        )}

        {onCopyShareLink && (
          <span className="relative inline-flex items-center">
            <button
              type="button"
              data-testid="topbar-share-link-btn"
              data-copy-state={shareCopyState}
              onClick={() => void onCopyShareLink()}
              title={translate(language, 'topbar.copyLink')}
              className={`flex min-h-[28px] min-w-[28px] items-center gap-1 border px-2 py-1.5 font-mono-cad text-[11px] transition-colors ${
                shareCopyState === 'copied'
                  ? 'border-[#22C55E]/70 bg-[#22C55E]/15 text-[#86EFAC]'
                  : shareCopyState === 'failed'
                    ? 'border-[#EF4444]/70 bg-[#EF4444]/15 text-[#FCA5A5]'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white'
              }`}
            >
              {shareCopyState === 'copied' ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
              ) : (
                <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
              )}
              <span className="hidden 2xl:inline">
                {shareCopyState === 'copied'
                  ? translate(language, 'topbar.linkCopied')
                  : shareCopyState === 'failed'
                    ? translate(language, 'topbar.linkCopyFailed')
                    : translate(language, 'topbar.copyLink')}
              </span>
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {shareAnnouncement}
            </span>
          </span>
        )}

        {/* Discrete Settings & Workspace Menu (Language, Units, JSON, Reset) */}
        <div ref={settingsMenuRef} className="relative">
          <button
            type="button"
            data-testid="topbar-settings-btn"
            aria-expanded={settingsOpen}
            aria-haspopup="menu"
            aria-label={translate(language, 'topbar.settings')}
            title={translate(language, 'topbar.settings')}
            onClick={() => setSettingsOpen((prev) => !prev)}
            className={`flex items-center gap-1.5 border px-2 py-1.5 font-mono-cad text-[11px] transition-colors ${
              settingsOpen
                ? 'border-[#2563EB] bg-[#2563EB]/15 text-[#DBEAFE]'
                : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]'
            }`}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden text-[10px] uppercase tracking-wide sm:inline">
              {language} · {unitMode}
            </span>
          </button>

          {settingsOpen && (
            <div
              role="menu"
              data-testid="topbar-settings-menu"
              className="absolute right-0 top-full z-40 mt-1.5 w-60 border border-[#2A2F38] bg-[#141619] p-2.5 shadow-xl"
            >
              <div className="space-y-2.5 border-b border-[#2A2F38] pb-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-cad text-[11px] text-[#9CA3AF]">
                    {translate(language, 'topbar.settingsLanguage')}
                  </span>
                  <div className="flex border border-[#2A2F38] bg-[#0E1013]">
                    {(['es', 'en'] as Language[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        data-testid={`settings-lang-${lang}`}
                        aria-pressed={language === lang}
                        onClick={() => onChangeLanguage(lang)}
                        className={`px-2.5 py-1 font-mono-cad text-[11px] uppercase transition-colors ${
                          language === lang
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-cad text-[11px] text-[#9CA3AF]">
                    {translate(language, 'topbar.settingsUnits')}
                  </span>
                  <div className="flex border border-[#2A2F38] bg-[#0E1013]">
                    {(['m', 'mm'] as UnitMode[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        data-testid={`settings-unit-${u}`}
                        aria-pressed={unitMode === u}
                        onClick={() => onChangeUnitMode(u)}
                        className={`px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
                          unitMode === u
                            ? 'bg-[#2563EB] text-white'
                            : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-2 space-y-0.5">
                <p className="px-2 pb-1 font-mono-cad text-[10px] uppercase tracking-wider text-[#6B7280]">
                  {translate(language, 'topbar.settingsWorkspace')}
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#9CA3AF]" />
                  {translate(language, 'topbar.importJson')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    onExportJson();
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
                >
                  <Save className="h-3.5 w-3.5 text-[#9CA3AF]" />
                  {translate(language, 'topbar.exportJson')}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSettingsOpen(false);
                    onResetTemplate();
                  }}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-[#9CA3AF]" />
                  {translate(language, 'topbar.reset')}
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-pressed={isInspectorOpen}
          aria-label={translate(language, 'topbar.toggleInspector')}
          title={translate(language, 'topbar.toggleInspector')}
          className={`flex items-center border px-2 py-1.5 text-[11px] transition-colors ${
            isInspectorOpen
              ? 'border-[#2A2F38] bg-[#0E1013] text-[#E5E7EB] hover:border-[#2563EB]'
              : 'border-[#2563EB] bg-[#2563EB]/15 text-[#93C5FD]'
          }`}
        >
          {isInspectorOpen ? (
            <PanelRightClose className="h-3.5 w-3.5" />
          ) : (
            <PanelRightOpen className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Protagonist CTA Cluster: Direct Revit Bridge + Export */}
        <div className="ml-1 flex items-center gap-1.5 border-l border-[#2A2F38] pl-2.5">
          <button
            type="button"
            data-testid="topbar-bridge-indicator"
            data-bridge-status={bridgeStatus}
            onClick={onOpenBridge ?? onOpenExport}
            title={`${translate(language, 'topbar.bridgeStatus')}: ${translate(language, `bridge.status.${bridgeStatus}`)}${
              bridgeStatus === 'connected' && bridgeRevitVersion ? ` (Revit ${bridgeRevitVersion})` : ''
            }`}
            aria-label={`${translate(language, 'topbar.bridgeStatus')}: ${translate(language, `bridge.status.${bridgeStatus}`)}`}
            className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono-cad text-[11px] font-semibold transition-colors ${
              bridgeStatus === 'connected'
                ? 'border-[#22C55E] bg-[#16A34A] text-white shadow-sm hover:bg-[#15803D]'
                : bridgeStatus === 'unauthorized'
                  ? 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#FDE68A] hover:bg-[#F59E0B]/30'
                  : bridgeStatus === 'error'
                    ? 'border-[#EF4444] bg-[#EF4444]/20 text-[#FECACA] hover:bg-[#EF4444]/30'
                    : 'border-[#3B82F6]/70 bg-[#1D4ED8]/20 text-[#DBEAFE] hover:border-[#3B82F6] hover:bg-[#1D4ED8]/35'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                bridgeStatus === 'connected'
                  ? 'bg-[#BBF7D0]'
                  : bridgeStatus === 'checking'
                    ? 'bg-[#93C5FD]'
                    : bridgeStatus === 'unauthorized'
                      ? 'bg-[#F59E0B]'
                      : bridgeStatus === 'error'
                        ? 'bg-[#EF4444]'
                        : 'bg-[#60A5FA]'
              }`}
            />
            <PlugZap className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">
              {bridgeStatus === 'connected' && bridgeRevitVersion
                ? `Revit ${bridgeRevitVersion}`
                : translate(language, 'topbar.sendToRevit')}
            </span>
          </button>

          <button
            type="button"
            data-testid="topbar-export-btn"
            onClick={workspaceMode === 'room' && onOpenRoomExport ? onOpenRoomExport : onOpenExport}
            className="flex items-center gap-1.5 border border-[#3B82F6] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-[11px] font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8]"
          >
            {workspaceMode === 'room' && onOpenRoomExport ? (
              <>
                <Archive className="h-3.5 w-3.5" />
                {translate(language, 'topbar.exportRoom')}
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                {translate(language, 'topbar.export')}
              </>
            )}
          </button>
        </div>
      </div>

      {!onOpenCatalog && internalCatalogOpen && (
        <Suspense fallback={null}>
          <LazyTemplateCatalogModal
            isOpen={internalCatalogOpen}
            onClose={() => setInternalCatalogOpen(false)}
            templates={templates}
            activeTemplateId={activeTemplateId}
            onSelectTemplate={onSelectTemplate}
            language={language}
            unitMode={unitMode}
          />
        </Suspense>
      )}
    </header>
  );
}
