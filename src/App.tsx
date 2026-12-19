import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw, X } from 'lucide-react';
import {
  applyIdentityOverride,
  applyOriginMode,
  ArchitecturalFinishPreset,
  BridgeHealthResponseV1,
  clampShininess,
  clampSmoothness,
  collectPrimitiveIdsForModularBay,
  compileCustomTemplate,
  compileModularCabinetToCustomSpec,
  computeModularBayLayoutRects,
  createRoomInstanceFromTemplate,
  CustomTemplateSpecV1,
  encodePartPathKey,
  evaluateCustomTemplatePreview,
  evaluateRoomScene,
  findFirstModularLeafId,
  findModularBayById,
  getStudioPresetsForTemplate,
  IdentityOverride,
  MaterialFinishOverride,
  MaterialSpec,
  mergeModularBayToParent,
  OriginMode,
  ParamValue,
  resolveAutoBridgeAction,
  resolveBayIdForPrimitiveId,
  resolveModularBay3DGuides,
  RevitCategoryId,
  RoomSceneSpecV1,
  roundRoomMeters,
  StudioPreset,
  TemplateDefinition,
  TypeVariantMaterialOverride,
  TypeVariantSpec,
  updateModularBayNode,
  validateCustomTemplateSpec,
  Vec3,
  WorkspacePresetV1,
} from './core';
import { translate } from './i18n/strings';
import {
  compileCustomTemplateRegistry,
  createBlankCustomTemplateSpec,
  createDefaultModularCustomSpec,
  duplicateCustomTemplateSpec,
  exportCustomTemplateJsonFile,
  importCustomTemplateJsonText,
  isNativeTemplateId,
  listAllTemplates,
  loadCustomBuilderDraft,
  loadCustomTemplateSpecs,
  resolveTemplateById,
  saveCustomBuilderDraft,
  saveCustomTemplateSpecs,
  setActiveCustomTemplates,
} from './services/customTemplates';
import { copyTextToClipboard } from './services/exporter';
import {
  createDefaultPdfTitleBlock,
  loadPdfTitleBlockConfig,
  PdfTitleBlockConfig,
  savePdfTitleBlockConfig,
} from './services/pdfDossierStorage';
import { downloadPresetJsonFile, parseImportedPresetJson } from './services/presets';
import {
  BridgeConnectionStatus,
  BridgeSendResult,
  consumeBridgePairFromLocation,
  discoverLocalBridge,
  generateClientPairingCode,
  loadBridgeConfig,
  requestBridgePairing,
  RevitBridgeConfig,
  saveBridgeConfig,
  sendModelToRevit,
} from './services/revitBridge';
import {
  createDefaultCuttingStudioState,
  loadCuttingStudioState,
  saveCuttingStudioState,
  StoredCuttingStudioState,
} from './services/nestingStorage';
import {
  loadRoomSceneState,
  loadWorkspaceMode,
  saveRoomSceneState,
  saveWorkspaceMode,
  WorkspaceMode,
} from './services/roomStorage';
import {
  buildDefaultMaterialsMap,
  buildDefaultParams,
  loadWorkspaceState,
  saveWorkspaceState,
} from './services/storage';
import { resolveUndoRedoShortcut, useUndoableState } from './services/undoHistory';
import { buildShareableUrl, hydrateWorkspaceFromShareHash } from './services/urlShare';
import {
  getPartItemAtPath,
  removePartItemAtPath,
  type BuilderUiMode,
  type PartPath,
} from './ui/customBuilder';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { InspectorPanel } from './ui/InspectorPanel';
import type { RoomExportModalTab } from './ui/room';
import { TopBar } from './ui/TopBar';
import { FurnitureScene, ViewportCaptureResult } from './viewport/FurnitureScene';
import type { ViewportHudBuilderActions } from './viewport/ViewportHud';
import { CameraViewMode } from './viewport/ViewportControls';
import { resolveViewportShortcut } from './viewport/viewportHelpers';

const LazyCustomTemplateBuilderPanel = lazy(() =>
  import('./ui/customBuilder/CustomTemplateBuilderPanel').then((m) => ({
    default: m.CustomTemplateBuilderPanel,
  }))
);
const LazyCuttingCostModal = lazy(() =>
  import('./ui/CuttingCostModal').then((m) => ({ default: m.CuttingCostModal }))
);
const LazyExportModal = lazy(() =>
  import('./ui/ExportModal').then((m) => ({ default: m.ExportModal }))
);
const LazyRoomComposerPanel = lazy(() =>
  import('./ui/room/RoomComposerPanel').then((m) => ({ default: m.RoomComposerPanel }))
);
const LazyRoomExportModal = lazy(() =>
  import('./ui/room/RoomExportModal').then((m) => ({ default: m.RoomExportModal }))
);
const LazyTemplateCatalogModal = lazy(() =>
  import('./ui/TemplateCatalogModal').then((m) => ({ default: m.TemplateCatalogModal }))
);
const LazyRoomScene = lazy(() =>
  import('./viewport/RoomScene').then((m) => ({ default: m.RoomScene }))
);

interface StatusBanner {
  kind: 'ok' | 'error';
  message: string;
}

function mergeCustomSpecList(
  specs: readonly CustomTemplateSpecV1[],
  incoming: CustomTemplateSpecV1
): CustomTemplateSpecV1[] {
  const exists = specs.some((s) => s.id === incoming.id);
  if (exists) {
    return specs.map((s) => (s.id === incoming.id ? incoming : s));
  }
  return [...specs, incoming];
}

function loadInitialWorkspaceWithShare(): {
  workspace: WorkspacePresetV1;
  customSpecs: CustomTemplateSpecV1[];
  banner: StatusBanner | null;
} {
  let loadedSpecs = loadCustomTemplateSpecs();
  setActiveCustomTemplates(loadedSpecs);

  const localWs = loadWorkspaceState();
  if (typeof window === 'undefined' || !window.location.hash) {
    return { workspace: localWs, customSpecs: loadedSpecs, banner: null };
  }
  const hydrated = hydrateWorkspaceFromShareHash(window.location.hash, localWs);
  if (hydrated.status === 'none') {
    return { workspace: localWs, customSpecs: loadedSpecs, banner: null };
  }
  if (hydrated.status === 'ok') {
    if (hydrated.customTemplateSpec) {
      loadedSpecs = mergeCustomSpecList(loadedSpecs, hydrated.customTemplateSpec);
      setActiveCustomTemplates(loadedSpecs);
      saveCustomTemplateSpecs(loadedSpecs);
    }
    return {
      workspace: hydrated.preset,
      customSpecs: loadedSpecs,
      banner: {
        kind: 'ok',
        message:
          hydrated.notices.length > 0
            ? translate(hydrated.preset.language, 'share.loadedClampedNotice', {
                count: hydrated.notices.length,
              })
            : translate(hydrated.preset.language, 'share.loadedNotice'),
      },
    };
  }
  return {
    workspace: localWs,
    customSpecs: loadedSpecs,
    banner: {
      kind: 'error',
      message: translate(localWs.language, hydrated.errorKey),
    },
  };
}

