import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Box,
  CheckCircle2,
  Compass,
  Copy,
  DoorOpen,
  LayoutGrid,
  Magnet,
  Plus,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Square,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  ARCHITECTURAL_FINISHES,
  ArchitecturalFinishPreset,
  autoLayoutRoomScene,
  AutoLayoutResult,
  centerInstancePositionInRoom,
  computeSnappedPlacement,
  createDefaultRoomScene,
  DoorHingeSide,
  DoorSwingDirection,
  generateUniqueOpeningId,
  generateUniqueRoomInstanceId,
  Language,
  normalizeAngleDeg,
  normalizeRoomOpening,
  ParamDescriptor,
  ParamValue,
  ROOM_WALL_IDS,
  RoomCirculationIssue,
  RoomCollisionIssue,
  RoomEvaluationResult,
  RoomFurnitureInstanceSpec,
  RoomOpeningSpec,
  RoomPresetId,
  RoomSceneSpecV1,
  RoomTemplateResolver,
  RoomWallId,
  roundRoomMeters,
  snapInstancePositionToWall,
  UnitMode,
  Vec3,
} from '../../core';
import { translate } from '../../i18n/strings';
import { formatBoundsDimension } from '../../viewport/viewportHelpers';
import { DraggableNumberInput } from '../DraggableNumberInput';

type RoomPanelTab = 'furniture' | 'envelope' | 'alerts';

