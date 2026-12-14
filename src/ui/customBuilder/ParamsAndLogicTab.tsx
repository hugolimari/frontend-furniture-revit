import { Plus, Trash2 } from 'lucide-react';
import {
  CustomClampRule,
  CustomTemplateSpecV1,
  ExprScope,
  Language,
  ParamDescriptor,
} from '../../core';
import { translate } from '../../i18n/strings';
import {
  buildScopeSuggestions,
  createDefaultClampRule,
  createDefaultParam,
  makeUniqueIdentifier,
} from './builderHelpers';
import { FormulaInput } from './FormulaInput';

interface ParamsAndLogicTabProps {
  spec: CustomTemplateSpecV1;
  language: Language;
  scopeValues: ExprScope;
  onChangeSpec: (next: CustomTemplateSpecV1) => void;
}

export function ParamsAndLogicTab({
  spec,
  language,
  scopeValues,
  onChangeSpec,
}: ParamsAndLogicTabProps) {
  const paramIds = new Set(spec.params.map((p) => p.id));
  const paramOnlyScope = buildScopeSuggestions(spec, {
    includeVariables: false,
    scopeValues,
  });
  const numericParams = spec.params.filter((p) => p.kind === 'number');

  const handleAddParam = (kind: 'number' | 'boolean' | 'enum') => {
    const newParam = createDefaultParam(kind, paramIds);
    onChangeSpec({
      ...spec,
      params: [...spec.params, newParam],
    });
  };

  const handleUpdateParam = (idx: number, nextParam: ParamDescriptor) => {
    const nextParams = spec.params.map((p, i) => (i === idx ? nextParam : p));
    onChangeSpec({ ...spec, params: nextParams });
  };

  const handleDeleteParam = (idx: number) => {
    if (spec.params.length <= 1) return;
    const removed = spec.params[idx];
    const nextParams = spec.params.filter((_, i) => i !== idx);
    const nextClamps = (spec.clampRules ?? []).filter((r) => r.paramId !== removed.id);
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
          {spec.params.map((p, idx) => (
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
                    aria-label="Parameter ID"
                    data-testid={`builder-param-id-${idx}`}
                    value={p.id}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => handleUpdateParam(idx, { ...p, id: e.target.value })}
                    className="min-w-0 flex-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[11px] font-semibold text-[#E5E7EB]"
                  />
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

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Label (ES)</span>
                  <input
                    type="text"
                    value={p.label.es}
                    onChange={(e) =>
                      handleUpdateParam(idx, { ...p, label: { ...p.label, es: e.target.value } })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Label (EN)</span>
                  <input
                    type="text"
                    value={p.label.en}
                    onChange={(e) =>
                      handleUpdateParam(idx, { ...p, label: { ...p.label, en: e.target.value } })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                  />
                </label>
              </div>

              {p.kind === 'number' && (
                <div className="grid grid-cols-4 gap-1.5">
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Default</span>
                    <input
                      type="number"
                      step="any"
                      value={Number(p.defaultValue)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          handleUpdateParam(idx, { ...p, defaultValue: val });
                        }
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Min</span>
                    <input
                      type="number"
                      step="any"
                      value={p.min ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) handleUpdateParam(idx, { ...p, min: val });
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Max</span>
                    <input
                      type="number"
                      step="any"
                      value={p.max ?? 5}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) handleUpdateParam(idx, { ...p, max: val });
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Step</span>
                    <input
                      type="number"
                      step="any"
                      min="0.001"
                      value={p.step ?? 0.05}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val > 0) {
                          handleUpdateParam(idx, { ...p, step: val });
                        }
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </label>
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
                  <span className="font-mono-cad text-[11px]">Default: {String(p.defaultValue)}</span>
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
                          const nextOpts = (p.options ?? []).map((o, i) =>
                            i === oi
                              ? { ...o, label: { ...o.label, [language]: e.target.value } }
                              : o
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

              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Revit Binding</span>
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
                    {p.kind === 'number' && <option value="info_length">info_length</option>}
                    {p.kind === 'boolean' && (
                      <option value="visibility_yesno">visibility_yesno</option>
                    )}
                  </select>
                </label>
                {p.revitBinding !== 'structural' && (
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">revitName</span>
                    <input
                      type="text"
                      value={p.revitName ?? ''}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => handleUpdateParam(idx, { ...p, revitName: e.target.value })}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[10px] text-[#E5E7EB]"
                    />
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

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

      {/* 3. Global Formula Variables */}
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
          {variableEntries.map(([vName, vExpr]) => {
            const varScope = buildScopeSuggestions(spec, {
              includeVariables: true,
              excludeVariableName: vName,
              scopeValues,
            });
            return (
              <div
                key={vName}
                data-testid={`builder-variable-row-${vName}`}
                className="grid grid-cols-[115px_1fr_auto] items-end gap-1.5 border border-[#2A2F38] bg-[#141619] p-2"
              >
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Nombre</span>
                  <input
                    type="text"
                    value={vName}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => {
                      const nextName = e.target.value.trim();
                      if (!nextName || nextName === vName) return;
                      const nextVars: Record<string, string | number> = {};
                      for (const [k, v] of Object.entries(spec.variables ?? {})) {
                        nextVars[k === vName ? nextName : k] = v;
                      }
                      onChangeSpec({ ...spec, variables: nextVars });
                    }}
                    className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#6EE7B7]"
                  />
                </label>

                <FormulaInput
                  label="Fórmula"
                  value={vExpr}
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
    </div>
  );
}
