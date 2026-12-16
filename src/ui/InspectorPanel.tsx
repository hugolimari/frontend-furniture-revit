import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, Info, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  ARCHITECTURAL_FINISHES,
  ArchitecturalFinishPreset,
  buildMaterialParamName,
  ClampNotice,
  exportSharedParametersTxt,
  getRevitCategoryLabel,
  getStudioPresetThumbnailData,
  hasForbiddenRevitChars,
  IdentityOverride,
  Language,
  MaterialFinishOverride,
  MaterialSpec,
  MepConnectorKind,
  ModelIR,
  OriginMode,
  ParamDescriptor,
  ParamValue,
  RevitCategoryId,
  SHARED_PARAMETERS_FILENAME,
  StudioPreset,
  TemplateDefinition,
  TypeVariantSpec,
  UnitMode,
} from '../core';
import { translate } from '../i18n/strings';
import { downloadTextFile } from '../services/exporter';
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
  sharedParametersPath?: string;
  typeVariants?: TypeVariantSpec[];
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
  onChangeIdentity: (field: keyof IdentityOverride, value: string | number | undefined) => void;
  onResetIdentity: () => void;
  onChangeSharedParametersPath?: (path: string) => void;
  onAddTypeVariant?: (typeName: string) => void;
  onApplyTypeVariant?: (variant: TypeVariantSpec) => void;
  onDeleteTypeVariant?: (variantId: string) => void;
}

const MEP_DOT_COLOR: Record<MepConnectorKind, string> = {
  cold_water: '#38BDF8',
  hot_water: '#EF4444',
  sanitary: '#22C55E',
  electrical: '#F59E0B',
  data: '#A855F7',
};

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

