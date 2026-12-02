import { useRef } from 'react';
import { Code2, Maximize2, RotateCcw, Save, Upload } from 'lucide-react';
import { Language, TemplateDefinition, UnitMode } from '../core';
import { translate } from '../i18n/strings';
import { CameraViewMode } from '../viewport/ViewportControls';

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
  onResetTemplate: () => void;
  onImportJsonFile: (file: File) => void;
  onExportJson: () => void;
  onOpenExport: () => void;
}

const VIEW_KEYS: Array<{ id: CameraViewMode; key: string }> = [
  { id: 'iso', key: 'topbar.view.iso' },
  { id: 'plan', key: 'topbar.view.plan' },
  { id: 'front', key: 'topbar.view.front' },
  { id: 'back', key: 'topbar.view.back' },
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
  onResetTemplate,
  onImportJsonFile,
  onExportJson,
  onOpenExport,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <header className="flex h-[44px] shrink-0 items-center justify-between gap-3 border-b border-[#2A2F38] bg-[#141619] px-3">
      <div className="flex items-center gap-3">
        <span className="font-mono-cad text-xs font-semibold tracking-wider text-[#E5E7EB]">
          {translate(language, 'app.title')}
        </span>

        <div className="flex items-center gap-1.5 border-l border-[#2A2F38] pl-3">
          <label htmlFor="template-select" className="text-[11px] text-[#9CA3AF]">
            {translate(language, 'topbar.template')}
          </label>
          <select
            id="template-select"
            value={activeTemplateId}
            onChange={(e) => onSelectTemplate(e.target.value)}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label[language]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-1">
        {VIEW_KEYS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => onSelectViewMode(v.id)}
            className={`border px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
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
          onClick={onFitView}
          className="ml-1 flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 font-mono-cad text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
        >
          <Maximize2 className="h-3 w-3" />
          {translate(language, 'topbar.view.fit')}
        </button>
      </div>

      <div className="flex items-center gap-2">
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

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-3 py-1 font-mono-cad text-[11px] font-medium text-white hover:bg-[#1D4ED8]"
        >
          <Code2 className="h-3.5 w-3.5" />
          {translate(language, 'topbar.export')}
        </button>
      </div>
    </header>
  );
}
