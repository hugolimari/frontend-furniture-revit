import { AlertTriangle, Plus, Repeat, Sparkles, Trash2 } from 'lucide-react';
import {
  ADVANCED_MODE_PART_KINDS,
  CustomLoop2D,
  CustomPartItem,
  CustomPartRepeatBlock,
  CustomPartSpec,
  CustomRepeatSpec,
  CustomSweepPathSegment,
  CustomTemplateDiagnostic,
  CustomTemplateSpecV1,
  ExprScope,
  ExprVec2,
  ExprVec3,
  Language,
  PartRole,
  renameRepeatLocalVariable,
  UnitMode,
} from '../../core';
import { translate } from '../../i18n/strings';
import { AngleFormulaInput } from './AngleFormulaInput';
import { ArchitectPartEditor } from './ArchitectPartEditor';
import {
  buildScopeSuggestions,
  collectAllPartIds,
  collectSolidPartIdSuggestions,
  createDefaultLoop2D,
  createDefaultPart,
  makeUniqueIdentifier,
  PartPath,
  ScopeSuggestionItem,
} from './builderHelpers';
import { DeferredIdentifierInput } from './DeferredIdentifierInput';
import { FormulaInput } from './FormulaInput';

interface PartEditorFormProps {
  spec: CustomTemplateSpecV1;
  item: CustomPartItem;
  partPath: PartPath;
  language: Language;
  unitMode?: UnitMode;
  builderMode?: 'simple' | 'expert';
  scopeValues: ExprScope;
  partDiagnostics: readonly CustomTemplateDiagnostic[];
  onChangeItem: (next: CustomPartItem) => void;
  onAddChildPart?: (parentPath: PartPath, kind: CustomPartSpec['kind']) => void;
  onSwitchToExpert?: () => void;
}

const PART_KINDS: Array<{ kind: CustomPartSpec['kind']; label: string }> = [
  { kind: 'box', label: 'Box (Extrusión)' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'polygon', label: 'Polygon (+ Holes)' },
  { kind: 'stadium', label: 'Stadium (Cápsula)' },
  { kind: 'arc_band', label: 'Arc Band (Curvo)' },
  { kind: 'revolve', label: 'Revolve (Torneado)' },
  { kind: 'sweep', label: 'Sweep (Trayectoria 3D)' },
  { kind: 'blend', label: 'Blend (Transición)' },
];

const PART_ROLES: PartRole[] = ['panel', 'trim', 'hardware', 'fixture'];

