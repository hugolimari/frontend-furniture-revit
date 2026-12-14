import { Trash2 } from 'lucide-react';
import {
  buildMaterialParamName,
  CustomSymbolicLineItem,
  CustomSymbolicLineRepeatBlock,
  CustomSymbolicLineSpec,
  CustomTemplateSpecV1,
  ExprScope,
  Language,
  MaterialSpec,
} from '../../core';
import { translate } from '../../i18n/strings';
import {
  buildScopeSuggestions,
  createDefaultMaterial,
  createDefaultSymbolicLine,
  createDefaultSymbolicRepeatBlock,
} from './builderHelpers';
import { FormulaInput } from './FormulaInput';

interface MaterialsAndSymbolicTabProps {
  spec: CustomTemplateSpecV1;
  language: Language;
  scopeValues: ExprScope;
  onChangeSpec: (next: CustomTemplateSpecV1) => void;
}

function rgbToHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [160, 168, 178];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function MaterialsAndSymbolicTab({
  spec,
  language,
  scopeValues,
  onChangeSpec,
}: MaterialsAndSymbolicTabProps) {
  const { scopeIds, suggestions } = buildScopeSuggestions(spec, { scopeValues });
  const matIds = new Set(spec.materials.map((m) => m.id));

  const collectSymIds = (items: readonly CustomSymbolicLineItem[]): Set<string> => {
    const ids = new Set<string>();
    for (const item of items) {
      if (item.kind === 'repeat') {
        if (item.id) ids.add(item.id);
        for (const sub of collectSymIds(item.lines)) ids.add(sub);
      } else {
        ids.add(item.id);
      }
    }
    return ids;
  };

  const handleUpdateMaterial = (idx: number, nextMat: MaterialSpec) => {
    onChangeSpec({
      ...spec,
      materials: spec.materials.map((m, i) => (i === idx ? nextMat : m)),
    });
  };

  const handleAddMaterial = () => {
    const newMat = createDefaultMaterial(matIds);
    onChangeSpec({
      ...spec,
      materials: [...spec.materials, newMat],
    });
  };

  const handleDeleteMaterial = (idx: number) => {
    if (spec.materials.length <= 1) return;
    onChangeSpec({
      ...spec,
      materials: spec.materials.filter((_, i) => i !== idx),
    });
  };

  const symbolicList = spec.symbolicLines ?? [];

  const handleUpdateSymbolic = (idx: number, nextItem: CustomSymbolicLineItem) => {
    onChangeSpec({
      ...spec,
      symbolicLines: symbolicList.map((s, i) => (i === idx ? nextItem : s)),
    });
  };

  const handleDeleteSymbolic = (idx: number) => {
    const next = symbolicList.filter((_, i) => i !== idx);
    onChangeSpec({
      ...spec,
      symbolicLines: next.length > 0 ? next : undefined,
    });
  };

  return (
    <div className="space-y-4" data-testid="builder-materials-tab">
      {/* 1. Materials */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            {translate(language, 'builder.materials.title')} ({spec.materials.length})
          </h3>
          <button
            type="button"
            data-testid="builder-add-material-btn"
            onClick={handleAddMaterial}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
          >
            {translate(language, 'builder.materials.add')}
          </button>
        </div>

        <div className="space-y-2">
          {spec.materials.map((mat, idx) => (
            <div key={idx} className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <input
                    type="color"
                    aria-label={`Color for ${mat.id}`}
                    value={rgbToHex(mat.rgb)}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, { ...mat, rgb: hexToRgb(e.target.value) })
                    }
                    className="h-6 w-8 cursor-pointer border border-[#2A2F38] bg-transparent p-0"
                  />
                  <input
                    type="text"
                    aria-label="Material ID"
                    value={mat.id}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      handleUpdateMaterial(idx, {
                        ...mat,
                        id: nextId,
                        paramName: buildMaterialParamName(nextId || 'material'),
                      });
                    }}
                    className="min-w-0 flex-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] font-semibold text-[#E5E7EB]"
                  />
                </div>
                <button
                  type="button"
                  disabled={spec.materials.length <= 1}
                  aria-label={`Delete material ${mat.id}`}
                  onClick={() => handleDeleteMaterial(idx)}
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
                    value={mat.label.es}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, {
                        ...mat,
                        label: { ...mat.label, es: e.target.value },
                      })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Label (EN)</span>
                  <input
                    type="text"
                    value={mat.label.en}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, {
                        ...mat,
                        label: { ...mat.label, en: e.target.value },
                      })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                  />
                </label>
                <label className="col-span-2 flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Revit Material Name</span>
                  <input
                    type="text"
                    value={mat.revitName}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, { ...mat, revitName: e.target.value })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    Shininess ({mat.shininess})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={128}
                    value={mat.shininess}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, { ...mat, shininess: Number(e.target.value) })
                    }
                    className="accent-[#2563EB]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                    Smoothness ({mat.smoothness})
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={mat.smoothness}
                    onChange={(e) =>
                      handleUpdateMaterial(idx, { ...mat, smoothness: Number(e.target.value) })
                    }
                    className="accent-[#2563EB]"
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 2. 2D Symbolic Lines */}
      <section className="space-y-2 border-t border-[#2A2F38] pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#6EE7B7]">
            {translate(language, 'builder.symbolic.title')} ({symbolicList.length})
          </h3>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() =>
                onChangeSpec({
                  ...spec,
                  symbolicLines: [
                    ...symbolicList,
                    createDefaultSymbolicLine('line', collectSymIds(symbolicList)),
                  ],
                })
              }
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
            >
              {translate(language, 'builder.symbolic.addLine')}
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSpec({
                  ...spec,
                  symbolicLines: [
                    ...symbolicList,
                    createDefaultSymbolicLine('arc', collectSymIds(symbolicList)),
                  ],
                })
              }
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#6EE7B7] hover:border-[#10B981]"
            >
              {translate(language, 'builder.symbolic.addArc')}
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeSpec({
                  ...spec,
                  symbolicLines: [
                    ...symbolicList,
                    createDefaultSymbolicRepeatBlock(collectSymIds(symbolicList), scopeIds),
                  ],
                })
              }
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#FCD34D] hover:border-[#F59E0B]"
            >
              {translate(language, 'builder.symbolic.addRepeat')}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {symbolicList.map((item, idx) => {
            if (item.kind === 'repeat') {
              const block = item as CustomSymbolicLineRepeatBlock;
              return (
                <div key={idx} className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-cad text-[10px] font-semibold text-[#FCD34D]">
                      REPEAT 2D · {block.id || `#${idx + 1}`} ({block.lines.length})
                    </span>
                    <button
                      type="button"
                      aria-label="Delete symbolic repeat"
                      onClick={() => handleDeleteSymbolic(idx)}
                      className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="flex flex-col gap-0.5">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">varName</span>
                      <input
                        type="text"
                        value={block.repeat.varName}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        onChange={(e) =>
                          handleUpdateSymbolic(idx, {
                            ...block,
                            repeat: { ...block.repeat, varName: e.target.value },
                          })
                        }
                        className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                      />
                    </label>
                    <FormulaInput
                      label="countExpr"
                      value={block.repeat.countExpr}
                      onChangeNumeric={(countExpr) =>
                        handleUpdateSymbolic(idx, {
                          ...block,
                          repeat: { ...block.repeat, countExpr },
                        })
                      }
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="stepExpr"
                      value={block.repeat.stepExpr ?? 1}
                      onChangeNumeric={(stepExpr) =>
                        handleUpdateSymbolic(idx, {
                          ...block,
                          repeat: { ...block.repeat, stepExpr },
                        })
                      }
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                  </div>
                </div>
              );
            }

            const sym = item as CustomSymbolicLineSpec;
            return (
              <div key={idx} className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[9px] uppercase text-[#6EE7B7]">
                      {sym.kind}
                    </span>
                    <input
                      type="text"
                      aria-label="Symbolic line ID"
                      value={sym.id}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => handleUpdateSymbolic(idx, { ...sym, id: e.target.value })}
                      className="min-w-0 flex-1 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete symbolic ${sym.id}`}
                    onClick={() => handleDeleteSymbolic(idx)}
                    className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                {sym.kind === 'line' ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <FormulaInput
                      label="x1"
                      value={sym.x1}
                      onChangeNumeric={(x1) => handleUpdateSymbolic(idx, { ...sym, x1 })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="y1"
                      value={sym.y1}
                      onChangeNumeric={(y1) => handleUpdateSymbolic(idx, { ...sym, y1 })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="x2"
                      value={sym.x2}
                      onChangeNumeric={(x2) => handleUpdateSymbolic(idx, { ...sym, x2 })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="y2"
                      value={sym.y2}
                      onChangeNumeric={(y2) => handleUpdateSymbolic(idx, { ...sym, y2 })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    <FormulaInput
                      label="cx"
                      value={sym.cx}
                      onChangeNumeric={(cx) => handleUpdateSymbolic(idx, { ...sym, cx })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="cy"
                      value={sym.cy}
                      onChangeNumeric={(cy) => handleUpdateSymbolic(idx, { ...sym, cy })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="radius"
                      value={sym.radius}
                      onChangeNumeric={(radius) => handleUpdateSymbolic(idx, { ...sym, radius })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="angIni"
                      value={sym.angIni}
                      onChangeNumeric={(angIni) => handleUpdateSymbolic(idx, { ...sym, angIni })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="angFin"
                      value={sym.angFin}
                      onChangeNumeric={(angFin) => handleUpdateSymbolic(idx, { ...sym, angFin })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
