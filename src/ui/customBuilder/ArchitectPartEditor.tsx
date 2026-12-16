import { useId } from 'react';
import { Layers, Repeat, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  AnchoredBoxSpec,
  AnchoredCylinderSpec,
  approximateAnchoredBoxFromScope,
  AxisAnchorMode,
  AxisId,
  AxisPlacementSpec,
  AxisSizeSpec,
  CenterAnchorSpec,
  compileAnchoredBoxToCustomBox,
  compileAnchoredCylinderToCustomCylinder,
  compileSimpleRepeatBox,
  compileSimpleRepeatCylinder,
  createDefaultAnchoredCylinder,
  createDefaultSimpleRepeat,
  CustomBoxPartSpec,
  CustomCylinderPartSpec,
  CustomPartBase,
  CustomPartItem,
  CustomPartRepeatBlock,
  CustomTemplateSpecV1,
  detectEnvelopeParams,
  EDGE_BANDING_PRESETS,
  EdgeBandingPresetId,
  EnvelopeParamMapping,
  ExprScope,
  getEdgeBandingForPreset,
  inferAnchoredBoxFromCustomBox,
  inferAnchoredCylinderFromCustomCylinder,
  inferEdgeBandingPreset,
  inferSimpleRepeatBlock,
  Language,
  PartRole,
  SimpleRepeatConfig,
  STANDARD_BOARD_THICKNESSES_MM,
  toSnakeCaseIdentifier,
  UnitMode,
  unwrapSimpleRepeatToPart,
} from '../../core';
import { translate } from '../../i18n/strings';
import {
  displayUnitToMeters,
  isIntegerCountParam,
  metersToDisplayUnit,
} from './builderHelpers';

interface ArchitectPartEditorProps {
  spec: CustomTemplateSpecV1;
  item: CustomPartItem;
  language: Language;
  unitMode: UnitMode;
  scopeValues: ExprScope;
  outerScopeIds: ReadonlySet<string>;
  onChangeItem: (next: CustomPartItem) => void;
  onSwitchToExpert: () => void;
}

const PART_ROLES: PartRole[] = ['panel', 'trim', 'hardware', 'fixture'];
const ANCHOR_ORDER: AxisAnchorMode[] = ['start', 'center', 'end', 'stretch_inner', 'stretch_full'];
const CENTER_ANCHOR_ORDER: Array<'start' | 'center' | 'end'> = ['start', 'center', 'end'];

function detectBoardThicknessAxis(
  anchored: AnchoredBoxSpec,
  repeat?: SimpleRepeatConfig
): AxisId {
  if (repeat) return repeat.axis;

  const entries: Array<{ axis: AxisId; spec: AxisPlacementSpec }> = [
    { axis: 'X', spec: anchored.x },
    { axis: 'Y', spec: anchored.y },
    { axis: 'Z', spec: anchored.z },
  ];
  const sized = entries.filter(
    (e) => e.spec.anchor === 'start' || e.spec.anchor === 'center' || e.spec.anchor === 'end'
  );
  if (sized.length === 1) return sized[0].axis;

  const linked = sized.find((e) => e.spec.size.mode === 'thickness');
  if (linked) return linked.axis;

  if (sized.length > 0) {
    sized.sort((a, b) => {
      const ma = a.spec.size.mode === 'fixed' ? a.spec.size.meters : 0.018;
      const mb = b.spec.size.mode === 'fixed' ? b.spec.size.meters : 0.018;
      return ma - mb;
    });
    return sized[0].axis;
  }
  return 'Z';
}

function getAxisPlacement(anchored: AnchoredBoxSpec, axis: AxisId): AxisPlacementSpec {
  if (axis === 'X') return anchored.x;
  if (axis === 'Y') return anchored.y;
  return anchored.z;
}

function setAxisPlacement(
  anchored: AnchoredBoxSpec,
  axis: AxisId,
  next: AxisPlacementSpec
): AnchoredBoxSpec {
  if (axis === 'X') return { ...anchored, x: next };
  if (axis === 'Y') return { ...anchored, y: next };
  return { ...anchored, z: next };
}

function axisTitleKey(axis: AxisId): string {
  if (axis === 'X') return 'builder.simple.axisX';
  if (axis === 'Y') return 'builder.simple.axisY';
  return 'builder.simple.axisZ';
}

function anchorLabelKey(axis: AxisId, mode: AxisAnchorMode): string {
  return `builder.simple.anchor.${axis.toLowerCase()}.${mode}`;
}