function Loop2DEditor({
  title,
  loop,
  unitMode = 'm',
  scopeIds,
  suggestions,
  scopeValues,
  onChange,
  testPrefix,
}: {
  title: string;
  loop: CustomLoop2D;
  unitMode?: UnitMode;
  scopeIds: ReadonlySet<string>;
  suggestions: readonly ScopeSuggestionItem[];
  scopeValues: ExprScope;
  onChange: (next: CustomLoop2D) => void;
  testPrefix: string;
}) {
  return (
    <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
          {title}
        </span>
        <select
          aria-label={title}
          data-testid={`${testPrefix}-type`}
          value={loop.type}
          onChange={(e) => onChange(createDefaultLoop2D(e.target.value as CustomLoop2D['type']))}
          className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#E5E7EB]"
        >
          <option value="circle">circle</option>
          <option value="stadium">stadium</option>
          <option value="points">points</option>
        </select>
      </div>

      {loop.type === 'circle' && (
        <div className="grid grid-cols-3 gap-1.5">
          <FormulaInput
            label="cx"
            value={loop.cx}
            unitMode={unitMode}
            onChangeNumeric={(cx) => onChange({ ...loop, cx })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
            testId={`${testPrefix}-cx`}
          />
          <FormulaInput
            label="cy"
            value={loop.cy}
            unitMode={unitMode}
            onChangeNumeric={(cy) => onChange({ ...loop, cy })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
            testId={`${testPrefix}-cy`}
          />
          <FormulaInput
            label="radius"
            value={loop.radius}
            unitMode={unitMode}
            onChangeNumeric={(radius) => onChange({ ...loop, radius })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
            testId={`${testPrefix}-radius`}
          />
        </div>
      )}

      {loop.type === 'stadium' && (
        <div className="grid grid-cols-2 gap-1.5">
          <FormulaInput
            label="cx"
            value={loop.cx}
            unitMode={unitMode}
            onChangeNumeric={(cx) => onChange({ ...loop, cx })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
          />
          <FormulaInput
            label="cy"
            value={loop.cy}
            unitMode={unitMode}
            onChangeNumeric={(cy) => onChange({ ...loop, cy })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
          />
          <FormulaInput
            label="rMinor"
            value={loop.rMinor}
            unitMode={unitMode}
            onChangeNumeric={(rMinor) => onChange({ ...loop, rMinor })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
          />
          <FormulaInput
            label="halfStraight"
            value={loop.halfStraight}
            unitMode={unitMode}
            onChangeNumeric={(halfStraight) => onChange({ ...loop, halfStraight })}
            scopeIds={scopeIds}
            suggestions={suggestions}
            scopeValues={scopeValues}
            compact
          />
          <div className="col-span-2 flex items-center gap-2">
            <span className="font-mono-cad text-[10px] text-[#9CA3AF]">orientation</span>
            <select
              value={loop.orientation}
              onChange={(e) =>
                onChange({ ...loop, orientation: e.target.value as 'H' | 'V' })
              }
              className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#E5E7EB]"
            >
              <option value="H">H</option>
              <option value="V">V</option>
            </select>
          </div>
        </div>
      )}

      {loop.type === 'points' && (
        <div className="space-y-1.5">
          {loop.points.map((pt, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_auto] items-end gap-1">
              <FormulaInput
                label={`P${idx}.x`}
                value={pt[0]}
                unitMode={unitMode}
                onChangeNumeric={(x) => {
                  const nextPts: ExprVec2[] = loop.points.map((p, i) =>
                    i === idx ? [x, p[1]] : p
                  );
                  onChange({ ...loop, points: nextPts });
                }}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label={`P${idx}.y`}
                value={pt[1]}
                unitMode={unitMode}
                onChangeNumeric={(y) => {
                  const nextPts: ExprVec2[] = loop.points.map((p, i) =>
                    i === idx ? [p[0], y] : p
                  );
                  onChange({ ...loop, points: nextPts });
                }}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <button
                type="button"
                disabled={loop.points.length <= 3}
                aria-label="Remove point"
                onClick={() =>
                  onChange({ ...loop, points: loop.points.filter((_, i) => i !== idx) })
                }
                className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({ ...loop, points: [...loop.points, [0.1, 0.1]] })
            }
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
          >
            <Plus className="h-3 w-3" />
            Point
          </button>
        </div>
      )}
    </div>
  );
}

function RepeatSpecFields({
  repeat,
  outerScopeIds,
  outerSuggestions,
  scopeValues,
  language,
  onChange,
  testPrefix,
}: {
  repeat: CustomRepeatSpec;
  outerScopeIds: ReadonlySet<string>;
  outerSuggestions: readonly ScopeSuggestionItem[];
  scopeValues: ExprScope;
  language: Language;
  onChange: (next: CustomRepeatSpec) => void;
  testPrefix: string;
}) {
  return (
    <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.repeatVarName')}
          </span>
          <input
            type="text"
            data-testid={`${testPrefix}-varname`}
            value={repeat.varName}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => onChange({ ...repeat, varName: e.target.value })}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          />
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.repeatIndexVar')}
          </span>
          <input
            type="text"
            value={repeat.indexVarName ?? ''}
            placeholder="idx"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => {
              const v = e.target.value.trim();
              const next = { ...repeat };
              if (v) next.indexVarName = v;
              else delete next.indexVarName;
              onChange(next);
            }}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <FormulaInput
          label={translate(language, 'builder.parts.repeatCount')}
          value={repeat.countExpr}
          valueKind="count"
          onChangeNumeric={(countExpr) => onChange({ ...repeat, countExpr })}
          scopeIds={outerScopeIds}
          suggestions={outerSuggestions}
          scopeValues={scopeValues}
          compact
          testId={`${testPrefix}-count`}
        />
        <FormulaInput
          label={translate(language, 'builder.parts.repeatStart')}
          value={repeat.startExpr ?? 0}
          valueKind="raw"
          onChangeNumeric={(startExpr) => onChange({ ...repeat, startExpr })}
          scopeIds={outerScopeIds}
          suggestions={outerSuggestions}
          scopeValues={scopeValues}
          compact
          testId={`${testPrefix}-start`}
        />
        <FormulaInput
          label={translate(language, 'builder.parts.repeatStep')}
          value={repeat.stepExpr ?? 1}
          valueKind="raw"
          onChangeNumeric={(stepExpr) => onChange({ ...repeat, stepExpr })}
          scopeIds={outerScopeIds}
          suggestions={outerSuggestions}
          scopeValues={scopeValues}
          compact
          testId={`${testPrefix}-step`}
        />
      </div>
    </div>
  );
}

export function PartEditorForm({
  spec,
  item,
  partPath,
  language,
  unitMode = 'm',
  builderMode = 'expert',
  scopeValues,
  partDiagnostics,
  onChangeItem,
  onAddChildPart,
  onSwitchToExpert,
}: PartEditorFormProps) {
  const { scopeIds, suggestions } = buildScopeSuggestions(spec, {
    partPath,
    scopeValues,
  });

  const outerScope = buildScopeSuggestions(spec, {
    partPath: partPath.slice(0, -1),
    scopeValues,
  });

  const visOptions = [
    ...spec.params
      .filter((p) => p.kind === 'boolean' && p.revitBinding === 'visibility_yesno')
      .map((p) => p.id),
    ...(spec.derivedParams ?? []).map((d) => d.id),
  ];

  const solidTargetSuggestions = collectSolidPartIdSuggestions(spec.parts);
  const isSimple = builderMode === 'simple';

  // In Simple Mode, delegate box, cylinder, and repeat items to the visual ArchitectPartEditor
  if (isSimple && (item.kind === 'box' || item.kind === 'cylinder' || item.kind === 'repeat')) {
    return (
      <div className="space-y-3" data-testid="part-editor-simple-wrapper">
        {partDiagnostics.length > 0 && (
          <div
            role="alert"
            data-testid="part-diagnostics-box"
            className="space-y-1 border border-[#EF4444]/80 bg-[#1F1215] p-2.5 text-[11px] text-[#FCA5A5]"
          >
            {partDiagnostics.map((d, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                <span>
                  <strong className="font-mono-cad">[{d.category.toUpperCase()} · {d.code}]</strong>{' '}
                  {d.message}
                </span>
              </div>
            ))}
          </div>
        )}
        <ArchitectPartEditor
          spec={spec}
          item={item}
          language={language}
          unitMode={unitMode}
          scopeValues={scopeValues}
          outerScopeIds={outerScope.scopeIds}
          onChangeItem={onChangeItem}
          onSwitchToExpert={() => onSwitchToExpert?.()}
        />
      </div>
    );
  }

  // Repeat block editor
  if (item.kind === 'repeat') {
    const block = item as CustomPartRepeatBlock;
    const innerVars = Object.entries(block.variables ?? {});
    const innerLoopVars: Array<{ name: string; source: 'loop' | 'variable' }> = [
      ...(block.repeat.varName ? [{ name: block.repeat.varName, source: 'loop' as const }] : []),
      ...(block.repeat.indexVarName
        ? [{ name: block.repeat.indexVarName, source: 'loop' as const }]
        : []),
      ...innerVars.map(([name]) => ({ name, source: 'variable' as const })),
    ];
    const innerScope = buildScopeSuggestions(spec, {
      partPath,
      extraLoopVars: innerLoopVars,
      scopeValues,
    });

    return (
      <div className="space-y-3" data-testid="part-editor-repeat">
        <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-2">
          <div className="flex items-center gap-1.5 font-mono-cad text-xs font-semibold text-[#FCD34D]">
            <Repeat className="h-3.5 w-3.5" />
            <span>{translate(language, 'builder.parts.repeatConfig')}</span>
          </div>
          {onAddChildPart && (
            <button
              type="button"
              data-testid="repeat-add-child-box-btn"
              onClick={() => onAddChildPart(partPath, 'box')}
              className="flex items-center gap-1 border border-[#2563EB] bg-[#2563EB]/20 px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:bg-[#2563EB]/35"
            >
              <Plus className="h-3 w-3" />
              {translate(language, 'builder.parts.addChildPart')}
            </button>
          )}
        </div>

        {partDiagnostics.length > 0 && (
          <div
            role="alert"
            data-testid="part-diagnostics-box"
            className="space-y-1 border border-[#EF4444]/70 bg-[#1F1215] p-2 text-[11px] text-[#FCA5A5]"
          >
            {partDiagnostics.map((d, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                <span>
                  <strong className="font-mono-cad">{d.code}:</strong> {d.message}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="font-mono-cad text-[10px] text-[#9CA3AF]">Block ID</span>
            <input
              type="text"
              value={block.id ?? ''}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => onChangeItem({ ...block, id: e.target.value })}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
            />
          </label>
          <FormulaInput
            label={translate(language, 'builder.parts.when')}
            value={block.when ?? ''}
            mode="condition"
            allowEmpty
            placeholder="e.g. estilo == 'A'"
            onChangeText={(val) => {
              const next = { ...block };
              if (val.trim()) next.when = val;
              else delete next.when;
              onChangeItem(next);
            }}
            scopeIds={outerScope.scopeIds}
            suggestions={outerScope.suggestions}
            scopeValues={scopeValues}
            compact
          />
        </div>

        <RepeatSpecFields
          repeat={block.repeat}
          outerScopeIds={outerScope.scopeIds}
          outerSuggestions={outerScope.suggestions}
          scopeValues={scopeValues}
          language={language}
          onChange={(repeat) => onChangeItem({ ...block, repeat })}
          testPrefix="repeat-block"
        />

        {/* Repeat-scoped local variables */}
        <div className="space-y-1.5 border border-[#2A2F38] bg-[#141619] p-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              {translate(language, 'builder.parts.repeatVars')}
            </span>
            <button
              type="button"
              onClick={() => {
                const used = new Set([
                  ...innerScope.scopeIds,
                  ...Object.keys(block.variables ?? {}),
                ]);
                const name = makeUniqueIdentifier('v_local', used);
                onChangeItem({
                  ...block,
                  variables: { ...(block.variables ?? {}), [name]: 0 },
                });
              }}
              className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
            >
              <Plus className="h-3 w-3" />
              Var
            </button>
          </div>
          {innerVars.map(([vName, vExpr], idx) => (
            <div key={idx} className="grid grid-cols-[110px_1fr_auto] items-end gap-1.5">
              <DeferredIdentifierInput
                value={vName}
                ariaLabel="Local variable name"
                testId={`repeat-local-var-name-${idx}`}
                errorTitle={translate(language, 'builder.params.renameError')}
                onCommit={(newName) => {
                  const renamed = renameRepeatLocalVariable(
                    block,
                    vName,
                    newName,
                    outerScope.scopeIds
                  );
                  if (renamed === block) return false;
                  onChangeItem(renamed);
                  return true;
                }}
                className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[11px] text-[#6EE7B7] focus:border-[#2563EB] focus:outline-none"
              />
              <FormulaInput
                label={`= ${vName}`}
                value={vExpr}
                unitMode={unitMode}
                onChangeNumeric={(nextVal) =>
                  onChangeItem({
                    ...block,
                    variables: { ...(block.variables ?? {}), [vName]: nextVal },
                  })
                }
                scopeIds={innerScope.scopeIds}
                suggestions={innerScope.suggestions}
                scopeValues={scopeValues}
                compact
              />
              <button
                type="button"
                aria-label="Delete local variable"
                onClick={() => {
                  const nextVars = { ...(block.variables ?? {}) };
                  delete nextVars[vName];
                  onChangeItem({
                    ...block,
                    variables: Object.keys(nextVars).length > 0 ? nextVars : undefined,
                  });
                }}
                className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Concrete geometric part editor
  const part = item as CustomPartSpec;
  const updatePart = (patch: Partial<CustomPartSpec>) => {
    onChangeItem({ ...part, ...patch } as CustomPartSpec);
  };

  const handleKindChange = (newKind: CustomPartSpec['kind']) => {
    if (newKind === part.kind) return;
    const fresh = createDefaultPart(newKind, part.materialId, collectAllPartIds(spec.parts));
    onChangeItem({
      ...fresh,
      id: part.id,
      materialId: part.materialId,
      partRole: part.partRole,
      subcategory: part.subcategory,
      visibilityParamId: part.visibilityParamId,
      when: part.when,
      rotation: part.rotation,
      pivot: part.pivot,
      isVoid: part.isVoid,
      cutTargetIds: part.cutTargetIds,
      repeat: part.repeat,
    });
  };

  const hasRotation = Boolean(part.rotation);
  const rot: ExprVec3 = part.rotation ?? [0, 0, 0];
  const piv: ExprVec3 = part.pivot ?? [0, 0, 0];

  return (
    <div className="space-y-3" data-testid="part-editor-form" data-part-id={part.id}>
      {partDiagnostics.length > 0 && (
        <div
          role="alert"
          data-testid="part-diagnostics-box"
          className="space-y-1 border border-[#EF4444]/80 bg-[#1F1215] p-2.5 text-[11px] text-[#FCA5A5]"
        >
          {partDiagnostics.map((d, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
              <span>
                <strong className="font-mono-cad">[{d.category.toUpperCase()} · {d.code}]</strong>{' '}
                {d.message}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Identity, Kind & Material */}
      <div className="grid grid-cols-2 gap-2">
        <FormulaInput
          label={translate(language, 'builder.parts.id')}
          value={part.id}
          mode="template"
          onChangeText={(id) => updatePart({ id })}
          scopeIds={scopeIds}
          suggestions={suggestions}
          scopeValues={scopeValues}
          compact
          testId="part-field-id"
        />

        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.kind')}
          </span>
          <select
            data-testid="part-field-kind"
            value={part.kind}
            onChange={(e) => handleKindChange(e.target.value as CustomPartSpec['kind'])}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {PART_KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.material')}
          </span>
          <select
            data-testid="part-field-material"
            value={part.materialId}
            onChange={(e) => updatePart({ materialId: e.target.value })}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {spec.materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.id} ({m.label[language]})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.role')}
          </span>
          <select
            value={part.partRole ?? 'panel'}
            onChange={(e) => updatePart({ partRole: e.target.value as PartRole })}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {PART_ROLES.map((r) => (
              <option key={r} value={r}>
                {translate(language, `builder.role.${r}`)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Advanced shapes in Simple Mode show a focused banner pointing to Expert Mode */}
      {isSimple && (ADVANCED_MODE_PART_KINDS as readonly string[]).includes(part.kind) ? (
        <div
          data-testid="simple-advanced-shape-notice"
          className="space-y-2.5 border border-[#F59E0B]/50 bg-[#1B1710] p-3 text-xs text-[#FDE68A]"
        >
          <div className="flex items-center gap-1.5 font-mono-cad font-semibold">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{translate(language, 'builder.simple.advancedShapeTitle')}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#D1D5DB]">
            {translate(language, 'builder.simple.advancedShapeBody')}
          </p>
          <button
            type="button"
            data-testid="simple-open-expert-btn"
            onClick={() => onSwitchToExpert?.()}
            className="border border-[#3B82F6] bg-[#2563EB]/25 px-2.5 py-1 font-mono-cad text-[11px] font-medium text-[#DBEAFE] hover:bg-[#2563EB]/40"
          >
            {translate(language, 'builder.simple.openExpertBtn')}
          </button>
        </div>
      ) : (
      <>
      {/* Geometry-specific Formula Fields */}
      <fieldset className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
        <legend className="px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
          {part.kind.toUpperCase()}
        </legend>

        {part.kind === 'box' && (
          <div className="grid grid-cols-2 gap-2">
            <FormulaInput
              label="x1"
              value={part.x1}
              unitMode={unitMode}
              onChangeNumeric={(x1) => onChangeItem({ ...part, x1 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-x1"
            />
            <FormulaInput
              label="x2"
              value={part.x2}
              unitMode={unitMode}
              onChangeNumeric={(x2) => onChangeItem({ ...part, x2 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-x2"
            />
            <FormulaInput
              label="y1"
              value={part.y1}
              unitMode={unitMode}
              onChangeNumeric={(y1) => onChangeItem({ ...part, y1 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-y1"
            />
            <FormulaInput
              label="y2"
              value={part.y2}
              unitMode={unitMode}
              onChangeNumeric={(y2) => onChangeItem({ ...part, y2 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-y2"
            />
            <FormulaInput
              label="zIni"
              value={part.zIni}
              unitMode={unitMode}
              onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-zIni"
            />
            <FormulaInput
              label="zFin"
              value={part.zFin}
              unitMode={unitMode}
              onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
              testId="part-field-zFin"
            />
          </div>
        )}

        {part.kind === 'cylinder' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">axis</span>
                <select
                  value={part.axis ?? 'Z'}
                  onChange={(e) =>
                    onChangeItem({ ...part, axis: e.target.value as 'Z' | 'X' | 'Y' })
                  }
                  className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                >
                  <option value="Z">Z (Vertical)</option>
                  <option value="X">X (Horizontal X)</option>
                  <option value="Y">Y (Horizontal Y)</option>
                </select>
              </label>
              <FormulaInput
                label="radius"
                value={part.radius}
                unitMode={unitMode}
                onChangeNumeric={(radius) => onChangeItem({ ...part, radius })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
                testId="part-field-radius"
              />
              <FormulaInput
                label="cx"
                value={part.cx}
                unitMode={unitMode}
                onChangeNumeric={(cx) => onChangeItem({ ...part, cx })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="cy"
                value={part.cy}
                unitMode={unitMode}
                onChangeNumeric={(cy) => onChangeItem({ ...part, cy })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="zIni"
                value={part.zIni}
                unitMode={unitMode}
                onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="zFin"
                value={part.zFin}
                unitMode={unitMode}
                onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
            </div>
            {(part.axis === 'X' || part.axis === 'Y') && (
              <div className="grid grid-cols-3 gap-1.5 border-t border-[#2A2F38] pt-2">
                <FormulaInput
                  label="cz"
                  value={part.cz ?? 0.4}
                  unitMode={unitMode}
                  onChangeNumeric={(cz) => onChangeItem({ ...part, cz })}
                  scopeIds={scopeIds}
                  suggestions={suggestions}
                  scopeValues={scopeValues}
                  compact
                />
                {part.axis === 'X' ? (
                  <>
                    <FormulaInput
                      label="xIni"
                      value={part.xIni ?? 0}
                      unitMode={unitMode}
                      onChangeNumeric={(xIni) => onChangeItem({ ...part, xIni })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="xFin"
                      value={part.xFin ?? 0.3}
                      unitMode={unitMode}
                      onChangeNumeric={(xFin) => onChangeItem({ ...part, xFin })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                  </>
                ) : (
                  <>
                    <FormulaInput
                      label="yIni"
                      value={part.yIni ?? 0}
                      unitMode={unitMode}
                      onChangeNumeric={(yIni) => onChangeItem({ ...part, yIni })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                    <FormulaInput
                      label="yFin"
                      value={part.yFin ?? 0.3}
                      unitMode={unitMode}
                      onChangeNumeric={(yFin) => onChangeItem({ ...part, yFin })}
                      scopeIds={scopeIds}
                      suggestions={suggestions}
                      scopeValues={scopeValues}
                      compact
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {part.kind === 'polygon' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <FormulaInput
                label="zIni"
                value={part.zIni}
                unitMode={unitMode}
                onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="zFin"
                value={part.zFin}
                unitMode={unitMode}
                onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.parts.vertices')}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeItem({ ...part, outer: [...part.outer, [0.1, 0.1]] })}
                  className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                >
                  {translate(language, 'builder.parts.addVertex')}
                </button>
              </div>
              {part.outer.map((pt, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_1fr_auto] items-end gap-1">
                  <FormulaInput
                    label={`V${idx}.x`}
                    value={pt[0]}
                    unitMode={unitMode}
                    onChangeNumeric={(x) => {
                      const nextOuter: ExprVec2[] = part.outer.map((p, i) =>
                        i === idx ? [x, p[1]] : p
                      );
                      onChangeItem({ ...part, outer: nextOuter });
                    }}
                    scopeIds={scopeIds}
                    suggestions={suggestions}
                    scopeValues={scopeValues}
                    compact
                  />
                  <FormulaInput
                    label={`V${idx}.y`}
                    value={pt[1]}
                    unitMode={unitMode}
                    onChangeNumeric={(y) => {
                      const nextOuter: ExprVec2[] = part.outer.map((p, i) =>
                        i === idx ? [p[0], y] : p
                      );
                      onChangeItem({ ...part, outer: nextOuter });
                    }}
                    scopeIds={scopeIds}
                    suggestions={suggestions}
                    scopeValues={scopeValues}
                    compact
                  />
                  <button
                    type="button"
                    disabled={part.outer.length <= 3}
                    aria-label="Remove vertex"
                    onClick={() =>
                      onChangeItem({ ...part, outer: part.outer.filter((_, i) => i !== idx) })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 border-t border-[#2A2F38] pt-2">
              <div className="flex items-center justify-between">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.parts.holes')} ({part.holes?.length ?? 0})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeItem({
                      ...part,
                      holes: [...(part.holes ?? []), createDefaultLoop2D('circle')],
                    })
                  }
                  className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                >
                  {translate(language, 'builder.parts.addHole')}
                </button>
              </div>
              {(part.holes ?? []).map((hole, hIdx) => (
                <div key={hIdx} className="space-y-1">
                  <Loop2DEditor
                    title={`Hole #${hIdx + 1}`}
                    loop={hole}
                    unitMode={unitMode}
                    scopeIds={scopeIds}
                    suggestions={suggestions}
                    scopeValues={scopeValues}
                    testPrefix={`part-hole-${hIdx}`}
                    onChange={(nextHole) => {
                      const nextHoles = (part.holes ?? []).map((h, i) =>
                        i === hIdx ? nextHole : h
                      );
                      onChangeItem({ ...part, holes: nextHoles });
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const nextHoles = (part.holes ?? []).filter((_, i) => i !== hIdx);
                      onChangeItem({ ...part, holes: nextHoles.length > 0 ? nextHoles : undefined });
                    }}
                    className="font-mono-cad text-[10px] text-[#FCA5A5] hover:underline"
                  >
                    Remove hole #{hIdx + 1}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {part.kind === 'stadium' && (
          <div className="grid grid-cols-2 gap-2">
            <FormulaInput
              label="cx"
              value={part.cx}
              unitMode={unitMode}
              onChangeNumeric={(cx) => onChangeItem({ ...part, cx })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="cy"
              value={part.cy}
              unitMode={unitMode}
              onChangeNumeric={(cy) => onChangeItem({ ...part, cy })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="rMinor"
              value={part.rMinor}
              unitMode={unitMode}
              onChangeNumeric={(rMinor) => onChangeItem({ ...part, rMinor })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="halfStraight"
              value={part.halfStraight}
              unitMode={unitMode}
              onChangeNumeric={(halfStraight) => onChangeItem({ ...part, halfStraight })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="zIni"
              value={part.zIni}
              unitMode={unitMode}
              onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="zFin"
              value={part.zFin}
              unitMode={unitMode}
              onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <label className="col-span-2 flex items-center gap-2">
              <span className="font-mono-cad text-[10px] text-[#9CA3AF]">orientation</span>
              <select
                value={part.orientation}
                onChange={(e) =>
                  onChangeItem({ ...part, orientation: e.target.value as 'H' | 'V' })
                }
                className="border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[11px] text-[#E5E7EB]"
              >
                <option value="H">H (Horizontal)</option>
                <option value="V">V (Vertical)</option>
              </select>
            </label>
          </div>
        )}

        {part.kind === 'arc_band' && (
          <div className="grid grid-cols-2 gap-2">
            <FormulaInput
              label="cx"
              value={part.cx}
              unitMode={unitMode}
              onChangeNumeric={(cx) => onChangeItem({ ...part, cx })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="cy"
              value={part.cy}
              unitMode={unitMode}
              onChangeNumeric={(cy) => onChangeItem({ ...part, cy })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="rInt"
              value={part.rInt}
              unitMode={unitMode}
              onChangeNumeric={(rInt) => onChangeItem({ ...part, rInt })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="rExt"
              value={part.rExt}
              unitMode={unitMode}
              onChangeNumeric={(rExt) => onChangeItem({ ...part, rExt })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <AngleFormulaInput
              label="angIni (°)"
              value={part.angIni}
              onChangeRadians={(angIni) => onChangeItem({ ...part, angIni: angIni ?? 0 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              testId="part-field-angIni"
              compact
            />
            <AngleFormulaInput
              label="angFin (°)"
              value={part.angFin}
              onChangeRadians={(angFin) => onChangeItem({ ...part, angFin: angFin ?? 0 })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              testId="part-field-angFin"
              compact
            />
            <FormulaInput
              label="zIni"
              value={part.zIni}
              unitMode={unitMode}
              onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
            <FormulaInput
              label="zFin"
              value={part.zFin}
              unitMode={unitMode}
              onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              compact
            />
          </div>
        )}

        {part.kind === 'revolve' && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-1.5">
              {(['X', 'Y', 'Z'] as const).map((axis, i) => (
                <FormulaInput
                  key={axis}
                  label={`origin.${axis}`}
                  value={part.axisOrigin[i]}
                  unitMode={unitMode}
                  onChangeNumeric={(val) => {
                    const next: ExprVec3 = [...part.axisOrigin] as ExprVec3;
                    next[i] = val;
                    onChangeItem({ ...part, axisOrigin: next });
                  }}
                  scopeIds={scopeIds}
                  suggestions={suggestions}
                  scopeValues={scopeValues}
                  compact
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <AngleFormulaInput
                label="angle (°)"
                value={part.angle}
                onChangeRadians={(angle) => onChangeItem({ ...part, angle: angle ?? 0 })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                testId="part-field-revolve-angle"
                compact
              />
              <AngleFormulaInput
                label="startAngle (°)"
                value={part.startAngle}
                allowEmpty
                onChangeRadians={(startAngle) => {
                  const next = { ...part };
                  if (startAngle !== undefined && String(startAngle).trim() !== '') {
                    next.startAngle = startAngle;
                  } else {
                    delete next.startAngle;
                  }
                  onChangeItem(next);
                }}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                testId="part-field-revolve-startAngle"
                compact
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.parts.profileRz')}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeItem({ ...part, profile: [...part.profile, [0.03, 0.2]] })}
                  className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                >
                  {translate(language, 'builder.parts.addPoint')}
                </button>
              </div>
              {part.profile.map((pt, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_1fr_auto] items-end gap-1">
                  <FormulaInput
                    label={`r${idx}`}
                    value={pt[0]}
                    unitMode={unitMode}
                    onChangeNumeric={(r) => {
                      const nextProf: ExprVec2[] = part.profile.map((p, i) =>
                        i === idx ? [r, p[1]] : p
                      );
                      onChangeItem({ ...part, profile: nextProf });
                    }}
                    scopeIds={scopeIds}
                    suggestions={suggestions}
                    scopeValues={scopeValues}
                    compact
                  />
                  <FormulaInput
                    label={`z${idx}`}
                    value={pt[1]}
                    unitMode={unitMode}
                    onChangeNumeric={(z) => {
                      const nextProf: ExprVec2[] = part.profile.map((p, i) =>
                        i === idx ? [p[0], z] : p
                      );
                      onChangeItem({ ...part, profile: nextProf });
                    }}
                    scopeIds={scopeIds}
                    suggestions={suggestions}
                    scopeValues={scopeValues}
                    compact
                  />
                  <button
                    type="button"
                    disabled={part.profile.length <= 3}
                    aria-label="Remove profile point"
                    onClick={() =>
                      onChangeItem({ ...part, profile: part.profile.filter((_, i) => i !== idx) })
                    }
                    className="border border-[#2A2F38] bg-[#0E1013] p-1 text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {part.kind === 'sweep' && (
          <div className="space-y-2">
            <Loop2DEditor
              title="Sweep Profile"
              loop={part.profile}
              unitMode={unitMode}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              testPrefix="part-sweep-profile"
              onChange={(profile) => onChangeItem({ ...part, profile })}
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.parts.sweepPath')} ({part.path.length})
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const prevEnd = part.path[part.path.length - 1]?.end ?? [0.1, 0.1, 0.2];
                      onChangeItem({
                        ...part,
                        path: [
                          ...part.path,
                          { kind: 'line', start: [...prevEnd] as ExprVec3, end: [0.5, 0.2, 0.2] },
                        ],
                      });
                    }}
                    className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                  >
                    {translate(language, 'builder.parts.addLineSeg')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const prevEnd = part.path[part.path.length - 1]?.end ?? [0.1, 0.1, 0.2];
                      onChangeItem({
                        ...part,
                        path: [
                          ...part.path,
                          {
                            kind: 'arc',
                            start: [...prevEnd] as ExprVec3,
                            mid: [0.35, 0.28, 0.2],
                            end: [0.5, 0.2, 0.2],
                          },
                        ],
                      });
                    }}
                    className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD]"
                  >
                    {translate(language, 'builder.parts.addArcSeg')}
                  </button>
                </div>
              </div>
              {part.path.map((seg, sIdx) => (
                <div key={sIdx} className="space-y-1 border border-[#2A2F38] bg-[#0E1013] p-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-cad text-[10px] uppercase text-[#60A5FA]">
                      #{sIdx + 1} · {seg.kind}
                    </span>
                    <button
                      type="button"
                      disabled={part.path.length <= 1}
                      aria-label="Remove sweep segment"
                      onClick={() =>
                        onChangeItem({
                          ...part,
                          path: part.path.filter((_, i) => i !== sIdx),
                        })
                      }
                      className="text-[#9CA3AF] hover:text-[#EF4444] disabled:opacity-35"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  {(['start', ...(seg.kind === 'arc' ? ['mid'] : []), 'end'] as const).map((ptKey) => {
                    const vec =
                      ptKey === 'mid' && seg.kind === 'arc'
                        ? seg.mid
                        : ptKey === 'start'
                          ? seg.start
                          : seg.end;
                    return (
                      <div key={ptKey} className="grid grid-cols-3 gap-1">
                        {(['x', 'y', 'z'] as const).map((ax, ai) => (
                          <FormulaInput
                            key={ax}
                            label={`${ptKey}.${ax}`}
                            value={vec[ai]}
                            unitMode={unitMode}
                            onChangeNumeric={(val) => {
                              const nextVec: ExprVec3 = [...vec] as ExprVec3;
                              nextVec[ai] = val;
                              const nextPath: CustomSweepPathSegment[] = part.path.map((s, i) => {
                                if (i !== sIdx) return s;
                                if (ptKey === 'mid' && s.kind === 'arc') {
                                  return { ...s, mid: nextVec };
                                }
                                if (ptKey === 'start') return { ...s, start: nextVec };
                                return { ...s, end: nextVec };
                              });
                              onChangeItem({ ...part, path: nextPath });
                            }}
                            scopeIds={scopeIds}
                            suggestions={suggestions}
                            scopeValues={scopeValues}
                            compact
                          />
                        ))}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {part.kind === 'blend' && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <FormulaInput
                label="zIni"
                value={part.zIni}
                unitMode={unitMode}
                onChangeNumeric={(zIni) => onChangeItem({ ...part, zIni })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
              <FormulaInput
                label="zFin"
                value={part.zFin}
                unitMode={unitMode}
                onChangeNumeric={(zFin) => onChangeItem({ ...part, zFin })}
                scopeIds={scopeIds}
                suggestions={suggestions}
                scopeValues={scopeValues}
                compact
              />
            </div>
            <Loop2DEditor
              title="Bottom Profile"
              loop={part.bottomProfile}
              unitMode={unitMode}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              testPrefix="part-blend-bottom"
              onChange={(bottomProfile) => onChangeItem({ ...part, bottomProfile })}
            />
            <Loop2DEditor
              title="Top Profile"
              loop={part.topProfile}
              unitMode={unitMode}
              scopeIds={scopeIds}
              suggestions={suggestions}
              scopeValues={scopeValues}
              testPrefix="part-blend-top"
              onChange={(topProfile) => onChangeItem({ ...part, topProfile })}
            />
          </div>
        )}
      </fieldset>

      {/* Visibility, When Guard, Rotation, Void & Shorthand Repeat (Expert Mode only) */}
      {!isSimple && (
        <>
          <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.visibilityParam')}
          </span>
          <select
            value={part.visibilityParamId ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              const next = { ...part };
              if (v) next.visibilityParamId = v;
              else delete next.visibilityParamId;
              onChangeItem(next);
            }}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
          >
            <option value="">{translate(language, 'builder.parts.none')}</option>
            {visOptions.map((vid) => (
              <option key={vid} value={vid}>
                {vid}
              </option>
            ))}
          </select>
        </label>

        <FormulaInput
          label={translate(language, 'builder.parts.when')}
          value={part.when ?? ''}
          mode="condition"
          allowEmpty
          placeholder="e.g. estilo == 'A'"
          onChangeText={(val) => {
            const next = { ...part };
            if (val.trim()) next.when = val;
            else delete next.when;
            onChangeItem(next);
          }}
          scopeIds={scopeIds}
          suggestions={suggestions}
          scopeValues={scopeValues}
          compact
          testId="part-field-when"
        />
      </div>

      {/* 3D Rotation & Pivot */}
      <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#D1D5DB]">
          <input
            type="checkbox"
            checked={hasRotation}
            onChange={(e) => {
              if (e.target.checked) {
                updatePart({ rotation: [0, 0, 0], pivot: [0, 0, 0] });
              } else {
                const next = { ...part };
                delete next.rotation;
                delete next.pivot;
                onChangeItem(next);
              }
            }}
            className="accent-[#2563EB]"
          />
          <span className="font-mono-cad text-[11px]">
            {translate(language, 'builder.parts.enableRotation')}
          </span>
        </label>
        {hasRotation && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-3 gap-1.5">
              {(['rx', 'ry', 'rz'] as const).map((ax, i) => (
                <AngleFormulaInput
                  key={ax}
                  label={`${ax} (°)`}
                  value={rot[i]}
                  onChangeRadians={(val) => {
                    const nextRot: ExprVec3 = [...rot] as ExprVec3;
                    nextRot[i] = val ?? 0;
                    updatePart({ rotation: nextRot });
                  }}
                  scopeIds={scopeIds}
                  suggestions={suggestions}
                  scopeValues={scopeValues}
                  testId={`part-field-${ax}`}
                  compact
                />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['pivot.x', 'pivot.y', 'pivot.z'] as const).map((ax, i) => (
                <FormulaInput
                  key={ax}
                  label={ax}
                  value={piv[i]}
                  unitMode={unitMode}
                  onChangeNumeric={(val) => {
                    const nextPiv: ExprVec3 = [...piv] as ExprVec3;
                    nextPiv[i] = val;
                    updatePart({ pivot: nextPiv });
                  }}
                  scopeIds={scopeIds}
                  suggestions={suggestions}
                  scopeValues={scopeValues}
                  compact
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Void & Cut Targets */}
      <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#FDBA74]">
          <input
            type="checkbox"
            data-testid="part-field-isVoid"
            checked={Boolean(part.isVoid)}
            onChange={(e) => {
              if (e.target.checked) {
                updatePart({ isVoid: true });
              } else {
                const next = { ...part };
                delete next.isVoid;
                delete next.cutTargetIds;
                onChangeItem(next);
              }
            }}
            className="accent-[#F97316]"
          />
          <span className="font-mono-cad text-[11px]">
            {translate(language, 'builder.parts.isVoid')}
          </span>
        </label>
        {part.isVoid && (
          <div className="space-y-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                {translate(language, 'builder.parts.cutTargets')}
              </span>
              <input
                type="text"
                data-testid="part-field-cutTargets"
                value={(part.cutTargetIds ?? []).join(', ')}
                placeholder={solidTargetSuggestions.slice(0, 2).join(', ') || 'cubierta_superior'}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => {
                  const list = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const next = { ...part };
                  if (list.length > 0) next.cutTargetIds = list;
                  else delete next.cutTargetIds;
                  onChangeItem(next);
                }}
                className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
              />
            </label>
            {solidTargetSuggestions.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {solidTargetSuggestions.slice(0, 6).map((sid) => {
                  const active = (part.cutTargetIds ?? []).includes(sid);
                  return (
                    <button
                      key={sid}
                      type="button"
                      onClick={() => {
                        const prev = part.cutTargetIds ?? [];
                        const nextList = active
                          ? prev.filter((x) => x !== sid)
                          : [...prev, sid];
                        const next = { ...part };
                        if (nextList.length > 0) next.cutTargetIds = nextList;
                        else delete next.cutTargetIds;
                        onChangeItem(next);
                      }}
                      className={`border px-1.5 py-0.5 font-mono-cad text-[10px] ${
                        active
                          ? 'border-[#F97316] bg-[#F97316]/25 text-[#FED7AA]'
                          : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                      }`}
                    >
                      {sid}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Optional shorthand repeat directly on part */}
      <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2">
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#D1D5DB]">
          <input
            type="checkbox"
            checked={Boolean(part.repeat)}
            onChange={(e) => {
              if (e.target.checked) {
                const varName = makeUniqueIdentifier('k', outerScope.scopeIds);
                updatePart({
                  repeat: { varName, countExpr: 2, startExpr: 0, stepExpr: 1 },
                });
              } else {
                const next = { ...part };
                delete next.repeat;
                onChangeItem(next);
              }
            }}
            className="accent-[#2563EB]"
          />
          <span className="font-mono-cad text-[11px]">
            {translate(language, 'builder.parts.shorthandRepeat')}
          </span>
        </label>
        {part.repeat && (
          <RepeatSpecFields
            repeat={part.repeat}
            outerScopeIds={outerScope.scopeIds}
            outerSuggestions={outerScope.suggestions}
            scopeValues={scopeValues}
            language={language}
            onChange={(repeat) => updatePart({ repeat })}
            testPrefix="part-shorthand-repeat"
          />
        )}
      </div>
        </>
      )}
      </>
      )}
    </div>
  );
}
