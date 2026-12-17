import { useEffect, useMemo, useRef, useState } from 'react';
import { Blocks, Check, Copy, LayoutGrid, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  countTemplatesByEnvironment,
  filterTemplatesCatalog,
  getRevitCategoryLabel,
  getTemplateEnvironment,
  getTemplateEnvironmentLabel,
  getTemplateThumbnailData,
  Language,
  TEMPLATE_ENVIRONMENTS,
  TemplateDefinition,
  TemplateEnvironment,
  UnitMode,
} from '../core';
import { translate } from '../i18n/strings';

interface TemplateCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  templates: TemplateDefinition[];
  activeTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  language: Language;
  unitMode: UnitMode;
  customTemplateIds?: ReadonlySet<string>;
  onOpenCustomBuilder?: (templateId?: string) => void;
  onCreateCustomFurniture?: () => void;
  onDuplicateCustomTemplate?: (templateId: string) => void;
  onDeleteCustomTemplate?: (templateId: string) => void;
  isRoomPicker?: boolean;
  titleOverride?: string;
}

const ENV_BADGE_STYLES: Record<TemplateEnvironment, string> = {
  cocina: 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FCD34D]',
  bano: 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#7DD3FC]',
  oficina: 'border-[#818CF8]/40 bg-[#818CF8]/10 text-[#C7D2FE]',
  comercio: 'border-[#34D399]/40 bg-[#34D399]/10 text-[#6EE7B7]',
  hogar: 'border-[#F472B6]/40 bg-[#F472B6]/10 text-[#F9A8D4]',
};

function formatCompactDims(dims: [number, number, number], unitMode: UnitMode): string {
  if (unitMode === 'mm') {
    return `${Math.round(dims[0] * 1000)} × ${Math.round(dims[1] * 1000)} × ${Math.round(dims[2] * 1000)} mm`;
  }
  return `${dims[0].toFixed(2)} × ${dims[1].toFixed(2)} × ${dims[2].toFixed(2)} m`;
}

function safeThumbnailData(template: TemplateDefinition) {
  try {
    return getTemplateThumbnailData(template);
  } catch {
    return {
      templateId: template.id,
      viewBox: '0 0 220 148',
      width: 220,
      height: 148,
      floorPoints: '40,110 180,110 180,130 40,130',
      polygons: [],
      dimensionsMeters: [0, 0, 0] as [number, number, number],
      primitiveCount: 0,
    };
  }
}