function PresetSchematicSvg({
  template,
  preset,
  active,
}: {
  template: TemplateDefinition;
  preset: StudioPreset;
  active: boolean;
}) {
  const thumb = useMemo(
    () => getStudioPresetThumbnailData(template, preset),
    [template, preset]
  );

  return (
    <svg
      viewBox={thumb.viewBox}
      aria-hidden="true"
      data-testid={`preset-schematic-${preset.id}`}
      className="h-16 w-full bg-[#0A0C10]"
    >
      <polygon
        points={thumb.floorPoints}
        fill="none"
        stroke={active ? '#3B82F6' : '#334155'}
        strokeOpacity={active ? 0.55 : 0.65}
        strokeWidth={0.7}
        strokeDasharray="2.5 2"
      />
      {thumb.polygons.map((poly, idx) => (
        <polygon
          key={idx}
          points={poly.points}
          fill={active ? '#172554' : '#0E1117'}
          fillOpacity={active ? 0.85 : 0.92}
          stroke={active ? '#93C5FD' : '#E5E7EB'}
          strokeOpacity={active ? 0.95 : 0.82}
          strokeWidth={0.95}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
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
  sharedParametersPath = '',
  typeVariants = [],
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
  onChangeSharedParametersPath,
  onAddTypeVariant,
  onApplyTypeVariant,
  onDeleteTypeVariant,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('parameters');
  const [variantDraftName, setVariantDraftName] = useState('');
  const [variantErrorKey, setVariantErrorKey] = useState<string | null>(null);
  const [manualHintOpen, setManualHintOpen] = useState(false);
  const [manualHintPinned, setManualHintPinned] = useState(false);
  const manualHintRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!manualHintOpen) return;
    const handlePointerDown = (e: globalThis.PointerEvent) => {
      if (manualHintRef.current && !manualHintRef.current.contains(e.target as Node)) {
        setManualHintOpen(false);
        setManualHintPinned(false);
      }
    };
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setManualHintOpen(false);
        setManualHintPinned(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [manualHintOpen]);

  const hasIdentityOverride = Boolean(
    identityOverride &&
      (identityOverride.typeName?.trim() ||
        identityOverride.description?.trim() ||
        identityOverride.typeComments?.trim() ||
        identityOverride.manufacturer?.trim() ||
        identityOverride.modelCode?.trim() ||
        identityOverride.keynote?.trim() ||
        identityOverride.classificationCode?.trim() ||
        identityOverride.url?.trim() ||
        identityOverride.unitCost !== undefined)
  );

  const handleCaptureVariant = () => {
    const trimmed = variantDraftName.trim();
    const fallbackName = `${model.typeName} - V${typeVariants.length + 1}`;
    const candidateName = trimmed || fallbackName;
    if (hasForbiddenRevitChars(candidateName)) {
      setVariantErrorKey('inspector.typeVariantsInvalidChars');
      return;
    }
    const lower = candidateName.toLowerCase();
    const primaryLower = model.typeName.trim().toLowerCase();
    if (
      lower === primaryLower ||
      typeVariants.some((v) => v.typeName.trim().toLowerCase() === lower)
    ) {
      setVariantErrorKey('inspector.typeVariantsDuplicateError');
      return;
    }
    setVariantErrorKey(null);
    onAddTypeVariant?.(candidateName);
    setVariantDraftName('');
  };

  const handleDownloadSharedParams = () => {
    const content = exportSharedParametersTxt(model, { includeAllCatalogParams: true });
    downloadTextFile(SHARED_PARAMETERS_FILENAME, 'text/plain;charset=utf-8', content);
  };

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
            data-testid={`inspector-tab-${tabId}`}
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
                <div className="grid grid-cols-2 gap-1.5">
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
                        data-testid={`studio-preset-${preset.id}`}
                        aria-pressed={active}
                        title={preset.description[language]}
                        onClick={() => onApplyStudioPreset(preset)}
                        className={`group flex flex-col overflow-hidden border text-left transition-colors ${
                          active
                            ? 'border-[#2563EB] bg-[#2563EB]/15 text-[#DBEAFE]'
                            : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]/80 hover:text-white'
                        }`}
                      >
                        <div className="border-b border-[#2A2F38]/80">
                          <PresetSchematicSvg
                            template={template}
                            preset={preset}
                            active={active}
                          />
                        </div>
                        <span className="line-clamp-2 px-2 py-1.5 text-[10.5px] font-medium leading-tight">
                          {preset.label[language]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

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

            {groupedParams.map(([groupTitle, items], groupIdx) => {
              const hasDimensionsGroup = groupedParams.some(
                ([title]) => title === 'Dimensiones' || title === 'Dimensions'
              );
              const showManualInfoTrigger = hasDimensionsGroup
                ? groupTitle === 'Dimensiones' || groupTitle === 'Dimensions'
                : groupIdx === 0;

              return (
              <section key={groupTitle} className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-1">
                  <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    {groupTitle}
                  </h2>
                  {showManualInfoTrigger && (
                    <div
                      ref={manualHintRef}
                      className="relative"
                      onMouseEnter={() => setManualHintOpen(true)}
                      onMouseLeave={() => {
                        if (!manualHintPinned) setManualHintOpen(false);
                      }}
                    >
                      <button
                        type="button"
                        data-testid="dimensions-help-btn"
                        aria-label={translate(language, 'inspector.manualHintToggle')}
                        aria-expanded={manualHintOpen}
                        aria-controls="dimensions-manual-hint-tooltip"
                        onFocus={() => setManualHintOpen(true)}
                        onBlur={(e) => {
                          if (!manualHintRef.current?.contains(e.relatedTarget as Node)) {
                            setManualHintOpen(false);
                            setManualHintPinned(false);
                          }
                        }}
                        onClick={() => {
                          setManualHintPinned((prev) => {
                            const next = !prev;
                            setManualHintOpen(next);
                            return next;
                          });
                        }}
                        className="flex h-4 w-4 items-center justify-center rounded-full border border-[#2A2F38] bg-[#141619] text-[#60A5FA] transition-colors hover:border-[#2563EB] hover:text-[#93C5FD] focus:border-[#2563EB] focus:outline-none"
                      >
                        <Info className="h-2.5 w-2.5" />
                      </button>

                      {manualHintOpen && (
                        <div
                          id="dimensions-manual-hint-tooltip"
                          role="tooltip"
                          data-testid="dimensions-help-tooltip"
                          className="absolute right-0 top-full z-30 mt-1.5 w-64 border border-[#2563EB]/60 bg-[#141619] p-2.5 text-[11px] leading-relaxed text-[#9CA3AF] shadow-xl"
                        >
                          <p className="font-mono-cad font-semibold text-[#DBEAFE]">
                            {translate(language, 'inspector.manualHintTitle')}
                          </p>
                          <p className="mt-1">{translate(language, 'inspector.manualHintBody')}</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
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
              );
            })}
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
                title="BuiltInCategory"
                className="block font-mono-cad text-[11px] text-[#9CA3AF]"
              >
                {translate(language, 'inspector.categoryLabel')}
              </label>
              <select
                id="revit-category"
                value={category}
                title={category}
                onChange={(e) => onChangeCategory(e.target.value as RevitCategoryId)}
                className="mt-1.5 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1.5 font-mono-cad text-xs text-[#E5E7EB]"
              >
                {REVIT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {getRevitCategoryLabel(cat, language)}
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
                  title="Revit FamilyType (typeName)"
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
                  title="BuiltInParameter.ALL_MODEL_DESCRIPTION"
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
                  title="BuiltInParameter.ALL_MODEL_TYPE_COMMENTS"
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

              <div className="grid grid-cols-2 gap-2 border-t border-[#2A2F38] pt-2">
                <div>
                  <label
                    htmlFor="bim-manufacturer"
                    title="BuiltInParameter.ALL_MODEL_MANUFACTURER"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.manufacturerLabel')}
                  </label>
                  <input
                    id="bim-manufacturer"
                    type="text"
                    value={identityOverride?.manufacturer ?? ''}
                    placeholder="MuebleGen Studio"
                    onChange={(e) =>
                      onChangeIdentity('manufacturer', e.target.value || undefined)
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bim-model-code"
                    title="BuiltInParameter.ALL_MODEL_MODEL"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.modelCodeLabel')}
                  </label>
                  <input
                    id="bim-model-code"
                    type="text"
                    value={identityOverride?.modelCode ?? ''}
                    placeholder="MG-1600"
                    onChange={(e) => onChangeIdentity('modelCode', e.target.value || undefined)}
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="bim-keynote"
                    title="BuiltInParameter.KEYNOTE_PARAM"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.keynoteLabel')}
                  </label>
                  <input
                    id="bim-keynote"
                    type="text"
                    value={identityOverride?.keynote ?? ''}
                    placeholder="12 50 00"
                    onChange={(e) => onChangeIdentity('keynote', e.target.value || undefined)}
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bim-classification-code"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.classificationCodeLabel')}
                  </label>
                  <input
                    id="bim-classification-code"
                    type="text"
                    value={identityOverride?.classificationCode ?? ''}
                    placeholder="23.40.20.11"
                    onChange={(e) =>
                      onChangeIdentity('classificationCode', e.target.value || undefined)
                    }
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="bim-unit-cost"
                    title="BuiltInParameter.ALL_MODEL_COST"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.unitCostLabel')}
                  </label>
                  <input
                    id="bim-unit-cost"
                    type="number"
                    min={0}
                    step="0.01"
                    value={identityOverride?.unitCost ?? ''}
                    placeholder="0.00"
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      if (raw === '') {
                        onChangeIdentity('unitCost', undefined);
                        return;
                      }
                      const num = Number(raw);
                      if (Number.isFinite(num) && num >= 0) {
                        onChangeIdentity('unitCost', Math.round(num * 100) / 100);
                      }
                    }}
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bim-url"
                    title="BuiltInParameter.ALL_MODEL_URL"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'inspector.urlLabel')}
                  </label>
                  <input
                    id="bim-url"
                    type="url"
                    value={identityOverride?.url ?? ''}
                    placeholder="https://..."
                    onChange={(e) => onChangeIdentity('url', e.target.value || undefined)}
                    className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div
              data-testid="type-variants-card"
              className="space-y-2 border border-[#2A2F38] bg-[#0E1013]/50 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-1">
                <h3 className="font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                  {translate(language, 'inspector.typeVariantsTitle')}
                </h3>
                <span className="font-mono-cad text-[10px] text-[#93C5FD]">
                  1 + {typeVariants.length}
                </span>
              </div>
              <p className="text-[10px] leading-relaxed text-[#6B7280]">
                {translate(language, 'inspector.typeVariantsHint')}
              </p>

              <div className="flex gap-1.5">
                <input
                  id="type-variant-name"
                  type="text"
                  value={variantDraftName}
                  placeholder={translate(language, 'inspector.typeVariantsNamePlaceholder')}
                  onChange={(e) => {
                    setVariantDraftName(e.target.value);
                    if (variantErrorKey) setVariantErrorKey(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCaptureVariant();
                    }
                  }}
                  className="min-w-0 flex-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="add-type-variant-btn"
                  onClick={handleCaptureVariant}
                  className="flex shrink-0 items-center gap-1 border border-[#2563EB] bg-[#2563EB]/20 px-2 py-1 font-mono-cad text-[10px] text-[#DBEAFE] hover:bg-[#2563EB]/35"
                >
                  <Plus className="h-3 w-3" />
                  {translate(language, 'inspector.typeVariantsAdd')}
                </button>
              </div>

              {variantErrorKey && (
                <p
                  role="alert"
                  data-testid="type-variant-error"
                  className="text-[10px] text-[#FCD34D]"
                >
                  {translate(language, variantErrorKey)}
                </p>
              )}

              {typeVariants.length === 0 ? (
                <p className="text-[10px] text-[#6B7280]">
                  {translate(language, 'inspector.typeVariantsEmpty')}
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {typeVariants.map((variant) => (
                    <li
                      key={variant.id}
                      data-testid={`type-variant-item-${variant.id}`}
                      className="flex items-center justify-between gap-2 border border-[#2A2F38] bg-[#141619] px-2 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono-cad text-[11px] font-medium text-[#E5E7EB]">
                          {variant.typeName}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
                          {variant.materialOverrides &&
                            Object.entries(variant.materialOverrides).map(([mid, mov]) => (
                              <span
                                key={mid}
                                title={mid}
                                className="inline-block h-2.5 w-2.5 rounded-full border border-white/25"
                                style={{ backgroundColor: rgbToHex(mov.rgb) }}
                              />
                            ))}
                          {variant.identity?.unitCost !== undefined && (
                            <span className="font-mono-cad text-[9px] text-[#93C5FD]">
                              ${variant.identity.unitCost}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          data-testid={`apply-type-variant-${variant.id}`}
                          onClick={() => onApplyTypeVariant?.(variant)}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB]"
                        >
                          {translate(language, 'inspector.typeVariantsApply')}
                        </button>
                        <button
                          type="button"
                          data-testid={`delete-type-variant-${variant.id}`}
                          aria-label={translate(language, 'inspector.typeVariantsDelete')}
                          onClick={() => onDeleteTypeVariant?.(variant.id)}
                          className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:border-[#EF4444] hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div
              data-testid="shared-params-card"
              className="space-y-2 border border-[#2A2F38] bg-[#0E1013]/50 p-2.5"
            >
              <h3 className="font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                {translate(language, 'inspector.sharedParamsTitle')}
              </h3>
              <div>
                <label
                  htmlFor="shared-params-path"
                  className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                >
                  {translate(language, 'inspector.sharedParamsPathLabel')}
                </label>
                <input
                  id="shared-params-path"
                  type="text"
                  value={sharedParametersPath}
                  placeholder={translate(language, 'inspector.sharedParamsPathPlaceholder')}
                  onChange={(e) => onChangeSharedParametersPath?.(e.target.value)}
                  className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <p className="text-[10px] leading-relaxed text-[#6B7280]">
                {translate(language, 'inspector.sharedParamsHint')}
              </p>
              <button
                type="button"
                data-testid="download-shared-params-btn"
                onClick={handleDownloadSharedParams}
                className="flex w-full items-center justify-center gap-1.5 border border-[#2A2F38] bg-[#141619] px-2.5 py-1.5 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB]"
              >
                <Download className="h-3 w-3 text-[#60A5FA]" />
                {translate(language, 'inspector.sharedParamsDownload')}
              </button>
            </div>

            {model.connectors && model.connectors.length > 0 && (
              <div
                data-testid="mep-connectors-card"
                className="border border-[#2A2F38] bg-[#0E1013]/50 p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <h3 className="font-mono-cad text-[11px] font-semibold text-[#9CA3AF]">
                    {translate(language, 'inspector.mepConnectorsTitle')}
                  </h3>
                  <span className="font-mono-cad text-[10px] text-[#93C5FD]">
                    {model.connectors.length}
                  </span>
                </div>
                <ul className="space-y-1 font-mono-cad text-[10px]">
                  {model.connectors.map((c) => {
                    const fmtCoord = (v: number) =>
                      unitMode === 'mm' ? `${Math.round(v * 1000)}` : v.toFixed(2);
                    const specTag = c.diameterMeters
                      ? `Ø${Math.round(c.diameterMeters * 1000)}mm`
                      : c.voltage
                        ? `${c.voltage}V`
                        : 'RJ45';
                    return (
                      <li
                        key={c.id}
                        data-testid={`mep-connector-row-${c.id}`}
                        className="flex items-center justify-between gap-2 text-[#D1D5DB]"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className="inline-block h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: MEP_DOT_COLOR[c.kind] }}
                          />
                          <span className="truncate">
                            {translate(language, `viewport.mep.${c.kind}`)}
                          </span>
                        </span>
                        <span className="shrink-0 text-[#9CA3AF]">
                          ({fmtCoord(c.position[0])}, {fmtCoord(c.position[1])},{' '}
                          {fmtCoord(c.position[2])}) ·{' '}
                          <strong className="font-normal text-[#93C5FD]">{specTag}</strong>
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p
                  title="ConnectorElement (Pipe / Electrical / Data)"
                  className="mt-2 font-mono-cad text-[10px] text-[#6B7280]"
                >
                  {translate(language, 'inspector.mepConnectorsScope')}
                </p>
              </div>
            )}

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
              <p
                title="Type -> GroupTypeId.Materials (MATERIAL_ID_PARAM)"
                className="mt-2 font-mono-cad text-[10px] text-[#6B7280]"
              >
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
              <p
                title="Instance -> IS_VISIBLE_PARAM"
                className="mt-2 font-mono-cad text-[10px] text-[#6B7280]"
              >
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
