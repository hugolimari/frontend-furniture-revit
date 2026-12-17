import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpLeft,
  Columns2,
  Columns3,
  Layers,
  Minus,
  Plus,
  Rows2,
  Unlock,
} from 'lucide-react';
import {
  ARCHITECTURAL_FINISHES,
  ArchitecturalFinishPreset,
  compileModularCabinetToCustomSpec,
  computeModularBayLayoutRects,
  createModularArchetypePreset,
  CustomTemplateSpecV1,
  findFirstModularLeafId,
  findModularBayById,
  findModularBayParent,
  getModularBayDepth,
  Language,
  MAX_MODULAR_BAY_DEPTH,
  mergeModularBayToParent,
  MIN_BAY_CLEAR_METERS,
  MODULAR_ARCHETYPE_PRESETS,
  ModularBackPanelType,
  ModularBaseType,
  ModularBayFront,
  ModularBayLayoutRect,
  ModularBayLeafNode,
  ModularBayNode,
  ModularCabinetArchetype,
  ModularCabinetSpecV1,
  ModularDoorHinge,
  ModularDoorStyle,
  ModularMaterialRoleSpec,
  ModularTopType,
  ParamValue,
  splitModularBay,
  TEMPLATE_ENVIRONMENTS,
  TemplateEnvironment,
  toSnakeCaseIdentifier,
  UnitMode,
  updateModularBayNode,
} from '../../core';
import { translate } from '../../i18n/strings';
import { generateUniqueCustomTemplateId } from '../../services/customTemplates';
import { DraggableNumberInput } from '../DraggableNumberInput';
import { displayUnitToMeters, formatMmValue, metersToDisplayUnit } from './builderHelpers';

type FinishRoleKey = 'carcass' | 'front' | 'countertop' | 'hardware';

const BOARD_THICKNESS_PRESETS_MM = [15, 18, 25] as const;
const DRAWER_COUNTS = [1, 2, 3, 4, 5, 6] as const;
const MAX_UI_SHELVES = 8;

interface ModularBayBuilderViewProps {
  language: Language;
  unitMode: UnitMode;
  modular: ModularCabinetSpecV1;
  resolvedParams: Record<string, ParamValue>;
  isSavedSpec: boolean;
  existingSavedIds: ReadonlySet<string>;
  selectedBayId: string | null;
  onSelectBayId: (bayId: string) => void;
  onChangeCompiledSpec: (nextSpec: CustomTemplateSpecV1) => void;
  onUnlockToFreeParts: () => void;
}

function formatBayDim(meters: number, unitMode: UnitMode): string {
  if (unitMode === 'mm') {
    return `${formatMmValue(meters)}`;
  }
  return meters.toFixed(2);
}

function formatBayDimWithUnit(w: number, h: number, unitMode: UnitMode): string {
  if (unitMode === 'mm') {
    return `${formatMmValue(w)}×${formatMmValue(h)} mm`;
  }
  return `${w.toFixed(2)}×${h.toFixed(2)} m`;
}

function describeLeafSummary(leaf: ModularBayLeafNode, language: Language): string {
  if (leaf.front.type === 'doors') {
    return translate(
      language,
      leaf.front.count === 2 ? 'builder.modular.summary.door2' : 'builder.modular.summary.door1'
    );
  }
  if (leaf.front.type === 'drawers') {
    return translate(language, 'builder.modular.summary.drawers', {
      count: leaf.front.count,
    });
  }
  if (leaf.hangingRail) {
    return translate(language, 'builder.modular.summary.openRail');
  }
  if (leaf.shelvesCount > 0) {
    return translate(language, 'builder.modular.summary.openShelves', {
      count: leaf.shelvesCount,
    });
  }
  return translate(language, 'builder.modular.summary.openEmpty');
}

function ArchetypeGlyph({ archetype }: { archetype: ModularCabinetArchetype }) {
  switch (archetype) {
    case 'base_cabinet':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="2" y="2" width="24" height="3" fill="currentColor" opacity="0.9" />
          <rect x="3" y="5" width="22" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="3" y1="10" x2="25" y2="10" stroke="currentColor" strokeWidth="1.2" />
          <line x1="14" y1="10" x2="14" y2="19" stroke="currentColor" strokeWidth="1.2" />
          <rect x="5" y="19" width="18" height="3" fill="currentColor" opacity="0.45" />
        </svg>
      );
    case 'wall_cabinet':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="4" y="3" width="20" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="14" y1="3" x2="14" y2="16" stroke="currentColor" strokeWidth="1.2" />
          <line x1="2" y1="20" x2="26" y2="20" stroke="currentColor" strokeWidth="1" strokeDasharray="2 2" opacity="0.5" />
        </svg>
      );
    case 'bookcase':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="3" y="2" width="22" height="20" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="10" y1="2" x2="10" y2="22" stroke="currentColor" strokeWidth="1.1" />
          <line x1="18" y1="2" x2="18" y2="22" stroke="currentColor" strokeWidth="1.1" />
          <line x1="3" y1="8" x2="25" y2="8" stroke="currentColor" strokeWidth="1" opacity="0.7" />
          <line x1="3" y1="14" x2="25" y2="14" stroke="currentColor" strokeWidth="1" opacity="0.7" />
        </svg>
      );
    case 'tall_cabinet':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="4" y="2" width="20" height="19" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="14" y1="2" x2="14" y2="21" stroke="currentColor" strokeWidth="1.2" />
          <line x1="5" y1="6" x2="13" y2="6" stroke="currentColor" strokeWidth="1.1" />
          <line x1="14" y1="13" x2="24" y2="13" stroke="currentColor" strokeWidth="1" />
          <line x1="14" y1="17" x2="24" y2="17" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
    case 'credenza':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="2" y="6" width="24" height="11" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="10" y1="6" x2="10" y2="17" stroke="currentColor" strokeWidth="1.1" />
          <line x1="18" y1="6" x2="18" y2="17" stroke="currentColor" strokeWidth="1.1" />
          <line x1="10" y1="11.5" x2="18" y2="11.5" stroke="currentColor" strokeWidth="1" opacity="0.7" />
          <line x1="5" y1="17" x2="5" y2="22" stroke="currentColor" strokeWidth="1.5" />
          <line x1="23" y1="17" x2="23" y2="22" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case 'desk':
      return (
        <svg aria-hidden="true" viewBox="0 0 28 24" className="h-5 w-6 shrink-0">
          <rect x="2" y="4" width="24" height="3" fill="currentColor" opacity="0.9" />
          <line x1="4" y1="7" x2="4" y2="21" stroke="currentColor" strokeWidth="1.5" />
          <rect x="17" y="7" width="8" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <line x1="17" y1="12" x2="25" y2="12" stroke="currentColor" strokeWidth="1" />
          <line x1="17" y1="16.5" x2="25" y2="16.5" stroke="currentColor" strokeWidth="1" />
        </svg>
      );
  }
}