function TemplateThumbnailSvg({ template }: { template: TemplateDefinition }) {
  const thumb = useMemo(() => safeThumbnailData(template), [template]);

  return (
    <svg
      viewBox={thumb.viewBox}
      role="img"
      aria-hidden="true"
      data-testid={`catalog-thumb-${template.id}`}
      className="h-32 w-full bg-[#0A0C0F]"
    >
      <defs>
        <pattern
          id={`grid-${template.id}`}
          width="16"
          height="16"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M 16 0 L 0 0 0 16"
            fill="none"
            stroke="#1A1F29"
            strokeWidth="0.6"
          />
        </pattern>
      </defs>
      <rect width={thumb.width} height={thumb.height} fill={`url(#grid-${template.id})`} />
      <polygon
        points={thumb.floorPoints}
        fill="#1E293B"
        fillOpacity={0.45}
        stroke="#334155"
        strokeWidth={0.75}
      />
      {thumb.polygons.map((poly, idx) => (
        <polygon
          key={idx}
          points={poly.points}
          fill={poly.fill}
          stroke={poly.stroke}
          strokeWidth={poly.strokeWidth}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

export function TemplateCatalogModal({
  isOpen,
  onClose,
  templates,
  activeTemplateId,
  onSelectTemplate,
  language,
  unitMode,
  customTemplateIds,
  onOpenCustomBuilder,
  onCreateCustomFurniture,
  onDuplicateCustomTemplate,
  onDeleteCustomTemplate,
  isRoomPicker = false,
  titleOverride,
}: TemplateCatalogModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedEnv, setSelectedEnv] = useState<TemplateEnvironment | 'all' | 'custom'>('all');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
      // Ensure search input receives focus cleanly across browsers
      window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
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

  const envCounts = useMemo(() => countTemplatesByEnvironment(templates), [templates]);
  const customCount = useMemo(
    () =>
      customTemplateIds
        ? templates.filter((t) => customTemplateIds.has(t.id)).length
        : 0,
    [templates, customTemplateIds]
  );

  const filteredTemplates = useMemo(() => {
    const base =
      selectedEnv === 'custom' && customTemplateIds
        ? templates.filter((t) => customTemplateIds.has(t.id))
        : templates;
    return filterTemplatesCatalog(base, {
      query,
      environment: selectedEnv === 'custom' ? 'all' : selectedEnv,
    });
  }, [templates, query, selectedEnv, customTemplateIds]);

  const handleChoose = (templateId: string) => {
    onSelectTemplate(templateId);
    onClose();
  };

  const canCreateCustom = Boolean(onCreateCustomFurniture || onOpenCustomBuilder);
  const handleCreateCustom = () => {
    onClose();
    if (onCreateCustomFurniture) {
      onCreateCustomFurniture();
    } else {
      onOpenCustomBuilder?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      data-testid="template-catalog-modal"
      aria-labelledby="template-catalog-title"
      onClose={onClose}
      className="m-auto max-h-[88vh] w-[min(1040px,95vw)] overflow-hidden border border-[#2A2F38] bg-[#141619] p-0 text-[#E5E7EB] open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#2A2F38] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 shrink-0 text-[#60A5FA]" />
            <h1 id="template-catalog-title" className="font-mono-cad text-sm font-semibold">
              {titleOverride ?? translate(language, 'catalog.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            {translate(language, 'catalog.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canCreateCustom && (
            <button
              type="button"
              data-testid="catalog-open-builder-btn"
              onClick={handleCreateCustom}
              className="flex items-center gap-1.5 border border-[#8B5CF6]/70 bg-[#8B5CF6]/15 px-2.5 py-1.5 font-mono-cad text-[11px] font-medium text-[#DDD6FE] transition-colors hover:bg-[#8B5CF6]/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B5CF6]"
            >
              <Blocks aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{translate(language, 'catalog.openBuilder')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={translate(language, 'catalog.close')}
            className="border border-[#2A2F38] bg-[#0E1013] p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Search & Environment Filter Bar */}
      <div className="space-y-2.5 border-b border-[#2A2F38] bg-[#0E1013] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]"
            />
            <label htmlFor="catalog-search-input" className="sr-only">
              {translate(language, 'catalog.searchLabel')}
            </label>
            <input
              ref={searchInputRef}
              id="catalog-search-input"
              data-testid="catalog-search-input"
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={translate(language, 'catalog.searchPlaceholder')}
              className="w-full border border-[#2A2F38] bg-[#141619] py-1.5 pl-8 pr-8 text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
            />
            {query.length > 0 && (
              <button
                type="button"
                data-testid="catalog-clear-search-btn"
                aria-label={translate(language, 'catalog.clearSearch')}
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#E5E7EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <span
            role="status"
            aria-live="polite"
            data-testid="catalog-results-count"
            className="font-mono-cad text-[11px] text-[#9CA3AF]"
          >
            {translate(language, 'catalog.resultsCount', {
              shown: filteredTemplates.length,
              total: templates.length,
            })}
          </span>
        </div>

        <div
          role="group"
          aria-label={translate(language, 'catalog.title')}
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            data-testid="catalog-env-all"
            aria-pressed={selectedEnv === 'all'}
            onClick={() => setSelectedEnv('all')}
            className={`flex items-center gap-1.5 border px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
              selectedEnv === 'all'
                ? 'border-[#2563EB] bg-[#2563EB] text-white'
                : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF] hover:border-[#2563EB]/60 hover:text-[#E5E7EB]'
            }`}
          >
            <span>{translate(language, 'catalog.filterAll')}</span>
            <span className="opacity-80">{envCounts.all}</span>
          </button>

          {TEMPLATE_ENVIRONMENTS.map((env) => {
            const active = selectedEnv === env.id;
            return (
              <button
                key={env.id}
                type="button"
                data-testid={`catalog-env-${env.id}`}
                aria-pressed={active}
                onClick={() => setSelectedEnv(env.id)}
                className={`flex items-center gap-1.5 border px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
                  active
                    ? 'border-[#2563EB] bg-[#2563EB] text-white'
                    : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF] hover:border-[#2563EB]/60 hover:text-[#E5E7EB]'
                }`}
              >
                <span>{env.label[language]}</span>
                <span className="opacity-80">{envCounts[env.id]}</span>
              </button>
            );
          })}

          {customCount > 0 && (
            <button
              type="button"
              data-testid="catalog-env-custom"
              aria-pressed={selectedEnv === 'custom'}
              onClick={() => setSelectedEnv('custom')}
              className={`flex items-center gap-1.5 border px-2.5 py-1 font-mono-cad text-[11px] transition-colors ${
                selectedEnv === 'custom'
                  ? 'border-[#8B5CF6] bg-[#7C3AED] text-white'
                  : 'border-[#8B5CF6]/40 bg-[#141619] text-[#DDD6FE] hover:border-[#8B5CF6] hover:text-white'
              }`}
            >
              <span>{translate(language, 'catalog.filterCustom')}</span>
              <span className="opacity-80">{customCount}</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Catalog Grid (scales comfortably for 20+ templates) */}
      <div className="flex-1 overflow-y-auto p-4">
        {filteredTemplates.length === 0 ? (
          <div
            data-testid="catalog-empty-state"
            className="flex flex-col items-center justify-center border border-[#2A2F38] bg-[#0E1013] px-6 py-12 text-center"
          >
            <p className="font-mono-cad text-sm font-semibold text-[#E5E7EB]">
              {translate(language, 'catalog.emptyTitle')}
            </p>
            <p className="mt-1 text-xs text-[#9CA3AF]">
              {translate(language, 'catalog.emptyHint')}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                data-testid="catalog-reset-filters-btn"
                onClick={() => {
                  setQuery('');
                  setSelectedEnv('all');
                }}
                className="border border-[#2563EB] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-xs text-white hover:bg-[#1D4ED8]"
              >
                {translate(language, 'catalog.resetFilters')}
              </button>
              {canCreateCustom && (
                <button
                  type="button"
                  data-testid="catalog-create-custom-card"
                  onClick={handleCreateCustom}
                  className="flex items-center gap-1.5 border border-[#8B5CF6]/70 bg-[#8B5CF6]/20 px-3 py-1.5 font-mono-cad text-xs font-medium text-[#EDE9FE] hover:bg-[#7C3AED] hover:text-white"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>{translate(language, 'catalog.createCustomTitle')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            data-testid="catalog-grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          >
            {canCreateCustom && (
              <article className="flex flex-col">
                <button
                  type="button"
                  data-testid="catalog-create-custom-card"
                  data-room-picker={isRoomPicker ? 'true' : 'false'}
                  onClick={handleCreateCustom}
                  className="group flex flex-1 flex-col overflow-hidden border border-dashed border-[#8B5CF6]/75 bg-gradient-to-b from-[#1B1530]/90 to-[#0E1013] text-left transition-colors hover:border-[#A78BFA] hover:from-[#231B3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8B5CF6]"
                >
                  <div className="relative flex h-32 w-full flex-col items-center justify-center border-b border-[#8B5CF6]/35 bg-[#120F20]/80 px-4">
                    <span className="absolute left-2 top-2 border border-[#A855F7]/60 bg-[#7C3AED]/30 px-1.5 py-0.5 font-mono-cad text-[10px] font-medium text-[#EDE9FE]">
                      {translate(language, 'catalog.createCustomBadge')}
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 items-center justify-center border border-[#8B5CF6]/70 bg-[#7C3AED]/20 text-[#DDD6FE] transition-transform group-hover:scale-105 group-hover:bg-[#7C3AED]/35"
                    >
                      <Plus className="h-6 w-6" />
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <h2 className="font-mono-cad text-xs font-semibold text-[#EDE9FE] group-hover:text-white">
                        {translate(language, 'catalog.createCustomTitle')}
                      </h2>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#C4B5FD]/85">
                        {translate(
                          language,
                          isRoomPicker
                            ? 'catalog.createCustomRoomSubtitle'
                            : 'catalog.createCustomSubtitle'
                        )}
                      </p>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-[#8B5CF6]/30 pt-2 font-mono-cad text-[10px] text-[#A78BFA]">
                      <span>{translate(language, 'builder.mode.modular')}</span>
                      <span>Revit · IFC · PDF · 2D</span>
                    </div>
                  </div>
                </button>
              </article>
            )}

            {filteredTemplates.map((tpl) => {
              const isActive = tpl.id === activeTemplateId;
              const isCustom = Boolean(customTemplateIds?.has(tpl.id));
              const env = getTemplateEnvironment(tpl);
              const thumb = safeThumbnailData(tpl);
              const hasCustomActions =
                isCustom &&
                Boolean(onOpenCustomBuilder || onDuplicateCustomTemplate || onDeleteCustomTemplate);

              return (
                <article
                  key={tpl.id}
                  data-custom-template={isCustom ? 'true' : 'false'}
                  className={`flex flex-col overflow-hidden border transition-colors ${
                    isActive
                      ? 'border-[#2563EB] bg-[#172033]/70'
                      : 'border-[#2A2F38] bg-[#0E1013] hover:border-[#2563EB]/80 hover:bg-[#141923]'
                  }`}
                >
                  <button
                    type="button"
                    data-testid={`catalog-card-${tpl.id}`}
                    data-environment={env}
                    data-custom-template={isCustom ? 'true' : 'false'}
                    aria-pressed={isActive}
                    onClick={() => handleChoose(tpl.id)}
                    className="group flex flex-1 flex-col text-left focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#3B82F6]"
                  >
                    <div className="relative w-full border-b border-[#2A2F38]">
                      {isOpen && <TemplateThumbnailSvg template={tpl} />}
                      <div className="absolute left-2 top-2 flex items-center gap-1">
                        <span
                          className={`border px-1.5 py-0.5 font-mono-cad text-[10px] ${ENV_BADGE_STYLES[env]}`}
                        >
                          {getTemplateEnvironmentLabel(env, language)}
                        </span>
                        {isCustom && (
                          <span className="border border-[#A855F7]/60 bg-[#7C3AED]/30 px-1.5 py-0.5 font-mono-cad text-[10px] font-medium text-[#E9D5FF]">
                            {translate(language, 'catalog.customBadge')}
                          </span>
                        )}
                      </div>
                      {isActive && (
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 border border-[#2563EB] bg-[#2563EB] px-1.5 py-0.5 font-mono-cad text-[10px] font-medium text-white">
                          <Check aria-hidden="true" className="h-2.5 w-2.5" />
                          {translate(language, 'catalog.activeBadge')}
                        </span>
                      )}
                      <span className="absolute bottom-1.5 right-2 bg-[#0E1013]/85 px-1.5 py-0.5 font-mono-cad text-[10px] text-[#9CA3AF]">
                        {formatCompactDims(thumb.dimensionsMeters, unitMode)}
                      </span>
                    </div>

                    <div className="flex w-full flex-1 flex-col justify-between p-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB] group-hover:text-white">
                            {tpl.label[language]}
                          </h2>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#9CA3AF]">
                          {tpl.description[language]}
                        </p>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between border-t border-[#2A2F38]/80 pt-2 font-mono-cad text-[10px] text-[#6B7280]">
                        <span title={tpl.defaultCategory}>
                          {getRevitCategoryLabel(tpl.defaultCategory, language)}
                        </span>
                        <span>
                          {translate(language, 'catalog.solidsBadge', {
                            count: thumb.primitiveCount,
                          })}
                        </span>
                      </div>
                    </div>
                  </button>

                  {hasCustomActions && (
                    <footer
                      data-testid={`catalog-custom-actions-${tpl.id}`}
                      className="flex items-center gap-1 border-t border-[#2A2F38] bg-[#141619] px-2 py-1.5"
                    >
                      {onOpenCustomBuilder && (
                        <button
                          type="button"
                          data-testid={`catalog-edit-custom-${tpl.id}`}
                          aria-label={`${translate(language, 'catalog.editDesign')}: ${tpl.label[language]}`}
                          onClick={() => {
                            onClose();
                            onOpenCustomBuilder(tpl.id);
                          }}
                          className="flex min-h-6 flex-1 items-center justify-center gap-1 border border-[#8B5CF6]/60 bg-[#8B5CF6]/15 px-2 py-1 font-mono-cad text-[10px] font-medium text-[#DDD6FE] transition-colors hover:bg-[#7C3AED] hover:text-white focus-visible:outline-2 focus-visible:outline-[#8B5CF6]"
                        >
                          <Pencil aria-hidden="true" className="h-3 w-3 shrink-0" />
                          <span className="truncate">{translate(language, 'catalog.editDesign')}</span>
                        </button>
                      )}
                      {onDuplicateCustomTemplate && (
                        <button
                          type="button"
                          data-testid={`catalog-duplicate-custom-${tpl.id}`}
                          aria-label={`${translate(language, 'catalog.duplicateCustom')}: ${tpl.label[language]}`}
                          onClick={() => onDuplicateCustomTemplate(tpl.id)}
                          className="flex min-h-6 items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[10px] text-[#D1D5DB] transition-colors hover:border-[#2563EB] hover:text-white focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                        >
                          <Copy aria-hidden="true" className="h-3 w-3 shrink-0" />
                          <span>{translate(language, 'catalog.duplicateCustom')}</span>
                        </button>
                      )}
                      {onDeleteCustomTemplate && (
                        <button
                          type="button"
                          data-testid={`catalog-delete-custom-${tpl.id}`}
                          aria-label={`${translate(language, 'catalog.deleteCustom')}: ${tpl.label[language]}`}
                          onClick={() => onDeleteCustomTemplate(tpl.id)}
                          className="flex min-h-6 items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[10px] text-[#FCA5A5] transition-colors hover:border-[#EF4444] hover:bg-[#EF4444]/20 hover:text-white focus-visible:outline-2 focus-visible:outline-[#EF4444]"
                        >
                          <Trash2 aria-hidden="true" className="h-3 w-3 shrink-0" />
                          <span>{translate(language, 'catalog.deleteCustom')}</span>
                        </button>
                      )}
                    </footer>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </dialog>
  );
}
