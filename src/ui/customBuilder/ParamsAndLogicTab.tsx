import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  CustomClampRule,
  CustomTemplateSpecV1,
  ExprScope,
  Language,
  ParamDescriptor,
  renameCustomIdentifier,
  toSnakeCaseIdentifier,
  UnitMode,
  validateCustomIdentifierRename,
} from '../../core';
import { translate } from '../../i18n/strings';
import {
  buildScopeSuggestions,
  createDefaultClampRule,
  createDefaultParam,
  displayUnitToMeters,
  isIntegerCountParam,
  makeUniqueIdentifier,
  metersToDisplayUnit,
} from './builderHelpers';
import { DeferredIdentifierInput } from './DeferredIdentifierInput';
import { FormulaInput } from './FormulaInput';

interface ParamsAndLogicTabProps {
  spec: CustomTemplateSpecV1;
  language: Language;
  unitMode?: UnitMode;
  builderMode?: 'simple' | 'expert';
  scopeValues: ExprScope;
  onChangeSpec: (next: CustomTemplateSpecV1) => void;
}

export function ParamsAndLogicTab({
  spec,
  language,
  unitMode = 'm',
  builderMode = 'expert',
  scopeValues,
  onChangeSpec,
}: ParamsAndLogicTabProps) {
  const isSimple = builderMode === 'simple';
  const [autoIdParams, setAutoIdParams] = useState<ReadonlySet<string>>(() => new Set());
  const paramIds = new Set(spec.params.map((p) => p.id));
  const paramOnlyScope = buildScopeSuggestions(spec, {
    includeVariables: false,
    scopeValues,
  });
  const numericParams = spec.params.filter((p) => p.kind === 'number');
  const otherLang: Language = language === 'es' ? 'en' : 'es';

  const handleAddParam = (kind: 'number' | 'boolean' | 'enum') => {
    const newParam = createDefaultParam(kind, paramIds);
    setAutoIdParams((prev) => {
      const next = new Set(prev);
      next.add(newParam.id);
      return next;
    });
    onChangeSpec({
      ...spec,
      params: [...spec.params, newParam],
    });
  };

  const handleUpdateParam = (idx: number, nextParam: ParamDescriptor) => {
    const nextParams = spec.params.map((p, i) => (i === idx ? nextParam : p));
    onChangeSpec({ ...spec, params: nextParams });
  };

  const handleToggleParamIsCount = (idx: number, nextIsCount: boolean) => {
    const p = spec.params[idx];
    if (!p || p.kind !== 'number') return;

    let nextParam: ParamDescriptor;
    if (nextIsCount) {
      const curDefault = Math.max(1, Math.round(Number(p.defaultValue) || 1));
      const curMin = Math.max(0, Math.min(curDefault, Math.floor(p.min ?? 1)));
      const curMax = Math.max(curDefault, Math.ceil(p.max ?? 10));
      nextParam = {
        ...p,
        defaultValue: curDefault,
        min: curMin,
        max: curMax,
        step: Math.max(1, Math.round(p.step ?? 1)),
        revitBinding: p.revitBinding === 'info_length' ? 'structural' : p.revitBinding,
      };
      if (nextParam.revitBinding === 'structural') {
        delete nextParam.revitName;
      }
    } else {
      const curStep = (p.step ?? 1) >= 1 ? 0.01 : p.step ?? 0.01;
      nextParam = {
        ...p,
        step: curStep,
      };
    }

    const nextParams = spec.params.map((item, i) => (i === idx ? nextParam : item));
    const nextClampRules = spec.clampRules?.map((rule) =>
      rule.paramId === p.id && !nextIsCount ? { ...rule, integer: false } : rule
    );
    onChangeSpec({
      ...spec,
      params: nextParams,
      ...(nextClampRules ? { clampRules: nextClampRules } : {}),
    });
  };

  const handleAutoRenameParamFromName = (param: ParamDescriptor, nameText: string) => {
    if (!autoIdParams.has(param.id)) return;
    const baseSlug = toSnakeCaseIdentifier(nameText, param.kind === 'boolean' ? 'mostrar' : 'medida');
    const occupied = new Set([
      ...spec.params.filter((x) => x.id !== param.id).map((x) => x.id),
      ...Object.keys(spec.variables ?? {}),
      ...(spec.derivedParams ?? []).map((d) => d.id),
    ]);
    const uniqueSlug = makeUniqueIdentifier(baseSlug, occupied);
    if (uniqueSlug === param.id) return;
    const renamed = renameCustomIdentifier(spec, param.id, uniqueSlug);
    if (renamed !== spec) {
      setAutoIdParams((prev) => {
        const next = new Set(prev);
        next.delete(param.id);
        next.add(uniqueSlug);
        return next;
      });
      onChangeSpec(renamed);
    }
  };

  const handleCommitParamIdRename = (oldId: string, newId: string): boolean => {
    const check = validateCustomIdentifierRename(spec, oldId, newId);
    if (!check.ok) return false;
    const renamed = renameCustomIdentifier(spec, oldId, newId);
    setAutoIdParams((prev) => {
      const next = new Set(prev);
      next.delete(oldId);
      return next;
    });
    onChangeSpec(renamed);
    return true;
  };

  const handleDeleteParam = (idx: number) => {
    if (spec.params.length <= 1) return;
    const removed = spec.params[idx];
    const nextParams = spec.params.filter((_, i) => i !== idx);
    const nextClamps = (spec.clampRules ?? []).filter((r) => r.paramId !== removed.id);
    setAutoIdParams((prev) => {
      if (!prev.has(removed.id)) return prev;
      const next = new Set(prev);
      next.delete(removed.id);
      return next;
    });
    onChangeSpec({
      ...spec,
      params: nextParams,
      clampRules: nextClamps.length > 0 ? nextClamps : undefined,
    });
  };

  const handleAddClampRule = () => {
    const clampedSet = new Set((spec.clampRules ?? []).map((r) => r.paramId));
    const candidate = numericParams.find((p) => !clampedSet.has(p.id)) ?? numericParams[0];
    if (!candidate) return;
    onChangeSpec({
      ...spec,
      clampRules: [...(spec.clampRules ?? []), createDefaultClampRule(candidate.id)],
    });
  };

  const handleUpdateClampRule = (idx: number, nextRule: CustomClampRule) => {
    const nextRules = (spec.clampRules ?? []).map((r, i) => (i === idx ? nextRule : r));
    onChangeSpec({ ...spec, clampRules: nextRules });
  };

  const handleDeleteClampRule = (idx: number) => {
    const nextRules = (spec.clampRules ?? []).filter((_, i) => i !== idx);
    onChangeSpec({ ...spec, clampRules: nextRules.length > 0 ? nextRules : undefined });
  };

  const handleAddVariable = () => {
    const used = new Set([...paramIds, ...Object.keys(spec.variables ?? {})]);
    const name = makeUniqueIdentifier('var_calc', used);
    onChangeSpec({
      ...spec,
      variables: { ...(spec.variables ?? {}), [name]: 0 },
    });
  };

  const handleCommitVariableRename = (oldName: string, newName: string): boolean => {
    const check = validateCustomIdentifierRename(spec, oldName, newName);
    if (!check.ok) return false;
    onChangeSpec(renameCustomIdentifier(spec, oldName, newName));
    return true;
  };

  const variableEntries = Object.entries(spec.variables ?? {});

  return (
    <div className="space-y-4" data-testid="builder-params-tab">
      {/* 1. Parameters */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            {translate(language, 'builder.params.title')} ({spec.params.length})
          </h3>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              data-testid="builder-add-param-number"
              onClick={() => handleAddParam('number')}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
            >
              {translate(language, 'builder.params.addNumber')}
            </button>
            <button
              type="button"
              data-testid="builder-add-param-boolean"
              onClick={() => handleAddParam('boolean')}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#6EE7B7] hover:border-[#10B981]"
            >
              {translate(language, 'builder.params.addBoolean')}
            </button>
            <button
              type="button"
              data-testid="builder-add-param-enum"
              onClick={() => handleAddParam('enum')}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#FCD34D] hover:border-[#F59E0B]"
            >
              {translate(language, 'builder.params.addEnum')}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {spec.params.map((p, idx) => {
            const isCount = isIntegerCountParam(p, spec);
            const lengthUnitTag = isCount ? '' : ` (${unitMode})`;

            return (
              <div
                key={idx}
                data-testid={`builder-param-row-${idx}`}
                className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="shrink-0 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[9px] uppercase text-[#60A5FA]">
                      {p.kind}
                    </span>
                    <input
                      type="text"
                      aria-label={translate(language, 'builder.params.name')}
                      data-testid={`builder-param-name-${idx}`}
                      value={p.label[language]}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleUpdateParam(idx, {
                          ...p,
                          label: { es: val, en: val },
                        });
                      }}
                      onBlur={(e) => handleAutoRenameParamFromName(p, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleAutoRenameParamFromName(p, e.currentTarget.value);
                        }
                      }}
                      className="min-w-0 flex-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 text-[11px] font-medium text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                    />
                    <span
                      title="ID"
                      data-testid={`builder-param-id-badge-${idx}`}
                      className="max-w-[96px] shrink-0 truncate font-mono-cad text-[10px] text-[#6B7280]"
                    >
                      {p.id}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={spec.params.length <= 1}
                    aria-label={`Delete parameter ${p.id}`}
                    onClick={() => handleDeleteParam(idx)}
                    className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {p.kind === 'number' && (
                  <div className="space-y-1.5">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-[#9CA3AF]">
                      <input
                        type="checkbox"
                        data-testid={`builder-param-iscount-${idx}`}
                        checked={isCount}
                        onChange={(e) => handleToggleParamIsCount(idx, e.target.checked)}
                        className="accent-[#2563EB]"
                      />
                      <span>{translate(language, 'builder.params.isCount')}</span>
                    </label>

                    <div className="grid grid-cols-4 gap-1.5">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          Default{lengthUnitTag}
                        </span>
                        <input
                          type="number"
                          step="any"
                          data-testid={`builder-param-default-${idx}`}
                          value={metersToDisplayUnit(Number(p.defaultValue), unitMode, isCount)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              handleUpdateParam(idx, {
                                ...p,
                                defaultValue: displayUnitToMeters(val, unitMode, isCount),
                              });
                            }
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          Min{lengthUnitTag}
                        </span>
                        <input
                          type="number"
                          step="any"
                          data-testid={`builder-param-min-${idx}`}
                          value={metersToDisplayUnit(p.min ?? 0, unitMode, isCount)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              handleUpdateParam(idx, {
                                ...p,
                                min: displayUnitToMeters(val, unitMode, isCount),
                              });
                            }
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          Max{lengthUnitTag}
                        </span>
                        <input
                          type="number"
                          step="any"
                          data-testid={`builder-param-max-${idx}`}
                          value={metersToDisplayUnit(p.max ?? 5, unitMode, isCount)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val)) {
                              handleUpdateParam(idx, {
                                ...p,
                                max: displayUnitToMeters(val, unitMode, isCount),
                              });
                            }
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          Step{lengthUnitTag}
                        </span>
                        <input
                          type="number"
                          step="any"
                          min={isCount ? '1' : unitMode === 'mm' ? '0.5' : '0.001'}
                          data-testid={`builder-param-step-${idx}`}
                          value={metersToDisplayUnit(p.step ?? 0.05, unitMode, isCount)}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (Number.isFinite(val) && val > 0) {
                              handleUpdateParam(idx, {
                                ...p,
                                step: displayUnitToMeters(val, unitMode, isCount),
                              });
                            }
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {p.kind === 'boolean' && (
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#D1D5DB]">
                    <input
                      type="checkbox"
                      checked={Boolean(p.defaultValue)}
                      onChange={(e) =>
                        handleUpdateParam(idx, { ...p, defaultValue: e.target.checked })
                      }
                      className="accent-[#2563EB]"
                    />
                    <span className="font-mono-cad text-[11px]">
                      Default: {String(p.defaultValue)}
                    </span>
                  </label>
                )}

                {p.kind === 'enum' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        Options ({p.options?.length ?? 0})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const existingVals = new Set((p.options ?? []).map((o) => o.value));
                          const val = makeUniqueIdentifier('opcion', existingVals);
                          handleUpdateParam(idx, {
                            ...p,
                            options: [
                              ...(p.options ?? []),
                              { value: val, label: { es: val, en: val } },
                            ],
                          });
                        }}
                        className="flex items-center gap-0.5 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                      >
                        <Plus className="h-3 w-3" />
                        Opt
                      </button>
                    </div>
                    {(p.options ?? []).map((opt, oi) => (
                      <div key={oi} className="grid grid-cols-[1fr_1fr_auto] gap-1">
                        <input
                          type="text"
                          aria-label="Option value"
                          value={opt.value}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            const nextOpts = (p.options ?? []).map((o, i) =>
                              i === oi ? { ...o, value: nextVal } : o
                            );
                            const nextDefault =
                              p.defaultValue === opt.value ? nextVal : p.defaultValue;
                            handleUpdateParam(idx, {
                              ...p,
                              defaultValue: nextDefault,
                              options: nextOpts,
                            });
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#E5E7EB]"
                        />
                        <input
                          type="text"
                          aria-label="Option label"
                          value={opt.label[language]}
                          onChange={(e) => {
                            const nextText = e.target.value;
                            const nextOpts = (p.options ?? []).map((o, i) =>
                              i === oi ? { ...o, label: { es: nextText, en: nextText } } : o
                            );
                            handleUpdateParam(idx, { ...p, options: nextOpts });
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 text-[10px] text-[#E5E7EB]"
                        />
                        <button
                          type="button"
                          disabled={(p.options?.length ?? 0) <= 1}
                          aria-label="Remove option"
                          onClick={() => {
                            const nextOpts = (p.options ?? []).filter((_, i) => i !== oi);
                            handleUpdateParam(idx, {
                              ...p,
                              defaultValue: nextOpts.some((o) => o.value === p.defaultValue)
                                ? p.defaultValue
                                : nextOpts[0]?.value ?? '',
                              options: nextOpts,
                            });
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Collapsible Technical ID, Second Language & Revit Binding (Expert Mode) */}
                {!isSimple && (
                <details className="border-t border-[#2A2F38]/70 pt-1.5 text-[10px] text-[#9CA3AF]">
                  <summary
                    data-testid={`builder-param-advanced-summary-${idx}`}
                    className="cursor-pointer select-none font-mono-cad text-[10px] text-[#9CA3AF] hover:text-[#E5E7EB]"
                  >
                    {translate(language, 'builder.params.advancedToggle')}
                  </summary>
                  <div className="mt-2 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">ID</span>
                        <DeferredIdentifierInput
                          value={p.id}
                          ariaLabel="Parameter ID"
                          testId={`builder-param-id-${idx}`}
                          errorTitle={translate(language, 'builder.params.renameError')}
                          onCommit={(nextId) => handleCommitParamIdRename(p.id, nextId)}
                          className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] font-semibold text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          {translate(language, 'builder.params.otherLang')}
                        </span>
                        <input
                          type="text"
                          value={p.label[otherLang]}
                          onChange={(e) =>
                            handleUpdateParam(idx, {
                              ...p,
                              label: { ...p.label, [otherLang]: e.target.value },
                            })
                          }
                          className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-0.5">
                        <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                          Revit Binding
                        </span>
                        <select
                          value={p.revitBinding}
                          onChange={(e) => {
                            const binding = e.target.value as ParamDescriptor['revitBinding'];
                            handleUpdateParam(idx, {
                              ...p,
                              revitBinding: binding,
                              ...(binding === 'info_length'
                                ? { revitName: p.revitName || `Info_${p.id}` }
                                : binding === 'visibility_yesno'
                                  ? { revitName: p.revitName || p.id }
                                  : {}),
                            });
                          }}
                          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[10px] text-[#E5E7EB]"
                        >
                          <option value="structural">structural</option>
                          {p.kind === 'number' && !isCount && (
                            <option value="info_length">info_length</option>
                          )}
                          {p.kind === 'boolean' && (
                            <option value="visibility_yesno">visibility_yesno</option>
                          )}
                        </select>
                      </label>
                      {p.revitBinding !== 'structural' && (
                        <label className="flex flex-col gap-0.5">
                          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                            revitName
                          </span>
                          <input
                            type="text"
                            value={p.revitName ?? ''}
                            autoCorrect="off"
                            autoCapitalize="none"
                            spellCheck={false}
                            onChange={(e) =>
                              handleUpdateParam(idx, { ...p, revitName: e.target.value })
                            }
                            className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[10px] text-[#E5E7EB]"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </details>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {isSimple ? (
        <p
          data-testid="builder-params-simple-hint"
          className="border-t border-[#2A2F38] pt-2.5 text-[11px] text-[#9CA3AF]"
        >
          {translate(language, 'builder.simple.expertHintParams')}
        </p>
      ) : (
        <>
      {/* 2. Clamping Rules */}
      <section className="space-y-2 border-t border-[#2A2F38] pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#FCD34D]">
            {translate(language, 'builder.params.clampsTitle')} ({spec.clampRules?.length ?? 0})
          </h3>
          <button
            type="button"
            disabled={numericParams.length === 0}
            data-testid="builder-add-clamp-btn"
            onClick={handleAddClampRule}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#FCD34D] hover:border-[#F59E0B] disabled:opacity-40"
          >
            {translate(language, 'builder.params.addClamp')}
          </button>
        </div>

        {(spec.clampRules ?? []).map((rule, idx) => (
          <div key={idx} className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
            <div className="flex items-center justify-between gap-2">
              <select
                aria-label="Clamped parameter"
                value={rule.paramId}
                onChange={(e) => handleUpdateClampRule(idx, { ...rule, paramId: e.target.value })}
                className="flex-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
              >
                {numericParams.map((np) => (
                  <option key={np.id} value={np.id}>
                    {np.id}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 font-mono-cad text-[10px] text-[#9CA3AF]">
                <input
                  type="checkbox"
                  checked={Boolean(rule.integer)}
                  onChange={(e) =>
                    handleUpdateClampRule(idx, { ...rule, integer: e.target.checked })
                  }
                  className="accent-[#2563EB]"
                />
                int
              </label>
              <button
                type="button"
                aria-label="Delete clamp rule"
                onClick={() => handleDeleteClampRule(idx)}
                className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <FormulaInput
                label="minExpr"
                value={rule.minExpr ?? ''}
                unitMode={unitMode}
                valueKind={rule.integer ? 'count' : 'dimension'}
                allowEmpty
                onChangeNumeric={(minExpr) => handleUpdateClampRule(idx, { ...rule, minExpr })}
                scopeIds={paramOnlyScope.scopeIds}
                suggestions={paramOnlyScope.suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="maxExpr"
                value={rule.maxExpr ?? ''}
                unitMode={unitMode}
                valueKind={rule.integer ? 'count' : 'dimension'}
                allowEmpty
                onChangeNumeric={(maxExpr) => handleUpdateClampRule(idx, { ...rule, maxExpr })}
                scopeIds={paramOnlyScope.scopeIds}
                suggestions={paramOnlyScope.suggestions}
                scopeValues={scopeValues}
                compact
              />
            </div>
          </div>
        ))}
      </section>

      {/* 3. Global Formula Variables (stable index keys + deferred rename to prevent focus loss) */}
      <section className="space-y-2 border-t border-[#2A2F38] pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#6EE7B7]">
            {translate(language, 'builder.params.varsTitle')} ({variableEntries.length})
          </h3>
          <button
            type="button"
            data-testid="builder-add-variable-btn"
            onClick={handleAddVariable}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#6EE7B7] hover:border-[#10B981]"
          >
            {translate(language, 'builder.params.addVar')}
          </button>
        </div>

        <div className="space-y-1.5">
          {variableEntries.map(([vName, vExpr], idx) => {
            const varScope = buildScopeSuggestions(spec, {
              includeVariables: true,
              excludeVariableName: vName,
              scopeValues,
            });
            return (
              <div
                key={idx}
                data-testid={`builder-variable-row-${vName}`}
                className="grid grid-cols-[115px_1fr_auto] items-end gap-1.5 border border-[#2A2F38] bg-[#141619] p-2"
              >
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    {translate(language, 'builder.params.name')}
                  </span>
                  <DeferredIdentifierInput
                    value={vName}
                    ariaLabel={`Variable name ${vName}`}
                    placeholder={translate(language, 'builder.params.varNamePlaceholder')}
                    testId={`builder-variable-name-${idx}`}
                    errorTitle={translate(language, 'builder.params.renameError')}
                    onCommit={(nextName) => handleCommitVariableRename(vName, nextName)}
                    className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#6EE7B7] focus:border-[#2563EB] focus:outline-none"
                  />
                </label>

                <FormulaInput
                  label="Fórmula"
                  value={vExpr}
                  unitMode={unitMode}
                  onChangeNumeric={(nextVal) =>
                    onChangeSpec({
                      ...spec,
                      variables: { ...(spec.variables ?? {}), [vName]: nextVal },
                    })
                  }
                  scopeIds={varScope.scopeIds}
                  suggestions={varScope.suggestions}
                  scopeValues={scopeValues}
                  compact
                  testId={`builder-variable-expr-${vName}`}
                />

                <button
                  type="button"
                  aria-label={`Delete variable ${vName}`}
                  onClick={() => {
                    const nextVars = { ...(spec.variables ?? {}) };
                    delete nextVars[vName];
                    onChangeSpec({
                      ...spec,
                      variables: Object.keys(nextVars).length > 0 ? nextVars : undefined,
                    });
                  }}
                  className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
        </>
      )}
    </div>
  );
}
