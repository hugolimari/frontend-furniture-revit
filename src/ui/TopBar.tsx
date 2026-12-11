import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  FolderOpen,
  LayoutGrid,
  Link2,
  Maximize2,
  PanelRightClose,
  PanelRightOpen,
  PlugZap,
  RotateCcw,
  Save,
  Scissors,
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
import { CameraViewMode } from '../viewport/ViewportControls';
import { TemplateCatalogModal } from './TemplateCatalogModal';

interface TopBarProps {
  templates: TemplateDefinition[];
  activeTemplateId: string;
  onSelectTemplate: (id: string) => void;
  viewMode: CameraViewMode;
  onSelectViewMode: (mode: CameraViewMode) => void;
  onFitView: () => void;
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
  onCopyShareLink?: () => void | Promise<void>;
  shareCopyState?: 'idle' | 'copied' | 'failed';
  shareAnnouncement?: string;
  bridgeStatus?: BridgeConnectionStatus;
  bridgeRevitVersion?: string;
  onOpenBridge?: () => void;
}

const VIEW_KEYS: Array<{ id: 'iso' | 'plan' | 'front' | 'back'; key: string; shortcut: string }> = [
  { id: 'iso', key: 'topbar.view.iso', shortcut: '1' },
  { id: 'plan', key: 'topbar.view.plan', shortcut: '2' },
  { id: 'front', key: 'topbar.view.front', shortcut: '3' },
  { id: 'back', key: 'topbar.view.back', shortcut: '4' },
];

