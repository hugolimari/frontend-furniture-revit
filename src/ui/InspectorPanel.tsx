import { useMemo, useState } from 'react';
import { AlertTriangle, Info, RotateCcw } from 'lucide-react';
import {
  ARCHITECTURAL_FINISHES,
  ArchitecturalFinishPreset,
  buildMaterialParamName,
  ClampNotice,
  hasForbiddenRevitChars,
  IdentityOverride,
  Language,
  MaterialFinishOverride,
  MaterialSpec,
  ModelIR,
  OriginMode,
  ParamDescriptor,
  ParamValue,
  RevitCategoryId,
  StudioPreset,
  TemplateDefinition,
  UnitMode,
} from '../core';
import { translate } from '../i18n/strings';
import { DraggableNumberInput } from './DraggableNumberInput';

type InspectorTab = 'parameters' | 'materials' | 'revit';

interface InspectorPanelProps {
  template: TemplateDefinition;
  rawParams: Record<string, ParamValue>;
  resolvedParams: Record<string, ParamValue>;
  notices: ClampNotice[];
  model: ModelIR;
  materialsMap: Record<string, MaterialSpec>;
  category: RevitCategoryId;
  originMode?: OriginMode;
  studioPresets: StudioPreset[];
  autoIdentity: { typeName: string; description: string; typeComments: string };
  identityOverride?: IdentityOverride;
  language: Language;
  unitMode: UnitMode;
  onChangeParam: (paramId: string, value: ParamValue) => void;
  onApplyStudioPreset: (preset: StudioPreset) => void;
  onChangeMaterialRgb: (materialId: string, rgb: [number, number, number]) => void;
  onChangeMaterialFinish?: (materialId: string, finish: MaterialFinishOverride) => void;
  onApplyMaterialPreset?: (materialId: string, preset: ArchitecturalFinishPreset) => void;
  onResetMaterials: () => void;
  onChangeCategory: (category: RevitCategoryId) => void;
  onChangeOriginMode?: (mode: OriginMode) => void;
  onChangeIdentity: (field: keyof IdentityOverride, value: string | undefined) => void;
  onResetIdentity: () => void;
}

const ORIGIN_MODES: OriginMode[] = ['corner', 'back-center', 'center'];

const REVIT_CATEGORIES: RevitCategoryId[] = [
  'OST_Furniture',
  'OST_Casework',
  'OST_PlumbingFixtures',
  'OST_GenericModel',
];

function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  return [r, g, b];
}

function isParamVisible(desc: ParamDescriptor, resolved: Record<string, ParamValue>): boolean {
  if (!desc.visibleWhen) return true;
  for (const [key, expected] of Object.entries(desc.visibleWhen)) {
    if (resolved[key] !== expected) return false;
  }
  return true;
}

function isPresetActive(
  preset: StudioPreset,
  rawParams: Record<string, ParamValue>,
  category: RevitCategoryId,
  defaultCategory: RevitCategoryId
): boolean {
  if (preset.category && category !== preset.category) return false;
  if (!preset.category && category !== defaultCategory) return false;
  for (const [key, val] of Object.entries(preset.params)) {
    if (rawParams[key] !== val) return false;
  }
  return true;
}

