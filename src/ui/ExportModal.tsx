import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Box,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Globe,
  Layers,
  PenTool,
  PlugZap,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  BridgeAction,
  BridgeHealthResponseV1,
  compileRevit2027,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  exportSharedParametersTxt,
  getRevitCategoryLabel,
  isValidBridgeToken,
  Language,
  ModelIR,
  ParamValue,
  resolveAutoBridgeAction,
  REVIT_BRIDGE_MAX_PORT,
  REVIT_BRIDGE_MIN_PORT,
  sanitizeBridgePort,
  SHARED_PARAMETERS_FILENAME,
  UnitMode,
} from '../core';
import { RFT_GUIDE } from '../i18n/rftGuide';
import { translate } from '../i18n/strings';
import {
  copyTextToClipboard,
  downloadBinaryFile,
  downloadPythonFile,
  downloadTextFile,
} from '../services/exporter';
import { StoredCuttingStudioState } from '../services/nestingStorage';
import {
  createDefaultPdfTitleBlock,
  PdfTitleBlockConfig,
} from '../services/pdfDossierStorage';
import {
  BridgeConnectionStatus,
  BridgeSendResult,
  createDefaultBridgeConfig,
  getBridgeZipDownloadUrl,
  RevitBridgeConfig,
} from '../services/revitBridge';
import type { ViewportCaptureResult } from '../viewport/FurnitureScene';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: ModelIR;
  resolvedParams?: Record<string, ParamValue>;
  language: Language;
  unitMode?: UnitMode;
  cuttingState?: StoredCuttingStudioState;
  pdfTitleBlock?: PdfTitleBlockConfig;
  onChangePdfTitleBlock?: (patch: Partial<PdfTitleBlockConfig>) => void;
  onResetPdfTitleBlock?: () => void;
  onCapture3DSnapshot?: () => ViewportCaptureResult | null;
  bridgeConfig?: RevitBridgeConfig;
  bridgeStatus?: BridgeConnectionStatus;
  bridgeHealth?: BridgeHealthResponseV1 | null;
  bridgeSending?: boolean;
  bridgePairing?: boolean;
  bridgePairingCode?: string | null;
  bridgeLastResult?: BridgeSendResult | null;
  initialBridgeSettingsOpen?: boolean;
  onChangeBridgeConfig?: (patch: Partial<RevitBridgeConfig>) => void;
  onCheckBridge?: () => void | Promise<void>;
  onPairBridge?: () => void | Promise<void>;
  onSendToRevit?: () => void | Promise<void>;
}