export interface RoomComposerPanelProps {
  scene: RoomSceneSpecV1;
  evaluation: RoomEvaluationResult;
  selectedInstanceId: string | null;
  onSelectInstance: (id: string | null) => void;
  onChangeScene: (next: RoomSceneSpecV1) => void;
  onOpenAddFurnitureCatalog: () => void;
  onOpenRoomExport?: () => void;
  resolveTemplate?: RoomTemplateResolver;
  onUndoRoom?: () => void;
  canUndoRoom?: boolean;
  language: Language;
  unitMode: UnitMode;
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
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

export function RoomComposerPanel({
  scene,
  evaluation,
  selectedInstanceId,
  onSelectInstance,
  onChangeScene,
  onOpenAddFurnitureCatalog,
  onOpenRoomExport,
  resolveTemplate,
  onUndoRoom,
  canUndoRoom = false,
  language,
  unitMode,
}: RoomComposerPanelProps) {
  const [activeTab, setActiveTab] = useState<RoomPanelTab>('furniture');
  const [lastAutoLayout, setLastAutoLayout] = useState<{
    result: AutoLayoutResult;
    previousScene: RoomSceneSpecV1;
  } | null>(null);

  const selectedEval = useMemo(
    () => evaluation.instances.find((item) => item.instance.id === selectedInstanceId) ?? null,
    [evaluation.instances, selectedInstanceId]
  );

  const instanceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of scene.instances) {
      map.set(item.id, item.name);
    }
    return map;
  }, [scene.instances]);

  const updateInstance = (
    instanceId: string,
    updater: (inst: RoomFurnitureInstanceSpec) => RoomFurnitureInstanceSpec
  ) => {
    onChangeScene({
      ...scene,
      instances: scene.instances.map((inst) => (inst.id === instanceId ? updater(inst) : inst)),
    });
  };

  const handleMoveInstance = (instanceId: string, nextPos: Vec3, applySnap: boolean) => {
    const itemEval = evaluation.instances.find((e) => e.instance.id === instanceId);
    if (!itemEval) return;

    let finalPos = nextPos;
    if (applySnap && scene.snap.enabled) {
      const neighbors = evaluation.instances
        .filter((other) => other.instance.id !== instanceId)
        .map((other) => ({ id: other.instance.id, footprint: other.footprint }));
      const snapped = computeSnappedPlacement(
        nextPos,
        itemEval.instance.rotationDeg,
        itemEval.footprint.localBounds,
        scene.envelope,
        neighbors,
        scene.snap
      );
      finalPos = snapped.position;
    } else {
      finalPos = [
        roundRoomMeters(nextPos[0]),
        roundRoomMeters(nextPos[1]),
        roundRoomMeters(Math.max(0, nextPos[2])),
      ];
    }

    updateInstance(instanceId, (inst) => ({ ...inst, position: finalPos }));
  };

  const handleRotateInstance = (instanceId: string, nextDeg: number) => {
    const normalized = normalizeAngleDeg(nextDeg);
    updateInstance(instanceId, (inst) => ({ ...inst, rotationDeg: normalized }));
  };

  const handleSnapToWall = (instanceId: string, wall: RoomWallId) => {
    const itemEval = evaluation.instances.find((e) => e.instance.id === instanceId);
    if (!itemEval) return;
    const pos = snapInstancePositionToWall(
      itemEval.instance,
      itemEval.footprint.localBounds,
      scene.envelope,
      wall
    );
    updateInstance(instanceId, (inst) => ({ ...inst, position: pos }));
  };

  const handleCenterInstance = (instanceId: string) => {
    const itemEval = evaluation.instances.find((e) => e.instance.id === instanceId);
    if (!itemEval) return;
    const pos = centerInstancePositionInRoom(
      itemEval.instance,
      itemEval.footprint.localBounds,
      scene.envelope
    );
    updateInstance(instanceId, (inst) => ({ ...inst, position: pos }));
  };

  const handleDuplicateInstance = (instanceId: string) => {
    const source = scene.instances.find((i) => i.id === instanceId);
    if (!source) return;
    const existingIds = new Set(scene.instances.map((i) => i.id));
    const newId = generateUniqueRoomInstanceId(source.templateId, existingIds);
    const offsetX = Math.min(scene.envelope.width - 0.4, roundRoomMeters(source.position[0] + 0.4));
    const offsetY = Math.max(0.4, roundRoomMeters(source.position[1] - 0.4));
    const cloned: RoomFurnitureInstanceSpec = {
      ...structuredClone(source),
      id: newId,
      name: `${source.name} (${language === 'es' ? 'Copia' : 'Copy'})`,
      position: [offsetX, offsetY, source.position[2]],
    };
    onChangeScene({
      ...scene,
      instances: [...scene.instances, cloned],
    });
    onSelectInstance(newId);
  };

  const handleDeleteInstance = (instanceId: string) => {
    const remaining = scene.instances.filter((i) => i.id !== instanceId);
    onChangeScene({
      ...scene,
      instances: remaining,
    });
    if (selectedInstanceId === instanceId) {
      onSelectInstance(remaining[0]?.id ?? null);
    }
  };

  const handleChangeInstanceParam = (instanceId: string, paramId: string, value: ParamValue) => {
    updateInstance(instanceId, (inst) => ({
      ...inst,
      params: {
        ...inst.params,
        [paramId]: value,
      },
    }));
  };

  const handleChangeInstanceMaterialRgb = (
    instanceId: string,
    materialId: string,
    rgb: [number, number, number]
  ) => {
    updateInstance(instanceId, (inst) => ({
      ...inst,
      materials: {
        ...(inst.materials ?? {}),
        [materialId]: rgb,
      },
    }));
  };

  const handleApplyInstanceMaterialPreset = (
    instanceId: string,
    materialId: string,
    preset: ArchitecturalFinishPreset
  ) => {
    updateInstance(instanceId, (inst) => ({
      ...inst,
      materials: {
        ...(inst.materials ?? {}),
        [materialId]: [...preset.rgb] as [number, number, number],
      },
      materialFinishes: {
        ...(inst.materialFinishes ?? {}),
        [materialId]: {
          shininess: preset.shininess,
          smoothness: preset.smoothness,
        },
      },
    }));
  };

  const handleUpdateEnvelope = (
    patch: Partial<Pick<RoomSceneSpecV1['envelope'], 'width' | 'depth' | 'ceilingHeight' | 'wallThickness'>>
  ) => {
    const nextEnv = {
      ...scene.envelope,
      ...patch,
    };
    const renormalizedOpenings = nextEnv.openings
      .map((op) => normalizeRoomOpening(op, nextEnv, op.id))
      .filter((op): op is RoomOpeningSpec => op !== null);
    onChangeScene({
      ...scene,
      envelope: {
        ...nextEnv,
        openings: renormalizedOpenings,
      },
    });
  };

  const handleToggleWall = (wall: RoomWallId) => {
    onChangeScene({
      ...scene,
      envelope: {
        ...scene.envelope,
        walls: {
          ...scene.envelope.walls,
          [wall]: {
            ...scene.envelope.walls[wall],
            enabled: !scene.envelope.walls[wall].enabled,
          },
        },
      },
    });
  };

  const handleAddOpening = (kind: 'door' | 'window_opening') => {
    const existingIds = new Set(scene.envelope.openings.map((o) => o.id));
    const id = generateUniqueOpeningId(kind, existingIds);
    const rawOpening: RoomOpeningSpec =
      kind === 'door'
        ? {
            id,
            kind: 'door',
            wall: 'south',
            offset: 0.4,
            width: 0.9,
            height: 2.1,
            sillHeight: 0,
            swingDirection: 'inward',
            hingeSide: 'left',
            swingAngleDeg: 90,
            label: language === 'es' ? 'Puerta' : 'Door',
          }
        : {
            id,
            kind: 'window_opening',
            wall: 'east',
            offset: 0.8,
            width: 1.4,
            height: 1.2,
            sillHeight: 0.9,
            label: language === 'es' ? 'Ventana' : 'Window',
          };
    const normalized = normalizeRoomOpening(rawOpening, scene.envelope, id);
    if (!normalized) return;
    onChangeScene({
      ...scene,
      envelope: {
        ...scene.envelope,
        openings: [...scene.envelope.openings, normalized],
      },
    });
  };

  const handleUpdateOpening = (openingId: string, patch: Partial<RoomOpeningSpec>) => {
    const updated = scene.envelope.openings
      .map((op) => {
        if (op.id !== openingId) return op;
        return normalizeRoomOpening({ ...op, ...patch }, scene.envelope, op.id) ?? op;
      });
    onChangeScene({
      ...scene,
      envelope: {
        ...scene.envelope,
        openings: updated,
      },
    });
  };

  const handleDeleteOpening = (openingId: string) => {
    onChangeScene({
      ...scene,
      envelope: {
        ...scene.envelope,
        openings: scene.envelope.openings.filter((o) => o.id !== openingId),
      },
    });
  };

  const handleLoadStarterPreset = (preset: RoomPresetId) => {
    const fresh = createDefaultRoomScene(preset);
    setLastAutoLayout(null);
    onChangeScene(fresh);
    onSelectInstance(fresh.instances[0]?.id ?? null);
  };

  const handleAutoLayout = () => {
    const previousScene = scene;
    const result = autoLayoutRoomScene(scene, resolveTemplate);
    setLastAutoLayout({ result, previousScene });
    if (result.movedCount > 0) {
      onChangeScene(result.scene);
    }
  };

  const handleUndoAutoLayout = () => {
    if (!lastAutoLayout) return;
    if (onUndoRoom && canUndoRoom) {
      onUndoRoom();
    } else {
      onChangeScene(lastAutoLayout.previousScene);
    }
    setLastAutoLayout(null);
  };

  const formatWallLabel = (wall?: RoomWallId) =>
    wall ? translate(language, `room.wall.${wall}`) : '';

  const formatCollisionText = (issue: RoomCollisionIssue): string => {
    const pen = formatBoundsDimension(issue.penetrationMeters, unitMode);
    const nameA = instanceNameMap.get(issue.instanceIds[0]) ?? issue.instanceIds[0] ?? '';
    const nameB = instanceNameMap.get(issue.instanceIds[1]) ?? issue.instanceIds[1] ?? '';
    switch (issue.kind) {
      case 'furniture-furniture':
        return translate(language, 'room.alert.furnFurn', { a: nameA, b: nameB, pen });
      case 'furniture-wall':
        return translate(language, 'room.alert.furnWall', {
          a: nameA,
          wall: formatWallLabel(issue.wallId),
          pen,
        });
      case 'furniture-ceiling':
        return translate(language, 'room.alert.furnCeiling', { a: nameA, pen });
      case 'furniture-door-swing':
        return translate(language, 'room.alert.doorSwing', {
          a: nameA,
          wall: formatWallLabel(issue.wallId),
          pen,
        });
    }
  };

  const formatCirculationText = (issue: RoomCirculationIssue): string => {
    const gap = formatBoundsDimension(issue.clearanceMeters, unitMode);
    const req = formatBoundsDimension(issue.requiredMeters, unitMode);
    const nameA = instanceNameMap.get(issue.instanceIds[0]) ?? issue.instanceIds[0] ?? '';
    const nameB = instanceNameMap.get(issue.instanceIds[1]) ?? issue.instanceIds[1] ?? '';
    switch (issue.kind) {
      case 'furniture-furniture':
        return translate(language, 'room.alert.circFurn', { a: nameA, b: nameB, gap, req });
      case 'furniture-wall':
        return translate(language, 'room.alert.circWall', {
          a: nameA,
          wall: formatWallLabel(issue.wallId),
          gap,
          req,
        });
      case 'door-clearance':
        return translate(language, 'room.alert.circDoor', {
          a: nameA,
          wall: formatWallLabel(issue.wallId),
          gap,
          req,
        });
    }
  };

  const totalAlerts = evaluation.collisions.length + evaluation.circulationIssues.length;

  return (
    <aside
      data-testid="room-composer-panel"
      className="flex h-full w-[380px] shrink-0 flex-col border-l border-[#2A2F38] bg-[#141619] sm:w-[420px]"
    >
      {/* Header + Live Validation Strip */}
      <div className="border-b border-[#2A2F38] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 text-[#60A5FA]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#F3F4F6]">
              {translate(language, 'room.title')}
            </h2>
          </div>
          <span className="font-mono-cad text-[10px] text-[#9CA3AF]">
            {evaluation.floorAreaM2.toFixed(1)} m² · {evaluation.occupancyPct.toFixed(0)}%
          </span>
        </div>

        <button
          type="button"
          data-testid="room-status-summary-btn"
          onClick={() => setActiveTab('alerts')}
          className={`mt-2 flex w-full items-center justify-between gap-2 border px-2.5 py-1.5 text-left font-mono-cad text-[11px] transition-colors ${
            evaluation.collisions.length > 0
              ? 'border-[#EF4444]/70 bg-[#EF4444]/12 text-[#FCA5A5] hover:bg-[#EF4444]/20'
              : evaluation.circulationIssues.length > 0
                ? 'border-[#F59E0B]/70 bg-[#F59E0B]/12 text-[#FDE68A] hover:bg-[#F59E0B]/20'
                : 'border-[#22C55E]/50 bg-[#22C55E]/10 text-[#86EFAC] hover:bg-[#22C55E]/15'
          }`}
        >
          <span className="flex items-center gap-1.5 truncate">
            {evaluation.isValid ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
            ) : (
              <AlertTriangle
                className={`h-3.5 w-3.5 shrink-0 ${
                  evaluation.collisions.length > 0 ? 'text-[#EF4444]' : 'text-[#F59E0B]'
                }`}
              />
            )}
            <span className="truncate">
              {evaluation.isValid
                ? translate(language, 'room.statusValid')
                : [
                    evaluation.collisions.length > 0
                      ? translate(language, 'room.statusCollisions', {
                          count: evaluation.collisions.length,
                        })
                      : null,
                    evaluation.circulationIssues.length > 0
                      ? translate(language, 'room.statusCirculations', {
                          count: evaluation.circulationIssues.length,
                          min: scene.minCirculationMeters.toFixed(2),
                        })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
            </span>
          </span>
          {totalAlerts > 0 && (
            <span className="shrink-0 font-semibold">{totalAlerts}</span>
          )}
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#2A2F38] bg-[#0E1013]">
        {(
          [
            { id: 'furniture', key: 'room.tab.furniture', badge: scene.instances.length },
            { id: 'envelope', key: 'room.tab.envelope', badge: scene.envelope.openings.length },
            { id: 'alerts', key: 'room.tab.alerts', badge: totalAlerts },
          ] as Array<{ id: RoomPanelTab; key: string; badge: number }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`room-tab-${tab.id}`}
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center justify-center gap-1.5 border-b-2 px-2 py-2 font-mono-cad text-[11px] transition-colors ${
              activeTab === tab.id
                ? 'border-[#2563EB] bg-[#141619] font-semibold text-[#F9FAFB]'
                : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <span>{translate(language, tab.key)}</span>
            <span
              className={`px-1 py-0 text-[10px] ${
                tab.id === 'alerts' && totalAlerts > 0
                  ? evaluation.collisions.length > 0
                    ? 'bg-[#EF4444]/25 text-[#FCA5A5]'
                    : 'bg-[#F59E0B]/25 text-[#FDE68A]'
                  : 'bg-[#1F242D] text-[#9CA3AF]'
              }`}
            >
              {tab.badge}
            </span>
          </button>
        ))}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeTab === 'furniture' && (
          <>
            {/* Add furniture CTA + instance list */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                  {translate(language, 'room.furnitureListTitle', {
                    count: scene.instances.length,
                  })}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="room-auto-layout-btn"
                    disabled={scene.instances.length === 0}
                    onClick={handleAutoLayout}
                    title={translate(language, 'room.autoLayoutTitle')}
                    className="flex items-center gap-1 border border-[#38BDF8]/60 bg-[#0EA5E9]/15 px-2 py-1 font-mono-cad text-[11px] font-semibold text-[#BAE6FD] transition-colors hover:bg-[#0EA5E9]/28 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {translate(language, 'room.autoLayoutBtn')}
                  </button>
                  <button
                    type="button"
                    data-testid="room-add-furniture-btn"
                    onClick={onOpenAddFurnitureCatalog}
                    className="flex items-center gap-1 border border-[#3B82F6] bg-[#2563EB] px-2.5 py-1 font-mono-cad text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {translate(language, 'room.addFurniture')}
                  </button>
                </div>
              </div>

              {lastAutoLayout && (
                <div
                  role="status"
                  data-testid="room-auto-layout-feedback"
                  data-moved={lastAutoLayout.result.movedCount}
                  data-improved={lastAutoLayout.result.improved ? 'true' : 'false'}
                  className="flex items-center justify-between gap-2 border border-[#38BDF8]/50 bg-[#0C1D2A] px-2.5 py-1.5 font-mono-cad text-[10px] text-[#BAE6FD]"
                >
                  <span className="leading-snug">
                    {lastAutoLayout.result.improved
                      ? translate(language, 'room.autoLayoutImproved', {
                          beforeCol: lastAutoLayout.result.before.collisions,
                          afterCol: lastAutoLayout.result.after.collisions,
                          beforeCirc: lastAutoLayout.result.before.circulationIssues,
                          afterCirc: lastAutoLayout.result.after.circulationIssues,
                        })
                      : lastAutoLayout.result.movedCount > 0
                        ? translate(language, 'room.autoLayoutClean', {
                            moved: lastAutoLayout.result.movedCount,
                          })
                        : translate(language, 'room.autoLayoutNoChange')}
                  </span>
                  {lastAutoLayout.result.movedCount > 0 && (
                    <button
                      type="button"
                      data-testid="room-auto-layout-undo-btn"
                      onClick={handleUndoAutoLayout}
                      className="flex shrink-0 items-center gap-1 border border-[#38BDF8]/60 bg-[#0E1013] px-1.5 py-0.5 text-[10px] font-semibold text-[#E0F2FE] hover:bg-[#1E293B]"
                    >
                      <Undo2 className="h-3 w-3" />
                      {translate(language, 'room.autoLayoutUndoBtn')}
                    </button>
                  )}
                </div>
              )}

              {scene.instances.length === 0 ? (
                <div className="border border-dashed border-[#2A2F38] bg-[#0E1013] p-4 text-center text-xs text-[#9CA3AF]">
                  {translate(language, 'room.furnitureEmpty')}
                </div>
              ) : (
                <div className="space-y-1">
                  {evaluation.instances.map((item) => {
                    const isSelected = item.instance.id === selectedInstanceId;
                    return (
                      <div
                        key={item.instance.id}
                        data-testid={`room-instance-item-${item.instance.id}`}
                        data-selected={isSelected ? 'true' : 'false'}
                        data-has-collision={item.hasCollision ? 'true' : 'false'}
                        className={`flex items-center justify-between gap-2 border px-2.5 py-1.5 transition-colors ${
                          isSelected
                            ? 'border-[#2563EB] bg-[#2563EB]/15'
                            : item.hasCollision
                              ? 'border-[#EF4444]/60 bg-[#EF4444]/8 hover:border-[#EF4444]'
                              : 'border-[#2A2F38] bg-[#0E1013] hover:border-[#3B82F6]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectInstance(item.instance.id)}
                          className="flex min-w-0 flex-1 flex-col text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <Box className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                            <span className="truncate text-xs font-medium text-[#F3F4F6]">
                              {item.instance.name}
                            </span>
                            {item.hasCollision && (
                              <span className="shrink-0 border border-[#EF4444]/70 bg-[#EF4444]/20 px-1 font-mono-cad text-[9px] font-semibold text-[#FCA5A5]">
                                COL
                              </span>
                            )}
                            {!item.hasCollision && item.hasCirculationIssue && (
                              <span className="shrink-0 border border-[#F59E0B]/70 bg-[#F59E0B]/20 px-1 font-mono-cad text-[9px] font-semibold text-[#FDE68A]">
                                &lt;{scene.minCirculationMeters.toFixed(2)}m
                              </span>
                            )}
                          </div>
                          <span className="font-mono-cad mt-0.5 text-[10px] text-[#9CA3AF]">
                            {item.template?.label[language] ?? item.instance.templateId} ·{' '}
                            {formatBoundsDimension(item.footprint.width, unitMode)} ×{' '}
                            {formatBoundsDimension(item.footprint.depth, unitMode)}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            data-testid={`room-duplicate-${item.instance.id}`}
                            aria-label={translate(language, 'room.duplicate')}
                            title={translate(language, 'room.duplicate')}
                            onClick={() => handleDuplicateInstance(item.instance.id)}
                            className="border border-[#2A2F38] bg-[#141619] p-1 text-[#9CA3AF] hover:border-[#2563EB] hover:text-white"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            data-testid={`room-delete-${item.instance.id}`}
                            aria-label={translate(language, 'room.delete')}
                            title={translate(language, 'room.delete')}
                            onClick={() => handleDeleteInstance(item.instance.id)}
                            className="border border-[#2A2F38] bg-[#141619] p-1 text-[#9CA3AF] hover:border-[#EF4444] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Instance Inspector */}
            {selectedEval ? (
              <div
                data-testid="room-selected-editor"
                className="space-y-3 border border-[#2A2F38] bg-[#0E1013] p-3"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#2A2F38] pb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                    {translate(language, 'room.selectedTitle')}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="room-selected-duplicate"
                      onClick={() => handleDuplicateInstance(selectedEval.instance.id)}
                      className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB]"
                    >
                      <Copy className="h-3 w-3" />
                      {translate(language, 'room.duplicate')}
                    </button>
                    <button
                      type="button"
                      data-testid="room-selected-delete"
                      onClick={() => handleDeleteInstance(selectedEval.instance.id)}
                      className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#FCA5A5] hover:border-[#EF4444]"
                    >
                      <Trash2 className="h-3 w-3" />
                      {translate(language, 'room.delete')}
                    </button>
                  </div>
                </div>

                {/* Instance Name */}
                <div className="space-y-1">
                  <label
                    htmlFor="room-instance-name"
                    className="block text-[11px] text-[#9CA3AF]"
                  >
                    {translate(language, 'room.instanceName')}
                  </label>
                  <input
                    id="room-instance-name"
                    type="text"
                    value={selectedEval.instance.name}
                    onChange={(e) =>
                      updateInstance(selectedEval.instance.id, (inst) => ({
                        ...inst,
                        name: e.target.value,
                      }))
                    }
                    className="w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                {/* Position X / Y / Z */}
                <div className="border border-[#2A2F38] bg-[#141619] px-2.5">
                  <DraggableNumberInput
                    id="room-pos-x"
                    label={translate(language, 'room.posX')}
                    value={selectedEval.instance.position[0]}
                    min={0}
                    max={scene.envelope.width}
                    step={0.05}
                    unitMode={unitMode}
                    language={language}
                    onChange={(nextX) =>
                      handleMoveInstance(
                        selectedEval.instance.id,
                        [nextX, selectedEval.instance.position[1], selectedEval.instance.position[2]],
                        true
                      )
                    }
                  />
                  <DraggableNumberInput
                    id="room-pos-y"
                    label={translate(language, 'room.posY')}
                    value={selectedEval.instance.position[1]}
                    min={0}
                    max={scene.envelope.depth}
                    step={0.05}
                    unitMode={unitMode}
                    language={language}
                    onChange={(nextY) =>
                      handleMoveInstance(
                        selectedEval.instance.id,
                        [selectedEval.instance.position[0], nextY, selectedEval.instance.position[2]],
                        true
                      )
                    }
                  />
                  <DraggableNumberInput
                    id="room-pos-z"
                    label={translate(language, 'room.posZ')}
                    value={selectedEval.instance.position[2]}
                    min={0}
                    max={Math.max(0.5, scene.envelope.ceilingHeight - 0.2)}
                    step={0.05}
                    unitMode={unitMode}
                    language={language}
                    onChange={(nextZ) =>
                      handleMoveInstance(
                        selectedEval.instance.id,
                        [selectedEval.instance.position[0], selectedEval.instance.position[1], nextZ],
                        false
                      )
                    }
                  />
                </div>

                {/* Rotation Controls */}
                <div className="space-y-1.5 border border-[#2A2F38] bg-[#141619] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="room-rotation-deg" className="text-xs text-[#D1D5DB]">
                      {translate(language, 'room.rotation')}
                    </label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="room-rotate-left"
                        onClick={() =>
                          handleRotateInstance(
                            selectedEval.instance.id,
                            selectedEval.instance.rotationDeg - 90
                          )
                        }
                        className="flex items-center gap-0.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        {translate(language, 'room.rotateLeft')}
                      </button>
                      <input
                        id="room-rotation-deg"
                        type="number"
                        step={15}
                        value={selectedEval.instance.rotationDeg}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            handleRotateInstance(selectedEval.instance.id, v);
                          }
                        }}
                        className="font-mono-cad w-16 border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 text-right text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="room-rotate-right"
                        onClick={() =>
                          handleRotateInstance(
                            selectedEval.instance.id,
                            selectedEval.instance.rotationDeg + 90
                          )
                        }
                        className="flex items-center gap-0.5 border border-[#2A2F38] bg-[#0E1013] px-2 py-0.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB]"
                      >
                        <RotateCw className="h-3 w-3" />
                        {translate(language, 'room.rotateRight')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Snap & Quick Wall Alignment */}
                <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#D1D5DB]">
                      <Magnet className="h-3.5 w-3.5 text-[#60A5FA]" />
                      {translate(language, 'room.snapTitle')}
                    </span>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                      <input
                        id="room-snap-enabled"
                        type="checkbox"
                        checked={scene.snap.enabled}
                        onChange={(e) =>
                          onChangeScene({
                            ...scene,
                            snap: { ...scene.snap, enabled: e.target.checked },
                          })
                        }
                        className="accent-[#2563EB]"
                      />
                      <span>Snap</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { wall: 'north', key: 'room.snapWallN' },
                        { wall: 'south', key: 'room.snapWallS' },
                        { wall: 'west', key: 'room.snapWallW' },
                        { wall: 'east', key: 'room.snapWallE' },
                      ] as Array<{ wall: RoomWallId; key: string }>
                    ).map((btn) => (
                      <button
                        key={btn.wall}
                        type="button"
                        data-testid={`room-snap-${btn.wall}`}
                        onClick={() => handleSnapToWall(selectedEval.instance.id, btn.wall)}
                        className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[10px] text-[#D1D5DB] hover:border-[#2563EB] hover:text-white"
                      >
                        {translate(language, btn.key)}
                      </button>
                    ))}
                    <button
                      type="button"
                      data-testid="room-snap-center"
                      onClick={() => handleCenterInstance(selectedEval.instance.id)}
                      className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB] hover:text-white"
                    >
                      {translate(language, 'room.centerItem')}
                    </button>
                  </div>
                </div>

                {/* Quick Parameters for Selected Instance */}
                {selectedEval.template && (
                  <div
                    data-testid="room-quick-params"
                    className="space-y-1 border border-[#2A2F38] bg-[#141619] p-2.5"
                  >
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      {translate(language, 'room.quickParamsTitle')}
                    </p>
                    <div>
                      {selectedEval.template.params
                        .filter((desc) => isParamVisible(desc, selectedEval.resolvedParams))
                        .slice(0, 8)
                        .map((desc) => {
                          const currentVal =
                            selectedEval.instance.params[desc.id] ?? desc.defaultValue;
                          if (desc.kind === 'number') {
                            const isCount = desc.step === 1 && (desc.min ?? 0) >= 1;
                            return (
                              <DraggableNumberInput
                                key={desc.id}
                                id={`room-inst-param-${desc.id}`}
                                label={desc.label[language]}
                                value={
                                  typeof currentVal === 'number'
                                    ? currentVal
                                    : Number(desc.defaultValue)
                                }
                                appliedValue={
                                  typeof selectedEval.resolvedParams[desc.id] === 'number'
                                    ? (selectedEval.resolvedParams[desc.id] as number)
                                    : undefined
                                }
                                min={desc.min ?? 0.1}
                                max={desc.max ?? 4}
                                step={desc.step ?? 0.05}
                                isCount={isCount}
                                unitMode={unitMode}
                                language={language}
                                onChange={(val) =>
                                  handleChangeInstanceParam(selectedEval.instance.id, desc.id, val)
                                }
                              />
                            );
                          }
                          if (desc.kind === 'boolean') {
                            return (
                              <label
                                key={desc.id}
                                className="flex items-center justify-between border-b border-[#2A2F38] py-1.5 text-xs text-[#D1D5DB] last:border-b-0"
                              >
                                <span>{desc.label[language]}</span>
                                <input
                                  type="checkbox"
                                  checked={Boolean(currentVal)}
                                  onChange={(e) =>
                                    handleChangeInstanceParam(
                                      selectedEval.instance.id,
                                      desc.id,
                                      e.target.checked
                                    )
                                  }
                                  className="accent-[#2563EB]"
                                />
                              </label>
                            );
                          }
                          return (
                            <div
                              key={desc.id}
                              className="flex items-center justify-between gap-2 border-b border-[#2A2F38] py-1.5 text-xs last:border-b-0"
                            >
                              <span className="text-[#D1D5DB]">{desc.label[language]}</span>
                              <select
                                value={String(currentVal)}
                                onChange={(e) =>
                                  handleChangeInstanceParam(
                                    selectedEval.instance.id,
                                    desc.id,
                                    e.target.value
                                  )
                                }
                                className="border border-[#2A2F38] bg-[#0E1013] px-1.5 py-0.5 text-xs text-[#E5E7EB]"
                              >
                                {(desc.options ?? []).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label[language]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Quick Material Swatches */}
                {selectedEval.template && selectedEval.template.defaultMaterials.length > 0 && (
                  <div className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                      {translate(language, 'room.quickMaterialsTitle')}
                    </p>
                    <div className="space-y-2">
                      {selectedEval.template.defaultMaterials.slice(0, 3).map((mat) => {
                        const rgb = selectedEval.instance.materials?.[mat.id] ?? mat.rgb;
                        return (
                          <div key={mat.id} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate text-[#D1D5DB]">{mat.label[language]}</span>
                              <input
                                type="color"
                                aria-label={mat.label[language]}
                                value={rgbToHex(rgb)}
                                onChange={(e) => {
                                  const parsed = hexToRgb(e.target.value);
                                  if (parsed) {
                                    handleChangeInstanceMaterialRgb(
                                      selectedEval.instance.id,
                                      mat.id,
                                      parsed
                                    );
                                  }
                                }}
                                className="h-5 w-8 cursor-pointer border border-[#2A2F38] bg-[#0E1013]"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {ARCHITECTURAL_FINISHES.slice(0, 6).map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  title={preset.label[language]}
                                  onClick={() =>
                                    handleApplyInstanceMaterialPreset(
                                      selectedEval.instance.id,
                                      mat.id,
                                      preset
                                    )
                                  }
                                  className="h-4 w-5 border border-[#2A2F38] hover:border-white"
                                  style={{ backgroundColor: rgbToHex(preset.rgb) }}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-[#2A2F38] bg-[#0E1013] p-3 text-xs text-[#9CA3AF]">
                {translate(language, 'room.selectHint')}
              </div>
            )}
          </>
        )}

        {activeTab === 'envelope' && (
          <>
            {/* Quick Starter Presets */}
            <div className="space-y-1.5 border border-[#2A2F38] bg-[#0E1013] p-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                {translate(language, 'room.presetsTitle')}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'office', key: 'room.preset.office' },
                    { id: 'kitchen', key: 'room.preset.kitchen' },
                    { id: 'bath', key: 'room.preset.bath' },
                    { id: 'bedroom', key: 'room.preset.bedroom' },
                    { id: 'reception', key: 'room.preset.reception' },
                    { id: 'empty', key: 'room.preset.empty' },
                  ] as Array<{ id: RoomPresetId; key: string }>
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`room-preset-${preset.id}`}
                    onClick={() => handleLoadStarterPreset(preset.id)}
                    className="border border-[#2A2F38] bg-[#141619] px-2 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] transition-colors hover:border-[#2563EB] hover:bg-[#2563EB]/15"
                  >
                    {translate(language, preset.key)}
                  </button>
                ))}
              </div>
            </div>

            {/* Room Name & Dimensions */}
            <div className="space-y-2 border border-[#2A2F38] bg-[#0E1013] p-2.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                <Compass className="h-3.5 w-3.5 text-[#60A5FA]" />
                <span>{translate(language, 'room.envelopeTitle')}</span>
              </div>

              <div className="space-y-1">
                <label htmlFor="room-name-input" className="block text-[11px] text-[#9CA3AF]">
                  {translate(language, 'room.roomName')}
                </label>
                <input
                  id="room-name-input"
                  type="text"
                  value={scene.name}
                  onChange={(e) => onChangeScene({ ...scene, name: e.target.value })}
                  className="w-full border border-[#2A2F38] bg-[#141619] px-2 py-1 text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div className="border border-[#2A2F38] bg-[#141619] px-2.5">
                <DraggableNumberInput
                  id="room-width"
                  label={translate(language, 'room.width')}
                  value={scene.envelope.width}
                  min={1.8}
                  max={18}
                  step={0.1}
                  unitMode={unitMode}
                  language={language}
                  onChange={(width) => handleUpdateEnvelope({ width })}
                />
                <DraggableNumberInput
                  id="room-depth"
                  label={translate(language, 'room.depth')}
                  value={scene.envelope.depth}
                  min={1.8}
                  max={18}
                  step={0.1}
                  unitMode={unitMode}
                  language={language}
                  onChange={(depth) => handleUpdateEnvelope({ depth })}
                />
                <DraggableNumberInput
                  id="room-ceiling"
                  label={translate(language, 'room.ceilingHeight')}
                  value={scene.envelope.ceilingHeight}
                  min={2.1}
                  max={6.0}
                  step={0.05}
                  unitMode={unitMode}
                  language={language}
                  onChange={(ceilingHeight) => handleUpdateEnvelope({ ceilingHeight })}
                />
                <DraggableNumberInput
                  id="room-wall-thickness"
                  label={translate(language, 'room.wallThickness')}
                  value={scene.envelope.wallThickness}
                  min={0.08}
                  max={0.45}
                  step={0.01}
                  unitMode={unitMode}
                  language={language}
                  onChange={(wallThickness) => handleUpdateEnvelope({ wallThickness })}
                />
                <DraggableNumberInput
                  id="room-min-circulation"
                  label={translate(language, 'room.minCirculation')}
                  value={scene.minCirculationMeters}
                  min={0.6}
                  max={1.8}
                  step={0.05}
                  unitMode={unitMode}
                  language={language}
                  onChange={(minCirculationMeters) =>
                    onChangeScene({
                      ...scene,
                      minCirculationMeters: roundRoomMeters(Math.max(0.5, minCirculationMeters)),
                    })
                  }
                />
              </div>
            </div>

            {/* Perimeter Wall Toggles */}
            <div className="space-y-2 border border-[#2A2F38] bg-[#0E1013] p-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                {translate(language, 'room.wallsTitle')}
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {ROOM_WALL_IDS.map((wall) => {
                  const enabled = scene.envelope.walls[wall].enabled;
                  return (
                    <button
                      key={wall}
                      type="button"
                      data-testid={`room-wall-toggle-${wall}`}
                      aria-pressed={enabled}
                      onClick={() => handleToggleWall(wall)}
                      className={`flex items-center justify-between border px-2 py-1.5 font-mono-cad text-[11px] transition-colors ${
                        enabled
                          ? 'border-[#2563EB] bg-[#2563EB]/20 text-[#DBEAFE]'
                          : 'border-[#2A2F38] bg-[#141619] text-[#6B7280]'
                      }`}
                    >
                      <span>{translate(language, `room.wall.${wall}`)}</span>
                      <span>{enabled ? 'ON' : 'OFF'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Doors & Windows Openings */}
            <div className="space-y-2 border border-[#2A2F38] bg-[#0E1013] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
                  {translate(language, 'room.openingsTitle')}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="room-add-door-btn"
                    onClick={() => handleAddOpening('door')}
                    className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#93C5FD] hover:border-[#2563EB]"
                  >
                    <DoorOpen className="h-3 w-3" />
                    {translate(language, 'room.addDoor')}
                  </button>
                  <button
                    type="button"
                    data-testid="room-add-window-btn"
                    onClick={() => handleAddOpening('window_opening')}
                    className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2 py-0.5 font-mono-cad text-[10px] text-[#7DD3FC] hover:border-[#2563EB]"
                  >
                    <Square className="h-3 w-3" />
                    {translate(language, 'room.addWindow')}
                  </button>
                </div>
              </div>

              {scene.envelope.openings.length === 0 ? (
                <p className="text-xs text-[#6B7280]">{translate(language, 'room.openingsEmpty')}</p>
              ) : (
                <div className="space-y-2">
                  {scene.envelope.openings.map((op) => {
                    const isDoor = op.kind === 'door';
                    return (
                      <div
                        key={op.id}
                        data-testid={`room-opening-card-${op.id}`}
                        className="space-y-2 border border-[#2A2F38] bg-[#141619] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-mono-cad text-[11px] font-semibold text-[#E5E7EB]">
                            {isDoor ? (
                              <DoorOpen className="h-3.5 w-3.5 text-[#38BDF8]" />
                            ) : (
                              <Square className="h-3.5 w-3.5 text-[#7DD3FC]" />
                            )}
                            {isDoor
                              ? translate(language, 'room.opening.door')
                              : translate(language, 'room.opening.window')}{' '}
                            · {op.id}
                          </span>
                          <button
                            type="button"
                            data-testid={`room-delete-opening-${op.id}`}
                            aria-label={translate(language, 'room.delete')}
                            onClick={() => handleDeleteOpening(op.id)}
                            className="text-[#9CA3AF] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <label className="space-y-0.5">
                            <span className="text-[#9CA3AF]">
                              {translate(language, 'room.opening.wall')}
                            </span>
                            <select
                              value={op.wall}
                              onChange={(e) =>
                                handleUpdateOpening(op.id, { wall: e.target.value as RoomWallId })
                              }
                              className="w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                            >
                              {ROOM_WALL_IDS.map((w) => (
                                <option key={w} value={w}>
                                  {translate(language, `room.wall.${w}`)}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="space-y-0.5">
                            <span className="text-[#9CA3AF]">
                              {translate(language, 'room.opening.offset')} (m)
                            </span>
                            <input
                              type="number"
                              step={0.1}
                              min={0}
                              value={op.offset}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) handleUpdateOpening(op.id, { offset: v });
                              }}
                              className="font-mono-cad w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="text-[#9CA3AF]">
                              {translate(language, 'room.opening.width')} (m)
                            </span>
                            <input
                              type="number"
                              step={0.05}
                              min={0.4}
                              value={op.width}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) handleUpdateOpening(op.id, { width: v });
                              }}
                              className="font-mono-cad w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                            />
                          </label>

                          <label className="space-y-0.5">
                            <span className="text-[#9CA3AF]">
                              {translate(language, 'room.opening.height')} (m)
                            </span>
                            <input
                              type="number"
                              step={0.05}
                              min={0.3}
                              value={op.height}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (Number.isFinite(v)) handleUpdateOpening(op.id, { height: v });
                              }}
                              className="font-mono-cad w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                            />
                          </label>

                          {!isDoor ? (
                            <label className="col-span-2 space-y-0.5">
                              <span className="text-[#9CA3AF]">
                                {translate(language, 'room.opening.sill')} (m)
                              </span>
                              <input
                                type="number"
                                step={0.05}
                                min={0.2}
                                value={op.sillHeight}
                                onChange={(e) => {
                                  const v = Number(e.target.value);
                                  if (Number.isFinite(v)) {
                                    handleUpdateOpening(op.id, { sillHeight: v });
                                  }
                                }}
                                className="font-mono-cad w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                              />
                            </label>
                          ) : (
                            <>
                              <label className="space-y-0.5">
                                <span className="text-[#9CA3AF]">
                                  {translate(language, 'room.opening.swingDir')}
                                </span>
                                <select
                                  value={op.swingDirection ?? 'inward'}
                                  onChange={(e) =>
                                    handleUpdateOpening(op.id, {
                                      swingDirection: e.target.value as DoorSwingDirection,
                                    })
                                  }
                                  className="w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                                >
                                  <option value="inward">
                                    {translate(language, 'room.opening.inward')}
                                  </option>
                                  <option value="outward">
                                    {translate(language, 'room.opening.outward')}
                                  </option>
                                </select>
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[#9CA3AF]">
                                  {translate(language, 'room.opening.hinge')}
                                </span>
                                <select
                                  value={op.hingeSide ?? 'left'}
                                  onChange={(e) =>
                                    handleUpdateOpening(op.id, {
                                      hingeSide: e.target.value as DoorHingeSide,
                                    })
                                  }
                                  className="w-full border border-[#2A2F38] bg-[#0E1013] px-1.5 py-1 text-xs text-[#E5E7EB]"
                                >
                                  <option value="left">
                                    {translate(language, 'room.opening.hingeLeft')}
                                  </option>
                                  <option value="right">
                                    {translate(language, 'room.opening.hingeRight')}
                                  </option>
                                </select>
                              </label>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'alerts' && (
          <div data-testid="room-alerts-panel" className="space-y-3">
            {/* Spatial Metrics KPIs */}
            <div className="grid grid-cols-3 gap-1.5">
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.metricsArea')}
                </p>
                <p className="font-mono-cad mt-0.5 text-sm font-semibold text-[#F3F4F6]">
                  {evaluation.floorAreaM2.toFixed(1)} m²
                </p>
              </div>
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.metricsOccupied')}
                </p>
                <p className="font-mono-cad mt-0.5 text-sm font-semibold text-[#93C5FD]">
                  {evaluation.occupancyPct.toFixed(0)}%
                </p>
              </div>
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.metricsFree')}
                </p>
                <p className="font-mono-cad mt-0.5 text-sm font-semibold text-[#86EFAC]">
                  {evaluation.freeAreaM2.toFixed(1)} m²
                </p>
              </div>
            </div>

            {evaluation.isValid ? (
              <div
                data-testid="room-alerts-valid"
                className="flex items-start gap-2 border border-[#22C55E]/60 bg-[#22C55E]/10 p-3 text-xs text-[#86EFAC]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                <span>
                  {translate(language, 'room.alertsAllClear', {
                    min: scene.minCirculationMeters.toFixed(2),
                  })}
                </span>
              </div>
            ) : (
              <>
                {evaluation.collisions.length > 0 && (
                  <div data-testid="room-collisions-list" className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FCA5A5]">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#EF4444]" />
                      {translate(language, 'room.alertsCollisionsTitle', {
                        count: evaluation.collisions.length,
                      })}
                    </p>
                    {evaluation.collisions.map((issue) => (
                      <button
                        key={issue.id}
                        type="button"
                        data-testid={`room-collision-${issue.id}`}
                        onClick={() => {
                          if (issue.instanceIds[0]) {
                            onSelectInstance(issue.instanceIds[0]);
                            setActiveTab('furniture');
                          }
                        }}
                        className="flex w-full items-start gap-2 border border-[#EF4444]/60 bg-[#EF4444]/10 p-2 text-left text-xs text-[#FECACA] hover:bg-[#EF4444]/18"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                        <span>{formatCollisionText(issue)}</span>
                      </button>
                    ))}
                  </div>
                )}

                {evaluation.circulationIssues.length > 0 && (
                  <div data-testid="room-circulations-list" className="space-y-1.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#FDE68A]">
                      <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
                      {translate(language, 'room.alertsCirculationsTitle', {
                        count: evaluation.circulationIssues.length,
                        min: scene.minCirculationMeters.toFixed(2),
                      })}
                    </p>
                    {evaluation.circulationIssues.map((issue) => (
                      <button
                        key={issue.id}
                        type="button"
                        data-testid={`room-circulation-${issue.id}`}
                        onClick={() => {
                          if (issue.instanceIds[0]) {
                            onSelectInstance(issue.instanceIds[0]);
                            setActiveTab('furniture');
                          }
                        }}
                        className="flex w-full items-start gap-2 border border-[#F59E0B]/60 bg-[#F59E0B]/10 p-2 text-left text-xs text-[#FEF3C7] hover:bg-[#F59E0B]/18"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                        <span>{formatCirculationText(issue)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {onOpenRoomExport && (
        <div className="border-t border-[#2A2F38] bg-[#0E1013] p-2.5">
          <button
            type="button"
            data-testid="room-open-export-btn"
            onClick={onOpenRoomExport}
            className="flex w-full items-center justify-center gap-2 border border-[#3B82F6] bg-[#2563EB] px-3 py-2 font-mono-cad text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Archive className="h-3.5 w-3.5" />
            {translate(language, 'room.exportBtn')}
          </button>
        </div>
      )}
    </aside>
  );
}