export function InspectorPanel({
  template,
  rawParams,
  resolvedParams,
  notices,
  model,
  materialsMap,
  category,
  originMode = 'corner',
  studioPresets,
  autoIdentity,
  identityOverride,
  language,
  unitMode,
  onChangeParam,
  onApplyStudioPreset,
  onChangeMaterialRgb,
  onChangeMaterialFinish,
  onApplyMaterialPreset,
  onResetMaterials,
  onChangeCategory,
  onChangeOriginMode,
  onChangeIdentity,
  onResetIdentity,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('parameters');
  const hasIdentityOverride = Boolean(
    identityOverride &&
      (identityOverride.typeName?.trim() ||
        identityOverride.description?.trim() ||
        identityOverride.typeComments?.trim())
  );

  const groupedParams = useMemo(() => {
    const groups = new Map<string, ParamDescriptor[]>();
    for (const desc of template.params) {
      if (!isParamVisible(desc, resolvedParams)) continue;
      const gName = desc.group[language];
      const existing = groups.get(gName) ?? [];
      existing.push(desc);
      groups.set(gName, existing);
    }
    return Array.from(groups.entries());
  }, [template.params, resolvedParams, language]);

  return (
    <aside className="absolute bottom-0 right-0 top-0 z-20 flex w-[min(340px,90vw)] shrink-0 flex-col border-l border-[#2A2F38] bg-[#141619] sm:static sm:z-auto sm:w-[320px] lg:w-[340px]">
      <div className="grid grid-cols-3 border-b border-[#2A2F38]">
        {(
          [
            ['parameters', 'tabs.parameters'],
            ['materials', 'tabs.materials'],
            ['revit', 'tabs.revit'],
          ] as Array<[InspectorTab, string]>
        ).map(([tabId, key]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setActiveTab(tabId)}
            className={`border-b-2 py-2.5 text-center font-mono-cad text-[11px] transition-colors ${
              activeTab === tabId
                ? 'border-[#2563EB] bg-[#0E1013] text-[#E5E7EB]'
                : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            {translate(language, key)}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        {activeTab === 'parameters' && (
          <div className="space-y-4">
            {studioPresets.length > 0 && (
              <section
                aria-label={translate(language, 'inspector.studioPresetsTitle')}
                className="border border-[#2A2F38] bg-[#0E1013]/70 p-2.5"
              >
                <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-[#2A2F38] pb-1">
                  <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {translate(language, 'inspector.studioPresetsTitle')}
                  </h2>
                  <span className="font-mono-cad text-[10px] text-[#6B7280]">
                    {translate(language, 'inspector.studioPresetsHint')}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {studioPresets.map((preset) => {
                    const active = isPresetActive(
                      preset,
                      rawParams,
                      category,
                      template.defaultCategory
                    );
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.description[language]}
                        onClick={() => onApplyStudioPreset(preset)}
                        className={`border px-2 py-1 text-left text-[11px] transition-colors ${
                          active
                            ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#DBEAFE]'
                            : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                        }`}
                      >
                        {preset.label[language]}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <div className="border border-[#2A2F38] bg-[#0E1013]/80 p-2.5 text-[11px] leading-relaxed text-[#9CA3AF]">
              <div className="flex items-center gap-1.5 font-mono-cad font-semibold text-[#D1D5DB]">
                <Info className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                {translate(language, 'inspector.manualHintTitle')}
              </div>
              <p className="mt-1">{translate(language, 'inspector.manualHintBody')}</p>
            </div>

            {notices.length > 0 && (
              <div className="border border-[#2563EB] bg-[#2563EB]/10 p-2.5 text-xs text-[#DBEAFE]">
                <div className="flex items-center gap-1.5 font-mono-cad text-[11px] font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#60A5FA]" />
                  {translate(language, 'inspector.clampTitle')}
                </div>
                <ul className="mt-1.5 space-y-1 text-[11px] text-[#BFDBFE]">
                  {notices.map((n) => {
                    const pDesc = template.params.find((p) => p.id === n.paramId);
                    return (
                      <li key={n.paramId}>
                        {pDesc && (
                          <strong className="font-semibold text-[#DBEAFE]">
                            {pDesc.label[language]}:{' '}
                          </strong>
                        )}
                        {translate(language, n.reasonKey, n.vars)}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {groupedParams.map(([groupTitle, items]) => (
              <section key={groupTitle} className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
                <h2 className="mb-1.5 border-b border-[#2A2F38] pb-1 font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  {groupTitle}
                </h2>
                <div>
                  {items.map((desc) => {
                    const rawVal = rawParams[desc.id] ?? desc.defaultValue;
                    const resolvedVal = resolvedParams[desc.id] ?? desc.defaultValue;

                    if (desc.kind === 'number') {
                      const isCount = (desc.step ?? 0.05) >= 1;
                      return (
                        <DraggableNumberInput
                          key={desc.id}
                          id={`param-${desc.id}`}
                          label={desc.label[language]}
                          value={Number(rawVal)}
                          appliedValue={Number(resolvedVal)}
                          min={desc.min ?? 0.01}
                          max={desc.max ?? 10}
                          step={desc.step ?? 0.05}
                          isCount={isCount}
                          unitMode={unitMode}
                          language={language}
                          onChange={(next) => onChangeParam(desc.id, next)}
                        />
                      );
                    }

                    if (desc.kind === 'boolean') {
                      return (
                        <label
                          key={desc.id}
                          className="flex cursor-pointer items-center justify-between border-b border-[#2A2F38] py-2 text-xs text-[#D1D5DB] last:border-b-0"
                        >
                          <span>{desc.label[language]}</span>
                          <input
                            type="checkbox"
                            checked={Boolean(resolvedVal)}
                            onChange={(e) => onChangeParam(desc.id, e.target.checked)}
                            className="h-4 w-4 cursor-pointer"
                          />
                        </label>
                      );
                    }

                    return (
                      <div
                        key={desc.id}
                        className="flex items-center justify-between border-b border-[#2A2F38] py-2 text-xs last:border-b-0"
                      >
                        <label htmlFor={`param-${desc.id}`} className="text-[#D1D5DB]">
                          {desc.label[language]}
                        </label>
                        <select
                          id={`param-${desc.id}`}
                          value={String(resolvedVal)}
                          onChange={(e) => onChangeParam(desc.id, e.target.value)}
                          className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB]"
                        >
                          {desc.options?.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label[language]}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {activeTab === 'materials' && (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onResetMaterials}
                className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 text-[11px] text-[#9CA3AF] hover:text-[#E5E7EB]"
              >
                <RotateCcw className="h-3 w-3" />
                {translate(language, 'inspector.materialsReset')}
              </button>
            </div>

            {template.defaultMaterials.map((def) => {
              const mat = materialsMap[def.id] ?? def;
              const hex = rgbToHex(mat.rgb);
              return (
                <div
                  key={def.id}
                  data-testid={`material-card-${def.id}`}
                  className="space-y-2 border border-[#2A2F38] bg-[#0E1013]/50 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#E5E7EB]">
                        {mat.label[language]}
                      </div>
                      <div className="truncate font-mono-cad text-[10px] text-[#6B7280]">
                        {mat.revitName}
                      </div>
                    </div>
                    <input
                      type="color"
                      aria-label={mat.label[language]}
                      value={hex}
                      onChange={(e) => {
                        const rgb = hexToRgb(e.target.value);
                        if (rgb) onChangeMaterialRgb(def.id, rgb);
                      }}
                      className="h-7 w-9 shrink-0 cursor-pointer border border-[#2A2F38] bg-transparent p-0"
                    />
                  </div>

                  <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    RGB({mat.rgb[0]}, {mat.rgb[1]}, {mat.rgb[2]}) // {hex.toUpperCase()}
                  </div>

                  <div className="border-t border-[#2A2F38] pt-2">
                    <div className="mb-1.5 font-mono-cad text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                      {translate(language, 'inspector.materialFinishPalette')}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {ARCHITECTURAL_FINISHES.map((preset) => {
                        const isActive =
                          mat.rgb[0] === preset.rgb[0] &&
                          mat.rgb[1] === preset.rgb[1] &&
                          mat.rgb[2] === preset.rgb[2] &&
                          mat.shininess === preset.shininess &&
                          mat.smoothness === preset.smoothness;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            data-testid={`finish-preset-${def.id}-${preset.id}`}
                            onClick={() => {
                              if (onApplyMaterialPreset) {
                                onApplyMaterialPreset(def.id, preset);
                              } else {
                                onChangeMaterialRgb(def.id, [...preset.rgb] as [number, number, number]);
                                onChangeMaterialFinish?.(def.id, {
                                  shininess: preset.shininess,
                                  smoothness: preset.smoothness,
                                });
                              }
                            }}
                            className={`flex items-center gap-1 border px-1.5 py-0.5 text-[10px] transition-colors ${
                              isActive
                                ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#DBEAFE]'
                                : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                            }`}
                          >
                            <span
                              className="inline-block h-2 w-2 shrink-0 rounded-full border border-white/20"
                              style={{ backgroundColor: rgbToHex(preset.rgb) }}
                            />
                            <span>{preset.label[language]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-[#2A2F38] pt-2">
                    <div>
                      <div className="flex items-center justify-between font-mono-cad text-[10px] text-[#9CA3AF]">
                        <label htmlFor={`mat-shininess-${def.id}`}>
                          {translate(language, 'inspector.materialShininess')}
                        </label>
                        <span className="text-[#E5E7EB]">{mat.shininess}</span>
                      </div>
                      <input
                        id={`mat-shininess-${def.id}`}
                        type="range"
                        min={0}
                        max={128}
                        step={1}
                        value={mat.shininess}
                        onChange={(e) =>
                          onChangeMaterialFinish?.(def.id, {
                            shininess: Number(e.target.value),
                          })
                        }
                        className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#2563EB]"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between font-mono-cad text-[10px] text-[#9CA3AF]">
                        <label htmlFor={`mat-smoothness-${def.id}`}>
                          {translate(language, 'inspector.materialSmoothness')}
                        </label>
                        <span className="text-[#E5E7EB]">{mat.smoothness}</span>
                      </div>
                      <input
                        id={`mat-smoothness-${def.id}`}
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={mat.smoothness}
                        onChange={(e) =>
                          onChangeMaterialFinish?.(def.id, {
                            smoothness: Number(e.target.value),
                          })
                        }
                        className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#2563EB]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'revit' && (
          <div className="space-y-3">
            <p className="border border-[#2A2F38] bg-[#0E1013] p-2.5 text-[11px] leading-relaxed text-[#9CA3AF]">
              {translate(language, 'inspector.revitNotice')}
            </p>

            <div className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
              <label
                htmlFor="revit-category"
                className="block font-mono-cad text-[11px] text-[#9CA3AF]"
              >
                {translate(language, 'inspector.categoryLabel')}
              </label>
              <select
                id="revit-category"
                value={category}
                onChange={(e) => onChangeCategory(e.target.value as RevitCategoryId)}
                className="mt-1.5 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1.5 font-mono-cad text-xs text-[#E5E7EB]"
              >
                {REVIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
              <div className="font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                {translate(language, 'inspector.originModeTitle')}
              </div>
              <div
                role="group"
                aria-label={translate(language, 'inspector.originModeTitle')}
                className="mt-1.5 grid grid-cols-3 gap-1"
              >
                {ORIGIN_MODES.map((mode) => {
                  const active = originMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`origin-mode-${mode}`}
                      aria-pressed={active}
                      onClick={() => onChangeOriginMode?.(mode)}
                      className={`border px-1.5 py-1.5 text-center font-mono-cad text-[10px] leading-tight transition-colors ${
                        active
                          ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#DBEAFE]'
                          : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                      }`}
                    >
                      {translate(language, `inspector.originMode.${mode}`)}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-[#6B7280]">
                {translate(language, 'inspector.originModeHint')}
              </p>
            </div>

            <div className="space-y-2.5 border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-1.5">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                    {translate(language, 'inspector.identityTitle')}
                  </h3>
                  {hasIdentityOverride && (
                    <span
                      data-testid="identity-custom-badge"
                      className="border border-[#2563EB]/60 bg-[#2563EB]/15 px-1 py-0.5 font-mono-cad text-[9px] text-[#93C5FD]"
                    >
                      {translate(language, 'inspector.identityCustomBadge')}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onResetIdentity}
                  disabled={!hasIdentityOverride}
                  className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 text-[10px] text-[#9CA3AF] hover:text-[#E5E7EB] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  {translate(language, 'inspector.identityReset')}
                </button>
              </div>

              <div>
                <label
                  htmlFor="bim-type-name"
                  className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                >
                  {translate(language, 'inspector.typeNameLabel')}
                </label>
                <input
                  id="bim-type-name"
                  type="text"
                  value={
                    identityOverride?.typeName !== undefined
                      ? identityOverride.typeName
                      : autoIdentity.typeName
                  }
                  placeholder={autoIdentity.typeName}
                  onChange={(e) => onChangeIdentity('typeName', e.target.value)}
                  onBlur={(e) => {
                    if (
                      identityOverride?.typeName !== undefined &&
                      e.target.value.trim() === ''
                    ) {
                      onChangeIdentity('typeName', undefined);
                    }
                  }}
                  className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
                {hasForbiddenRevitChars(
                  identityOverride?.typeName !== undefined
                    ? identityOverride.typeName
                    : autoIdentity.typeName
                ) && (
                  <p
                    role="alert"
                    data-testid="type-name-invalid-warning"
                    className="mt-1 text-[10px] text-[#FCD34D]"
                  >
                    {translate(language, 'inspector.typeNameInvalidChars')}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="bim-description"
                  className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                >
                  {translate(language, 'inspector.descriptionLabel')}
                </label>
                <textarea
                  id="bim-description"
                  rows={2}
                  value={
                    identityOverride?.description !== undefined
                      ? identityOverride.description
                      : autoIdentity.description
                  }
                  placeholder={autoIdentity.description}
                  onChange={(e) => onChangeIdentity('description', e.target.value)}
                  onBlur={(e) => {
                    if (
                      identityOverride?.description !== undefined &&
                      e.target.value.trim() === ''
                    ) {
                      onChangeIdentity('description', undefined);
                    }
                  }}
                  className="mt-1 w-full resize-y border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="bim-type-comments"
                  className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                >
                  {translate(language, 'inspector.typeCommentsLabel')}
                </label>
                <textarea
                  id="bim-type-comments"
                  rows={2}
                  value={
                    identityOverride?.typeComments !== undefined
                      ? identityOverride.typeComments
                      : autoIdentity.typeComments
                  }
                  placeholder={autoIdentity.typeComments}
                  onChange={(e) => onChangeIdentity('typeComments', e.target.value)}
                  onBlur={(e) => {
                    if (
                      identityOverride?.typeComments !== undefined &&
                      e.target.value.trim() === ''
                    ) {
                      onChangeIdentity('typeComments', undefined);
                    }
                  }}
                  className="mt-1 w-full resize-y border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            </div>

            <div
              data-testid="revit-material-params-card"
              className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5"
            >
              <h3 className="mb-1.5 font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                {translate(language, 'inspector.materialParamsTitle')}
              </h3>
              <ul className="space-y-1 font-mono-cad text-[11px]">
                {model.materials.map((mat) => (
                  <li key={mat.id} className="flex items-center justify-between gap-2 text-[#D1D5DB]">
                    <span className="shrink-0 text-[#93C5FD]">
                      {mat.paramName ?? buildMaterialParamName(mat.id)}
                    </span>
                    <span className="truncate text-[10px] text-[#9CA3AF]" title={mat.revitName}>
                      {mat.revitName}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-mono-cad text-[10px] text-[#6B7280]">
                {translate(language, 'inspector.materialParamsScope')}
              </p>
            </div>

            <div className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
              <h3 className="mb-1.5 font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                {translate(language, 'inspector.infoParamsTitle')}
              </h3>
              {model.infoParams.length === 0 ? (
                <p className="text-[11px] text-[#6B7280]">
                  {translate(language, 'inspector.noParams')}
                </p>
              ) : (
                <ul className="space-y-1 font-mono-cad text-[11px]">
                  {model.infoParams.map((ip) => (
                    <li key={ip.revitName} className="flex justify-between text-[#D1D5DB]">
                      <span>{ip.revitName}</span>
                      <span className="text-[#93C5FD]">
                        {Math.round(ip.meters * 1000)} mm
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 font-mono-cad text-[10px] text-[#6B7280]">
                {translate(language, 'inspector.lockedFormula')}
              </p>
            </div>

            <div className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
              <h3 className="mb-1.5 font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                {translate(language, 'inspector.yesNoParamsTitle')}
              </h3>
              <ul className="space-y-1 font-mono-cad text-[11px]">
                {model.visibilityParams.map((vp) => (
                  <li key={vp.id} className="flex justify-between text-[#D1D5DB]">
                    <span>{vp.revitName}</span>
                    <span className="text-[#9CA3AF]">
                      {vp.defaultValue ? 'True (1)' : 'False (0)'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-mono-cad text-[10px] text-[#6B7280]">
                {translate(language, 'inspector.instanceScope')}
              </p>
            </div>

            {model.derivedParams.length > 0 && (
              <div className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
                <h3 className="mb-1.5 font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                  {translate(language, 'inspector.derivedParamsTitle')}
                </h3>
                <ul className="space-y-1 font-mono-cad text-[11px]">
                  {model.derivedParams.map((dp) => (
                    <li key={dp.id} className="flex justify-between text-[#D1D5DB]">
                      <span>{dp.revitName}</span>
                      <span className="text-[#9CA3AF]">not({dp.sourceRevitName})</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