export function ExportModal({
  isOpen,
  onClose,
  model,
  resolvedParams,
  language,
  unitMode = 'm',
  cuttingState,
  pdfTitleBlock,
  onChangePdfTitleBlock,
  onResetPdfTitleBlock,
  onCapture3DSnapshot,
  bridgeConfig,
  bridgeStatus = 'offline',
  bridgeHealth = null,
  bridgeSending = false,
  bridgePairing = false,
  bridgePairingCode = null,
  bridgeLastResult = null,
  initialBridgeSettingsOpen = false,
  onChangeBridgeConfig,
  onCheckBridge,
  onPairBridge,
  onSendToRevit,
}: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const mountedRef = useRef(true);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const [busyFormat, setBusyFormat] = useState<string | null>(null);
  const [otherError, setOtherError] = useState<string | null>(null);
  const [showBridgeSettings, setShowBridgeSettings] = useState(initialBridgeSettingsOpen);
  const [showToken, setShowToken] = useState(false);
  const [showPdfSettings, setShowPdfSettings] = useState(false);
  const [localPdfTitleBlock, setLocalPdfTitleBlock] = useState<PdfTitleBlockConfig>(() =>
    createDefaultPdfTitleBlock()
  );
  const [pdfStatus, setPdfStatus] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);

  const effectivePdfTitleBlock = pdfTitleBlock ?? localPdfTitleBlock;
  const updatePdfTitleBlock = (patch: Partial<PdfTitleBlockConfig>) => {
    if (onChangePdfTitleBlock) {
      onChangePdfTitleBlock(patch);
    } else {
      setLocalPdfTitleBlock((prev) => ({ ...prev, ...patch }));
    }
  };
  const resetPdfTitleBlock = () => {
    if (onResetPdfTitleBlock) {
      onResetPdfTitleBlock();
    } else {
      setLocalPdfTitleBlock(createDefaultPdfTitleBlock());
    }
  };

  const effectiveBridgeConfig = useMemo(
    () => bridgeConfig ?? createDefaultBridgeConfig(),
    [bridgeConfig]
  );
  const [portDraft, setPortDraft] = useState(String(effectiveBridgeConfig.port));

  useEffect(() => {
    setPortDraft(String(effectiveBridgeConfig.port));
  }, [effectiveBridgeConfig.port]);

  useEffect(() => {
    if (isOpen && initialBridgeSettingsOpen) {
      setShowBridgeSettings(true);
    }
  }, [isOpen, initialBridgeSettingsOpen]);

  // Lazy compilation only while modal is open
  const compileResult = useMemo(() => {
    if (!isOpen) return { script: '', error: null as string | null };
    try {
      return { script: compileRevit2027(model), error: null };
    } catch (err) {
      return {
        script: '',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }, [isOpen, model]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setCopyState('idle');
      setOtherError(null);
      setPdfStatus(null);
      dialog.showModal();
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

  const handleCopy = async () => {
    if (!compileResult.script) return;
    const ok = await copyTextToClipboard(compileResult.script);
    setCopyState(ok ? 'copied' : 'failed');
  };

  const handleDownload = () => {
    if (!compileResult.script) return;
    downloadPythonFile(model.templateId, compileResult.script);
  };

  const handleExportPdfDossier = async () => {
    setBusyFormat('pdf');
    setPdfStatus(null);
    setOtherError(null);
    try {
      const snapshot = onCapture3DSnapshot ? onCapture3DSnapshot() : null;
      const { exportPdfDossierFile } = await import('../services/pdfDossier');
      const result = await exportPdfDossierFile({
        model,
        resolvedParams,
        language,
        unitMode,
        titleBlock: effectivePdfTitleBlock,
        viewportSnapshot: snapshot,
        nestingConfig: cuttingState?.nesting,
        pricingConfig: cuttingState?.pricing,
      });
      if (mountedRef.current) {
        setPdfStatus({
          kind: 'ok',
          message: translate(language, 'pdf.generatedSuccess', { pages: result.pageCount }),
        });
      }
    } catch {
      if (mountedRef.current) {
        setPdfStatus({
          kind: 'error',
          message: translate(language, 'pdf.generatedError'),
        });
      }
    } finally {
      if (mountedRef.current) {
        setBusyFormat(null);
      }
    }
  };

  const handleOptionalExport = async (
    format: 'glb' | 'usdz' | 'ifc' | 'dxf' | 'svg' | 'csv' | 'stl' | 'obj' | 'shared_params'
  ) => {
    setBusyFormat(format);
    setOtherError(null);
    const base = `${model.templateId}_mueblegen`;
    try {
      if (format === 'shared_params') {
        downloadTextFile(
          SHARED_PARAMETERS_FILENAME,
          'text/plain;charset=utf-8',
          exportSharedParametersTxt(model, { includeAllCatalogParams: true })
        );
      } else if (format === 'glb') {
        const { exportModelGlb } = await import('../services/meshExporters');
        const buf = await exportModelGlb(model);
        downloadBinaryFile(`${base}.glb`, 'model/gltf-binary', buf);
      } else if (format === 'usdz') {
        const { exportModelUsdz } = await import('../services/usdzExporter');
        const bytes = await exportModelUsdz(model);
        downloadBinaryFile(`${base}.usdz`, 'model/vnd.usdz+zip', bytes);
      } else if (format === 'ifc') {
        const { exportModelIfc } = await import('../services/ifcExporter');
        const ifcContent = exportModelIfc(model, { filename: `${base}.ifc` });
        downloadTextFile(`${base}.ifc`, 'application/x-step;charset=utf-8', ifcContent);
      } else if (format === 'stl') {
        const { exportModelStl } = await import('../services/meshExporters');
        const bytes = exportModelStl(model);
        downloadBinaryFile(`${base}.stl`, 'model/stl', bytes);
      } else if (format === 'obj') {
        const { exportModelObj } = await import('../services/meshExporters');
        downloadTextFile(`${base}.obj`, 'text/plain;charset=utf-8', exportModelObj(model));
      } else if (format === 'dxf') {
        downloadTextFile(`${base}.dxf`, 'application/dxf;charset=utf-8', exportCadDxf(model));
      } else if (format === 'svg') {
        downloadTextFile(`${base}.svg`, 'image/svg+xml;charset=utf-8', exportDrawingSvg(model));
      } else {
        downloadTextFile(`${base}_despiece.csv`, 'text/csv;charset=utf-8', exportBomCsv(model));
      }
    } catch {
      setOtherError(translate(language, 'export.otherError'));
    } finally {
      setBusyFormat(null);
    }
  };

  const byteLength = useMemo(
    () =>
      compileResult.script
        ? new TextEncoder().encode(compileResult.script).length
        : 0,
    [compileResult.script]
  );
  const guideSections = RFT_GUIDE[language];

  const resolveBridgeErrorText = (res: BridgeSendResult): string => {
    if (res.errorCode === 'BRIDGE_UNREACHABLE') {
      return translate(language, 'bridge.error.unreachable');
    }
    if (res.errorCode === 'UNAUTHORIZED') {
      return translate(language, 'bridge.error.unauthorized');
    }
    if (res.errorCode === 'INVALID_TOKEN') {
      return translate(language, 'bridge.error.invalidToken');
    }
    if (res.errorCode === 'ORIGIN_FORBIDDEN') {
      return translate(language, 'bridge.error.originForbidden');
    }
    if (res.errorCode === 'PAIRING_DENIED') {
      return translate(language, 'bridge.error.pairDenied');
    }
    if (res.errorCode === 'PAIRING_BUSY') {
      return translate(language, 'bridge.error.pairBusy');
    }
    return res.errorMessage || translate(language, 'bridge.error.generic');
  };

  const canPairViaBridge =
    bridgeStatus === 'unauthorized' &&
    Boolean(onPairBridge) &&
    bridgeHealth?.pairingSupported !== false;

  const autoResolvedBridgeAction = resolveAutoBridgeAction(
    bridgeHealth?.activeDocumentType,
    effectiveBridgeConfig.defaultAction
  );

  const canSendViaBridge =
    !compileResult.error &&
    !bridgeSending &&
    !bridgePairing &&
    Boolean(onSendToRevit) &&
    bridgeHealth?.activeDocumentType !== 'none' &&
    (bridgeStatus === 'connected' || isValidBridgeToken(effectiveBridgeConfig.token));

  const commitPortDraft = (rawValue?: string) => {
    const cleaned = sanitizeBridgePort(rawValue ?? portDraft);
    setPortDraft(String(cleaned));
    if (cleaned !== effectiveBridgeConfig.port) {
      onChangeBridgeConfig?.({ port: cleaned });
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="export-modal-title"
      onClose={onClose}
      className="m-auto max-h-[88vh] w-[min(860px,94vw)] overflow-hidden border border-[#2A2F38] bg-[#141619] p-0 text-[#E5E7EB] open:flex open:flex-col"
    >
      <div className="flex items-center justify-between border-b border-[#2A2F38] px-4 py-3">
        <div>
          <h1 id="export-modal-title" className="font-mono-cad text-sm font-semibold">
            {translate(language, 'export.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            {translate(language, 'export.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={translate(language, 'export.close')}
          className="border border-[#2A2F38] bg-[#0E1013] p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Section 1: Autodesk Revit 2024–2027 */}
        <section data-testid="export-section-revit" className="space-y-3">
          <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            {translate(language, 'export.sectionRevit')}
          </h2>

          {compileResult.error ? (
            <div className="border border-[#EF4444] bg-[#EF4444]/10 p-3">
              <p className="font-mono-cad text-xs font-semibold text-[#FCA5A5]">
                {translate(language, 'export.errorTitle')}
              </p>
              <p className="mt-1 font-mono-cad text-xs text-[#FECACA]">{compileResult.error}</p>
            </div>
          ) : (
            <>
              <div
                data-testid="revit-bridge-card"
                className="border border-[#2A2F38] bg-[#0E1013] p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PlugZap className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                      <h3 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                        {translate(language, 'bridge.title')}
                      </h3>
                      <span
                        data-testid="bridge-status-badge"
                        data-bridge-status={bridgeStatus}
                        className={`inline-flex items-center gap-1.5 border px-1.5 py-0.5 font-mono-cad text-[10px] ${
                          bridgeStatus === 'connected'
                            ? 'border-[#22C55E]/60 bg-[#22C55E]/10 text-[#86EFAC]'
                            : bridgeStatus === 'unauthorized'
                              ? 'border-[#F59E0B]/60 bg-[#F59E0B]/10 text-[#FCD34D]'
                              : bridgeStatus === 'checking'
                                ? 'border-[#2563EB]/60 bg-[#2563EB]/10 text-[#93C5FD]'
                                : bridgeStatus === 'error'
                                  ? 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#FCA5A5]'
                                  : 'border-[#2A2F38] bg-[#141619] text-[#9CA3AF]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            bridgeStatus === 'connected'
                              ? 'bg-[#4ADE80]'
                              : bridgeStatus === 'unauthorized'
                                ? 'bg-[#F59E0B]'
                                : bridgeStatus === 'checking'
                                  ? 'bg-[#60A5FA]'
                                  : bridgeStatus === 'error'
                                    ? 'bg-[#EF4444]'
                                    : 'bg-[#6B7280]'
                          }`}
                        />
                        {translate(language, `bridge.status.${bridgeStatus}`)}
                        {bridgeStatus === 'connected' && bridgeHealth?.revitVersion
                          ? ` · Revit ${bridgeHealth.revitVersion}`
                          : ''}
                        {bridgeStatus === 'connected' && bridgeHealth?.activeDocumentType
                          ? ` (${translate(language, `bridge.docType.${bridgeHealth.activeDocumentType}`)})`
                          : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#9CA3AF]">
                      {translate(language, 'bridge.subtitle')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="bridge-settings-toggle"
                      aria-expanded={showBridgeSettings}
                      onClick={() => setShowBridgeSettings((prev) => !prev)}
                      className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2.5 py-1.5 font-mono-cad text-[11px] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      {translate(language, 'bridge.settingsToggle')}
                    </button>

                    {onCheckBridge && (
                      <button
                        type="button"
                        data-testid="bridge-check-btn"
                        disabled={bridgeStatus === 'checking'}
                        onClick={() => void onCheckBridge()}
                        className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2.5 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${bridgeStatus === 'checking' ? 'animate-spin' : ''}`}
                        />
                        {translate(language, 'bridge.checkBtn')}
                      </button>
                    )}

                    {canPairViaBridge ? (
                      <button
                        type="button"
                        data-testid="bridge-pair-btn"
                        disabled={bridgePairing}
                        onClick={() => void onPairBridge?.()}
                        className="flex items-center gap-1.5 border border-[#F59E0B] bg-[#D97706] px-3 py-1.5 font-mono-cad text-xs font-medium text-white hover:bg-[#B45309] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <PlugZap className="h-3.5 w-3.5" />
                        {bridgePairing
                          ? translate(language, 'bridge.pairing')
                          : translate(language, 'bridge.pairBtn')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="bridge-send-btn"
                        disabled={!canSendViaBridge}
                        onClick={() => void onSendToRevit?.()}
                        className={`flex items-center gap-1.5 border px-3 py-1.5 font-mono-cad text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          bridgeStatus === 'connected'
                            ? 'border-[#16A34A] bg-[#16A34A] text-white hover:bg-[#15803D]'
                            : 'border-[#2563EB] bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                        }`}
                      >
                        <Send className="h-3.5 w-3.5" />
                        {bridgeSending
                          ? translate(language, 'bridge.sending')
                          : translate(language, 'bridge.sendBtn')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {bridgeStatus === 'connected' && bridgeHealth?.activeDocumentType ? (
                      <span
                        data-testid="bridge-auto-target"
                        className="inline-flex items-center gap-1.5 font-mono-cad text-[11px] text-[#93C5FD]"
                      >
                        {bridgeHealth.activeDocumentType === 'family'
                          ? translate(language, 'bridge.autoTargetFamily')
                          : bridgeHealth.activeDocumentType === 'project'
                            ? translate(language, 'bridge.autoTargetProject')
                            : translate(language, 'bridge.autoTargetNone')}
                        {bridgeHealth.activeDocumentType === 'project' &&
                        (bridgeHealth.detectedRftPath || bridgeHealth.configuredRftPath) ? (
                          <span className="border border-[#22C55E]/40 bg-[#22C55E]/10 px-1.5 py-0.5 text-[10px] text-[#86EFAC]">
                            {translate(language, 'bridge.rftAutoDetected')}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <>
                        <label
                          htmlFor="bridge-action-select"
                          className="font-mono-cad text-[11px] text-[#9CA3AF]"
                        >
                          {translate(language, 'bridge.actionLabel')}:
                        </label>
                        <select
                          id="bridge-action-select"
                          value={autoResolvedBridgeAction}
                          onChange={(e) =>
                            onChangeBridgeConfig?.({
                              defaultAction: e.target.value as BridgeAction,
                            })
                          }
                          className="border border-[#2A2F38] bg-[#141619] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                        >
                          <option value="generate_active_rfa">
                            {translate(language, 'bridge.action.generate_active_rfa')}
                          </option>
                          <option value="create_and_load_rvt">
                            {translate(language, 'bridge.action.create_and_load_rvt')}
                          </option>
                        </select>
                      </>
                    )}
                  </div>

                  <span className="inline-flex items-center gap-1 font-mono-cad text-[10px] text-[#9CA3AF]">
                    <ShieldCheck className="h-3 w-3 text-[#60A5FA]" />
                    127.0.0.1:{effectiveBridgeConfig.port}
                  </span>
                </div>

                {bridgeStatus === 'offline' && !showBridgeSettings && !bridgeLastResult && (
                  <div
                    data-testid="bridge-quickstart"
                    className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#2A2F38] bg-[#141619] p-2.5"
                  >
                    <div className="space-y-0.5 text-[11px] text-[#9CA3AF]">
                      <p className="font-mono-cad font-medium text-[#E5E7EB]">
                        {translate(language, 'bridge.setupTitle')}
                      </p>
                      <p>{translate(language, 'bridge.setupStep1')}</p>
                      <p>{translate(language, 'bridge.setupStep2')}</p>
                    </div>
                    <a
                      href={getBridgeZipDownloadUrl()}
                      download="KubicBIM-Revit-Bridge.zip"
                      data-testid="bridge-download-connector"
                      className="inline-flex shrink-0 items-center gap-1.5 border border-[#2563EB]/60 bg-[#2563EB]/15 px-2.5 py-1.5 font-mono-cad text-[11px] font-medium text-[#93C5FD] hover:bg-[#2563EB]/25"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {translate(language, 'bridge.downloadConnectorBtn')}
                    </a>
                  </div>
                )}

                {bridgeStatus === 'unauthorized' && (
                  <p className="mt-2 text-[11px] text-[#FCD34D]">
                    {bridgePairing && bridgePairingCode
                      ? translate(language, 'bridge.pairCodeHint', {
                          code: `${bridgePairingCode.slice(0, 3)}-${bridgePairingCode.slice(3)}`,
                        })
                      : translate(language, 'bridge.unauthorizedHint')}
                  </p>
                )}

                {showBridgeSettings && (
                  <div
                    data-testid="bridge-settings-panel"
                    className="mt-2.5 space-y-2.5 border border-[#2A2F38] bg-[#141619] p-2.5"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="bridge-port"
                          className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                        >
                          {translate(language, 'bridge.portLabel')}
                        </label>
                        <input
                          id="bridge-port"
                          type="number"
                          min={REVIT_BRIDGE_MIN_PORT}
                          max={REVIT_BRIDGE_MAX_PORT}
                          step={1}
                          value={portDraft}
                          onChange={(e) => setPortDraft(e.target.value)}
                          onBlur={(e) => commitPortDraft(e.target.value)}
                          className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor="bridge-token"
                          className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                        >
                          {translate(language, 'bridge.tokenLabel')}
                        </label>
                        <div className="mt-1 flex items-center gap-1">
                          <input
                            id="bridge-token"
                            type={showToken ? 'text' : 'password'}
                            autoComplete="off"
                            spellCheck={false}
                            value={effectiveBridgeConfig.token}
                            placeholder={translate(language, 'bridge.tokenPlaceholder')}
                            onChange={(e) =>
                              onChangeBridgeConfig?.({ token: e.target.value })
                            }
                            className="w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowToken((prev) => !prev)}
                            aria-label={showToken ? 'Hide token' : 'Show token'}
                            className="border border-[#2A2F38] bg-[#0E1013] p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB]"
                          >
                            {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {effectiveBridgeConfig.defaultAction === 'create_and_load_rvt' ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="bridge-rft-path"
                            className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                          >
                            {translate(language, 'bridge.rftPathLabel')}
                          </label>
                          <input
                            id="bridge-rft-path"
                            type="text"
                            value={effectiveBridgeConfig.rftPath}
                            placeholder={translate(language, 'bridge.rftPathPlaceholder')}
                            onChange={(e) =>
                              onChangeBridgeConfig?.({ rftPath: e.target.value })
                            }
                            className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="bridge-save-dir"
                            className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                          >
                            {translate(language, 'bridge.saveDirLabel')}
                          </label>
                          <input
                            id="bridge-save-dir"
                            type="text"
                            value={effectiveBridgeConfig.saveDirectory}
                            placeholder={translate(language, 'bridge.saveDirPlaceholder')}
                            onChange={(e) =>
                              onChangeBridgeConfig?.({ saveDirectory: e.target.value })
                            }
                            className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[11px] text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-[11px] text-[#D1D5DB] sm:col-span-2">
                          <input
                            id="bridge-overwrite-existing"
                            type="checkbox"
                            checked={effectiveBridgeConfig.overwriteExisting}
                            onChange={(e) =>
                              onChangeBridgeConfig?.({ overwriteExisting: e.target.checked })
                            }
                            className="accent-[#2563EB]"
                          />
                          {translate(language, 'bridge.overwriteExistingLabel')}
                        </label>
                      </div>
                    ) : (
                      <label className="flex items-center gap-2 text-[11px] text-[#D1D5DB]">
                        <input
                          id="bridge-replace-forms"
                          type="checkbox"
                          checked={effectiveBridgeConfig.replaceExistingForms}
                          onChange={(e) =>
                            onChangeBridgeConfig?.({ replaceExistingForms: e.target.checked })
                          }
                          className="accent-[#2563EB]"
                        />
                        {translate(language, 'bridge.replaceFormsLabel')}
                      </label>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2F38] pt-2">
                      <label className="flex items-center gap-2 text-[11px] text-[#9CA3AF]">
                        <input
                          id="bridge-autoconnect"
                          type="checkbox"
                          checked={effectiveBridgeConfig.autoConnect}
                          onChange={(e) =>
                            onChangeBridgeConfig?.({ autoConnect: e.target.checked })
                          }
                          className="accent-[#2563EB]"
                        />
                        {translate(language, 'bridge.autoConnectLabel')}
                      </label>
                      <span className="text-[10px] text-[#6B7280]">
                        {translate(language, 'bridge.securityNote')}
                      </span>
                    </div>
                  </div>
                )}

                {bridgeLastResult && (
                  <div
                    role="status"
                    data-testid="bridge-result-banner"
                    className={`mt-2.5 border p-2 font-mono-cad text-[11px] ${
                      bridgeLastResult.ok
                        ? 'border-[#22C55E]/60 bg-[#22C55E]/10 text-[#BBF7D0]'
                        : 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#FCA5A5]'
                    }`}
                  >
                    <p>
                      {bridgeLastResult.ok
                        ? bridgeLastResult.response?.message
                        : resolveBridgeErrorText(bridgeLastResult)}
                    </p>
                    {bridgeLastResult.ok && bridgeLastResult.response?.summary && (
                      <p className="mt-1 text-[10px] text-[#86EFAC]">
                        {translate(language, 'bridge.sentSummary', {
                          solids: bridgeLastResult.response.summary.solids,
                          materialParams: bridgeLastResult.response.summary.materialParams,
                          referencePlanes: bridgeLastResult.response.summary.referencePlanes,
                        })}
                        {bridgeLastResult.response.summary.savedRfaPath
                          ? ` · ${bridgeLastResult.response.summary.savedRfaPath}`
                          : ''}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                  <div>
                    <h3 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                      {translate(language, 'export.summaryTitle')}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-cad text-[11px] text-[#9CA3AF]">
                      <span>
                        {translate(language, 'export.familyType')}:{' '}
                        <strong className="font-medium text-[#E5E7EB]">{model.typeName}</strong>
                      </span>
                      <span title={model.category}>
                        {getRevitCategoryLabel(model.category, language)}
                      </span>
                      <span>
                        {translate(language, 'export.originMode')}:{' '}
                        <strong className="font-medium text-[#E5E7EB]">
                          {translate(language, `inspector.originMode.${model.originMode ?? 'corner'}`)}
                        </strong>
                      </span>
                      <span>
                        {translate(language, 'export.primitivesCount')}: {model.primitives.length}
                      </span>
                      {model.typeVariants && model.typeVariants.length > 0 && (
                        <span data-testid="export-summary-type-variants">
                          {translate(language, 'export.typeVariantsCount')}:{' '}
                          <strong className="font-medium text-[#E5E7EB]">
                            {1 + model.typeVariants.length}
                          </strong>
                        </span>
                      )}
                      {model.connectors && model.connectors.length > 0 && (
                        <span data-testid="export-summary-mep">
                          {translate(language, 'export.mepConnectorsCount')}:{' '}
                          <strong className="font-medium text-[#E5E7EB]">
                            {model.connectors.length}
                          </strong>
                        </span>
                      )}
                      {model.sharedParameters?.filePath && (
                        <span
                          data-testid="export-summary-shared-params"
                          className="text-[#93C5FD]"
                        >
                          {translate(language, 'export.sharedParamsActive')}
                        </span>
                      )}
                      <span>
                        {translate(language, 'export.bytes')}: {(byteLength / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      autoFocus
                      onClick={handleCopy}
                      className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#141619] px-3 py-1.5 font-mono-cad text-xs text-[#E5E7EB] hover:border-[#2563EB]"
                    >
                      {copyState === 'copied' ? (
                        <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copyState === 'copied'
                        ? translate(language, 'export.copied')
                        : translate(language, 'export.copy')}
                    </button>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-xs font-medium text-white hover:bg-[#1D4ED8]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {translate(language, 'export.download')}
                    </button>
                  </div>
                </div>

                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="border border-[#2A2F38] bg-[#141619] p-2">
                    <p className="font-mono-cad text-[11px] font-semibold text-[#93C5FD]">
                      {translate(language, 'export.step1Title')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                      {translate(language, 'export.step1Body')}
                    </p>
                  </div>
                  <div className="border border-[#2A2F38] bg-[#141619] p-2">
                    <p className="font-mono-cad text-[11px] font-semibold text-[#93C5FD]">
                      {translate(language, 'export.step2Title')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                      {translate(language, 'export.step2Body')}
                    </p>
                  </div>
                  <div className="border border-[#2A2F38] bg-[#141619] p-2">
                    <p className="font-mono-cad text-[11px] font-semibold text-[#93C5FD]">
                      {translate(language, 'export.step3Title')}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#9CA3AF]">
                      {translate(language, 'export.step3Body')}
                    </p>
                  </div>
                </div>

                {copyState === 'failed' && (
                  <p className="mt-2 font-mono-cad text-xs text-[#FCA5A5]">
                    {translate(language, 'export.copyFailed')}
                  </p>
                )}
              </div>

              <details className="border border-[#2A2F38] bg-[#0E1013] p-3">
                <summary className="cursor-pointer font-mono-cad text-xs font-semibold text-[#9CA3AF] hover:text-[#E5E7EB]">
                  {translate(language, 'export.codeToggle')}
                </summary>
                <pre className="font-mono-cad mt-2.5 max-h-56 overflow-auto border border-[#2A2F38] bg-[#141619] p-3 text-[11px] leading-relaxed text-[#D1D5DB]">
                  {compileResult.script}
                </pre>
              </details>
            </>
          )}

          <details className="border border-[#2A2F38] bg-[#0E1013] p-3">
            <summary className="cursor-pointer font-mono-cad text-xs font-semibold text-[#E5E7EB]">
              {translate(language, 'export.guideToggle')}
            </summary>
            <div className="mt-3 space-y-3">
              {guideSections.map((sec) => (
                <div key={sec.title}>
                  <h3 className="font-mono-cad text-xs font-semibold text-[#93C5FD]">
                    {sec.title}
                  </h3>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#9CA3AF]">
                    {sec.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        </section>

        {/* Section 2: Documentation, Drawings & Cut List */}
        <section data-testid="export-section-docs" className="space-y-3 border-t border-[#2A2F38] pt-3">
          <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
            {translate(language, 'export.sectionDocs')}
          </h2>

          <div
            data-testid="pdf-dossier-card"
            className="border border-[#2A2F38] bg-[#0E1013] p-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                  <h3 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                    {translate(language, 'pdf.title')}
                  </h3>
                </div>
                <p className="mt-1 text-[11px] text-[#9CA3AF]">
                  {translate(language, 'pdf.subtitle')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="pdf-titleblock-toggle"
                  aria-expanded={showPdfSettings}
                  onClick={() => setShowPdfSettings((prev) => !prev)}
                  className="flex items-center gap-1 border border-[#2A2F38] bg-[#141619] px-2.5 py-1.5 font-mono-cad text-[11px] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {translate(language, 'pdf.settingsToggle')}
                </button>

                <button
                  type="button"
                  data-testid="export-pdf-dossier-btn"
                  disabled={busyFormat !== null}
                  onClick={() => void handleExportPdfDossier()}
                  className="flex items-center gap-1.5 border border-[#2563EB] bg-[#2563EB] px-3 py-1.5 font-mono-cad text-xs font-medium text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busyFormat === 'pdf'
                    ? translate(language, 'pdf.generating')
                    : translate(language, 'pdf.downloadBtn')}
                </button>
              </div>
            </div>

            {showPdfSettings && (
              <div
                data-testid="pdf-titleblock-panel"
                className="mt-2.5 space-y-2.5 border border-[#2A2F38] bg-[#141619] p-2.5"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="pdf-studio-name"
                      className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                    >
                      {translate(language, 'pdf.studioLabel')}
                    </label>
                    <input
                      id="pdf-studio-name"
                      type="text"
                      value={effectivePdfTitleBlock.studioName}
                      placeholder={translate(language, 'pdf.studioPlaceholder')}
                      onChange={(e) => updatePdfTitleBlock({ studioName: e.target.value })}
                      className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pdf-project-name"
                      className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                    >
                      {translate(language, 'pdf.projectLabel')}
                    </label>
                    <input
                      id="pdf-project-name"
                      type="text"
                      value={effectivePdfTitleBlock.projectName}
                      placeholder={translate(language, 'pdf.projectPlaceholder')}
                      onChange={(e) => updatePdfTitleBlock({ projectName: e.target.value })}
                      className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pdf-furniture-code"
                      className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                    >
                      {translate(language, 'pdf.codeLabel')}
                    </label>
                    <input
                      id="pdf-furniture-code"
                      type="text"
                      value={effectivePdfTitleBlock.furnitureCode}
                      placeholder={translate(language, 'pdf.codePlaceholder')}
                      onChange={(e) => updatePdfTitleBlock({ furnitureCode: e.target.value })}
                      className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="pdf-date"
                      className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                    >
                      {translate(language, 'pdf.dateLabel')}
                    </label>
                    <input
                      id="pdf-date"
                      type="date"
                      value={effectivePdfTitleBlock.date}
                      onChange={(e) => updatePdfTitleBlock({ date: e.target.value })}
                      className="mt-1 w-full border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pdf-notes"
                    className="block font-mono-cad text-[10px] text-[#9CA3AF]"
                  >
                    {translate(language, 'pdf.notesLabel')}
                  </label>
                  <textarea
                    id="pdf-notes"
                    rows={2}
                    value={effectivePdfTitleBlock.notes}
                    placeholder={translate(language, 'pdf.notesPlaceholder')}
                    onChange={(e) => updatePdfTitleBlock({ notes: e.target.value })}
                    className="mt-1 w-full resize-y border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-xs text-[#E5E7EB] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2A2F38] pt-2">
                  <label className="flex items-center gap-2 text-[11px] text-[#D1D5DB]">
                    <input
                      id="pdf-include-nesting"
                      type="checkbox"
                      checked={effectivePdfTitleBlock.includeNestingSummary}
                      onChange={(e) =>
                        updatePdfTitleBlock({ includeNestingSummary: e.target.checked })
                      }
                      className="accent-[#2563EB]"
                    />
                    {translate(language, 'pdf.includeNestingLabel')}
                  </label>

                  <button
                    type="button"
                    data-testid="pdf-titleblock-reset-btn"
                    onClick={resetPdfTitleBlock}
                    className="flex items-center gap-1 border border-[#2A2F38] bg-[#0E1013] px-2 py-1 font-mono-cad text-[10px] text-[#9CA3AF] hover:border-[#2563EB] hover:text-[#E5E7EB]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {translate(language, 'pdf.resetTitleBlock')}
                  </button>
                </div>
              </div>
            )}

            {pdfStatus && (
              <div
                role="status"
                data-testid="pdf-dossier-status"
                className={`mt-2.5 border p-2 font-mono-cad text-[11px] ${
                  pdfStatus.kind === 'ok'
                    ? 'border-[#22C55E]/60 bg-[#22C55E]/10 text-[#BBF7D0]'
                    : 'border-[#EF4444]/60 bg-[#EF4444]/10 text-[#FCA5A5]'
                }`}
              >
                {pdfStatus.message}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                { id: 'svg', ext: '.SVG', key: 'export.formatSvg', Icon: PenTool },
                { id: 'dxf', ext: '.DXF', key: 'export.formatDxf', Icon: Layers },
                { id: 'csv', ext: '.CSV', key: 'export.formatCsv', Icon: FileSpreadsheet },
                {
                  id: 'shared_params',
                  ext: '.TXT',
                  key: 'export.formatSharedParams',
                  Icon: FileText,
                },
              ] as const
            ).map(({ id, ext, key, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={id === 'shared_params' ? 'export-shared-params-btn' : undefined}
                disabled={busyFormat !== null}
                onClick={() => void handleOptionalExport(id)}
                className="flex items-start gap-2 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-2 text-left transition-colors hover:border-[#2563EB] disabled:opacity-50"
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                <span className="min-w-0">
                  <span className="font-mono-cad block text-xs font-semibold text-[#E5E7EB]">
                    {ext}
                  </span>
                  <span className="block truncate text-[10px] text-[#9CA3AF]">
                    {busyFormat === id
                      ? translate(language, 'export.generatingFormat')
                      : translate(language, key)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Section 3: OpenBIM & 3D Interoperability */}
        <section data-testid="export-section-interop" className="space-y-2.5 border-t border-[#2A2F38] pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-mono-cad text-[11px] font-semibold uppercase tracking-wider text-[#93C5FD]">
              {translate(language, 'export.sectionInterop')}
            </h2>
            <span className="text-[11px] text-[#9CA3AF]">
              {translate(language, 'export.otherFormatsHint')}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(
              [
                { id: 'ifc', ext: '.IFC', key: 'export.formatIfc', Icon: Globe },
                { id: 'glb', ext: '.GLB', key: 'export.formatGlb', Icon: Box },
                { id: 'usdz', ext: '.USDZ', key: 'export.formatUsdz', Icon: Smartphone },
                { id: 'stl', ext: '.STL', key: 'export.formatStl', Icon: Printer },
                { id: 'obj', ext: '.OBJ', key: 'export.formatObj', Icon: Box },
              ] as const
            ).map(({ id, ext, key, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={
                  id === 'usdz'
                    ? 'export-usdz-btn'
                    : id === 'ifc'
                      ? 'export-ifc-btn'
                      : undefined
                }
                disabled={busyFormat !== null}
                onClick={() => void handleOptionalExport(id)}
                className="flex items-start gap-2 border border-[#2A2F38] bg-[#0E1013] px-2.5 py-2 text-left transition-colors hover:border-[#2563EB] disabled:opacity-50"
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                <span className="min-w-0">
                  <span className="font-mono-cad block text-xs font-semibold text-[#E5E7EB]">
                    {ext}
                  </span>
                  <span className="block truncate text-[10px] text-[#9CA3AF]">
                    {busyFormat === id
                      ? translate(language, 'export.generatingFormat')
                      : translate(language, key)}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {otherError && (
            <p className="mt-2 font-mono-cad text-xs text-[#FCA5A5]">{otherError}</p>
          )}
        </section>
      </div>
    </dialog>
  );
}