function NumericUnitInput({
  id,
  label,
  meters,
  unitMode,
  minMeters,
  onChangeMeters,
  testId,
}: {
  id: string;
  label: string;
  meters: number;
  unitMode: UnitMode;
  minMeters?: number;
  onChangeMeters: (nextMeters: number) => void;
  testId?: string;
}) {
  const displayVal = metersToDisplayUnit(meters, unitMode, false);
  const step = unitMode === 'mm' ? 1 : 0.005;
  const minDisplay =
    minMeters !== undefined ? metersToDisplayUnit(minMeters, unitMode, false) : undefined;

  return (
    <label htmlFor={id} className="flex flex-col gap-0.5">
      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
        {label} ({unitMode})
      </span>
      <input
        id={id}
        type="number"
        step={step}
        min={minDisplay}
        data-testid={testId}
        value={displayVal}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (!Number.isFinite(parsed)) return;
          const m = displayUnitToMeters(parsed, unitMode, false);
          if (minMeters !== undefined && m < minMeters) return;
          onChangeMeters(m);
        }}
        className="w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
      />
    </label>
  );
}

function AxisAnchorCard({
  axis,
  placement,
  envelope,
  language,
  unitMode,
  controlledByRepeat,
  onChange,
}: {
  axis: AxisId;
  placement: AxisPlacementSpec;
  envelope: EnvelopeParamMapping;
  language: Language;
  unitMode: UnitMode;
  controlledByRepeat?: boolean;
  onChange: (next: AxisPlacementSpec) => void;
}) {
  const uid = useId();
  const axLower = axis.toLowerCase();
  const isSized =
    placement.anchor === 'start' ||
    placement.anchor === 'center' ||
    placement.anchor === 'end';
  const showSizeControls = isSized || controlledByRepeat;
  const fixedSizeMeters =
    placement.size.mode === 'fixed' ? placement.size.meters : envelope.fallbackThickness;

  const offsetLabel =
    placement.anchor === 'stretch_inner'
      ? translate(language, 'builder.simple.clearanceLabel')
      : placement.anchor === 'stretch_full'
        ? translate(language, 'builder.simple.overhangLabel')
        : placement.anchor === 'center'
          ? translate(language, 'builder.simple.centerOffsetLabel')
          : translate(language, 'builder.simple.offsetLabel');

  return (
    <div
      data-testid={`simple-axis-${axLower}`}
      className="space-y-2 border border-[#2A2F38] bg-[#0E1013] p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#93C5FD]">
          {translate(language, axisTitleKey(axis))}
        </span>
        {controlledByRepeat && (
          <span className="border border-[#F59E0B]/50 bg-[#F59E0B]/15 px-1.5 py-0 font-mono-cad text-[9px] text-[#FCD34D]">
            REPEAT {axis}
          </span>
        )}
      </div>

      {controlledByRepeat ? (
        <p className="text-[10px] text-[#9CA3AF]">
          {translate(language, 'builder.simple.repeatControlledHint')}
        </p>
      ) : (
        <div
          role="group"
          aria-label={translate(language, axisTitleKey(axis))}
          className="flex flex-wrap gap-1"
        >
          {ANCHOR_ORDER.map((mode) => {
            const active = placement.anchor === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                data-testid={`simple-axis-${axLower}-anchor-${mode}`}
                onClick={() => {
                  const next: AxisPlacementSpec = {
                    anchor: mode,
                    size: placement.size,
                    offset: 0,
                  };
                  onChange(next);
                }}
                className={`border px-1.5 py-0.5 font-mono-cad text-[10px] transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
                  active
                    ? 'border-[#3B82F6] bg-[#2563EB]/25 font-semibold text-white'
                    : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF] hover:border-[#4B5563] hover:text-[#E5E7EB]'
                }`}
              >
                {translate(language, anchorLabelKey(axis, mode))}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {showSizeControls && (
          <div className="space-y-1">
            {placement.size.mode === 'thickness' && envelope.thicknessParam ? (
              <div className="flex flex-col gap-0.5">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.simple.sizeLabel')}
                </span>
                <div className="flex items-center justify-between border border-[#2563EB]/60 bg-[#172033] px-2 py-1 font-mono-cad text-[10px] text-[#DBEAFE]">
                  <span>{translate(language, 'builder.simple.linkThickness')}</span>
                  <button
                    type="button"
                    data-testid={`simple-axis-${axLower}-unlink-thickness`}
                    onClick={() =>
                      onChange({
                        ...placement,
                        size: { mode: 'fixed', meters: envelope.fallbackThickness },
                      })
                    }
                    className="ml-1 text-[9px] text-[#93C5FD] underline hover:text-white"
                  >
                    {unitMode}
                  </button>
                </div>
              </div>
            ) : (
              <NumericUnitInput
                id={`${uid}-size`}
                label={translate(language, 'builder.simple.sizeLabel')}
                meters={fixedSizeMeters}
                unitMode={unitMode}
                minMeters={0.003}
                testId={`simple-axis-${axLower}-size`}
                onChangeMeters={(meters) =>
                  onChange({
                    ...placement,
                    size: { mode: 'fixed', meters },
                  })
                }
              />
            )}
          </div>
        )}

        {!controlledByRepeat && (
          <NumericUnitInput
            id={`${uid}-offset`}
            label={offsetLabel}
            meters={placement.offset ?? 0}
            unitMode={unitMode}
            testId={`simple-axis-${axLower}-offset`}
            onChangeMeters={(offset) => {
              const next: AxisPlacementSpec = {
                ...placement,
                offset,
              };
              delete next.startOffset;
              delete next.endOffset;
              onChange(next);
            }}
          />
        )}
      </div>
    </div>
  );
}

function CenterAnchorCard({
  axis,
  center,
  language,
  unitMode,
  controlledByRepeat,
  onChange,
}: {
  axis: AxisId;
  center: CenterAnchorSpec;
  language: Language;
  unitMode: UnitMode;
  controlledByRepeat?: boolean;
  onChange: (next: CenterAnchorSpec) => void;
}) {
  const uid = useId();
  const axLower = axis.toLowerCase();

  return (
    <div className="space-y-1.5 border border-[#2A2F38] bg-[#0E1013] p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#93C5FD]">
          {translate(language, 'builder.simple.centerPos')} · {translate(language, axisTitleKey(axis))}
        </span>
      </div>
      {controlledByRepeat ? (
        <p className="text-[10px] text-[#9CA3AF]">
          {translate(language, 'builder.simple.repeatControlledHint')}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1">
            {CENTER_ANCHOR_ORDER.map((mode) => {
              const active = center.anchor === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  data-testid={`simple-cyl-center-${axLower}-${mode}`}
                  onClick={() => onChange({ anchor: mode, offset: mode === 'center' ? 0 : 0.06 })}
                  className={`border px-1.5 py-0.5 font-mono-cad text-[10px] ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB]/25 font-semibold text-white'
                      : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, anchorLabelKey(axis, mode))}
                </button>
              );
            })}
          </div>
          <NumericUnitInput
            id={`${uid}-center-offset`}
            label={
              center.anchor === 'center'
                ? translate(language, 'builder.simple.centerOffsetLabel')
                : translate(language, 'builder.simple.offsetLabel')
            }
            meters={center.offset}
            unitMode={unitMode}
            testId={`simple-cyl-center-${axLower}-offset`}
            onChangeMeters={(offset) => onChange({ ...center, offset })}
          />
        </>
      )}
    </div>
  );
}

export function ArchitectPartEditor({
  spec,
  item,
  language,
  unitMode,
  scopeValues,
  outerScopeIds,
  onChangeItem,
  onSwitchToExpert,
}: ArchitectPartEditorProps) {
  const switchId = useId();
  const envelope = detectEnvelopeParams(spec);

  const integerParams = spec.params.filter((p) => isIntegerCountParam(p, spec));
  const visParams = spec.params.filter(
    (p) => p.kind === 'boolean' && p.revitBinding === 'visibility_yesno'
  );

  // Determine if this item is a recognized simple repeat block
  const inferredRepeat =
    item.kind === 'repeat'
      ? inferSimpleRepeatBlock(item as CustomPartRepeatBlock, envelope, spec.variables)
      : null;

  // Unrecognized repeat block -> prompt to open Expert Mode
  if (item.kind === 'repeat' && !inferredRepeat) {
    return (
      <div
        data-testid="simple-advanced-repeat-notice"
        className="space-y-2.5 border border-[#F59E0B]/50 bg-[#1B1710] p-3 text-xs text-[#FDE68A]"
      >
        <div className="flex items-center gap-1.5 font-mono-cad font-semibold">
          <Repeat className="h-3.5 w-3.5 text-[#F59E0B]" />
          <span>{translate(language, 'builder.simple.advancedRepeatTitle')}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-[#D1D5DB]">
          {translate(language, 'builder.simple.advancedRepeatBody')}
        </p>
        <button
          type="button"
          data-testid="simple-open-expert-btn"
          onClick={onSwitchToExpert}
          className="border border-[#3B82F6] bg-[#2563EB]/25 px-2.5 py-1 font-mono-cad text-[11px] font-medium text-[#DBEAFE] hover:bg-[#2563EB]/40"
        >
          {translate(language, 'builder.simple.openExpertBtn')}
        </button>
      </div>
    );
  }

  const activeBox: CustomBoxPartSpec | null =
    inferredRepeat?.kind === 'box'
      ? inferredRepeat.childPart
      : item.kind === 'box'
        ? item
        : null;

  const activeCylinder: CustomCylinderPartSpec | null =
    inferredRepeat?.kind === 'cylinder'
      ? inferredRepeat.childPart
      : item.kind === 'cylinder'
        ? item
        : null;

  const activePart = activeBox ?? activeCylinder;
  if (!activePart) return null;

  const activeRepeat: SimpleRepeatConfig | null = inferredRepeat?.repeat ?? null;
  const existingBlockId = item.kind === 'repeat' ? item.id : undefined;

  const anchoredBox: AnchoredBoxSpec | null = activeBox
    ? inferredRepeat?.kind === 'box'
      ? inferredRepeat.anchored
      : inferAnchoredBoxFromCustomBox(activeBox, envelope, spec.variables)
    : null;

  const anchoredCylinder: AnchoredCylinderSpec | null = activeCylinder
    ? inferredRepeat?.kind === 'cylinder'
      ? inferredRepeat.anchored
      : inferAnchoredCylinderFromCustomCylinder(activeCylinder, envelope, spec.variables)
    : null;

  const displayName = inferredRepeat ? inferredRepeat.baseId : activePart.id;

  const commitBox = (
    nextBase: CustomBoxPartSpec,
    nextAnchored: AnchoredBoxSpec,
    nextRepeat: SimpleRepeatConfig | null
  ) => {
    if (nextRepeat) {
      onChangeItem(
        compileSimpleRepeatBox(
          nextBase,
          nextAnchored,
          nextRepeat,
          envelope,
          outerScopeIds,
          existingBlockId
        )
      );
    } else {
      onChangeItem(compileAnchoredBoxToCustomBox(nextBase, nextAnchored, envelope));
    }
  };

  const commitCylinder = (
    nextBase: CustomCylinderPartSpec,
    nextAnchored: AnchoredCylinderSpec,
    nextRepeat: SimpleRepeatConfig | null
  ) => {
    if (nextRepeat) {
      onChangeItem(
        compileSimpleRepeatCylinder(
          nextBase,
          nextAnchored,
          nextRepeat,
          envelope,
          outerScopeIds,
          existingBlockId
        )
      );
    } else {
      onChangeItem(compileAnchoredCylinderToCustomCylinder(nextBase, nextAnchored, envelope));
    }
  };

  const updatePartMetadata = (
    patch: Partial<Pick<CustomPartBase, 'materialId' | 'partRole' | 'visibilityParamId'>>
  ) => {
    if (activeBox) {
      const nextBase: CustomBoxPartSpec = { ...activeBox, ...patch };
      if (patch.visibilityParamId === undefined && 'visibilityParamId' in patch) {
        delete nextBase.visibilityParamId;
      }
      if (anchoredBox) {
        commitBox(nextBase, anchoredBox, activeRepeat);
      } else {
        onChangeItem(nextBase);
      }
      return;
    }
    if (activeCylinder) {
      const nextBase: CustomCylinderPartSpec = { ...activeCylinder, ...patch };
      if (patch.visibilityParamId === undefined && 'visibilityParamId' in patch) {
        delete nextBase.visibilityParamId;
      }
      if (anchoredCylinder) {
        commitCylinder(nextBase, anchoredCylinder, activeRepeat);
      } else {
        onChangeItem(nextBase);
      }
    }
  };

  const handleNameChange = (rawText: string) => {
    const cleanId = toSnakeCaseIdentifier(rawText, 'pieza');
    if (activeBox) {
      if (anchoredBox) {
        commitBox({ ...activeBox, id: cleanId }, anchoredBox, activeRepeat);
      } else {
        onChangeItem({ ...activeBox, id: rawText });
      }
    } else if (activeCylinder) {
      if (anchoredCylinder) {
        commitCylinder({ ...activeCylinder, id: cleanId }, anchoredCylinder, activeRepeat);
      } else {
        onChangeItem({ ...activeCylinder, id: rawText });
      }
    }
  };

  const handleToggleRepeat = (enabled: boolean) => {
    if (activeBox && anchoredBox) {
      if (enabled) {
        const defaultAxis = detectBoardThicknessAxis(anchoredBox);
        const rep = createDefaultSimpleRepeat(defaultAxis);
        commitBox(activeBox, anchoredBox, rep);
      } else if (inferredRepeat) {
        onChangeItem(unwrapSimpleRepeatToPart(inferredRepeat, envelope));
      }
      return;
    }
    if (activeCylinder && anchoredCylinder) {
      if (enabled) {
        const defaultAxis: AxisId = anchoredCylinder.axis === 'X' ? 'Z' : 'X';
        const rep = createDefaultSimpleRepeat(defaultAxis);
        commitCylinder(activeCylinder, anchoredCylinder, rep);
      } else if (inferredRepeat) {
        onChangeItem(unwrapSimpleRepeatToPart(inferredRepeat, envelope));
      }
    }
  };

  const thicknessAxis: AxisId = anchoredBox
    ? detectBoardThicknessAxis(anchoredBox, activeRepeat ?? undefined)
    : 'Z';
  const thicknessSize: AxisSizeSpec | null = anchoredBox
    ? getAxisPlacement(anchoredBox, thicknessAxis).size
    : null;

  const currentEdgePreset = inferEdgeBandingPreset(activePart.edgeBanding);

  const handlePickThickness = (nextSize: AxisSizeSpec) => {
    if (!activeBox || !anchoredBox) return;
    const currentAxisSpec = getAxisPlacement(anchoredBox, thicknessAxis);
    const nextAxisSpec: AxisPlacementSpec = {
      ...currentAxisSpec,
      anchor:
        currentAxisSpec.anchor === 'stretch_inner' || currentAxisSpec.anchor === 'stretch_full'
          ? 'center'
          : currentAxisSpec.anchor,
      size: nextSize,
    };
    commitBox(activeBox, setAxisPlacement(anchoredBox, thicknessAxis, nextAxisSpec), activeRepeat);
  };

  const handlePickEdgePreset = (presetId: EdgeBandingPresetId) => {
    const edgeBanding = getEdgeBandingForPreset(presetId);
    if (activeBox) {
      const nextBase: CustomBoxPartSpec = { ...activeBox };
      if (edgeBanding) nextBase.edgeBanding = edgeBanding;
      else delete nextBase.edgeBanding;
      if (anchoredBox) commitBox(nextBase, anchoredBox, activeRepeat);
      else onChangeItem(nextBase);
    }
  };

  const updateRepeat = (nextRepeat: SimpleRepeatConfig) => {
    if (activeBox && anchoredBox) {
      commitBox(activeBox, anchoredBox, nextRepeat);
    } else if (activeCylinder && anchoredCylinder) {
      commitCylinder(activeCylinder, anchoredCylinder, nextRepeat);
    }
  };

  const isAnchoredValid = Boolean(anchoredBox || anchoredCylinder);

  return (
    <div
      data-testid="architect-part-editor"
      data-part-id={displayName}
      className="space-y-3"
    >
      {/* 1. Identity, Material & Human Role */}
      <div className="grid grid-cols-2 gap-2">
        <label className="col-span-2 flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.simple.partName')}
          </span>
          <input
            type="text"
            data-testid="simple-part-name"
            value={displayName}
            onChange={(e) => handleNameChange(e.target.value)}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.material')}
          </span>
          <select
            data-testid="simple-part-material"
            value={activePart.materialId}
            onChange={(e) => updatePartMetadata({ materialId: e.target.value })}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {spec.materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label[language] || m.id}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-0.5">
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.parts.role')}
          </span>
          <select
            data-testid="simple-part-role"
            value={activePart.partRole ?? 'panel'}
            onChange={(e) => updatePartMetadata({ partRole: e.target.value as PartRole })}
            className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
          >
            {PART_ROLES.map((r) => (
              <option key={r} value={r}>
                {translate(language, `builder.role.${r}`)}
              </option>
            ))}
          </select>
        </label>

        {visParams.length > 0 && (
          <label className="col-span-2 flex flex-col gap-0.5">
            <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
              {translate(language, 'builder.parts.visibilityParam')}
            </span>
            <select
              value={activePart.visibilityParamId ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                updatePartMetadata({ visibilityParamId: v || undefined });
              }}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-[11px] text-[#E5E7EB]"
            >
              <option value="">{translate(language, 'builder.parts.none')}</option>
              {visParams.map((vp) => (
                <option key={vp.id} value={vp.id}>
                  {vp.label[language] || vp.id}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* 2. Quick Board Thickness Chips (for anchored rectangular boards) */}
      {activeBox && anchoredBox && (
        <fieldset className="space-y-1.5 border border-[#2A2F38] bg-[#141619] p-2.5">
          <legend className="flex items-center gap-1 px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
            <Layers className="h-3 w-3" />
            {translate(language, 'builder.simple.thicknessTitle')} ({thicknessAxis})
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {STANDARD_BOARD_THICKNESSES_MM.map((mm) => {
              const meters = mm / 1000;
              const active =
                thicknessSize?.mode === 'fixed' && Math.abs(thicknessSize.meters - meters) < 1e-4;
              return (
                <button
                  key={mm}
                  type="button"
                  aria-pressed={active}
                  data-testid={`simple-thickness-${mm}`}
                  onClick={() => handlePickThickness({ mode: 'fixed', meters })}
                  className={`border px-2 py-1 font-mono-cad text-[10px] transition-colors ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB] font-semibold text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  {mm} mm
                </button>
              );
            })}
            {envelope.thicknessParam && (
              <button
                type="button"
                aria-pressed={thicknessSize?.mode === 'thickness'}
                data-testid="simple-thickness-linked"
                onClick={() => handlePickThickness({ mode: 'thickness' })}
                className={`border px-2 py-1 font-mono-cad text-[10px] transition-colors ${
                  thicknessSize?.mode === 'thickness'
                    ? 'border-[#3B82F6] bg-[#2563EB] font-semibold text-white'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#93C5FD] hover:border-[#2563EB]'
                }`}
              >
                {translate(language, 'builder.simple.linkThickness')}
              </button>
            )}
          </div>
        </fieldset>
      )}

      {/* 3. Quick Edge Banding Selector (for panel boxes -> Nesting 2D) */}
      {activeBox && (activeBox.partRole ?? 'panel') === 'panel' && (
        <fieldset className="space-y-1.5 border border-[#2A2F38] bg-[#141619] p-2.5">
          <legend className="px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#6EE7B7]">
            {translate(language, 'builder.simple.edgeBandingTitle')}
          </legend>
          <div className="grid grid-cols-2 gap-1.5">
            {EDGE_BANDING_PRESETS.map((preset) => {
              const active = currentEdgePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`simple-edge-${preset.id}`}
                  onClick={() => handlePickEdgePreset(preset.id)}
                  className={`border px-2 py-1 text-left font-mono-cad text-[10px] transition-colors ${
                    active
                      ? 'border-[#10B981] bg-[#10B981]/20 font-semibold text-[#D1FAE5]'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:border-[#4B5563] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, `builder.simple.edge.${preset.id}`)}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* 4. Size + Anchor Visual Controls OR Advanced Formula Notice */}
      {activeBox && anchoredBox ? (
        <fieldset className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
          <legend className="flex items-center gap-1 px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
            <SlidersHorizontal className="h-3 w-3" />
            {translate(language, 'builder.simple.placementTitle')}
          </legend>
          {(['X', 'Y', 'Z'] as const).map((axis) => (
            <AxisAnchorCard
              key={axis}
              axis={axis}
              placement={getAxisPlacement(anchoredBox, axis)}
              envelope={envelope}
              language={language}
              unitMode={unitMode}
              controlledByRepeat={activeRepeat?.axis === axis}
              onChange={(nextAxisSpec) =>
                commitBox(activeBox, setAxisPlacement(anchoredBox, axis, nextAxisSpec), activeRepeat)
              }
            />
          ))}
        </fieldset>
      ) : activeCylinder && anchoredCylinder ? (
        <fieldset className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
          <legend className="flex items-center gap-1 px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#60A5FA]">
            <SlidersHorizontal className="h-3 w-3" />
            {translate(language, 'builder.simple.placementTitle')}
          </legend>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5">
              <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                {translate(language, 'builder.simple.orientationLabel')}
              </span>
              <select
                data-testid="simple-cyl-axis"
                value={anchoredCylinder.axis}
                onChange={(e) =>
                  commitCylinder(
                    activeCylinder,
                    { ...anchoredCylinder, axis: e.target.value as AxisId },
                    activeRepeat
                  )
                }
                className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
              >
                <option value="Z">{translate(language, 'builder.simple.axisZVert')}</option>
                <option value="X">{translate(language, 'builder.simple.axisXHoriz')}</option>
                <option value="Y">{translate(language, 'builder.simple.axisYHoriz')}</option>
              </select>
            </label>

            <NumericUnitInput
              id={`${switchId}-diam`}
              label={translate(language, 'builder.simple.diameterLabel')}
              meters={anchoredCylinder.diameterMeters}
              unitMode={unitMode}
              minMeters={0.006}
              testId="simple-cyl-diameter"
              onChangeMeters={(diameterMeters) =>
                commitCylinder(
                  activeCylinder,
                  { ...anchoredCylinder, diameterMeters },
                  activeRepeat
                )
              }
            />
          </div>

          <AxisAnchorCard
            axis={anchoredCylinder.axis}
            placement={anchoredCylinder.span}
            envelope={envelope}
            language={language}
            unitMode={unitMode}
            controlledByRepeat={activeRepeat?.axis === anchoredCylinder.axis}
            onChange={(span) =>
              commitCylinder(activeCylinder, { ...anchoredCylinder, span }, activeRepeat)
            }
          />

          {(() => {
            const [uAxis, vAxis]: [AxisId, AxisId] =
              anchoredCylinder.axis === 'X'
                ? ['Y', 'Z']
                : anchoredCylinder.axis === 'Y'
                  ? ['X', 'Z']
                  : ['X', 'Y'];
            return (
              <div className="space-y-2">
                <CenterAnchorCard
                  axis={uAxis}
                  center={anchoredCylinder.uCenter}
                  language={language}
                  unitMode={unitMode}
                  controlledByRepeat={activeRepeat?.axis === uAxis}
                  onChange={(uCenter) =>
                    commitCylinder(activeCylinder, { ...anchoredCylinder, uCenter }, activeRepeat)
                  }
                />
                <CenterAnchorCard
                  axis={vAxis}
                  center={anchoredCylinder.vCenter}
                  language={language}
                  unitMode={unitMode}
                  controlledByRepeat={activeRepeat?.axis === vAxis}
                  onChange={(vCenter) =>
                    commitCylinder(activeCylinder, { ...anchoredCylinder, vCenter }, activeRepeat)
                  }
                />
              </div>
            );
          })()}
        </fieldset>
      ) : (
        <div
          data-testid="simple-advanced-formula-notice"
          className="space-y-2.5 border border-[#F59E0B]/50 bg-[#1B1710] p-3 text-xs text-[#FDE68A]"
        >
          <div className="flex items-center gap-1.5 font-mono-cad font-semibold">
            <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span>{translate(language, 'builder.simple.advancedFormulaTitle')}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#D1D5DB]">
            {translate(language, 'builder.simple.advancedFormulaBody')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="simple-open-expert-btn"
              onClick={onSwitchToExpert}
              className="border border-[#3B82F6] bg-[#2563EB]/25 px-2.5 py-1 font-mono-cad text-[11px] font-medium text-[#DBEAFE] hover:bg-[#2563EB]/40"
            >
              {translate(language, 'builder.simple.openExpertBtn')}
            </button>
            <button
              type="button"
              data-testid="simple-convert-anchor-btn"
              onClick={() => {
                if (activeBox) {
                  const approx = approximateAnchoredBoxFromScope(activeBox, envelope, scopeValues);
                  commitBox(activeBox, approx, null);
                } else if (activeCylinder) {
                  commitCylinder(activeCylinder, createDefaultAnchoredCylinder(), null);
                }
              }}
              className="border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#60A5FA]"
            >
              {translate(language, 'builder.simple.convertAnchorBtn')}
            </button>
          </div>
        </div>
      )}

      {/* 5. 1-Switch Visual Repeat ("Repetir esta pieza") */}
      {isAnchoredValid && (
        <fieldset className="space-y-2.5 border border-[#2A2F38] bg-[#141619] p-2.5">
          <legend className="px-1 font-mono-cad text-[10px] font-semibold uppercase tracking-wider text-[#FCD34D]">
            {translate(language, 'builder.simple.repeatToggle')}
          </legend>

          <label
            htmlFor={switchId}
            className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#E5E7EB]"
          >
            <span className="flex items-center gap-1.5 font-medium">
              <Repeat className="h-3.5 w-3.5 text-[#FCD34D]" />
              {translate(language, 'builder.simple.repeatToggle')}
            </span>
            <input
              id={switchId}
              type="checkbox"
              role="switch"
              {...({ switch: '' } as Record<string, string>)}
              data-testid="simple-repeat-toggle"
              checked={Boolean(activeRepeat)}
              onChange={(e) => handleToggleRepeat(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[#2563EB] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
            />
          </label>

          {activeRepeat && (
            <div data-testid="simple-repeat-controls" className="space-y-2.5 border-t border-[#2A2F38] pt-2">
              {/* Repeat Axis */}
              <div className="space-y-1">
                <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.simple.repeatAxis')}
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['X', 'Y', 'Z'] as const).map((ax) => {
                    const active = activeRepeat.axis === ax;
                    return (
                      <button
                        key={ax}
                        type="button"
                        aria-pressed={active}
                        data-testid={`simple-repeat-axis-${ax}`}
                        onClick={() => updateRepeat({ ...activeRepeat, axis: ax })}
                        className={`border px-2 py-1 font-mono-cad text-[10px] ${
                          active
                            ? 'border-[#F59E0B] bg-[#F59E0B]/20 font-semibold text-[#FEF3C7]'
                            : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                        }`}
                      >
                        {translate(language, axisTitleKey(ax))}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Count: fixed integer OR linked integer parameter */}
              <div className="grid grid-cols-2 gap-2">
                {integerParams.length > 0 && (
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                      {translate(language, 'builder.simple.repeatCount')}
                    </span>
                    <select
                      data-testid="simple-repeat-count-source"
                      value={
                        activeRepeat.count.mode === 'fixed'
                          ? '__fixed__'
                          : activeRepeat.count.paramId
                      }
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === '__fixed__') {
                          updateRepeat({
                            ...activeRepeat,
                            count: { mode: 'fixed', count: 3 },
                          });
                        } else {
                          updateRepeat({
                            ...activeRepeat,
                            count: { mode: 'param', paramId: v },
                          });
                        }
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    >
                      <option value="__fixed__">
                        {translate(language, 'builder.simple.repeatCountFixed')}
                      </option>
                      {integerParams.map((ip) => (
                        <option key={ip.id} value={ip.id}>
                          {translate(language, 'builder.simple.repeatCountParam')}:{' '}
                          {ip.label[language] || ip.id}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {activeRepeat.count.mode === 'fixed' && (
                  <label
                    className={`flex flex-col gap-0.5 ${integerParams.length === 0 ? 'col-span-2' : ''}`}
                  >
                    <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                      {translate(language, 'builder.simple.repeatCount')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      data-testid="simple-repeat-count"
                      value={activeRepeat.count.count}
                      onChange={(e) => {
                        const n = Math.floor(Number(e.target.value));
                        if (!Number.isFinite(n) || n < 1) return;
                        updateRepeat({
                          ...activeRepeat,
                          count: { mode: 'fixed', count: Math.min(100, n) },
                        });
                      }}
                      className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
                    />
                  </label>
                )}
              </div>

              {/* Distribution Mode */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={activeRepeat.mode === 'distribute'}
                  data-testid="simple-repeat-mode-distribute"
                  onClick={() => updateRepeat({ ...activeRepeat, mode: 'distribute' })}
                  className={`border px-2 py-1 font-mono-cad text-[10px] ${
                    activeRepeat.mode === 'distribute'
                      ? 'border-[#3B82F6] bg-[#2563EB]/25 font-semibold text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, 'builder.simple.repeatModeDistribute')}
                </button>
                <button
                  type="button"
                  aria-pressed={activeRepeat.mode === 'fixed_step'}
                  data-testid="simple-repeat-mode-fixed_step"
                  onClick={() => updateRepeat({ ...activeRepeat, mode: 'fixed_step' })}
                  className={`border px-2 py-1 font-mono-cad text-[10px] ${
                    activeRepeat.mode === 'fixed_step'
                      ? 'border-[#3B82F6] bg-[#2563EB]/25 font-semibold text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF] hover:text-[#E5E7EB]'
                  }`}
                >
                  {translate(language, 'builder.simple.repeatModeFixedStep')}
                </button>
              </div>

              {/* Span Mode: Inner vs Full */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={activeRepeat.spanMode === 'inner'}
                  data-testid="simple-repeat-span-inner"
                  onClick={() => updateRepeat({ ...activeRepeat, spanMode: 'inner' })}
                  className={`border px-2 py-0.5 font-mono-cad text-[10px] ${
                    activeRepeat.spanMode === 'inner'
                      ? 'border-[#60A5FA] bg-[#172033] text-[#DBEAFE]'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF]'
                  }`}
                >
                  {translate(language, 'builder.simple.repeatSpanInner')}
                </button>
                <button
                  type="button"
                  aria-pressed={activeRepeat.spanMode === 'full'}
                  data-testid="simple-repeat-span-full"
                  onClick={() => updateRepeat({ ...activeRepeat, spanMode: 'full' })}
                  className={`border px-2 py-0.5 font-mono-cad text-[10px] ${
                    activeRepeat.spanMode === 'full'
                      ? 'border-[#60A5FA] bg-[#172033] text-[#DBEAFE]'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#9CA3AF]'
                  }`}
                >
                  {translate(language, 'builder.simple.repeatSpanFull')}
                </button>
              </div>

              {/* Mode-specific numeric spacing controls */}
              {activeRepeat.mode === 'distribute' ? (
                <div className="grid grid-cols-2 gap-2">
                  <NumericUnitInput
                    id={`${switchId}-start-margin`}
                    label={translate(language, 'builder.simple.repeatStartMargin')}
                    meters={activeRepeat.startMargin}
                    unitMode={unitMode}
                    testId="simple-repeat-start-margin"
                    onChangeMeters={(startMargin) =>
                      updateRepeat({ ...activeRepeat, startMargin })
                    }
                  />
                  <NumericUnitInput
                    id={`${switchId}-end-margin`}
                    label={translate(language, 'builder.simple.repeatEndMargin')}
                    meters={activeRepeat.endMargin}
                    unitMode={unitMode}
                    testId="simple-repeat-end-margin"
                    onChangeMeters={(endMargin) => updateRepeat({ ...activeRepeat, endMargin })}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <NumericUnitInput
                    id={`${switchId}-step`}
                    label={translate(language, 'builder.simple.repeatStep')}
                    meters={activeRepeat.stepMeters}
                    unitMode={unitMode}
                    minMeters={0.005}
                    testId="simple-repeat-step"
                    onChangeMeters={(stepMeters) => updateRepeat({ ...activeRepeat, stepMeters })}
                  />
                  <NumericUnitInput
                    id={`${switchId}-start-margin-fixed`}
                    label={translate(language, 'builder.simple.repeatStartMargin')}
                    meters={activeRepeat.startMargin}
                    unitMode={unitMode}
                    testId="simple-repeat-start-margin"
                    onChangeMeters={(startMargin) =>
                      updateRepeat({ ...activeRepeat, startMargin })
                    }
                  />
                </div>
              )}
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