export default function App() {
  const [initialBoot] = useState(() => loadInitialWorkspaceWithShare());
  const [customSpecs, setCustomSpecs] = useState<CustomTemplateSpecV1[]>(initialBoot.customSpecs);
  const customEntries = useMemo(() => compileCustomTemplateRegistry(customSpecs), [customSpecs]);
  const compiledCustomTemplates = useMemo(
    () => customEntries.map((e) => e.template),
    [customEntries]
  );
  const customTemplateIdSet = useMemo(
    () => new Set(customEntries.map((e) => e.spec.id)),
    [customEntries]
  );
  const templates = useMemo(
    () => listAllTemplates(compiledCustomTemplates),
    [compiledCustomTemplates]
  );

  const workspaceHistory = useUndoableState<WorkspacePresetV1>(initialBoot.workspace);
  const workspace = workspaceHistory.state;
  const setWorkspace = workspaceHistory.setState;

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(() => loadWorkspaceMode());

  const roomHistory = useUndoableState<RoomSceneSpecV1>(() => loadRoomSceneState());
  const roomScene = roomHistory.state;
  const setRoomScene = roomHistory.setState;
  const [selectedRoomInstanceId, setSelectedRoomInstanceId] = useState<string | null>(
    () => roomScene.instances[0]?.id ?? null
  );
  const [isRoomAddCatalogOpen, setIsRoomAddCatalogOpen] = useState(false);
  const [isRoomExportOpen, setIsRoomExportOpen] = useState(false);
  const [roomExportTab, setRoomExportTab] = useState<RoomExportModalTab>('bundle');
  const [viewMode, setViewMode] = useState<CameraViewMode>('iso');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);
  const [isCustomBuilderOpen, setIsCustomBuilderOpen] = useState(false);
  const builderDraftHistory = useUndoableState<CustomTemplateSpecV1 | null>(() =>
    loadCustomBuilderDraft()
  );
  const draftCustomSpec = builderDraftHistory.state;
  const setDraftCustomSpec = builderDraftHistory.setState;
  const [builderTestParams, setBuilderTestParams] = useState<Record<string, ParamValue>>({});
  const [builderDraftNotice, setBuilderDraftNotice] = useState<'restored' | 'native_choice' | null>(
    null
  );
  const [selectedBuilderPartPath, setSelectedBuilderPartPath] = useState<PartPath | null>([0]);
  const [builderActiveMode, setBuilderActiveMode] = useState<BuilderUiMode>('modular');
  const [selectedModularBayId, setSelectedModularBayId] = useState<string | null>(null);
  const [builderReturnToRoom, setBuilderReturnToRoom] = useState(false);
  const [builderFocusRequest, setBuilderFocusRequest] = useState<{
    target: 'config' | 'materials';
    seq: number;
  } | null>(null);
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [hasOpenedCatalog, setHasOpenedCatalog] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isCuttingOpen, setIsCuttingOpen] = useState(false);
  const [cuttingState, setCuttingState] = useState<StoredCuttingStudioState>(() =>
    loadCuttingStudioState()
  );
  const [pdfTitleBlock, setPdfTitleBlock] = useState<PdfTitleBlockConfig>(() =>
    loadPdfTitleBlockConfig()
  );
  const [openBridgeSettingsOnExport, setOpenBridgeSettingsOnExport] = useState(false);
  const [bridgeConfig, setBridgeConfig] = useState<RevitBridgeConfig>(() => loadBridgeConfig());
  const [bridgeStatus, setBridgeStatus] = useState<BridgeConnectionStatus>('offline');
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthResponseV1 | null>(null);
  const [bridgeSending, setBridgeSending] = useState(false);
  const [bridgePairing, setBridgePairing] = useState(false);
  const [bridgePairingCode, setBridgePairingCode] = useState<string | null>(null);
  const [bridgeLastResult, setBridgeLastResult] = useState<BridgeSendResult | null>(null);
  const [presetBanner, setPresetBanner] = useState<StatusBanner | null>(initialBoot.banner);
  const [shareCopyState, setShareCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [shareAnnouncement, setShareAnnouncement] = useState('');

  const latestWorkspaceRef = useRef(workspace);
  latestWorkspaceRef.current = workspace;
  const latestRoomSceneRef = useRef(roomScene);
  latestRoomSceneRef.current = roomScene;
  const latestWorkspaceModeRef = useRef(workspaceMode);
  latestWorkspaceModeRef.current = workspaceMode;
  const latestIsCustomBuilderOpenRef = useRef(isCustomBuilderOpen);
  latestIsCustomBuilderOpenRef.current = isCustomBuilderOpen;
  const latestDraftCustomSpecRef = useRef(draftCustomSpec);
  latestDraftCustomSpecRef.current = draftCustomSpec;
  const latestBridgeConfigRef = useRef(bridgeConfig);
  latestBridgeConfigRef.current = bridgeConfig;
  const capture3DRef = useRef<(() => ViewportCaptureResult | null) | null>(null);
  const shareCopyTimerRef = useRef<number | null>(null);
  const lastShareAnnouncementRef = useRef('');
  const roomDragSnapshotRef = useRef<RoomSceneSpecV1 | null>(null);

  useEffect(() => {
    saveBridgeConfig(bridgeConfig);
  }, [bridgeConfig]);

  useEffect(() => {
    saveCuttingStudioState(cuttingState);
  }, [cuttingState]);

  useEffect(() => {
    savePdfTitleBlockConfig(pdfTitleBlock);
  }, [pdfTitleBlock]);

  useEffect(() => {
    setActiveCustomTemplates(customSpecs);
    saveCustomTemplateSpecs(customSpecs);
  }, [customSpecs]);

  useEffect(() => {
    const handleHashChange = () => {
      const hydrated = hydrateWorkspaceFromShareHash(
        window.location.hash,
        latestWorkspaceRef.current
      );
      if (hydrated.status === 'none') return;
      if (hydrated.status === 'ok') {
        if (hydrated.customTemplateSpec) {
          const incoming = hydrated.customTemplateSpec;
          setCustomSpecs((prev) => {
            const next = mergeCustomSpecList(prev, incoming);
            setActiveCustomTemplates(next);
            saveCustomTemplateSpecs(next);
            return next;
          });
        }
        setWorkspace(hydrated.preset);
        setFitTrigger((v) => v + 1);
        setPresetBanner({
          kind: 'ok',
          message:
            hydrated.notices.length > 0
              ? translate(hydrated.preset.language, 'share.loadedClampedNotice', {
                  count: hydrated.notices.length,
                })
              : translate(hydrated.preset.language, 'share.loadedNotice'),
        });
      } else {
        setPresetBanner({
          kind: 'error',
          message: translate(latestWorkspaceRef.current.language, hydrated.errorKey),
        });
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    return () => {
      if (shareCopyTimerRef.current !== null) {
        window.clearTimeout(shareCopyTimerRef.current);
      }
    };
  }, []);

  const handleRegisterCapture = useCallback(
    (captureFn: (() => ViewportCaptureResult | null) | null) => {
      capture3DRef.current = captureFn;
    },
    []
  );

  const handleCheckBridge = useCallback(async (overrideConfig?: RevitBridgeConfig) => {
    const cfg = overrideConfig ?? latestBridgeConfigRef.current;
    setBridgeStatus('checking');
    const res = await discoverLocalBridge(cfg);
    if (res.port !== cfg.port) {
      setBridgeConfig((prev) => ({ ...prev, port: res.port }));
    }
    setBridgeStatus(res.status);
    setBridgeHealth(res.health ?? null);
    if (res.status === 'error' && res.errorCode === 'ORIGIN_FORBIDDEN') {
      setBridgeLastResult({
        ok: false,
        errorCode: res.errorCode,
        errorMessage: res.errorMessage,
      });
    }
  }, []);

  const handlePairBridge = useCallback(async () => {
    const cfg = latestBridgeConfigRef.current;
    const code = generateClientPairingCode();
    setBridgePairing(true);
    setBridgePairingCode(code);
    setBridgeLastResult(null);
    try {
      const res = await requestBridgePairing(cfg.port, { pairingCode: code });
      if (res.ok && res.token) {
        const nextCfg: RevitBridgeConfig = { ...cfg, token: res.token };
        setBridgeConfig(nextCfg);
        setBridgeStatus('connected');
        if (res.health) {
          setBridgeHealth(res.health);
        } else {
          void handleCheckBridge(nextCfg);
        }
      } else {
        setBridgeLastResult({
          ok: false,
          errorCode: res.errorCode,
          errorMessage: res.errorMessage,
        });
        if (res.errorCode === 'BRIDGE_UNREACHABLE') {
          setBridgeStatus('offline');
        }
      }
    } finally {
      setBridgePairing(false);
      setBridgePairingCode(null);
    }
  }, [handleCheckBridge]);

  // Auto-consume `#bridge-pair=<token>&port=<port>` opened directly from Revit
  useEffect(() => {
    const pairFromHash = consumeBridgePairFromLocation();
    if (!pairFromHash) return;
    const nextCfg: RevitBridgeConfig = {
      ...latestBridgeConfigRef.current,
      token: pairFromHash.token,
      port: pairFromHash.port,
    };
    setBridgeConfig(nextCfg);
    void handleCheckBridge(nextCfg);
  }, [handleCheckBridge]);

  useEffect(() => {
    if (isExportOpen && bridgeConfig.autoConnect) {
      void handleCheckBridge(latestBridgeConfigRef.current);
    }
  }, [isExportOpen, bridgeConfig.autoConnect, handleCheckBridge]);

  // Debounced persistence (250 ms) + flush on unload
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspaceState(workspace);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [workspace]);

  useEffect(() => {
    saveWorkspaceMode(workspaceMode);
  }, [workspaceMode]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveRoomSceneState(roomScene);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [roomScene]);

  useEffect(() => {
    if (!draftCustomSpec) return;
    const timer = window.setTimeout(() => {
      saveCustomBuilderDraft(draftCustomSpec);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draftCustomSpec]);

  useEffect(() => {
    const handleUnload = () => {
      saveWorkspaceState(latestWorkspaceRef.current);
      saveRoomSceneState(latestRoomSceneRef.current);
      saveWorkspaceMode(latestWorkspaceModeRef.current);
      if (latestDraftCustomSpecRef.current) {
        saveCustomBuilderDraft(latestDraftCustomSpecRef.current);
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, []);

  const syncSelectedBuilderPart = useCallback((nextDraft: CustomTemplateSpecV1 | null) => {
    if (!nextDraft) {
      setSelectedBuilderPartPath(null);
      setSelectedModularBayId(null);
      return;
    }
    setSelectedBuilderPartPath((cur) => {
      if (cur && getPartItemAtPath(nextDraft.parts, cur)) {
        return cur;
      }
      return nextDraft.parts.length > 0 ? [0] : null;
    });
    if (nextDraft.modularSpec) {
      const rootBay = nextDraft.modularSpec.rootBay;
      setSelectedModularBayId((cur) =>
        cur && findModularBayById(rootBay, cur) ? cur : findFirstModularLeafId(rootBay)
      );
    } else {
      setSelectedModularBayId(null);
    }
  }, []);

  const handleUndoBuilder = useCallback(() => {
    const restored = builderDraftHistory.undo();
    syncSelectedBuilderPart(restored);
  }, [builderDraftHistory, syncSelectedBuilderPart]);

  const handleRedoBuilder = useCallback(() => {
    const restored = builderDraftHistory.redo();
    syncSelectedBuilderPart(restored);
  }, [builderDraftHistory, syncSelectedBuilderPart]);

  const syncSelectedRoomInstance = useCallback((nextRoom: RoomSceneSpecV1 | null) => {
    if (!nextRoom) return;
    setSelectedRoomInstanceId((cur) => {
      if (cur && nextRoom.instances.some((i) => i.id === cur)) {
        return cur;
      }
      return nextRoom.instances[0]?.id ?? null;
    });
  }, []);

  const handleUndoRoom = useCallback(() => {
    const restored = roomHistory.undo();
    syncSelectedRoomInstance(restored);
  }, [roomHistory, syncSelectedRoomInstance]);

  const handleRedoRoom = useCallback(() => {
    const restored = roomHistory.redo();
    syncSelectedRoomInstance(restored);
  }, [roomHistory, syncSelectedRoomInstance]);

  const handleUndo = useCallback(() => {
    if (latestWorkspaceModeRef.current === 'room') {
      handleUndoRoom();
    } else if (latestIsCustomBuilderOpenRef.current) {
      handleUndoBuilder();
    } else {
      workspaceHistory.undo();
    }
  }, [handleUndoRoom, handleUndoBuilder, workspaceHistory]);

  const handleRedo = useCallback(() => {
    if (latestWorkspaceModeRef.current === 'room') {
      handleRedoRoom();
    } else if (latestIsCustomBuilderOpenRef.current) {
      handleRedoBuilder();
    } else {
      workspaceHistory.redo();
    }
  }, [handleRedoRoom, handleRedoBuilder, workspaceHistory]);

  const handleRoomDragStart = useCallback(() => {
    roomDragSnapshotRef.current = latestRoomSceneRef.current;
  }, []);

  const handleRoomDragMove = useCallback(
    (instanceId: string, nextPosition: Vec3) => {
      setRoomScene(
        (prev) => ({
          ...prev,
          instances: prev.instances.map((inst) =>
            inst.id === instanceId ? { ...inst, position: nextPosition } : inst
          ),
        }),
        { recordHistory: false }
      );
    },
    [setRoomScene]
  );

  const handleRoomDragEnd = useCallback(
    (_instanceId: string, moved: boolean) => {
      const snapshot = roomDragSnapshotRef.current;
      roomDragSnapshotRef.current = null;
      if (moved && snapshot) {
        roomHistory.pushSnapshot(snapshot);
      }
    },
    [roomHistory]
  );

  useEffect(() => {
    const anyModalOpen =
      isExportOpen || isCuttingOpen || isCatalogOpen || isRoomAddCatalogOpen || isRoomExportOpen;
    const handleKeyDown = (e: KeyboardEvent) => {
      const undoAction = resolveUndoRedoShortcut(e, anyModalOpen);
      if (undoAction) {
        e.preventDefault();
        if (undoAction === 'undo') {
          handleUndo();
        } else {
          handleRedo();
        }
        return;
      }

      const action = resolveViewportShortcut(e, viewMode, anyModalOpen);
      if (!action) return;
      e.preventDefault();
      if (action.type === 'view') {
        setViewMode(action.mode);
      } else {
        setFitTrigger((v) => v + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    viewMode,
    isExportOpen,
    isCuttingOpen,
    isCatalogOpen,
    isRoomAddCatalogOpen,
    isRoomExportOpen,
    handleUndo,
    handleRedo,
  ]);

  const activeTemplate = useMemo(
    () => resolveTemplateById(workspace.activeTemplateId, compiledCustomTemplates) ?? templates[0],
    [workspace.activeTemplateId, compiledCustomTemplates, templates]
  );

  const rawParams = useMemo(
    () => workspace.paramsByTemplate[activeTemplate.id] ?? buildDefaultParams(activeTemplate),
    [workspace.paramsByTemplate, activeTemplate]
  );

  const materialsMap = useMemo(() => {
    const overrides = workspace.materialsByTemplate[activeTemplate.id] ?? {};
    const finishOverrides = workspace.materialFinishesByTemplate?.[activeTemplate.id] ?? {};
    const map: Record<string, MaterialSpec> = {};
    for (const def of activeTemplate.defaultMaterials) {
      const rgb = overrides[def.id] ?? def.rgb;
      const fin = finishOverrides[def.id];
      map[def.id] = {
        ...def,
        rgb,
        shininess: fin?.shininess ?? def.shininess,
        smoothness: fin?.smoothness ?? def.smoothness,
      };
    }
    return map;
  }, [workspace.materialsByTemplate, workspace.materialFinishesByTemplate, activeTemplate]);

  const activeCategory =
    workspace.categoryOverrides[activeTemplate.id] ?? activeTemplate.defaultCategory;

  const { resolved, notices } = useMemo(() => {
    try {
      return activeTemplate.resolveParams(rawParams);
    } catch {
      return activeTemplate.resolveParams(buildDefaultParams(activeTemplate));
    }
  }, [activeTemplate, rawParams]);

  const { baseModel, buildError } = useMemo(() => {
    try {
      return {
        baseModel: activeTemplate.buildModel(resolved, materialsMap, activeCategory),
        buildError: null as string | null,
      };
    } catch (err) {
      return {
        baseModel: null,
        buildError: err instanceof Error ? err.message : String(err),
      };
    }
  }, [activeTemplate, resolved, materialsMap, activeCategory]);

  const fallbackModel = useMemo(
    () =>
      baseModel ??
      activeTemplate.buildModel(
        activeTemplate.resolveParams(buildDefaultParams(activeTemplate)).resolved,
        materialsMap,
        activeCategory
      ),
    [baseModel, activeTemplate, materialsMap, activeCategory]
  );

  const activeIdentityOverride = workspace.identityOverrides?.[activeTemplate.id];
  const activeOriginMode: OriginMode = workspace.originMode ?? 'corner';
  const activeTypeVariants = workspace.typeVariantsByTemplate?.[activeTemplate.id] ?? [];
  const sharedParametersPath = workspace.sharedParametersPath ?? '';

  const model = useMemo(() => {
    const withIdentity = applyIdentityOverride(fallbackModel, activeIdentityOverride);
    const trimmedSpPath = sharedParametersPath.trim();
    const withAdvancedBim = {
      ...withIdentity,
      ...(activeTypeVariants.length > 0 ? { typeVariants: activeTypeVariants } : {}),
      ...(trimmedSpPath
        ? { sharedParameters: { filePath: trimmedSpPath, bindInfoParams: true } }
        : {}),
    };
    return applyOriginMode(
      withAdvancedBim,
      activeOriginMode,
      activeTemplate.viewportHint.frontSideLabel
    );
  }, [
    fallbackModel,
    activeIdentityOverride,
    activeTypeVariants,
    sharedParametersPath,
    activeOriginMode,
    activeTemplate.viewportHint.frontSideLabel,
  ]);

  const studioPresets = useMemo(
    () => getStudioPresetsForTemplate(activeTemplate.id),
    [activeTemplate.id]
  );

  const resolveRoomTemplate = useCallback(
    (id: string) => resolveTemplateById(id, compiledCustomTemplates),
    [compiledCustomTemplates]
  );

  // Live Multi-Furniture Room Composer spatial evaluation (supports native + custom Part 9 templates)
  const roomEvaluation = useMemo(
    () => evaluateRoomScene(roomScene, resolveRoomTemplate),
    [roomScene, resolveRoomTemplate]
  );

  const handleChangeWorkspaceMode = useCallback((nextMode: WorkspaceMode) => {
    setWorkspaceMode(nextMode);
    if (nextMode === 'room') {
      if (latestDraftCustomSpecRef.current) {
        saveCustomBuilderDraft(latestDraftCustomSpecRef.current);
      }
      setIsCustomBuilderOpen(false);
    }
    setFitTrigger((v) => v + 1);
  }, []);

  const insertTemplateIntoRoom = useCallback(
    (
      tpl: TemplateDefinition,
      extraCompiledTemplates?: readonly TemplateDefinition[]
    ) => {
      const currentRoom = latestRoomSceneRef.current;
      const existingIds = new Set(currentRoom.instances.map((i) => i.id));
      const idx = currentRoom.instances.length;
      const w = currentRoom.envelope.width;
      const d = currentRoom.envelope.depth;
      const clampX = (x: number) => roundRoomMeters(Math.max(0.55, Math.min(w - 0.55, x)));
      const clampY = (y: number) => roundRoomMeters(Math.max(0.55, Math.min(d - 0.55, y)));

      const fallbackX = clampX(w * 0.5 + ((idx % 3) - 1) * 0.35);
      const fallbackY = clampY(d * 0.5 + ((idx % 2) * 0.35 - 0.15));

      const lookupList = extraCompiledTemplates ?? compiledCustomTemplates;
      const resolver = (id: string) =>
        id === tpl.id ? tpl : resolveTemplateById(id, lookupList);

      const candidates: Array<{ x: number; y: number; rot: number }> = [
        { x: fallbackX, y: fallbackY, rot: 0 },
      ];
      const fracX = [0.22, 0.5, 0.78];
      const fracY = [0.22, 0.5, 0.78];
      for (const rot of [0, 90, 180, 270]) {
        for (const fy of fracY) {
          for (const fx of fracX) {
            candidates.push({ x: clampX(w * fx), y: clampY(d * fy), rot });
          }
        }
      }

      let bestInst = createRoomInstanceFromTemplate(tpl, existingIds, {
        position: [fallbackX, fallbackY, 0],
        rotationDeg: 0,
        language: workspace.language,
      });
      let bestScore = Number.POSITIVE_INFINITY;

      for (const cand of candidates) {
        const probe = createRoomInstanceFromTemplate(tpl, existingIds, {
          position: [cand.x, cand.y, 0],
          rotationDeg: cand.rot,
          language: workspace.language,
        });
        const evalRes = evaluateRoomScene(
          { ...currentRoom, instances: [...currentRoom.instances, probe] },
          resolver
        );
        const score = evalRes.collisions.length * 100 + evalRes.circulationIssues.length;
        if (score < bestScore) {
          bestScore = score;
          bestInst = probe;
        }
        if (score === 0) break;
      }

      setRoomScene((prev) => ({
        ...prev,
        instances: [...prev.instances, bestInst],
      }));
      setSelectedRoomInstanceId(bestInst.id);
      setIsRoomAddCatalogOpen(false);
      return bestInst;
    },
    [compiledCustomTemplates, setRoomScene, workspace.language]
  );

  const handleAddFurnitureToRoom = useCallback(
    (templateId: string) => {
      const tpl = resolveTemplateById(templateId, compiledCustomTemplates);
      if (!tpl) return;
      insertTemplateIntoRoom(tpl);
    },
    [compiledCustomTemplates, insertTemplateIntoRoom]
  );

  // Live test parameter overrides synchronized with the current builder draft
  const effectiveBuilderTestParams = useMemo(() => {
    if (!draftCustomSpec) return {} as Record<string, ParamValue>;
    const merged: Record<string, ParamValue> = {};
    for (const p of draftCustomSpec.params) {
      if (!p.id) continue;
      const override = builderTestParams[p.id];
      if (p.kind === 'number') {
        merged[p.id] =
          typeof override === 'number' && Number.isFinite(override) ? override : p.defaultValue;
      } else if (p.kind === 'boolean') {
        merged[p.id] = typeof override === 'boolean' ? override : p.defaultValue;
      } else {
        const opts = p.options ?? [];
        merged[p.id] =
          typeof override === 'string' && opts.some((o) => o.value === override)
            ? override
            : p.defaultValue;
      }
    }
    return merged;
  }, [draftCustomSpec, builderTestParams]);

  const hasCustomBuilderTestParams = useMemo(() => {
    if (!draftCustomSpec) return false;
    return draftCustomSpec.params.some(
      (p) => p.id in builderTestParams && builderTestParams[p.id] !== p.defaultValue
    );
  }, [draftCustomSpec, builderTestParams]);

  const handleChangeBuilderTestParam = useCallback((paramId: string, value: ParamValue) => {
    setBuilderTestParams((prev) => (prev[paramId] === value ? prev : { ...prev, [paramId]: value }));
  }, []);

  const handleResetBuilderTestParams = useCallback(() => {
    setBuilderTestParams({});
  }, []);

  // Live resilient preview while Visual Custom Template Builder is open
  const builderPreview = useMemo(() => {
    if (!isCustomBuilderOpen || !draftCustomSpec) return null;
    return evaluateCustomTemplatePreview(draftCustomSpec, effectiveBuilderTestParams);
  }, [isCustomBuilderOpen, draftCustomSpec, effectiveBuilderTestParams]);

  const isModularBuilderActive = Boolean(
    isCustomBuilderOpen && draftCustomSpec?.modularSpec && builderActiveMode === 'modular'
  );

  const effectiveSelectedModularBayId = useMemo(() => {
    if (!isModularBuilderActive || !draftCustomSpec?.modularSpec) return null;
    const rootBay = draftCustomSpec.modularSpec.rootBay;
    if (selectedModularBayId && findModularBayById(rootBay, selectedModularBayId)) {
      return selectedModularBayId;
    }
    return findFirstModularLeafId(rootBay);
  }, [isModularBuilderActive, draftCustomSpec?.modularSpec, selectedModularBayId]);

  const modularBayGuides = useMemo(() => {
    if (!isModularBuilderActive || !draftCustomSpec?.modularSpec || !builderPreview) {
      return undefined;
    }
    return resolveModularBay3DGuides(draftCustomSpec.modularSpec, builderPreview.resolvedParams);
  }, [isModularBuilderActive, draftCustomSpec?.modularSpec, builderPreview]);

  const selectedBuilderPrimitiveIds = useMemo(() => {
    if (!isCustomBuilderOpen || !builderPreview) {
      return undefined;
    }
    if (isModularBuilderActive && draftCustomSpec?.modularSpec) {
      if (!effectiveSelectedModularBayId) return [];
      return collectPrimitiveIdsForModularBay(
        draftCustomSpec.modularSpec,
        effectiveSelectedModularBayId,
        builderPreview.previewModel.primitives.map((p) => p.id)
      );
    }
    if (!selectedBuilderPartPath) {
      return undefined;
    }
    const key = encodePartPathKey(selectedBuilderPartPath);
    return builderPreview.partPathToPrimitives[key] ?? [];
  }, [
    isCustomBuilderOpen,
    builderPreview,
    isModularBuilderActive,
    draftCustomSpec?.modularSpec,
    effectiveSelectedModularBayId,
    selectedBuilderPartPath,
  ]);

  const handleViewportSelectPrimitive = useCallback(
    (primitiveId: string | null) => {
      if (!isCustomBuilderOpen || !builderPreview) return;
      if (isModularBuilderActive && draftCustomSpec?.modularSpec) {
        if (!primitiveId) return;
        const matchedBayId = resolveBayIdForPrimitiveId(draftCustomSpec.modularSpec, primitiveId);
        if (matchedBayId) {
          setSelectedModularBayId(matchedBayId);
        }
        return;
      }
      if (!primitiveId) {
        setSelectedBuilderPartPath(null);
        return;
      }
      const pathKey = builderPreview.primitiveToPartPath[primitiveId];
      if (pathKey) {
        setSelectedBuilderPartPath(pathKey.split('.').map(Number));
      }
    },
    [isCustomBuilderOpen, builderPreview, isModularBuilderActive, draftCustomSpec?.modularSpec]
  );

  const handleOpenCustomBuilder = useCallback(
    (targetTemplateId?: string, options?: { returnToRoom?: boolean }) => {
      const existingIds = new Set(customSpecs.map((s) => s.id));
      const candidateId = targetTemplateId ?? activeTemplate.id;
      const currentDraft = latestDraftCustomSpecRef.current;
      const matched = customSpecs.find((s) => s.id === candidateId) ?? null;

      if (matched) {
        if (currentDraft && currentDraft.id === matched.id) {
          syncSelectedBuilderPart(currentDraft);
          setBuilderDraftNotice(null);
        } else {
          const nextDraft = structuredClone(matched);
          builderDraftHistory.resetHistory(nextDraft);
          saveCustomBuilderDraft(nextDraft);
          setBuilderTestParams({});
          setSelectedBuilderPartPath(nextDraft.parts.length > 0 ? [0] : null);
          setSelectedModularBayId(
            nextDraft.modularSpec ? findFirstModularLeafId(nextDraft.modularSpec.rootBay) : null
          );
          setBuilderDraftNotice(null);
        }
      } else if (currentDraft) {
        // Active template is native (not custom): preserve existing in-progress draft instead of silently jumping to another template
        syncSelectedBuilderPart(currentDraft);
        setBuilderDraftNotice('restored');
      } else {
        const starter = createDefaultModularCustomSpec(existingIds);
        builderDraftHistory.resetHistory(starter);
        saveCustomBuilderDraft(starter);
        setBuilderTestParams({});
        setSelectedBuilderPartPath(starter.parts.length > 0 ? [0] : null);
        setSelectedModularBayId(
          starter.modularSpec ? findFirstModularLeafId(starter.modularSpec.rootBay) : null
        );
        setBuilderDraftNotice(customSpecs.length > 0 ? 'native_choice' : null);
      }

      setBuilderReturnToRoom(Boolean(options?.returnToRoom));
      setWorkspaceMode('furniture');
      setIsCustomBuilderOpen(true);
      setFitTrigger((v) => v + 1);
    },
    [customSpecs, activeTemplate.id, builderDraftHistory, syncSelectedBuilderPart]
  );

  const handleCreateCustomFromCatalog = useCallback(
    (returnToRoom: boolean) => {
      const existingIds = new Set(customSpecs.map((s) => s.id));
      const starter = createDefaultModularCustomSpec(existingIds);
      builderDraftHistory.resetHistory(starter);
      saveCustomBuilderDraft(starter);
      setBuilderTestParams({});
      setBuilderDraftNotice(null);
      setSelectedBuilderPartPath(starter.parts.length > 0 ? [0] : null);
      setSelectedModularBayId(
        starter.modularSpec ? findFirstModularLeafId(starter.modularSpec.rootBay) : null
      );
      setBuilderActiveMode('modular');
      setBuilderReturnToRoom(returnToRoom);
      setWorkspaceMode('furniture');
      setIsCustomBuilderOpen(true);
      setFitTrigger((v) => v + 1);
    },
    [customSpecs, builderDraftHistory]
  );

  const handleDuplicateCustomSpecFromCatalog = useCallback(
    (id: string) => {
      const source = customSpecs.find((s) => s.id === id);
      if (!source) return;
      const existingIds = new Set(customSpecs.map((s) => s.id));
      const dup = duplicateCustomTemplateSpec(source, existingIds);
      const nextSpecs = mergeCustomSpecList(customSpecs, dup);
      setActiveCustomTemplates(nextSpecs);
      saveCustomTemplateSpecs(nextSpecs);
      setCustomSpecs(nextSpecs);
      setPresetBanner({
        kind: 'ok',
        message: translate(workspace.language, 'catalog.duplicatedBanner', {
          name: dup.label[workspace.language],
        }),
      });
    },
    [customSpecs, workspace.language]
  );

  const handleCloseCustomBuilder = useCallback(() => {
    if (latestDraftCustomSpecRef.current) {
      saveCustomBuilderDraft(latestDraftCustomSpecRef.current);
    }
    setIsCustomBuilderOpen(false);
    if (builderReturnToRoom) {
      setBuilderReturnToRoom(false);
      setWorkspaceMode('room');
      setFitTrigger((v) => v + 1);
    }
  }, [builderReturnToRoom]);

  const handleToggleCustomBuilder = useCallback(() => {
    if (isCustomBuilderOpen) {
      handleCloseCustomBuilder();
    } else {
      handleOpenCustomBuilder();
    }
  }, [isCustomBuilderOpen, handleCloseCustomBuilder, handleOpenCustomBuilder]);

  const handleNewBlankCustomSpec = () => {
    const existingIds = new Set(customSpecs.map((s) => s.id));
    const blank = createBlankCustomTemplateSpec(existingIds);
    setDraftCustomSpec(blank);
    setBuilderTestParams({});
    setBuilderDraftNotice(null);
    setSelectedBuilderPartPath(blank.parts.length > 0 ? [0] : null);
    setFitTrigger((v) => v + 1);
  };

  const handleDuplicateExampleSpec = (example: CustomTemplateSpecV1) => {
    const existingIds = new Set(customSpecs.map((s) => s.id));
    const dup = duplicateCustomTemplateSpec(example, existingIds);
    setDraftCustomSpec(dup);
    setBuilderTestParams({});
    setBuilderDraftNotice(null);
    setSelectedBuilderPartPath(dup.parts.length > 0 ? [0] : null);
    setFitTrigger((v) => v + 1);
  };

  const handleDuplicateCurrentDraft = () => {
    if (!draftCustomSpec) return;
    const existingIds = new Set(customSpecs.map((s) => s.id));
    existingIds.add(draftCustomSpec.id);
    try {
      const dup = duplicateCustomTemplateSpec(draftCustomSpec, existingIds);
      setDraftCustomSpec(dup);
      setBuilderTestParams({});
      setBuilderDraftNotice(null);
      setSelectedBuilderPartPath(dup.parts.length > 0 ? [0] : null);
    } catch {
      const cloned = structuredClone(draftCustomSpec);
      cloned.id = `${cloned.id}_copy`;
      setDraftCustomSpec(cloned);
      setBuilderDraftNotice(null);
    }
  };

  const handleLoadSavedCustomSpec = (id: string) => {
    const found = customSpecs.find((s) => s.id === id);
    if (!found) return;
    const nextDraft = structuredClone(found);
    builderDraftHistory.resetHistory(nextDraft);
    saveCustomBuilderDraft(nextDraft);
    setBuilderTestParams({});
    setBuilderDraftNotice(null);
    setSelectedBuilderPartPath(nextDraft.parts.length > 0 ? [0] : null);
    setFitTrigger((v) => v + 1);
  };

  const activateCustomTemplateInWorkspace = (spec: CustomTemplateSpecV1) => {
    const compiled = compileCustomTemplate(spec);
    setWorkspace((prev) => ({
      ...prev,
      activeTemplateId: compiled.id,
      paramsByTemplate: {
        ...prev.paramsByTemplate,
        [compiled.id]: {
          ...buildDefaultParams(compiled),
          ...(prev.paramsByTemplate[compiled.id] ?? {}),
        },
      },
      materialsByTemplate: {
        ...prev.materialsByTemplate,
        [compiled.id]: {
          ...buildDefaultMaterialsMap(compiled),
          ...(prev.materialsByTemplate[compiled.id] ?? {}),
        },
      },
    }));
    setFitTrigger((v) => v + 1);
  };

  const handleSaveCustomDraft = () => {
    if (!draftCustomSpec) return;
    try {
      const validated = validateCustomTemplateSpec(draftCustomSpec);
      if (isNativeTemplateId(validated.id)) {
        setPresetBanner({
          kind: 'error',
          message: `ID "${validated.id}" is reserved by a native template. Choose a unique custom ID.`,
        });
        return;
      }
      const existing = customSpecs.find((s) => s.id === validated.id);
      const versioned: CustomTemplateSpecV1 = {
        ...validated,
        version: existing ? existing.version + 1 : validated.version,
      };
      const compiled = compileCustomTemplate(versioned);
      const defaults = buildDefaultParams(compiled);
      const { resolved: defResolved } = compiled.resolveParams(defaults);
      const matsMap = Object.fromEntries(compiled.defaultMaterials.map((m) => [m.id, m]));
      compiled.buildModel(defResolved, matsMap, compiled.defaultCategory);

      const nextSpecs = mergeCustomSpecList(customSpecs, versioned);
      setActiveCustomTemplates(nextSpecs);
      saveCustomTemplateSpecs(nextSpecs);
      setCustomSpecs(nextSpecs);
      const savedDraft = structuredClone(versioned);
      setDraftCustomSpec(savedDraft, { recordHistory: false });
      saveCustomBuilderDraft(savedDraft);
      setBuilderDraftNotice(null);

      if (builderReturnToRoom) {
        const nextCompiledList = compileCustomTemplateRegistry(nextSpecs).map((e) => e.template);
        insertTemplateIntoRoom(compiled, nextCompiledList);
        setIsCustomBuilderOpen(false);
        setBuilderReturnToRoom(false);
        setWorkspaceMode('room');
        setFitTrigger((v) => v + 1);
        setPresetBanner({
          kind: 'ok',
          message: translate(workspace.language, 'builder.savedPlacedInRoomBanner', {
            name: versioned.label[workspace.language],
          }),
        });
      } else {
        activateCustomTemplateInWorkspace(versioned);
        setPresetBanner({
          kind: 'ok',
          message: translate(workspace.language, 'builder.savedBanner', {
            name: versioned.label[workspace.language],
          }),
        });
      }
    } catch (err) {
      setPresetBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleDeleteCustomSpec = (id: string) => {
    const nextSpecs = customSpecs.filter((s) => s.id !== id);
    setActiveCustomTemplates(nextSpecs);
    saveCustomTemplateSpecs(nextSpecs);
    setCustomSpecs(nextSpecs);

    if (workspace.activeTemplateId === id) {
      const fallbackTpl = listAllTemplates(
        compileCustomTemplateRegistry(nextSpecs).map((e) => e.template)
      )[0];
      setWorkspace((prev) => ({
        ...prev,
        activeTemplateId: fallbackTpl.id,
      }));
    }

    if (draftCustomSpec?.id === id) {
      const nextDraft =
        nextSpecs[0] !== undefined
          ? structuredClone(nextSpecs[0])
          : createBlankCustomTemplateSpec(new Set());
      builderDraftHistory.resetHistory(nextDraft);
      saveCustomBuilderDraft(nextDraft);
      setBuilderTestParams({});
      setBuilderDraftNotice(null);
      setSelectedBuilderPartPath(nextDraft.parts.length > 0 ? [0] : null);
    }

    setPresetBanner({
      kind: 'ok',
      message: translate(workspace.language, 'builder.deletedBanner'),
    });
  };

  const handleImportCustomTemplateFile = async (file: File) => {
    let raw: string;
    try {
      raw = await file.text();
    } catch {
      setPresetBanner({
        kind: 'error',
        message: translate(workspace.language, 'builder.importReadError'),
      });
      return;
    }

    const existingIds = new Set(customSpecs.map((s) => s.id));
    const result = importCustomTemplateJsonText(raw, existingIds);
    if (!result.ok) {
      setPresetBanner({
        kind: 'error',
        message: `[${result.error.code}] ${result.error.path}: ${result.error.message}`,
      });
      return;
    }

    const nextSpecs = mergeCustomSpecList(customSpecs, result.spec);
    setActiveCustomTemplates(nextSpecs);
    saveCustomTemplateSpecs(nextSpecs);
    setCustomSpecs(nextSpecs);
    const importedDraft = structuredClone(result.spec);
    builderDraftHistory.resetHistory(importedDraft);
    saveCustomBuilderDraft(importedDraft);
    setBuilderTestParams({});
    setBuilderDraftNotice(null);
    setSelectedBuilderPartPath(result.spec.parts.length > 0 ? [0] : null);
    activateCustomTemplateInWorkspace(result.spec);
    setPresetBanner({
      kind: 'ok',
      message: translate(
        workspace.language,
        result.renamedFrom ? 'builder.importedRenamedBanner' : 'builder.importedBanner',
        { name: result.spec.label[workspace.language] }
      ),
    });
  };

  const handleExportCustomTemplateJson = () => {
    if (!draftCustomSpec) return;
    try {
      exportCustomTemplateJsonFile(draftCustomSpec);
    } catch (err) {
      setPresetBanner({
        kind: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleChangeParam = (paramId: string, value: ParamValue) => {
    setWorkspace((prev) => {
      const current = prev.paramsByTemplate[activeTemplate.id] ?? buildDefaultParams(activeTemplate);
      if (current[paramId] === value) {
        return prev;
      }
      return {
        ...prev,
        paramsByTemplate: {
          ...prev.paramsByTemplate,
          [activeTemplate.id]: {
            ...current,
            [paramId]: value,
          },
        },
      };
    });
  };

  const handleChangeMaterialRgb = (materialId: string, rgb: [number, number, number]) => {
    setWorkspace((prev) => ({
      ...prev,
      materialsByTemplate: {
        ...prev.materialsByTemplate,
        [activeTemplate.id]: {
          ...(prev.materialsByTemplate[activeTemplate.id] ??
            buildDefaultMaterialsMap(activeTemplate)),
          [materialId]: rgb,
        },
      },
    }));
  };

  const handleChangeMaterialFinish = (materialId: string, finish: MaterialFinishOverride) => {
    setWorkspace((prev) => {
      const prevFinishes = prev.materialFinishesByTemplate ?? {};
      const tplFinishes = { ...(prevFinishes[activeTemplate.id] ?? {}) };
      const current = { ...(tplFinishes[materialId] ?? {}) };
      if (finish.shininess !== undefined) {
        current.shininess = clampShininess(finish.shininess);
      }
      if (finish.smoothness !== undefined) {
        current.smoothness = clampSmoothness(finish.smoothness);
      }
      tplFinishes[materialId] = current;
      return {
        ...prev,
        materialFinishesByTemplate: {
          ...prevFinishes,
          [activeTemplate.id]: tplFinishes,
        },
      };
    });
  };

  const handleApplyMaterialPreset = (materialId: string, preset: ArchitecturalFinishPreset) => {
    setWorkspace((prev) => {
      const prevFinishes = prev.materialFinishesByTemplate ?? {};
      return {
        ...prev,
        materialsByTemplate: {
          ...prev.materialsByTemplate,
          [activeTemplate.id]: {
            ...(prev.materialsByTemplate[activeTemplate.id] ??
              buildDefaultMaterialsMap(activeTemplate)),
            [materialId]: [...preset.rgb] as [number, number, number],
          },
        },
        materialFinishesByTemplate: {
          ...prevFinishes,
          [activeTemplate.id]: {
            ...(prevFinishes[activeTemplate.id] ?? {}),
            [materialId]: {
              shininess: preset.shininess,
              smoothness: preset.smoothness,
            },
          },
        },
      };
    });
  };

  const handleResetMaterials = () => {
    setWorkspace((prev) => {
      const nextFinishes = { ...(prev.materialFinishesByTemplate ?? {}) };
      delete nextFinishes[activeTemplate.id];
      return {
        ...prev,
        materialsByTemplate: {
          ...prev.materialsByTemplate,
          [activeTemplate.id]: buildDefaultMaterialsMap(activeTemplate),
        },
        materialFinishesByTemplate: nextFinishes,
      };
    });
  };

  const handleChangeCategory = (cat: RevitCategoryId) => {
    setWorkspace((prev) => ({
      ...prev,
      categoryOverrides: {
        ...prev.categoryOverrides,
        [activeTemplate.id]: cat,
      },
    }));
  };

  const handleChangeOriginMode = (originMode: OriginMode) => {
    setWorkspace((prev) => ({
      ...prev,
      originMode,
    }));
    setFitTrigger((v) => v + 1);
  };

  const handleChangeIdentity = (
    field: keyof IdentityOverride,
    value: string | number | undefined
  ) => {
    setWorkspace((prev) => {
      const nextOverrides = { ...(prev.identityOverrides ?? {}) };
      const current: IdentityOverride = { ...(nextOverrides[activeTemplate.id] ?? {}) };
      if (value === undefined) {
        delete current[field];
      } else if (field === 'unitCost') {
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
          current.unitCost = Math.round(value * 100) / 100;
        }
      } else if (typeof value === 'string') {
        current[field] = value;
      }
      if (Object.keys(current).length === 0) {
        delete nextOverrides[activeTemplate.id];
      } else {
        nextOverrides[activeTemplate.id] = current;
      }
      return {
        ...prev,
        identityOverrides: nextOverrides,
      };
    });
  };

  const handleResetIdentity = () => {
    setWorkspace((prev) => {
      if (!prev.identityOverrides?.[activeTemplate.id]) return prev;
      const nextOverrides = { ...prev.identityOverrides };
      delete nextOverrides[activeTemplate.id];
      return {
        ...prev,
        identityOverrides: nextOverrides,
      };
    });
  };

  const handleChangeSharedParametersPath = (path: string) => {
    setWorkspace((prev) => {
      const next = { ...prev };
      if (path.trim().length > 0) {
        next.sharedParametersPath = path;
      } else {
        delete next.sharedParametersPath;
      }
      return next;
    });
  };

  const handleAddTypeVariant = (typeName: string) => {
    const visibilityOverrides: Record<string, boolean> = {};
    for (const vp of model.visibilityParams) {
      visibilityOverrides[vp.id] = Boolean(resolved[vp.id]);
    }
    const materialOverrides: Record<string, TypeVariantMaterialOverride> = {};
    for (const def of activeTemplate.defaultMaterials) {
      const mat = materialsMap[def.id] ?? def;
      materialOverrides[def.id] = {
        rgb: [...mat.rgb] as [number, number, number],
        shininess: mat.shininess,
        smoothness: mat.smoothness,
      };
    }
    const variantIdentity: TypeVariantSpec['identity'] = {
      description: model.identity.description,
      typeComments: model.identity.typeComments,
      ...(model.identity.manufacturer ? { manufacturer: model.identity.manufacturer } : {}),
      ...(model.identity.modelCode ? { modelCode: model.identity.modelCode } : {}),
      ...(model.identity.keynote ? { keynote: model.identity.keynote } : {}),
      ...(model.identity.classificationCode
        ? { classificationCode: model.identity.classificationCode }
        : {}),
      ...(model.identity.unitCost !== undefined ? { unitCost: model.identity.unitCost } : {}),
      ...(model.identity.url ? { url: model.identity.url } : {}),
    };

    const newVariant: TypeVariantSpec = {
      id: `tv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      typeName: typeName.trim(),
      ...(Object.keys(visibilityOverrides).length > 0 ? { visibilityOverrides } : {}),
      ...(Object.keys(materialOverrides).length > 0 ? { materialOverrides } : {}),
      identity: variantIdentity,
    };

    setWorkspace((prev) => ({
      ...prev,
      typeVariantsByTemplate: {
        ...(prev.typeVariantsByTemplate ?? {}),
        [activeTemplate.id]: [...(prev.typeVariantsByTemplate?.[activeTemplate.id] ?? []), newVariant],
      },
    }));
  };

  const handleApplyTypeVariant = (variant: TypeVariantSpec) => {
    setWorkspace((prev) => {
      const nextParams = {
        ...(prev.paramsByTemplate[activeTemplate.id] ?? buildDefaultParams(activeTemplate)),
        ...(variant.visibilityOverrides ?? {}),
      };
      const nextMats = {
        ...(prev.materialsByTemplate[activeTemplate.id] ?? buildDefaultMaterialsMap(activeTemplate)),
      };
      const nextFinishes = {
        ...(prev.materialFinishesByTemplate?.[activeTemplate.id] ?? {}),
      };
      if (variant.materialOverrides) {
        for (const [matId, mov] of Object.entries(variant.materialOverrides)) {
          nextMats[matId] = [...mov.rgb] as [number, number, number];
          if (mov.shininess !== undefined || mov.smoothness !== undefined) {
            nextFinishes[matId] = {
              ...(nextFinishes[matId] ?? {}),
              ...(mov.shininess !== undefined ? { shininess: mov.shininess } : {}),
              ...(mov.smoothness !== undefined ? { smoothness: mov.smoothness } : {}),
            };
          }
        }
      }
      const nextIdentityOverrides = { ...(prev.identityOverrides ?? {}) };
      if (variant.identity) {
        nextIdentityOverrides[activeTemplate.id] = {
          ...(nextIdentityOverrides[activeTemplate.id] ?? {}),
          ...variant.identity,
        };
      }
      return {
        ...prev,
        paramsByTemplate: {
          ...prev.paramsByTemplate,
          [activeTemplate.id]: nextParams,
        },
        materialsByTemplate: {
          ...prev.materialsByTemplate,
          [activeTemplate.id]: nextMats,
        },
        materialFinishesByTemplate: {
          ...(prev.materialFinishesByTemplate ?? {}),
          [activeTemplate.id]: nextFinishes,
        },
        identityOverrides: nextIdentityOverrides,
      };
    });
  };

  const handleDeleteTypeVariant = (variantId: string) => {
    setWorkspace((prev) => {
      const currentList = prev.typeVariantsByTemplate?.[activeTemplate.id] ?? [];
      const filtered = currentList.filter((v) => v.id !== variantId);
      const nextVariants = { ...(prev.typeVariantsByTemplate ?? {}) };
      if (filtered.length === 0) {
        delete nextVariants[activeTemplate.id];
      } else {
        nextVariants[activeTemplate.id] = filtered;
      }
      return {
        ...prev,
        typeVariantsByTemplate: nextVariants,
      };
    });
  };

  const handleApplyStudioPreset = (preset: StudioPreset) => {
    setWorkspace((prev) => {
      const nextIdentityOverrides = { ...(prev.identityOverrides ?? {}) };
      if (preset.identity) {
        nextIdentityOverrides[activeTemplate.id] = { ...preset.identity };
      } else {
        delete nextIdentityOverrides[activeTemplate.id];
      }
      return {
        ...prev,
        categoryOverrides: {
          ...prev.categoryOverrides,
          [activeTemplate.id]: preset.category ?? activeTemplate.defaultCategory,
        },
        identityOverrides: nextIdentityOverrides,
        paramsByTemplate: {
          ...prev.paramsByTemplate,
          [activeTemplate.id]: {
            ...buildDefaultParams(activeTemplate),
            ...preset.params,
          },
        },
      };
    });
    setFitTrigger((v) => v + 1);
  };

  const handleResetTemplate = () => {
    setWorkspace((prev) => {
      const nextIdentityOverrides = { ...(prev.identityOverrides ?? {}) };
      delete nextIdentityOverrides[activeTemplate.id];
      const nextFinishes = { ...(prev.materialFinishesByTemplate ?? {}) };
      delete nextFinishes[activeTemplate.id];
      const nextTypeVariants = { ...(prev.typeVariantsByTemplate ?? {}) };
      delete nextTypeVariants[activeTemplate.id];
      return {
        ...prev,
        categoryOverrides: {
          ...prev.categoryOverrides,
          [activeTemplate.id]: activeTemplate.defaultCategory,
        },
        identityOverrides: nextIdentityOverrides,
        paramsByTemplate: {
          ...prev.paramsByTemplate,
          [activeTemplate.id]: buildDefaultParams(activeTemplate),
        },
        materialsByTemplate: {
          ...prev.materialsByTemplate,
          [activeTemplate.id]: buildDefaultMaterialsMap(activeTemplate),
        },
        materialFinishesByTemplate: nextFinishes,
        typeVariantsByTemplate: nextTypeVariants,
      };
    });
    setFitTrigger((v) => v + 1);
  };

  const handleImportJsonFile = async (file: File) => {
    let raw: string;
    try {
      raw = await file.text();
    } catch {
      setPresetBanner({
        kind: 'error',
        message: translate(workspace.language, 'presets.readError'),
      });
      return;
    }
    const result = parseImportedPresetJson(raw);
    if (!result.ok) {
      setPresetBanner({
        kind: 'error',
        message: translate(workspace.language, result.errorKey),
      });
      return;
    }
    setWorkspace(result.preset);
    setFitTrigger((v) => v + 1);
    setPresetBanner({
      kind: 'ok',
      message:
        result.notices.length > 0
          ? translate(result.preset.language, 'presets.clampedNotice', {
              count: result.notices.length,
            })
          : translate(result.preset.language, 'presets.importedNotice'),
    });
  };

  const handleExportJson = () => {
    downloadPresetJsonFile(workspace);
  };

  const handleCopyShareLink = async () => {
    const shareUrl = buildShareableUrl(latestWorkspaceRef.current);
    const ok = await copyTextToClipboard(shareUrl);
    const lang = latestWorkspaceRef.current.language;

    if (shareCopyTimerRef.current !== null) {
      window.clearTimeout(shareCopyTimerRef.current);
    }
    setShareCopyState(ok ? 'copied' : 'failed');

    let announcement = translate(lang, ok ? 'topbar.linkCopied' : 'topbar.linkCopyFailed');
    if (announcement === lastShareAnnouncementRef.current) {
      announcement += '\u00A0';
    }
    lastShareAnnouncementRef.current = announcement;
    setShareAnnouncement(announcement);

    setPresetBanner({
      kind: ok ? 'ok' : 'error',
      message: translate(lang, ok ? 'share.copiedBanner' : 'share.copyFailedBanner'),
    });

    shareCopyTimerRef.current = window.setTimeout(() => {
      setShareCopyState('idle');
      setShareAnnouncement('');
      shareCopyTimerRef.current = null;
    }, 2200);
  };

  const handleChangeBridgeConfig = (patch: Partial<RevitBridgeConfig>) => {
    setBridgeLastResult(null);
    setBridgeConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSendToRevit = async () => {
    setBridgeSending(true);
    setBridgeLastResult(null);
    try {
      const cfg = latestBridgeConfigRef.current;
      const effectiveAction = resolveAutoBridgeAction(
        bridgeHealth?.activeDocumentType,
        cfg.defaultAction
      );
      const result = await sendModelToRevit(model, cfg, effectiveAction);
      setBridgeLastResult(result);
      if (result.ok) {
        setBridgeStatus('connected');
      } else if (result.errorCode === 'UNAUTHORIZED') {
        setBridgeStatus('unauthorized');
      } else if (result.errorCode === 'BRIDGE_UNREACHABLE') {
        setBridgeStatus('offline');
      }
    } finally {
      setBridgeSending(false);
    }
  };

  const triggerBuilderFocus = useCallback((target: 'config' | 'materials') => {
    setBuilderFocusRequest((prev) => ({ target, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const hudBuilderActions = useMemo<ViewportHudBuilderActions | null>(() => {
    if (!isCustomBuilderOpen || !draftCustomSpec || !builderPreview) return null;

    if (isModularBuilderActive && draftCustomSpec.modularSpec && effectiveSelectedModularBayId) {
      const modular = draftCustomSpec.modularSpec;
      const selectedBay = findModularBayById(modular.rootBay, effectiveSelectedModularBayId);
      if (!selectedBay) return null;

      const liveW =
        typeof builderPreview.resolvedParams.ancho === 'number'
          ? builderPreview.resolvedParams.ancho
          : modular.width.default;
      const liveH =
        typeof builderPreview.resolvedParams.alto === 'number'
          ? builderPreview.resolvedParams.alto
          : modular.height.default;
      const liveT =
        typeof builderPreview.resolvedParams.espesor_tablero === 'number'
          ? builderPreview.resolvedParams.espesor_tablero
          : modular.boardThickness;
      const liveBaseH =
        typeof builderPreview.resolvedParams.alto_base === 'number'
          ? builderPreview.resolvedParams.alto_base
          : modular.shell.baseHeight;
      const rects = computeModularBayLayoutRects(modular, {
        width: liveW,
        height: liveH,
        boardThickness: liveT,
        baseHeight: liveBaseH,
      });
      const bayRect = rects.find((r) => r.bayId === selectedBay.id);
      const clearSizeLabel = bayRect
        ? workspace.unitMode === 'mm'
          ? `${Math.round(bayRect.width * 1000)} × ${Math.round(bayRect.height * 1000)} mm`
          : `${bayRect.width.toFixed(2)} × ${bayRect.height.toFixed(2)} m`
        : '';

      const contentsLabel =
        selectedBay.kind === 'split'
          ? `${selectedBay.children.length} vanos`
          : selectedBay.front.type === 'doors'
            ? translate(
                workspace.language,
                selectedBay.front.count === 2
                  ? 'builder.modular.summary.door2'
                  : 'builder.modular.summary.door1'
              )
            : selectedBay.front.type === 'drawers'
              ? translate(workspace.language, 'builder.modular.summary.drawers', {
                  count: selectedBay.front.count,
                })
              : selectedBay.hangingRail
                ? translate(workspace.language, 'builder.modular.summary.openRail')
                : selectedBay.shelvesCount > 0
                  ? translate(workspace.language, 'builder.modular.summary.openShelves', {
                      count: selectedBay.shelvesCount,
                    })
                  : translate(workspace.language, 'builder.modular.summary.openEmpty');

      const finishRole: 'front' | 'carcass' =
        selectedBay.kind === 'leaf' && selectedBay.front.type !== 'open' ? 'front' : 'carcass';
      const targetMat =
        finishRole === 'front'
          ? modular.materials.frontMaterial
          : modular.materials.carcassMaterial;

      const hasLeafContents =
        selectedBay.kind === 'leaf' &&
        (selectedBay.front.type !== 'open' ||
          selectedBay.shelvesCount > 0 ||
          selectedBay.hangingRail);
      const canMerge = mergeModularBayToParent(modular.rootBay, selectedBay.id) !== null;

      return {
        selectionKind: 'bay',
        baySummary: {
          bayId: selectedBay.id,
          clearSizeLabel,
          contentsLabel,
        },
        activeFinishRgb: targetMat.rgb,
        deleteLabel: hasLeafContents
          ? translate(workspace.language, 'viewport.hudAction.clearBay')
          : translate(workspace.language, 'viewport.hudAction.mergeBay'),
        canDelete: hasLeafContents || canMerge,
        onFocusConfig: () => triggerBuilderFocus('config'),
        onOpenMaterialsPanel: () => triggerBuilderFocus('materials'),
        onApplyFinishPreset: (preset) => {
          const nextMats = { ...modular.materials };
          if (finishRole === 'front') {
            nextMats.frontMaterial = {
              ...nextMats.frontMaterial,
              revitName: `${preset.label.es} - Frentes`,
              rgb: [preset.rgb[0], preset.rgb[1], preset.rgb[2]],
              shininess: preset.shininess,
              smoothness: preset.smoothness,
            };
          } else {
            nextMats.carcassMaterial = {
              ...nextMats.carcassMaterial,
              revitName: `${preset.label.es} - Casco`,
              rgb: [preset.rgb[0], preset.rgb[1], preset.rgb[2]],
              shininess: preset.shininess,
              smoothness: preset.smoothness,
            };
          }
          const compiled = compileModularCabinetToCustomSpec({
            ...modular,
            materials: nextMats,
          });
          setDraftCustomSpec(compiled);
        },
        onDeleteSelected: () => {
          if (hasLeafContents) {
            const nextRoot = updateModularBayNode(modular.rootBay, selectedBay.id, (node) =>
              node.kind === 'leaf'
                ? {
                    ...node,
                    shelvesCount: 0,
                    hangingRail: false,
                    front: { type: 'open' },
                  }
                : node
            );
            setDraftCustomSpec(
              compileModularCabinetToCustomSpec({ ...modular, rootBay: nextRoot })
            );
            return;
          }
          const merged = mergeModularBayToParent(modular.rootBay, selectedBay.id);
          if (!merged) return;
          setDraftCustomSpec(
            compileModularCabinetToCustomSpec({ ...modular, rootBay: merged.rootBay })
          );
          setSelectedModularBayId(merged.mergedBayId);
        },
      };
    }

    if (!selectedBuilderPartPath) return null;
    const selectedItem = getPartItemAtPath(draftCustomSpec.parts, selectedBuilderPartPath);
    if (!selectedItem) return null;

    const targetMatId =
      selectedItem.kind === 'repeat'
        ? selectedItem.parts.find((c) => c.kind !== 'repeat')?.materialId ??
          draftCustomSpec.materials[0]?.id
        : selectedItem.materialId;
    const currentMat = draftCustomSpec.materials.find((m) => m.id === targetMatId);

    return {
      selectionKind: 'part',
      activeFinishRgb: currentMat?.rgb,
      deleteLabel: translate(workspace.language, 'viewport.hudAction.deletePart'),
      canDelete: true,
      onFocusConfig: () => triggerBuilderFocus('config'),
      onOpenMaterialsPanel: () => triggerBuilderFocus('materials'),
      onApplyFinishPreset: (preset) => {
        if (!targetMatId) return;
        const { modularSpec: _detached, ...freeSpec } = draftCustomSpec;
        const nextMaterials = freeSpec.materials.map((m) =>
          m.id === targetMatId
            ? {
                ...m,
                rgb: [preset.rgb[0], preset.rgb[1], preset.rgb[2]] as [number, number, number],
                shininess: preset.shininess,
                smoothness: preset.smoothness,
              }
            : m
        );
        setDraftCustomSpec({ ...freeSpec, materials: nextMaterials });
      },
      onDeleteSelected: () => {
        const { modularSpec: _detached, ...freeSpec } = draftCustomSpec;
        const nextParts = removePartItemAtPath(freeSpec.parts, selectedBuilderPartPath);
        setDraftCustomSpec({ ...freeSpec, parts: nextParts });
        setSelectedBuilderPartPath(nextParts.length > 0 ? [0] : null);
      },
    };
  }, [
    isCustomBuilderOpen,
    draftCustomSpec,
    builderPreview,
    isModularBuilderActive,
    effectiveSelectedModularBayId,
    selectedBuilderPartPath,
    workspace.language,
    workspace.unitMode,
    triggerBuilderFocus,
    setDraftCustomSpec,
  ]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0E1013] text-[#E5E7EB]">
      <TopBar
        templates={templates}
        activeTemplateId={activeTemplate.id}
        onSelectTemplate={(id) => {
          setWorkspace((prev) => ({ ...prev, activeTemplateId: id }));
          setFitTrigger((v) => v + 1);
        }}
        viewMode={viewMode}
        onSelectViewMode={setViewMode}
        onFitView={() => setFitTrigger((v) => v + 1)}
        unitMode={workspace.unitMode}
        onChangeUnitMode={(unitMode) =>
          setWorkspace((prev) => ({ ...prev, unitMode }), { recordHistory: false })
        }
        language={workspace.language}
        onChangeLanguage={(language) =>
          setWorkspace((prev) => ({ ...prev, language }), { recordHistory: false })
        }
        canUndo={
          workspaceMode === 'room'
            ? roomHistory.canUndo
            : isCustomBuilderOpen
              ? builderDraftHistory.canUndo
              : workspaceHistory.canUndo
        }
        canRedo={
          workspaceMode === 'room'
            ? roomHistory.canRedo
            : isCustomBuilderOpen
              ? builderDraftHistory.canRedo
              : workspaceHistory.canRedo
        }
        onUndo={handleUndo}
        onRedo={handleRedo}
        isInspectorOpen={isInspectorOpen}
        onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
        onResetTemplate={handleResetTemplate}
        onImportJsonFile={handleImportJsonFile}
        onExportJson={handleExportJson}
        onCopyShareLink={handleCopyShareLink}
        shareCopyState={shareCopyState}
        shareAnnouncement={shareAnnouncement}
        bridgeStatus={bridgeStatus}
        bridgeRevitVersion={bridgeHealth?.revitVersion}
        onOpenBridge={() => {
          setOpenBridgeSettingsOnExport(bridgeStatus !== 'connected');
          setIsExportOpen(true);
        }}
        onOpenCatalog={() => {
          setHasOpenedCatalog(true);
          setIsCatalogOpen(true);
        }}
        onOpenCutting={() => {
          if (workspaceMode === 'room') {
            setRoomExportTab('production');
            setIsRoomExportOpen(true);
          } else {
            setIsCuttingOpen(true);
          }
        }}
        isCustomBuilderOpen={isCustomBuilderOpen}
        onToggleCustomBuilder={handleToggleCustomBuilder}
        workspaceMode={workspaceMode}
        onChangeWorkspaceMode={handleChangeWorkspaceMode}
        roomName={roomScene.name}
        onAddRoomFurniture={() => {
          setHasOpenedCatalog(true);
          setIsRoomAddCatalogOpen(true);
        }}
        onOpenRoomExport={() => {
          setRoomExportTab('bundle');
          setIsRoomExportOpen(true);
        }}
        onOpenExport={() => {
          setOpenBridgeSettingsOnExport(false);
          setIsExportOpen(true);
        }}
      />

      <div className="relative flex flex-1 overflow-hidden">
        <main className="relative min-w-0 flex-1 overflow-hidden">
          {presetBanner && (
            <div
              role="status"
              data-testid="workspace-status-banner"
              data-banner-kind={presetBanner.kind}
              className={`absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 border px-3 py-1.5 text-xs ${
                presetBanner.kind === 'error'
                  ? 'border-[#EF4444]/60 bg-[#141619] text-[#FCA5A5]'
                  : 'border-[#2563EB]/60 bg-[#141619] text-[#E5E7EB]'
              }`}
            >
              <span>{presetBanner.message}</span>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPresetBanner(null)}
                className="text-[#9CA3AF] hover:text-[#E5E7EB]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {workspaceMode === 'room' ? (
            <ErrorBoundary
              scope="viewport"
              language={workspace.language}
              onReset={() => setRoomScene(loadRoomSceneState())}
              resetKeys={[roomScene.id]}
            >
              <Suspense
                fallback={
                  <div className="flex h-full w-full items-center justify-center bg-[#0E1013] font-mono-cad text-xs text-[#9CA3AF]">
                    {workspace.language === 'es' ? 'Cargando ambiente 3D...' : 'Loading 3D room...'}
                  </div>
                }
              >
                <LazyRoomScene
                  scene={roomScene}
                  evaluation={roomEvaluation}
                  selectedInstanceId={selectedRoomInstanceId}
                  onSelectInstance={setSelectedRoomInstanceId}
                  onMoveInstance={handleRoomDragMove}
                  onDragInstanceStart={handleRoomDragStart}
                  onDragInstanceEnd={handleRoomDragEnd}
                  viewMode={viewMode}
                  onSelectViewMode={setViewMode}
                  onFitView={() => setFitTrigger((v) => v + 1)}
                  fitTrigger={fitTrigger}
                  language={workspace.language}
                  unitMode={workspace.unitMode}
                />
              </Suspense>
            </ErrorBoundary>
          ) : buildError && !isCustomBuilderOpen ? (
            <div
              role="alert"
              className="flex h-full w-full items-center justify-center bg-[#0E1013] p-6 text-[#E5E7EB]"
            >
              <div className="w-full max-w-lg border border-[#EF4444]/60 bg-[#141619] p-5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#FCA5A5]">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#EF4444]" />
                  <span>{translate(workspace.language, 'error.viewportTitle')}</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#9CA3AF]">
                  {translate(workspace.language, 'error.subtitle')}
                </p>
                <pre className="font-mono-cad mt-3 max-h-32 overflow-auto border border-[#2A2F38] bg-[#0E1013] p-2.5 text-[11px] text-[#FCA5A5]">
                  {buildError}
                </pre>
                <button
                  type="button"
                  onClick={handleResetTemplate}
                  className="mt-4 flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-xs text-white hover:bg-[#1D4ED8]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {translate(workspace.language, 'error.resetTemplate')}
                </button>
              </div>
            </div>
          ) : (
            <ErrorBoundary
              scope="viewport"
              language={workspace.language}
              onReset={handleResetTemplate}
              resetKeys={[
                isCustomBuilderOpen ? draftCustomSpec?.id : activeTemplate.id,
                isCustomBuilderOpen ? builderPreview?.previewModel : model,
              ]}
            >
              <FurnitureScene
                model={
                  isCustomBuilderOpen && builderPreview ? builderPreview.previewModel : model
                }
                resolvedParams={
                  isCustomBuilderOpen && builderPreview ? builderPreview.resolvedParams : resolved
                }
                usageDirection={
                  isCustomBuilderOpen && draftCustomSpec?.viewportHint
                    ? draftCustomSpec.viewportHint.usageDirection
                    : activeTemplate.viewportHint.usageDirection
                }
                frontSideLabel={
                  isCustomBuilderOpen && draftCustomSpec?.viewportHint
                    ? draftCustomSpec.viewportHint.frontSideLabel
                    : activeTemplate.viewportHint.frontSideLabel
                }
                viewMode={viewMode}
                onSelectViewMode={setViewMode}
                onFitView={() => setFitTrigger((v) => v + 1)}
                fitTrigger={fitTrigger}
                language={workspace.language}
                unitMode={workspace.unitMode}
                onRegisterCapture={handleRegisterCapture}
                selectedPrimitiveIds={selectedBuilderPrimitiveIds}
                errorPrimitiveIds={
                  isCustomBuilderOpen && builderPreview
                    ? builderPreview.errorPrimitiveIds
                    : undefined
                }
                onSelectPrimitive={
                  isCustomBuilderOpen ? handleViewportSelectPrimitive : undefined
                }
                modularBayGuides={modularBayGuides}
                selectedModularBayId={effectiveSelectedModularBayId}
                onSelectModularBay={
                  isModularBuilderActive ? (bayId) => setSelectedModularBayId(bayId) : undefined
                }
                hudBuilderActions={hudBuilderActions}
              />
            </ErrorBoundary>
          )}
        </main>

        {workspaceMode === 'room' ? (
          isInspectorOpen && (
            <Suspense
              fallback={
                <aside className="flex h-full w-[380px] shrink-0 items-center justify-center border-l border-[#2A2F38] bg-[#141619] font-mono-cad text-xs text-[#9CA3AF] sm:w-[420px]">
                  {workspace.language === 'es' ? 'Cargando compositor...' : 'Loading composer...'}
                </aside>
              }
            >
              <LazyRoomComposerPanel
                scene={roomScene}
                evaluation={roomEvaluation}
                selectedInstanceId={selectedRoomInstanceId}
                onSelectInstance={setSelectedRoomInstanceId}
                onChangeScene={setRoomScene}
                onOpenAddFurnitureCatalog={() => {
                  setHasOpenedCatalog(true);
                  setIsRoomAddCatalogOpen(true);
                }}
                onOpenRoomExport={() => {
                  setRoomExportTab('bundle');
                  setIsRoomExportOpen(true);
                }}
                resolveTemplate={resolveRoomTemplate}
                onUndoRoom={handleUndoRoom}
                canUndoRoom={roomHistory.canUndo}
                language={workspace.language}
                unitMode={workspace.unitMode}
              />
            </Suspense>
          )
        ) : isCustomBuilderOpen && draftCustomSpec && builderPreview ? (
          <Suspense
            fallback={
              <aside className="flex h-full w-[420px] shrink-0 items-center justify-center border-l border-[#2A2F38] bg-[#141619] font-mono-cad text-xs text-[#9CA3AF]">
                {workspace.language === 'es' ? 'Cargando editor...' : 'Loading builder...'}
              </aside>
            }
          >
            <LazyCustomTemplateBuilderPanel
              language={workspace.language}
              unitMode={workspace.unitMode}
              savedSpecs={customSpecs}
              draftSpec={draftCustomSpec}
              preview={builderPreview}
              testParams={effectiveBuilderTestParams}
              hasCustomTestParams={hasCustomBuilderTestParams}
              onChangeTestParam={handleChangeBuilderTestParam}
              onResetTestParams={handleResetBuilderTestParams}
              canUndo={builderDraftHistory.canUndo}
              canRedo={builderDraftHistory.canRedo}
              onUndo={handleUndoBuilder}
              onRedo={handleRedoBuilder}
              draftNotice={builderDraftNotice}
              onDismissDraftNotice={() => setBuilderDraftNotice(null)}
              selectedPartPath={selectedBuilderPartPath}
              onSelectPartPath={setSelectedBuilderPartPath}
              selectedBayId={effectiveSelectedModularBayId}
              onSelectBayId={setSelectedModularBayId}
              onActiveModeChange={setBuilderActiveMode}
              onChangeDraftSpec={setDraftCustomSpec}
              onLoadSavedSpec={handleLoadSavedCustomSpec}
              onNewBlank={handleNewBlankCustomSpec}
              onDuplicateExample={handleDuplicateExampleSpec}
              onDuplicateCurrent={handleDuplicateCurrentDraft}
              onSaveDraft={handleSaveCustomDraft}
              onDeleteSavedSpec={handleDeleteCustomSpec}
              onImportJsonFile={handleImportCustomTemplateFile}
              onExportJson={handleExportCustomTemplateJson}
              onClose={handleCloseCustomBuilder}
              returnToRoom={builderReturnToRoom}
              focusRequest={builderFocusRequest}
            />
          </Suspense>
        ) : (
          isInspectorOpen && (
            <InspectorPanel
              template={activeTemplate}
              rawParams={rawParams}
              resolvedParams={resolved}
              notices={notices}
              model={model}
              materialsMap={materialsMap}
              category={activeCategory}
              originMode={activeOriginMode}
              studioPresets={studioPresets}
              autoIdentity={{
                typeName: fallbackModel.typeName,
                description: fallbackModel.identity.description,
                typeComments: fallbackModel.identity.typeComments,
              }}
              identityOverride={activeIdentityOverride}
              sharedParametersPath={sharedParametersPath}
              typeVariants={activeTypeVariants}
              language={workspace.language}
              unitMode={workspace.unitMode}
              onChangeParam={handleChangeParam}
              onApplyStudioPreset={handleApplyStudioPreset}
              onChangeMaterialRgb={handleChangeMaterialRgb}
              onChangeMaterialFinish={handleChangeMaterialFinish}
              onApplyMaterialPreset={handleApplyMaterialPreset}
              onResetMaterials={handleResetMaterials}
              onChangeCategory={handleChangeCategory}
              onChangeOriginMode={handleChangeOriginMode}
              onChangeIdentity={handleChangeIdentity}
              onResetIdentity={handleResetIdentity}
              onChangeSharedParametersPath={handleChangeSharedParametersPath}
              onAddTypeVariant={handleAddTypeVariant}
              onApplyTypeVariant={handleApplyTypeVariant}
              onDeleteTypeVariant={handleDeleteTypeVariant}
            />
          )
        )}
      </div>

      {(hasOpenedCatalog || isCatalogOpen || isRoomAddCatalogOpen) && (
        <Suspense fallback={null}>
          <LazyTemplateCatalogModal
            isOpen={isCatalogOpen || isRoomAddCatalogOpen}
            onClose={() => {
              setIsCatalogOpen(false);
              setIsRoomAddCatalogOpen(false);
            }}
            templates={templates}
            activeTemplateId={isRoomAddCatalogOpen ? '' : activeTemplate.id}
            onSelectTemplate={(id) => {
              if (isRoomAddCatalogOpen) {
                handleAddFurnitureToRoom(id);
              } else {
                setWorkspace((prev) => ({ ...prev, activeTemplateId: id }));
                setFitTrigger((v) => v + 1);
              }
            }}
            language={workspace.language}
            unitMode={workspace.unitMode}
            customTemplateIds={customTemplateIdSet}
            onOpenCustomBuilder={(templateId) =>
              handleOpenCustomBuilder(templateId, { returnToRoom: isRoomAddCatalogOpen })
            }
            onCreateCustomFurniture={() => handleCreateCustomFromCatalog(isRoomAddCatalogOpen)}
            onDuplicateCustomTemplate={handleDuplicateCustomSpecFromCatalog}
            onDeleteCustomTemplate={handleDeleteCustomSpec}
            isRoomPicker={isRoomAddCatalogOpen}
            titleOverride={
              isRoomAddCatalogOpen
                ? translate(workspace.language, 'room.catalogPickerTitle')
                : undefined
            }
          />
        </Suspense>
      )}

      {isCuttingOpen && (
        <Suspense fallback={null}>
          <LazyCuttingCostModal
            isOpen={isCuttingOpen}
            onClose={() => setIsCuttingOpen(false)}
            model={model}
            resolvedParams={resolved}
            language={workspace.language}
            studioState={cuttingState}
            onChangeStudioState={setCuttingState}
            onResetStudioState={() => setCuttingState(createDefaultCuttingStudioState())}
            onApplyUnitCostToBim={(totalCost) => handleChangeIdentity('unitCost', totalCost)}
          />
        </Suspense>
      )}

      {isExportOpen && (
        <Suspense fallback={null}>
          <LazyExportModal
            isOpen={isExportOpen}
            onClose={() => {
              setIsExportOpen(false);
              setOpenBridgeSettingsOnExport(false);
            }}
            model={model}
            resolvedParams={resolved}
            language={workspace.language}
            unitMode={workspace.unitMode}
            cuttingState={cuttingState}
            pdfTitleBlock={pdfTitleBlock}
            onChangePdfTitleBlock={(patch) => setPdfTitleBlock((prev) => ({ ...prev, ...patch }))}
            onResetPdfTitleBlock={() => setPdfTitleBlock(createDefaultPdfTitleBlock())}
            onCapture3DSnapshot={() => capture3DRef.current?.() ?? null}
            bridgeConfig={bridgeConfig}
            bridgeStatus={bridgeStatus}
            bridgeHealth={bridgeHealth}
            bridgeSending={bridgeSending}
            bridgePairing={bridgePairing}
            bridgePairingCode={bridgePairingCode}
            bridgeLastResult={bridgeLastResult}
            initialBridgeSettingsOpen={openBridgeSettingsOnExport}
            onChangeBridgeConfig={handleChangeBridgeConfig}
            onCheckBridge={() => void handleCheckBridge()}
            onPairBridge={() => void handlePairBridge()}
            onSendToRevit={() => void handleSendToRevit()}
          />
        </Suspense>
      )}

      {isRoomExportOpen && (
        <Suspense fallback={null}>
          <LazyRoomExportModal
            isOpen={isRoomExportOpen}
            onClose={() => setIsRoomExportOpen(false)}
            scene={roomScene}
            evaluation={roomEvaluation}
            language={workspace.language}
            unitMode={workspace.unitMode}
            cuttingState={cuttingState}
            initialTab={roomExportTab}
          />
        </Suspense>
      )}
    </div>
  );
}