function applyFinishToMaterialRole(
  current: ModularMaterialRoleSpec,
  preset: ArchitecturalFinishPreset,
  roleSuffix: string
): ModularMaterialRoleSpec {
  return {
    ...current,
    revitName: `${preset.label.es} - ${roleSuffix}`,
    rgb: [preset.rgb[0], preset.rgb[1], preset.rgb[2]],
    shininess: preset.shininess,
    smoothness: preset.smoothness,
  };
}

function matchesFinishPreset(
  mat: ModularMaterialRoleSpec | undefined,
  preset: ArchitecturalFinishPreset
): boolean {
  if (!mat) return false;
  return (
    mat.rgb[0] === preset.rgb[0] &&
    mat.rgb[1] === preset.rgb[1] &&
    mat.rgb[2] === preset.rgb[2]
  );
}

export function ModularBayBuilderView({
  language,
  unitMode,
  modular,
  resolvedParams,
  isSavedSpec,
  existingSavedIds,
  selectedBayId,
  onSelectBayId,
  onChangeCompiledSpec,
  onUnlockToFreeParts,
}: ModularBayBuilderViewProps) {
  const [activeFinishRole, setActiveFinishRole] = useState<FinishRoleKey>('carcass');
  const [nameDraft, setNameDraft] = useState(() => modular.label[language]);
  const lastAutoIdRef = useRef<string | null>(null);

  useEffect(() => {
    setNameDraft(modular.label[language]);
  }, [modular.id, modular.label, language]);

  useEffect(() => {
    if (modular.shell.topType === 'open' && activeFinishRole === 'countertop') {
      setActiveFinishRole('carcass');
    }
  }, [modular.shell.topType, activeFinishRole]);

  const effectiveSelectedBayId = useMemo(() => {
    if (selectedBayId && findModularBayById(modular.rootBay, selectedBayId)) {
      return selectedBayId;
    }
    return findFirstModularLeafId(modular.rootBay);
  }, [modular.rootBay, selectedBayId]);

  const selectedBay = useMemo(
    () => findModularBayById(modular.rootBay, effectiveSelectedBayId),
    [modular.rootBay, effectiveSelectedBayId]
  );

  const selectedParentInfo = useMemo(
    () => findModularBayParent(modular.rootBay, effectiveSelectedBayId),
    [modular.rootBay, effectiveSelectedBayId]
  );

  const selectedDepth = useMemo(
    () => getModularBayDepth(modular.rootBay, effectiveSelectedBayId),
    [modular.rootBay, effectiveSelectedBayId]
  );

  // Live cabinet dimensions (respecting test-slider overrides if active)
  const liveWidth =
    typeof resolvedParams.ancho === 'number' && Number.isFinite(resolvedParams.ancho)
      ? resolvedParams.ancho
      : modular.width.default;
  const liveHeight =
    typeof resolvedParams.alto === 'number' && Number.isFinite(resolvedParams.alto)
      ? resolvedParams.alto
      : modular.height.default;
  const liveThickness =
    typeof resolvedParams.espesor_tablero === 'number' &&
    Number.isFinite(resolvedParams.espesor_tablero)
      ? resolvedParams.espesor_tablero
      : modular.boardThickness;
  const liveBaseHeight =
    typeof resolvedParams.alto_base === 'number' && Number.isFinite(resolvedParams.alto_base)
      ? resolvedParams.alto_base
      : modular.shell.baseHeight;

  const layoutRects = useMemo(
    () =>
      computeModularBayLayoutRects(modular, {
        width: liveWidth,
        height: liveHeight,
        boardThickness: liveThickness,
        baseHeight: liveBaseHeight,
      }),
    [modular, liveWidth, liveHeight, liveThickness, liveBaseHeight]
  );

  const leafRects = useMemo(
    () => layoutRects.filter((r) => r.kind === 'leaf'),
    [layoutRects]
  );

  const selectedRect = useMemo(
    () => layoutRects.find((r) => r.bayId === effectiveSelectedBayId) ?? null,
    [layoutRects, effectiveSelectedBayId]
  );

  const commitModular = (nextModular: ModularCabinetSpecV1) => {
    const compiled = compileModularCabinetToCustomSpec(nextModular);
    onChangeCompiledSpec(compiled);
  };

  const handleSelectArchetype = (archetype: ModularCabinetArchetype) => {
    const nextId = isSavedSpec
      ? modular.id
      : generateUniqueCustomTemplateId(`modular_${archetype}`, existingSavedIds);
    lastAutoIdRef.current = nextId;
    const fresh = createModularArchetypePreset(archetype, nextId);
    const compiled = compileModularCabinetToCustomSpec(fresh);
    onChangeCompiledSpec(compiled);
    onSelectBayId(findFirstModularLeafId(fresh.rootBay));
  };

  const handleDimensionChange = (
    axis: 'width' | 'depth' | 'height',
    nextMeters: number
  ) => {
    const safeVal = Math.max(0.2, Math.min(4.0, Number(nextMeters.toFixed(4))));
    const range = modular[axis];
    const nextRange = {
      ...range,
      default: safeVal,
      min: Math.min(range.min, safeVal),
      max: Math.max(range.max, safeVal),
    };
    commitModular({
      ...modular,
      [axis]: nextRange,
    });
  };

  const handleUpdateSelectedBay = (updater: (node: ModularBayNode) => ModularBayNode) => {
    const nextRoot = updateModularBayNode(modular.rootBay, effectiveSelectedBayId, updater);
    commitModular({ ...modular, rootBay: nextRoot });
  };

  const handleUpdateSelectedLeaf = (updater: (leaf: ModularBayLeafNode) => ModularBayLeafNode) => {
    handleUpdateSelectedBay((node) => (node.kind === 'leaf' ? updater(node) : node));
  };

  const handleSplit = (axis: 'horizontal' | 'vertical', count: 2 | 3) => {
    const result = splitModularBay(modular.rootBay, effectiveSelectedBayId, axis, count);
    if (!result) return;
    commitModular({ ...modular, rootBay: result.rootBay });
    onSelectBayId(result.firstChildId);
  };

  const handleMergeToParent = () => {
    const result = mergeModularBayToParent(modular.rootBay, effectiveSelectedBayId);
    if (!result) return;
    commitModular({ ...modular, rootBay: result.rootBay });
    onSelectBayId(result.mergedBayId);
  };

  const handleChangeBaseType = (baseType: ModularBaseType) => {
    const nextShell = { ...modular.shell, baseType };
    if (baseType === 'plinth') {
      nextShell.baseHeight = modular.shell.baseHeight ?? 0.1;
      nextShell.plinthSetback = modular.shell.plinthSetback ?? 0.05;
    } else if (baseType === 'legs') {
      nextShell.baseHeight = modular.shell.baseHeight ?? 0.14;
      delete nextShell.plinthSetback;
    } else {
      delete nextShell.baseHeight;
      delete nextShell.plinthSetback;
    }
    commitModular({ ...modular, shell: nextShell });
  };

  const handleChangeTopType = (topType: ModularTopType) => {
    const nextShell = { ...modular.shell, topType };
    if (topType === 'overlay') {
      nextShell.topOverhangFront = modular.shell.topOverhangFront ?? 0.02;
      nextShell.topOverhangSides = modular.shell.topOverhangSides ?? 0;
    } else {
      delete nextShell.topOverhangFront;
      delete nextShell.topOverhangSides;
      delete nextShell.topThickness;
    }
    commitModular({ ...modular, shell: nextShell });
  };

  const handleChangeBackPanel = (backPanel: ModularBackPanelType) => {
    commitModular({
      ...modular,
      shell: {
        ...modular.shell,
        backPanel,
      },
    });
  };

  const handleApplyFinishPreset = (role: FinishRoleKey, preset: ArchitecturalFinishPreset) => {
    const nextMats = { ...modular.materials };
    if (role === 'carcass') {
      nextMats.carcassMaterial = applyFinishToMaterialRole(
        nextMats.carcassMaterial,
        preset,
        'Casco'
      );
    } else if (role === 'front') {
      nextMats.frontMaterial = applyFinishToMaterialRole(
        nextMats.frontMaterial,
        preset,
        'Frentes'
      );
    } else if (role === 'countertop') {
      const baseMat = nextMats.countertopMaterial ?? {
        ...nextMats.carcassMaterial,
        label: { es: 'Cubierta / Mesón', en: 'Countertop' },
      };
      nextMats.countertopMaterial = applyFinishToMaterialRole(baseMat, preset, 'Cubierta');
    } else {
      nextMats.hardwareMaterial = applyFinishToMaterialRole(
        nextMats.hardwareMaterial,
        preset,
        'Herrajes'
      );
    }
    commitModular({ ...modular, materials: nextMats });
  };

  const activeRoleMaterial: ModularMaterialRoleSpec | undefined =
    activeFinishRole === 'carcass'
      ? modular.materials.carcassMaterial
      : activeFinishRole === 'front'
        ? modular.materials.frontMaterial
        : activeFinishRole === 'countertop'
          ? (modular.materials.countertopMaterial ?? modular.materials.carcassMaterial)
          : modular.materials.hardwareMaterial;

  // Compute proportional 2D SVG elevation viewport
  const svgGeom = useMemo(() => {
    const viewW = 360;
    const viewH = 220;
    const padX = 28;
    const padY = 20;
    const drawW = viewW - padX * 2;
    const drawH = viewH - padY * 2;

    const ovSides =
      modular.shell.topType === 'overlay' ? (modular.shell.topOverhangSides ?? 0) : 0;
    const totalW = Math.max(0.2, liveWidth + ovSides * 2);
    const totalH = Math.max(0.2, liveHeight);

    const scale = Math.min(drawW / totalW, drawH / totalH);
    const cabPxW = liveWidth * scale;
    const cabPxH = liveHeight * scale;
    const originX = (viewW - cabPxW) * 0.5;
    const bottomY = viewH - padY - (drawH - cabPxH) * 0.5;

    const toSvgX = (xMeters: number) => originX + xMeters * scale;
    const toSvgY = (zMeters: number) => bottomY - zMeters * scale;

    return {
      viewW,
      viewH,
      scale,
      cabPxW,
      cabPxH,
      originX,
      bottomY,
      ovSides,
      toSvgX,
      toSvgY,
    };
  }, [liveWidth, liveHeight, modular.shell.topType, modular.shell.topOverhangSides]);

  const canSplitSelected = selectedDepth !== -1 && selectedDepth < MAX_MODULAR_BAY_DEPTH;
  const canMergeSelected =
    selectedBay !== null && (selectedBay.kind === 'split' || selectedParentInfo !== null);
  const currentThicknessMm = Math.round(modular.boardThickness * 1000);
  const hasBase = modular.shell.baseType === 'plinth' || modular.shell.baseType === 'legs';
  const effectiveBaseH = hasBase
    ? (liveBaseHeight ?? (modular.shell.baseType === 'legs' ? 0.14 : 0.1))
    : 0;
  const topThickness =
    modular.shell.topType === 'overlay'
      ? (modular.shell.topThickness ?? liveThickness)
      : modular.shell.topType === 'inset'
        ? liveThickness
        : 0;

  return (
    <div
      data-testid="modular-bay-builder"
      data-archetype={modular.archetype}
      className="space-y-4"
    >
      {/* 1. Quick-Start Gallery (6 Architectural Archetypes) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            {translate(language, 'builder.modular.archetypesTitle')}
          </h3>
          <button
            type="button"
            data-testid="modular-unlock-free-parts-btn"
            title={translate(language, 'builder.modular.unlockHint')}
            onClick={onUnlockToFreeParts}
            className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#F59E0B] hover:text-[#FCD34D] focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
          >
            <Unlock aria-hidden="true" className="h-3 w-3" />
            <span>{translate(language, 'builder.modular.unlockFreeParts')}</span>
          </button>
        </div>

        <div
          role="group"
          aria-label={translate(language, 'builder.modular.archetypesTitle')}
          className="grid grid-cols-3 gap-1.5"
        >
          {MODULAR_ARCHETYPE_PRESETS.map(({ archetype }) => {
            const active = modular.archetype === archetype;
            return (
              <button
                key={archetype}
                type="button"
                aria-pressed={active}
                data-testid={`modular-archetype-${archetype}`}
                onClick={() => handleSelectArchetype(archetype)}
                className={`flex items-center gap-1.5 border px-2 py-1.5 text-left font-mono-cad text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
                  active
                    ? 'border-[#3B82F6] bg-[#172554]/70 text-white'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#3B82F6]/60 hover:text-white'
                }`}
              >
                <ArchetypeGlyph archetype={archetype} />
                <span className="truncate">
                  {translate(language, `builder.modular.archetype.${archetype}`)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Interactive 2D Front Elevation Diagram + Selected Bay Inspector */}
      <section className="space-y-2.5 border-t border-[#2A2F38] pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            <Layers aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{translate(language, 'builder.modular.diagramTitle')}</span>
          </h3>
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {formatBayDimWithUnit(liveWidth, liveHeight, unitMode)}
          </span>
        </div>

        <div className="border border-[#2A2F38] bg-[#0B0D10] p-2">
          <svg
            role="img"
            aria-label={translate(language, 'builder.modular.diagramAria')}
            data-testid="modular-elevation-svg"
            viewBox={`0 0 ${svgGeom.viewW} ${svgGeom.viewH}`}
            className="h-auto w-full select-none"
          >
            {/* Floor line */}
            <line
              x1={8}
              y1={svgGeom.bottomY + 1}
              x2={svgGeom.viewW - 8}
              y2={svgGeom.bottomY + 1}
              stroke="#2A2F38"
              strokeWidth={1}
              strokeDasharray="3 3"
            />

            {/* Plinth or Legs visual base */}
            {modular.shell.baseType === 'plinth' && effectiveBaseH > 0 && (
              <rect
                x={svgGeom.toSvgX(0.02)}
                y={svgGeom.toSvgY(effectiveBaseH)}
                width={Math.max(4, (liveWidth - 0.04) * svgGeom.scale)}
                height={Math.max(3, effectiveBaseH * svgGeom.scale)}
                fill="#1E2430"
                stroke="#475569"
                strokeWidth={1}
              />
            )}
            {modular.shell.baseType === 'legs' && effectiveBaseH > 0 && (
              <>
                <rect
                  x={svgGeom.toSvgX(0.04)}
                  y={svgGeom.toSvgY(effectiveBaseH)}
                  width={Math.max(3, 0.032 * svgGeom.scale)}
                  height={Math.max(3, effectiveBaseH * svgGeom.scale)}
                  fill="#94A3B8"
                />
                <rect
                  x={svgGeom.toSvgX(liveWidth - 0.072)}
                  y={svgGeom.toSvgY(effectiveBaseH)}
                  width={Math.max(3, 0.032 * svgGeom.scale)}
                  height={Math.max(3, effectiveBaseH * svgGeom.scale)}
                  fill="#94A3B8"
                />
              </>
            )}

            {/* Outer carcass body */}
            <rect
              x={svgGeom.toSvgX(0)}
              y={svgGeom.toSvgY(
                modular.shell.topType === 'overlay' ? liveHeight - topThickness : liveHeight
              )}
              width={svgGeom.cabPxW}
              height={Math.max(
                4,
                ((modular.shell.topType === 'overlay' ? liveHeight - topThickness : liveHeight) -
                  effectiveBaseH) *
                  svgGeom.scale
              )}
              fill="#141820"
              stroke="#64748B"
              strokeWidth={1.5}
            />

            {/* Overlay countertop */}
            {modular.shell.topType === 'overlay' && topThickness > 0 && (
              <rect
                x={svgGeom.toSvgX(-svgGeom.ovSides)}
                y={svgGeom.toSvgY(liveHeight)}
                width={(liveWidth + svgGeom.ovSides * 2) * svgGeom.scale}
                height={Math.max(4, topThickness * svgGeom.scale)}
                fill="#334155"
                stroke="#94A3B8"
                strokeWidth={1.2}
              />
            )}

            {/* Selected split group highlight outline (when a split container itself is selected) */}
            {selectedRect && selectedRect.kind === 'split' && (
              <rect
                x={svgGeom.toSvgX(selectedRect.x1) - 2}
                y={svgGeom.toSvgY(selectedRect.z2) - 2}
                width={Math.max(4, selectedRect.width * svgGeom.scale) + 4}
                height={Math.max(4, selectedRect.height * svgGeom.scale) + 4}
                fill="none"
                stroke="#60A5FA"
                strokeWidth={2}
                strokeDasharray="4 2"
              />
            )}

            {/* Interactive Leaf Bays */}
            {leafRects.map((rect: ModularBayLayoutRect) => {
              const leaf = rect.node as ModularBayLeafNode;
              const rx = svgGeom.toSvgX(rect.x1);
              const ry = svgGeom.toSvgY(rect.z2);
              const rw = Math.max(4, rect.width * svgGeom.scale);
              const rh = Math.max(4, rect.height * svgGeom.scale);
              const isSelected = rect.bayId === effectiveSelectedBayId;
              const summary = describeLeafSummary(leaf, language);
              const dimText = `${formatBayDim(rect.width, unitMode)}×${formatBayDim(
                rect.height,
                unitMode
              )}`;

              return (
                <g
                  key={rect.bayId}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  aria-label={`${summary} (${formatBayDimWithUnit(rect.width, rect.height, unitMode)})`}
                  data-testid={`modular-bay-node-${rect.bayId}`}
                  data-bay-id={rect.bayId}
                  data-selected={isSelected ? 'true' : 'false'}
                  onClick={() => onSelectBayId(rect.bayId)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onSelectBayId(rect.bayId);
                    } else if (e.key === ' ') {
                      e.preventDefault();
                    }
                  }}
                  onKeyUp={(e) => {
                    if (e.key === ' ') {
                      e.preventDefault();
                      onSelectBayId(rect.bayId);
                    }
                  }}
                  className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
                >
                  <rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill={
                      isSelected
                        ? 'rgba(37, 99, 235, 0.28)'
                        : leaf.front.type === 'open'
                          ? '#0F131A'
                          : '#192230'
                    }
                    stroke={isSelected ? '#3B82F6' : '#475569'}
                    strokeWidth={isSelected ? 2 : 1.1}
                  />

                  {/* Visual interior shelves */}
                  {leaf.shelvesCount > 0 &&
                    Array.from({ length: leaf.shelvesCount }, (_, si) => {
                      const sy = ry + ((si + 1) / (leaf.shelvesCount + 1)) * rh;
                      return (
                        <line
                          key={si}
                          x1={rx + 2}
                          y1={sy}
                          x2={rx + rw - 2}
                          y2={sy}
                          stroke={isSelected ? '#93C5FD' : '#64748B'}
                          strokeWidth={1}
                          strokeDasharray={leaf.front.type === 'open' ? undefined : '2 2'}
                          opacity={leaf.front.type === 'open' ? 0.85 : 0.45}
                        />
                      );
                    })}

                  {/* Hanging rail glyph */}
                  {leaf.hangingRail && (
                    <line
                      x1={rx + 4}
                      y1={ry + Math.min(12, rh * 0.18)}
                      x2={rx + rw - 4}
                      y2={ry + Math.min(12, rh * 0.18)}
                      stroke="#CBD5E1"
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                  )}

                  {/* Door elevation lines */}
                  {leaf.front.type === 'doors' && leaf.front.count === 1 && (
                    <>
                      <polyline
                        points={
                          leaf.front.hinge === 'right'
                            ? `${rx + rw - 2},${ry + 2} ${rx + 4},${ry + rh * 0.5} ${rx + rw - 2},${ry + rh - 2}`
                            : `${rx + 2},${ry + 2} ${rx + rw - 4},${ry + rh * 0.5} ${rx + 2},${ry + rh - 2}`
                        }
                        fill="none"
                        stroke={isSelected ? '#93C5FD' : '#64748B'}
                        strokeWidth={0.9}
                        strokeDasharray="3 2"
                        opacity={0.7}
                      />
                      {leaf.front.hasHandles && (
                        <line
                          x1={leaf.front.hinge === 'right' ? rx + 5 : rx + rw - 5}
                          y1={ry + rh * 0.4}
                          x2={leaf.front.hinge === 'right' ? rx + 5 : rx + rw - 5}
                          y2={ry + rh * 0.6}
                          stroke="#E2E8F0"
                          strokeWidth={1.6}
                          strokeLinecap="round"
                        />
                      )}
                    </>
                  )}
                  {leaf.front.type === 'doors' && leaf.front.count === 2 && (
                    <>
                      <line
                        x1={rx + rw * 0.5}
                        y1={ry + 1}
                        x2={rx + rw * 0.5}
                        y2={ry + rh - 1}
                        stroke={isSelected ? '#93C5FD' : '#94A3B8'}
                        strokeWidth={1.2}
                      />
                      {leaf.front.hasHandles && (
                        <>
                          <line
                            x1={rx + rw * 0.5 - 4}
                            y1={ry + rh * 0.4}
                            x2={rx + rw * 0.5 - 4}
                            y2={ry + rh * 0.6}
                            stroke="#E2E8F0"
                            strokeWidth={1.5}
                            strokeLinecap="round"
                          />
                          <line
                            x1={rx + rw * 0.5 + 4}
                            y1={ry + rh * 0.4}
                            x2={rx + rw * 0.5 + 4}
                            y2={ry + rh * 0.6}
                            stroke="#E2E8F0"
                            strokeWidth={1.5}
                            strokeLinecap="round"
                          />
                        </>
                      )}
                    </>
                  )}

                  {/* Drawer horizontal dividers & pulls */}
                  {leaf.front.type === 'drawers' && (() => {
                    const drawerFront = leaf.front;
                    return Array.from({ length: drawerFront.count }, (_, di) => {
                      const dH = rh / drawerFront.count;
                      const dy = ry + di * dH;
                      const midY = dy + dH * 0.5;
                      return (
                        <g key={di}>
                          {di > 0 && (
                            <line
                              x1={rx + 1}
                              y1={dy}
                              x2={rx + rw - 1}
                              y2={dy}
                              stroke={isSelected ? '#93C5FD' : '#94A3B8'}
                              strokeWidth={1.1}
                            />
                          )}
                          {drawerFront.hasHandles && (
                            <line
                              x1={rx + rw * 0.5 - Math.min(12, rw * 0.22)}
                              y1={midY}
                              x2={rx + rw * 0.5 + Math.min(12, rw * 0.22)}
                              y2={midY}
                              stroke="#E2E8F0"
                              strokeWidth={1.5}
                              strokeLinecap="round"
                            />
                          )}
                        </g>
                      );
                    });
                  })()}

                  {/* Clear size + summary labels when box has readable area */}
                  {rw >= 34 && rh >= 24 && (
                    <g pointerEvents="none">
                      <rect
                        x={rx + rw * 0.5 - Math.min(rw - 4, 68) * 0.5}
                        y={ry + rh * 0.5 - (rh >= 38 ? 11 : 6)}
                        width={Math.min(rw - 4, 68)}
                        height={rh >= 38 ? 22 : 12}
                        rx={2}
                        fill="rgba(11, 13, 16, 0.78)"
                      />
                      <text
                        x={rx + rw * 0.5}
                        y={ry + rh * 0.5 - (rh >= 38 ? 2 : -3)}
                        textAnchor="middle"
                        fill={isSelected ? '#FFFFFF' : '#E5E7EB'}
                        fontSize={8.5}
                        fontFamily="JetBrains Mono, ui-monospace, monospace"
                        fontWeight={600}
                      >
                        {summary}
                      </text>
                      {rh >= 38 && (
                        <text
                          x={rx + rw * 0.5}
                          y={ry + rh * 0.5 + 8}
                          textAnchor="middle"
                          fill={isSelected ? '#93C5FD' : '#9CA3AF'}
                          fontSize={7.5}
                          fontFamily="JetBrains Mono, ui-monospace, monospace"
                        >
                          {dimText}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
          <p className="mt-1.5 text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.modular.diagramHint')}
          </p>
        </div>

        {/* Selected Bay Inspector Card */}
        {selectedBay && (
          <div
            tabIndex={-1}
            data-testid="modular-bay-inspector"
            data-selected-bay-id={selectedBay.id}
            className="space-y-3 border border-[#2563EB]/50 bg-[#0E1013] p-2.5 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#3B82F6]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-2">
              <div className="min-w-0">
                <div className="font-mono-cad text-[11px] font-semibold text-[#F9FAFB]">
                  {translate(language, 'builder.modular.bayInspectorTitle')}:{' '}
                  <span className="text-[#93C5FD]">{selectedBay.id}</span>
                </div>
                {selectedRect && (
                  <div
                    data-testid="modular-bay-clear-size"
                    className="font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'builder.modular.bayClearSize')}:{' '}
                    {formatBayDimWithUnit(selectedRect.width, selectedRect.height, unitMode)}
                  </div>
                )}
              </div>
              {selectedParentInfo && (
                <button
                  type="button"
                  data-testid="modular-select-parent-btn"
                  onClick={() => onSelectBayId(selectedParentInfo.parent.id)}
                  className="flex shrink-0 items-center gap-1 border border-[#2A2F38] bg-[#141619] px-1.5 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
                >
                  <ArrowUpLeft aria-hidden="true" className="h-3 w-3" />
                  <span>{translate(language, 'builder.modular.selectParent')}</span>
                </button>
              )}
            </div>

            {/* Split / Merge 1-click actions */}
            <div className="space-y-1.5">
              <div className="font-mono-cad text-[10px] uppercase tracking-wide text-[#9CA3AF]">
                {translate(language, 'builder.modular.splitTitle')}
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  data-testid="modular-split-2cols"
                  disabled={!canSplitSelected}
                  onClick={() => handleSplit('horizontal', 2)}
                  className="flex items-center justify-center gap-1 border border-[#2A2F38] bg-[#141619] px-1.5 py-1.5 font-mono-cad text-[10px] text-[#E5E7EB] hover:border-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Columns2 aria-hidden="true" className="h-3 w-3 text-[#60A5FA]" />
                  <span>{translate(language, 'builder.modular.split2Cols')}</span>
                </button>
                <button
                  type="button"
                  data-testid="modular-split-3cols"
                  disabled={!canSplitSelected}
                  onClick={() => handleSplit('horizontal', 3)}
                  className="flex items-center justify-center gap-1 border border-[#2A2F38] bg-[#141619] px-1.5 py-1.5 font-mono-cad text-[10px] text-[#E5E7EB] hover:border-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Columns3 aria-hidden="true" className="h-3 w-3 text-[#60A5FA]" />
                  <span>{translate(language, 'builder.modular.split3Cols')}</span>
                </button>
                <button
                  type="button"
                  data-testid="modular-split-vertical"
                  disabled={!canSplitSelected}
                  onClick={() => handleSplit('vertical', 2)}
                  className="flex items-center justify-center gap-1 border border-[#2A2F38] bg-[#141619] px-1.5 py-1.5 font-mono-cad text-[10px] text-[#E5E7EB] hover:border-[#2563EB] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Rows2 aria-hidden="true" className="h-3 w-3 text-[#60A5FA]" />
                  <span>{translate(language, 'builder.modular.splitVertical')}</span>
                </button>
              </div>
              {!canSplitSelected && (
                <p className="text-[10px] text-[#9CA3AF]">
                  {translate(language, 'builder.modular.maxDepthHint')}
                </p>
              )}
              {canMergeSelected && (
                <button
                  type="button"
                  data-testid="modular-merge-parent"
                  onClick={handleMergeToParent}
                  className="w-full border border-[#F59E0B]/50 bg-[#F59E0B]/10 px-2 py-1 font-mono-cad text-[10px] text-[#FCD34D] hover:bg-[#F59E0B]/20"
                >
                  {translate(language, 'builder.modular.mergeParent')}
                </button>
              )}
            </div>

            {/* Span sizing (Auto proportional vs Fixed) when nested in a split */}
            {selectedParentInfo && (
              <div className="space-y-1.5 border-t border-[#2A2F38] pt-2">
                <div className="font-mono-cad text-[10px] uppercase tracking-wide text-[#9CA3AF]">
                  {translate(
                    language,
                    selectedParentInfo.parent.axis === 'horizontal'
                      ? 'builder.modular.sizingWidth'
                      : 'builder.modular.sizingHeight'
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    aria-pressed={(selectedBay.sizing?.mode ?? 'flex') === 'flex'}
                    data-testid="modular-sizing-flex"
                    onClick={() =>
                      handleUpdateSelectedBay((n) => ({
                        ...n,
                        sizing: { mode: 'flex', weight: 1 },
                      }))
                    }
                    className={`border px-2 py-1 font-mono-cad text-[10px] ${
                      (selectedBay.sizing?.mode ?? 'flex') === 'flex'
                        ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                        : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                    }`}
                  >
                    {translate(language, 'builder.modular.sizingAuto')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={selectedBay.sizing?.mode === 'fixed'}
                    data-testid="modular-sizing-fixed"
                    onClick={() => {
                      const currentSpan =
                        selectedParentInfo.parent.axis === 'horizontal'
                          ? (selectedRect?.width ?? 0.4)
                          : (selectedRect?.height ?? 0.3);
                      const meters = Math.max(
                        MIN_BAY_CLEAR_METERS,
                        Number(currentSpan.toFixed(3))
                      );
                      handleUpdateSelectedBay((n) => ({
                        ...n,
                        sizing: { mode: 'fixed', meters },
                      }));
                    }}
                    className={`border px-2 py-1 font-mono-cad text-[10px] ${
                      selectedBay.sizing?.mode === 'fixed'
                        ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                        : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                    }`}
                  >
                    {translate(language, 'builder.modular.sizingFixed')}
                  </button>
                </div>

                {selectedBay.sizing?.mode === 'fixed' && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <label
                      htmlFor="modular-sizing-fixed-input"
                      className="font-mono-cad text-[10px] text-[#9CA3AF]"
                    >
                      {translate(language, 'builder.modular.sizingFixed')} ({unitMode})
                    </label>
                    <input
                      id="modular-sizing-fixed-input"
                      data-testid="modular-sizing-fixed-input"
                      type="number"
                      min={unitMode === 'mm' ? 80 : 0.08}
                      max={unitMode === 'mm' ? 2800 : 2.8}
                      step={unitMode === 'mm' ? 10 : 0.01}
                      value={metersToDisplayUnit(selectedBay.sizing.meters, unitMode, false)}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        if (!Number.isFinite(raw)) return;
                        const meters = Math.max(
                          MIN_BAY_CLEAR_METERS,
                          Math.min(2.8, displayUnitToMeters(raw, unitMode, false))
                        );
                        handleUpdateSelectedBay((n) => ({
                          ...n,
                          sizing: { mode: 'fixed', meters },
                        }));
                      }}
                      className="font-mono-cad w-24 border border-[#2A2F38] bg-[#141619] px-2 py-1 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Leaf Controls: Interior + Front */}
            {selectedBay.kind === 'leaf' ? (
              <>
                {/* Interior: Shelves stepper + Hanging rail */}
                <div className="space-y-2 border-t border-[#2A2F38] pt-2">
                  <div className="font-mono-cad text-[10px] uppercase tracking-wide text-[#9CA3AF]">
                    {translate(language, 'builder.modular.interiorTitle')}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#D1D5DB]">
                      {translate(language, 'builder.modular.shelves')}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="modular-shelves-dec"
                        aria-label="-"
                        disabled={selectedBay.shelvesCount <= 0}
                        onClick={() =>
                          handleUpdateSelectedLeaf((leaf) => ({
                            ...leaf,
                            shelvesCount: Math.max(0, leaf.shelvesCount - 1),
                          }))
                        }
                        className="flex h-6 w-6 items-center justify-center border border-[#2A2F38] bg-[#141619] text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-40"
                      >
                        <Minus aria-hidden="true" className="h-3 w-3" />
                      </button>
                      <span
                        data-testid="modular-shelves-count"
                        className="font-mono-cad w-7 text-center text-xs font-semibold text-white"
                      >
                        {selectedBay.shelvesCount}
                      </span>
                      <button
                        type="button"
                        data-testid="modular-shelves-inc"
                        aria-label="+"
                        disabled={selectedBay.shelvesCount >= MAX_UI_SHELVES}
                        onClick={() =>
                          handleUpdateSelectedLeaf((leaf) => ({
                            ...leaf,
                            shelvesCount: Math.min(MAX_UI_SHELVES, leaf.shelvesCount + 1),
                          }))
                        }
                        className="flex h-6 w-6 items-center justify-center border border-[#2A2F38] bg-[#141619] text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-40"
                      >
                        <Plus aria-hidden="true" className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <label className="flex cursor-pointer items-center justify-between text-xs text-[#D1D5DB]">
                    <span>{translate(language, 'builder.modular.hangingRail')}</span>
                    <input
                      type="checkbox"
                      data-testid="modular-hanging-rail-toggle"
                      checked={selectedBay.hangingRail}
                      onChange={(e) =>
                        handleUpdateSelectedLeaf((leaf) => ({
                          ...leaf,
                          hangingRail: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 cursor-pointer accent-[#2563EB]"
                    />
                  </label>
                </div>

                {/* Front Treatment: Open | 1 Door | 2 Doors | Drawers */}
                <div className="space-y-2 border-t border-[#2A2F38] pt-2">
                  <div className="font-mono-cad text-[10px] uppercase tracking-wide text-[#9CA3AF]">
                    {translate(language, 'builder.modular.frontTitle')}
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        {
                          key: 'open',
                          testId: 'modular-front-open',
                          labelKey: 'builder.modular.front.open',
                          active: selectedBay.front.type === 'open',
                          nextFront: { type: 'open' } as ModularBayFront,
                        },
                        {
                          key: 'door1',
                          testId: 'modular-front-door1',
                          labelKey: 'builder.modular.front.door1',
                          active:
                            selectedBay.front.type === 'doors' && selectedBay.front.count === 1,
                          nextFront: {
                            type: 'doors',
                            count: 1,
                            hinge:
                              selectedBay.front.type === 'doors'
                                ? (selectedBay.front.hinge ?? 'left')
                                : 'left',
                            style:
                              selectedBay.front.type === 'doors'
                                ? (selectedBay.front.style ?? 'Overlay')
                                : 'Overlay',
                            hasHandles:
                              selectedBay.front.type === 'doors' ||
                              selectedBay.front.type === 'drawers'
                                ? selectedBay.front.hasHandles
                                : true,
                          } as ModularBayFront,
                        },
                        {
                          key: 'door2',
                          testId: 'modular-front-door2',
                          labelKey: 'builder.modular.front.door2',
                          active:
                            selectedBay.front.type === 'doors' && selectedBay.front.count === 2,
                          nextFront: {
                            type: 'doors',
                            count: 2,
                            style:
                              selectedBay.front.type === 'doors'
                                ? (selectedBay.front.style ?? 'Overlay')
                                : 'Overlay',
                            hasHandles:
                              selectedBay.front.type === 'doors' ||
                              selectedBay.front.type === 'drawers'
                                ? selectedBay.front.hasHandles
                                : true,
                          } as ModularBayFront,
                        },
                        {
                          key: 'drawers',
                          testId: 'modular-front-drawers',
                          labelKey: 'builder.modular.front.drawers',
                          active: selectedBay.front.type === 'drawers',
                          nextFront: {
                            type: 'drawers',
                            count:
                              selectedBay.front.type === 'drawers' ? selectedBay.front.count : 3,
                            hasHandles:
                              selectedBay.front.type === 'doors' ||
                              selectedBay.front.type === 'drawers'
                                ? selectedBay.front.hasHandles
                                : true,
                          } as ModularBayFront,
                        },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        aria-pressed={chip.active}
                        data-testid={chip.testId}
                        onClick={() =>
                          handleUpdateSelectedLeaf((leaf) => ({
                            ...leaf,
                            front: chip.nextFront,
                          }))
                        }
                        className={`border px-1.5 py-1.5 font-mono-cad text-[10px] font-medium transition-colors ${
                          chip.active
                            ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                            : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                        }`}
                      >
                        {translate(language, chip.labelKey)}
                      </button>
                    ))}
                  </div>

                  {/* Single-door hinge left / right */}
                  {selectedBay.front.type === 'doors' && selectedBay.front.count === 1 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'builder.modular.hingeLabel')}
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {(['left', 'right'] as ModularDoorHinge[]).map((hinge) => {
                          const active = (selectedBay.front.type === 'doors' &&
                            (selectedBay.front.hinge ?? 'left') === hinge);
                          return (
                            <button
                              key={hinge}
                              type="button"
                              aria-pressed={active}
                              data-testid={`modular-hinge-${hinge}`}
                              onClick={() =>
                                handleUpdateSelectedLeaf((leaf) =>
                                  leaf.front.type === 'doors'
                                    ? { ...leaf, front: { ...leaf.front, hinge } }
                                    : leaf
                                )
                              }
                              className={`border px-2 py-0.5 font-mono-cad text-[10px] ${
                                active
                                  ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB]'
                              }`}
                            >
                              {translate(
                                language,
                                hinge === 'left'
                                  ? 'builder.modular.hingeLeft'
                                  : 'builder.modular.hingeRight'
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Door overlay vs inset */}
                  {selectedBay.front.type === 'doors' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'builder.modular.doorStyleLabel')}
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {(['Overlay', 'Inset'] as ModularDoorStyle[]).map((style) => {
                          const active =
                            selectedBay.front.type === 'doors' &&
                            (selectedBay.front.style ?? 'Overlay') === style;
                          return (
                            <button
                              key={style}
                              type="button"
                              aria-pressed={active}
                              data-testid={`modular-door-style-${style.toLowerCase()}`}
                              onClick={() =>
                                handleUpdateSelectedLeaf((leaf) =>
                                  leaf.front.type === 'doors'
                                    ? { ...leaf, front: { ...leaf.front, style } }
                                    : leaf
                                )
                              }
                              className={`border px-2 py-0.5 font-mono-cad text-[10px] ${
                                active
                                  ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB]'
                              }`}
                            >
                              {translate(
                                language,
                                style === 'Overlay'
                                  ? 'builder.modular.doorStyleOverlay'
                                  : 'builder.modular.doorStyleInset'
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Drawer count 1..6 */}
                  {selectedBay.front.type === 'drawers' && (
                    <div className="space-y-1">
                      <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
                        {translate(language, 'builder.modular.drawerCountLabel')}
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {DRAWER_COUNTS.map((cnt) => {
                          const active =
                            selectedBay.front.type === 'drawers' && selectedBay.front.count === cnt;
                          return (
                            <button
                              key={cnt}
                              type="button"
                              aria-pressed={active}
                              data-testid={`modular-drawer-count-${cnt}`}
                              onClick={() =>
                                handleUpdateSelectedLeaf((leaf) =>
                                  leaf.front.type === 'drawers'
                                    ? { ...leaf, front: { ...leaf.front, count: cnt } }
                                    : leaf
                                )
                              }
                              className={`border py-1 font-mono-cad text-[11px] font-semibold ${
                                active
                                  ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#D1D5DB] hover:border-[#2563EB]'
                              }`}
                            >
                              {cnt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Handles checkbox for doors or drawers */}
                  {(selectedBay.front.type === 'doors' || selectedBay.front.type === 'drawers') && (
                    <label className="flex cursor-pointer items-center justify-between text-xs text-[#D1D5DB]">
                      <span>{translate(language, 'builder.modular.hasHandles')}</span>
                      <input
                        type="checkbox"
                        data-testid="modular-front-handles"
                        checked={selectedBay.front.hasHandles}
                        onChange={(e) =>
                          handleUpdateSelectedLeaf((leaf) =>
                            leaf.front.type === 'doors' || leaf.front.type === 'drawers'
                              ? { ...leaf, front: { ...leaf.front, hasHandles: e.target.checked } }
                              : leaf
                          )
                        }
                        className="h-4 w-4 cursor-pointer accent-[#2563EB]"
                      />
                    </label>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-1.5 border-t border-[#2A2F38] pt-2">
                <p className="text-[11px] text-[#9CA3AF]">
                  {translate(language, 'builder.modular.splitContainerHint', {
                    count: selectedBay.children.length,
                  })}
                </p>
                <div className="flex flex-wrap gap-1">
                  {selectedBay.children.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => onSelectBayId(ch.id)}
                      className="border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
                    >
                      {ch.id}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Envelope, Dimensions & Construction Controls */}
      <section
        data-testid="modular-shell-section"
        className="space-y-3 border-t border-[#2A2F38] pt-3"
      >
        <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
          {translate(language, 'builder.modular.shellTitle')}
        </h3>

        {/* Name + Environment */}
        <div className="grid grid-cols-2 gap-2">
          <label className="col-span-2 flex flex-col gap-0.5">
            <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
              {translate(language, 'builder.modular.name')}
            </span>
            <input
              type="text"
              data-testid="modular-name-input"
              value={nameDraft}
              onChange={(e) => {
                const val = e.target.value;
                setNameDraft(val);
                if (val.trim().length === 0) return;
                let nextId = modular.id;
                const canAutoId =
                  !isSavedSpec &&
                  (modular.id.startsWith('modular_') || modular.id === lastAutoIdRef.current);
                if (canAutoId) {
                  const slug = generateUniqueCustomTemplateId(
                    toSnakeCaseIdentifier(val, 'modular_mueble'),
                    existingSavedIds
                  );
                  nextId = slug;
                  lastAutoIdRef.current = slug;
                }
                commitModular({
                  ...modular,
                  id: nextId,
                  label: { es: val, en: val },
                });
              }}
              onBlur={() => {
                if (nameDraft.trim().length === 0) {
                  setNameDraft(modular.label[language]);
                }
              }}
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
            />
          </label>

          <label className="col-span-2 flex flex-col gap-0.5">
            <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
              {translate(language, 'builder.modular.environment')}
            </span>
            <select
              data-testid="modular-environment-select"
              value={modular.environment ?? 'hogar'}
              onChange={(e) =>
                commitModular({
                  ...modular,
                  environment: e.target.value as TemplateEnvironment,
                })
              }
              className="border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB]"
            >
              {TEMPLATE_ENVIRONMENTS.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.label[language]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Base Dimensions (Width, Depth, Height) with DraggableNumberInput in mm / m */}
        <div className="border border-[#2A2F38] bg-[#0E1013] px-2.5 py-1">
          <DraggableNumberInput
            id="modular-dim-width"
            label={translate(language, 'builder.modular.width')}
            value={modular.width.default}
            appliedValue={liveWidth}
            min={modular.width.min}
            max={modular.width.max}
            step={modular.width.step ?? 0.05}
            unitMode={unitMode}
            language={language}
            onChange={(v) => handleDimensionChange('width', v)}
          />
          <DraggableNumberInput
            id="modular-dim-depth"
            label={translate(language, 'builder.modular.depth')}
            value={modular.depth.default}
            appliedValue={
              typeof resolvedParams.profundidad === 'number'
                ? resolvedParams.profundidad
                : undefined
            }
            min={modular.depth.min}
            max={modular.depth.max}
            step={modular.depth.step ?? 0.02}
            unitMode={unitMode}
            language={language}
            onChange={(v) => handleDimensionChange('depth', v)}
          />
          <DraggableNumberInput
            id="modular-dim-height"
            label={translate(language, 'builder.modular.height')}
            value={modular.height.default}
            appliedValue={liveHeight}
            min={modular.height.min}
            max={modular.height.max}
            step={modular.height.step ?? 0.02}
            unitMode={unitMode}
            language={language}
            onChange={(v) => handleDimensionChange('height', v)}
          />
        </div>

        {/* Quick Board Thickness (15 / 18 / 25 mm) */}
        <div className="space-y-1">
          <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.modular.thickness')}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {BOARD_THICKNESS_PRESETS_MM.map((mm) => {
              const active = currentThicknessMm === mm;
              return (
                <button
                  key={mm}
                  type="button"
                  aria-pressed={active}
                  data-testid={`modular-thickness-${mm}`}
                  onClick={() =>
                    commitModular({
                      ...modular,
                      boardThickness: mm / 1000,
                    })
                  }
                  className={`border py-1 font-mono-cad text-[11px] font-medium ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  {mm} mm
                </button>
              );
            })}
          </div>
        </div>

        {/* Support / Base Type */}
        <div className="space-y-1">
          <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.modular.baseLabel')}
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(['floor', 'plinth', 'legs', 'wall_hung'] as ModularBaseType[]).map((bt) => {
              const active = modular.shell.baseType === bt;
              return (
                <button
                  key={bt}
                  type="button"
                  aria-pressed={active}
                  data-testid={`modular-base-${bt}`}
                  onClick={() => handleChangeBaseType(bt)}
                  className={`border px-1 py-1 font-mono-cad text-[10px] ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  {translate(language, `builder.modular.base.${bt}`)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top / Countertop Type */}
        <div className="space-y-1">
          <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.modular.topLabel')}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['inset', 'overlay', 'open'] as ModularTopType[]).map((tt) => {
              const active = modular.shell.topType === tt;
              return (
                <button
                  key={tt}
                  type="button"
                  aria-pressed={active}
                  data-testid={`modular-top-${tt}`}
                  onClick={() => handleChangeTopType(tt)}
                  className={`border px-1.5 py-1 font-mono-cad text-[10px] ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  {translate(language, `builder.modular.top.${tt}`)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Back Panel Type */}
        <div className="space-y-1">
          <div className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {translate(language, 'builder.modular.backLabel')}
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(['inset', 'full', 'none'] as ModularBackPanelType[]).map((bp) => {
              const active = modular.shell.backPanel === bp;
              return (
                <button
                  key={bp}
                  type="button"
                  aria-pressed={active}
                  data-testid={`modular-back-${bp}`}
                  onClick={() => handleChangeBackPanel(bp)}
                  className={`border px-1.5 py-1 font-mono-cad text-[10px] ${
                    active
                      ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  {translate(language, `builder.modular.back.${bp}`)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Quick Finishes Selector (ARCHITECTURAL_FINISHES) */}
      <section
        data-testid="modular-finishes-section"
        className="space-y-2 border-t border-[#2A2F38] pt-3"
      >
        <h3 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
          {translate(language, 'builder.modular.finishesTitle')}
        </h3>

        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { key: 'carcass', visible: true },
              { key: 'front', visible: true },
              { key: 'countertop', visible: modular.shell.topType !== 'open' },
              { key: 'hardware', visible: true },
            ] as Array<{ key: FinishRoleKey; visible: boolean }>
          )
            .filter((r) => r.visible)
            .map(({ key }) => {
              const active = activeFinishRole === key;
              const roleMat =
                key === 'carcass'
                  ? modular.materials.carcassMaterial
                  : key === 'front'
                    ? modular.materials.frontMaterial
                    : key === 'countertop'
                      ? (modular.materials.countertopMaterial ?? modular.materials.carcassMaterial)
                      : modular.materials.hardwareMaterial;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  data-testid={`modular-finish-role-${key}`}
                  onClick={() => setActiveFinishRole(key)}
                  className={`flex items-center justify-center gap-1.5 border px-1.5 py-1 font-mono-cad text-[10px] ${
                    active
                      ? 'border-[#3B82F6] bg-[#172554]/70 text-white'
                      : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 border border-white/25"
                    style={{
                      backgroundColor: `rgb(${roleMat.rgb[0]}, ${roleMat.rgb[1]}, ${roleMat.rgb[2]})`,
                    }}
                  />
                  <span className="truncate">
                    {translate(language, `builder.modular.finishRole.${key}`)}
                  </span>
                </button>
              );
            })}
        </div>

        <div className="flex flex-wrap gap-1">
          {ARCHITECTURAL_FINISHES.map((preset) => {
            const active = matchesFinishPreset(activeRoleMaterial, preset);
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                data-testid={`modular-finish-${activeFinishRole}-${preset.id}`}
                onClick={() => handleApplyFinishPreset(activeFinishRole, preset)}
                className={`flex items-center gap-1.5 border px-2 py-1 text-[10px] transition-colors ${
                  active
                    ? 'border-[#3B82F6] bg-[#172554]/70 text-white'
                    : 'border-[#2A2F38] bg-[#0E1013] text-[#D1D5DB] hover:border-[#2563EB]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 border border-white/25"
                  style={{
                    backgroundColor: `rgb(${preset.rgb[0]}, ${preset.rgb[1]}, ${preset.rgb[2]})`,
                  }}
                />
                <span>{preset.label[language]}</span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