export function TopBar({
  templates,
  activeTemplateId,
  onSelectTemplate,
  viewMode,
  onSelectViewMode,
  onFitView,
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
  onCopyShareLink,
  shareCopyState = 'idle',
  shareAnnouncement = '',
  bridgeStatus = 'offline',
  bridgeRevitVersion,
  onOpenBridge,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [internalCatalogOpen, setInternalCatalogOpen] = useState(false);

  const activeTemplate =
    templates.find((tpl) => tpl.id === activeTemplateId) ?? templates[0];
  const activeEnvLabel = activeTemplate
    ? getTemplateEnvironmentLabel(getTemplateEnvironment(activeTemplate), language)
    : '';

  useEffect(() => {
    if (!actionsOpen) return;
    const handlePointerDown = (e: globalThis.PointerEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsOpen(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActionsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [actionsOpen]);

  return (
    <header className="flex min-h-[44px] shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-[#2A2F38] bg-[#141619] px-3 py-1.5 2xl:h-[44px] 2xl:flex-nowrap 2xl:py-0">
      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">
        <span className="font-mono-cad shrink-0 text-xs font-semibold tracking-wider text-[#E5E7EB]">
          MUEBLEGEN
          <span className="hidden 2xl:inline"> // REVIT 2024–2027</span>
        </span>

        <div className="flex min-w-0 items-center gap-1.5 border-l border-[#2A2F38] pl-2 sm:pl-3">
          <span className="hidden text-[11px] text-[#9CA3AF] md:inline">
            {translate(language, 'topbar.template')}
          </span>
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
            className="flex min-w-0 max-w-[190px] items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-left text-xs text-[#E5E7EB] transition-colors hover:border-[#2563EB] focus:border-[#2563EB] focus:outline-none sm:max-w-[230px] 2xl:max-w-[260px]"
          >
            <LayoutGrid aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
            <span className="truncate font-medium">
              {activeTemplate?.label[language] ?? activeTemplateId}
            </span>
            {activeEnvLabel && (
              <span className="hidden shrink-0 border border-[#2A2F38] bg-[#141619] px-1 py-0.5 font-mono-cad text-[10px] text-[#9CA3AF] sm:inline">
                {activeEnvLabel}
              </span>
            )}
            <ChevronDown aria-hidden="true" className="h-3 w-3 shrink-0 text-[#9CA3AF]" />
          </button>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {VIEW_KEYS.map((v) => (
          <button
            key={v.id}
            type="button"
            title={`${translate(language, v.key)} (${v.shortcut})`}
            onClick={() => onSelectViewMode(v.id)}
            className={`border px-2 py-1 font-mono-cad text-[11px] transition-colors sm:px-2.5 ${
              viewMode === v.id
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {translate(language, v.key)}
          </button>
        ))}
        <button
          type="button"
          data-testid="view-lateral-btn"
          title={`${translate(language, 'topbar.view.lateral')} (5)`}
          onClick={() => onSelectViewMode(viewMode === 'left' ? 'right' : 'left')}
          className={`border px-2 py-1 font-mono-cad text-[11px] transition-colors sm:px-2.5 ${
            viewMode === 'left' || viewMode === 'right'
              ? 'border-[#2563EB] bg-[#2563EB] text-white'
              : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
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
        <button
          type="button"
          onClick={onFitView}
          title={`${translate(language, 'topbar.view.fit')} (F)`}
          aria-label={translate(language, 'topbar.view.fit')}
          className="ml-0.5 flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB] sm:ml-1 sm:px-2.5"
        >
          <Maximize2 className="h-3 w-3" />
          <span className="hidden lg:inline">{translate(language, 'topbar.view.fit')}</span>
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="flex border border-[#2A2F38] bg-[#0E1013]">
          {(['m', 'mm'] as UnitMode[]).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onChangeUnitMode(u)}
              className={`px-2 py-1 font-mono-cad text-[11px] ${
                unitMode === u ? 'bg-[#2563EB] text-white' : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              {u}
            </button>
          ))}
        </div>

        <div className="flex border border-[#2A2F38] bg-[#0E1013]">
          {(['es', 'en'] as Language[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onChangeLanguage(lang)}
              className={`px-2 py-1 font-mono-cad text-[11px] uppercase ${
                language === lang
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>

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

        {/* Inline workspace actions on wide screens */}
        <div className="hidden items-center gap-1.5 xl:flex">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <Upload className="h-3 w-3" />
            {translate(language, 'topbar.importJson')}
          </button>

          <button
            type="button"
            onClick={onExportJson}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <Save className="h-3 w-3" />
            {translate(language, 'topbar.exportJson')}
          </button>

          <button
            type="button"
            onClick={onResetTemplate}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <RotateCcw className="h-3 w-3" />
            {translate(language, 'topbar.reset')}
          </button>
        </div>

        {/* Compact dropdown menu on split/medium screens */}
        <div ref={actionsMenuRef} className="relative xl:hidden">
          <button
            type="button"
            aria-expanded={actionsOpen}
            aria-haspopup="menu"
            onClick={() => setActionsOpen((prev) => !prev)}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <FolderOpen className="h-3 w-3" />
            <span className="hidden sm:inline">{translate(language, 'topbar.actionsMenu')}</span>
            <ChevronDown className="h-3 w-3" />
          </button>

          {actionsOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-30 mt-1 w-44 border border-[#2A2F38] bg-[#141619] py-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActionsOpen(false);
                  fileInputRef.current?.click();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
              >
                <Upload className="h-3.5 w-3.5 text-[#9CA3AF]" />
                {translate(language, 'topbar.importJson')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActionsOpen(false);
                  onExportJson();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
              >
                <Save className="h-3.5 w-3.5 text-[#9CA3AF]" />
                {translate(language, 'topbar.exportJson')}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setActionsOpen(false);
                  onResetTemplate();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-[#E5E7EB] hover:bg-[#0E1013]"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#9CA3AF]" />
                {translate(language, 'topbar.reset')}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-pressed={isInspectorOpen}
          aria-label={translate(language, 'topbar.toggleInspector')}
          title={translate(language, 'topbar.toggleInspector')}
          className={`flex items-center border px-2 py-1 text-[11px] transition-colors ${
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

        <button
          type="button"
          data-testid="topbar-bridge-indicator"
          data-bridge-status={bridgeStatus}
          onClick={onOpenBridge ?? onOpenExport}
          title={`${translate(language, 'topbar.bridgeStatus')}: ${translate(language, `bridge.status.${bridgeStatus}`)}${
            bridgeStatus === 'connected' && bridgeRevitVersion ? ` (Revit ${bridgeRevitVersion})` : ''
          }`}
          aria-label={`${translate(language, 'topbar.bridgeStatus')}: ${translate(language, `bridge.status.${bridgeStatus}`)}`}
          className={`flex items-center gap-1.5 border px-2 py-1 font-mono-cad text-[11px] transition-colors ${
            bridgeStatus === 'connected'
              ? 'border-[#22C55E]/60 bg-[#22C55E]/10 text-[#86EFAC] hover:border-[#22C55E]'
              : bridgeStatus === 'unauthorized'
                ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#FCD34D] hover:border-[#F59E0B]'
                : bridgeStatus === 'error'
                  ? 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#FCA5A5] hover:border-[#EF4444]'
                  : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              bridgeStatus === 'connected'
                ? 'bg-[#4ADE80]'
                : bridgeStatus === 'checking'
                  ? 'bg-[#60A5FA]'
                  : bridgeStatus === 'unauthorized'
                    ? 'bg-[#F59E0B]'
                    : bridgeStatus === 'error'
                      ? 'bg-[#EF4444]'
                      : 'bg-[#6B7280]'
            }`}
          />
          <PlugZap className="h-3 w-3 shrink-0" />
          <span className="hidden md:inline">
            {bridgeStatus === 'connected' && bridgeRevitVersion
              ? `Revit ${bridgeRevitVersion}`
              : 'Bridge'}
          </span>
        </button>

        {onCopyShareLink && (
          <span className="relative inline-flex items-center">
            <button
              type="button"
              data-testid="topbar-share-link-btn"
              data-copy-state={shareCopyState}
              onClick={() => void onCopyShareLink()}
              title={translate(language, 'topbar.copyLink')}
              className={`flex min-h-[26px] min-w-[26px] items-center gap-1 border px-2 py-1 font-mono-cad text-[11px] transition-colors ${
                shareCopyState === 'copied'
                  ? 'border-[#22C55E]/70 bg-[#22C55E]/15 text-[#86EFAC]'
                  : shareCopyState === 'failed'
                    ? 'border-[#EF4444]/70 bg-[#EF4444]/15 text-[#FCA5A5]'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#E5E7EB] hover:border-[#2563EB]'
              }`}
            >
              {shareCopyState === 'copied' ? (
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
              ) : (
                <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
              )}
              <span className="hidden md:inline">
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

        {onOpenCutting && (
          <button
            type="button"
            data-testid="topbar-cutting-btn"
            onClick={onOpenCutting}
            title={translate(language, 'topbar.cuttingCosts')}
            className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] transition-colors hover:border-[#2563EB] sm:px-2.5"
          >
            <Scissors className="h-3.5 w-3.5 text-[#60A5FA]" />
            <span className="hidden sm:inline">{translate(language, 'topbar.cuttingCosts')}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-2.5 py-1 font-mono-cad text-[11px] font-medium text-white hover:bg-[#1D4ED8] sm:px-3"
        >
          <Code2 className="h-3.5 w-3.5" />
          {translate(language, 'topbar.export')}
        </button>
      </div>

      {!onOpenCatalog && (
        <TemplateCatalogModal
          isOpen={internalCatalogOpen}
          onClose={() => setInternalCatalogOpen(false)}
          templates={templates}
          activeTemplateId={activeTemplateId}
          onSelectTemplate={onSelectTemplate}
          language={language}
          unitMode={unitMode}
        />
      )}
    </header>
  );
}
