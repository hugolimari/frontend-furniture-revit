import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Box,
  CheckCircle2,
  Code2,
  Download,
  FileSpreadsheet,
  Globe,
  Layers,
  PenTool,
  Scissors,
  X,
} from 'lucide-react';
import {
  buildRoomExportPlan,
  compileRoomRevitMasterScript,
  computeRoomBomSummary,
  computeRoomCuttingPlan,
  exportNestingCsv,
  exportNestingSvg,
  exportRoomBomCsv,
  exportRoomDxf,
  exportRoomPlanSvg,
  getHardwareLabel,
  getHardwareUnitLabel,
  Language,
  RoomEvaluationResult,
  RoomSceneSpecV1,
  UnitMode,
} from '../../core';
import { translate } from '../../i18n/strings';
import { downloadBinaryFile, downloadTextFile } from '../../services/exporter';
import { StoredCuttingStudioState } from '../../services/nestingStorage';
import { formatBoundsDimension } from '../../viewport/viewportHelpers';

export type RoomExportModalTab = 'bundle' | 'production';

export interface RoomExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  scene: RoomSceneSpecV1;
  evaluation: RoomEvaluationResult;
  language: Language;
  unitMode: UnitMode;
  cuttingState?: StoredCuttingStudioState;
  initialTab?: RoomExportModalTab;
}

export function RoomExportModal({
  isOpen,
  onClose,
  scene,
  evaluation,
  language,
  unitMode,
  cuttingState,
  initialTab = 'bundle',
}: RoomExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const mountedRef = useRef(true);
  const [activeTab, setActiveTab] = useState<RoomExportModalTab>(initialTab);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ kind: 'ok' | 'error'; message: string } | null>(
    null
  );
  const [showSvgPreview, setShowSvgPreview] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setStatusBanner(null);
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

  // Compute plan, consolidated BOM, and consolidated 2D Nesting lazily only when modal is open
  const exportData = useMemo(() => {
    if (!isOpen) return null;
    const plan = buildRoomExportPlan(scene, evaluation);
    const bom = computeRoomBomSummary(plan);
    const cutting = computeRoomCuttingPlan(
      plan,
      cuttingState?.nesting,
      cuttingState?.pricing,
      language
    );
    return { plan, bom, cutting };
  }, [isOpen, scene, evaluation, cuttingState, language]);

  const previewSvg = useMemo(() => {
    if (!isOpen || !showSvgPreview || !exportData) return '';
    return exportRoomPlanSvg(scene, evaluation, exportData.plan, {
      language,
      unitMode,
      showDimensions: true,
      showLabels: true,
      showValidationAlerts: true,
    });
  }, [isOpen, showSvgPreview, exportData, scene, evaluation, language, unitMode]);

  const handleDownloadZip = async () => {
    setBusyAction('zip');
    setStatusBanner(null);
    try {
      const { exportRoomZipFile } = await import('../../services/roomZipExporter');
      const result = await exportRoomZipFile({
        scene,
        evaluation,
        language,
        unitMode,
        nestingConfig: cuttingState?.nesting,
        pricingConfig: cuttingState?.pricing,
      });
      if (mountedRef.current) {
        setStatusBanner({
          kind: 'ok',
          message: translate(language, 'room.export.zipSuccess', {
            files: result.entries.length,
            kb: (result.zipBytes.byteLength / 1024).toFixed(1),
          }),
        });
      }
    } catch {
      if (mountedRef.current) {
        setStatusBanner({
          kind: 'error',
          message: translate(language, 'room.export.error'),
        });
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  };

  const handleIndividualDownload = async (
    kind: 'svg' | 'dxf' | 'glb' | 'ifc' | 'revit_master' | 'bom_csv' | 'nesting_csv' | 'nesting_svg'
  ) => {
    if (!exportData) return;
    setBusyAction(kind);
    setStatusBanner(null);
    const { plan, bom, cutting } = exportData;
    try {
      if (kind === 'svg') {
        const svg = exportRoomPlanSvg(scene, evaluation, plan, {
          language,
          unitMode,
          showDimensions: true,
          showLabels: true,
          showValidationAlerts: true,
        });
        downloadTextFile(`${plan.roomSlug}_plan.svg`, 'image/svg+xml;charset=utf-8', svg);
      } else if (kind === 'dxf') {
        const dxf = exportRoomDxf(scene, evaluation, plan);
        downloadTextFile(`${plan.roomSlug}_scene.dxf`, 'application/dxf;charset=utf-8', dxf);
      } else if (kind === 'glb') {
        const { exportRoomGlb } = await import('../../services/roomMeshExporter');
        const buf = await exportRoomGlb(scene, evaluation, plan);
        downloadBinaryFile(`${plan.roomSlug}_scene.glb`, 'model/gltf-binary', buf);
      } else if (kind === 'ifc') {
        const { exportRoomIfc } = await import('../../services/roomIfcExporter');
        const ifc = exportRoomIfc(scene, evaluation, {
          filename: `${plan.roomSlug}_scene.ifc`,
          plan,
        });
        downloadTextFile(
          `${plan.roomSlug}_scene.ifc`,
          'application/x-step;charset=utf-8',
          ifc
        );
      } else if (kind === 'revit_master') {
        const py = compileRoomRevitMasterScript(scene, evaluation, plan);
        downloadTextFile(
          `${plan.roomSlug}_assemble_room_revit2027.py`,
          'text/x-python;charset=utf-8',
          py
        );
      } else if (kind === 'bom_csv') {
        const csv = exportRoomBomCsv(bom, language);
        downloadTextFile(`${plan.roomSlug}_bom_consolidado.csv`, 'text/csv;charset=utf-8', csv);
      } else if (kind === 'nesting_csv') {
        const csv = exportNestingCsv(cutting.plan, cutting.estimate, language);
        downloadTextFile(`${plan.roomSlug}_corte_consolidado.csv`, 'text/csv;charset=utf-8', csv);
      } else {
        const svg = exportNestingSvg(cutting.plan, { language });
        downloadTextFile(
          `${plan.roomSlug}_corte_consolidado.svg`,
          'image/svg+xml;charset=utf-8',
          svg
        );
      }
    } catch {
      if (mountedRef.current) {
        setStatusBanner({
          kind: 'error',
          message: translate(language, 'room.export.error'),
        });
      }
    } finally {
      if (mountedRef.current) {
        setBusyAction(null);
      }
    }
  };

  const plan = exportData?.plan ?? null;
  const bom = exportData?.bom ?? null;
  const cutting = exportData?.cutting ?? null;

  return (
    <dialog
      ref={dialogRef}
      data-testid="room-export-modal"
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="room-export-modal-title"
      onClose={onClose}
      className="m-auto max-h-[90vh] w-[min(920px,95vw)] overflow-hidden border border-[#2A2F38] bg-[#141619] p-0 text-[#E5E7EB] open:flex open:flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#2A2F38] px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-[#60A5FA]" />
            <h1 id="room-export-modal-title" className="font-mono-cad text-sm font-semibold">
              {translate(language, 'room.export.title')}
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-[#9CA3AF]">
            {translate(language, 'room.export.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="room-export-close-btn"
          onClick={onClose}
          aria-label={translate(language, 'room.export.close')}
          className="border border-[#2A2F38] bg-[#0E1013] p-1.5 text-[#9CA3AF] hover:text-[#E5E7EB]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Room Meta Strip & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] bg-[#0E1013] px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-cad text-[11px] text-[#9CA3AF]">
          <strong className="font-semibold text-[#F3F4F6]">{scene.name}</strong>
          <span>
            {formatBoundsDimension(scene.envelope.width, unitMode)} ×{' '}
            {formatBoundsDimension(scene.envelope.depth, unitMode)} ×{' '}
            {formatBoundsDimension(scene.envelope.ceilingHeight, unitMode)}
          </span>
          <span>{evaluation.floorAreaM2.toFixed(1)} m²</span>
          <span
            className={`inline-flex items-center gap-1 ${
              evaluation.isValid ? 'text-[#86EFAC]' : 'text-[#FDE68A]'
            }`}
          >
            {evaluation.isValid ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5 text-[#F59E0B]" />
            )}
            {evaluation.isValid
              ? translate(language, 'room.statusValid')
              : `${evaluation.collisions.length} col · ${evaluation.circulationIssues.length} circ`}
          </span>
        </div>

        <div className="flex items-center border border-[#2A2F38] bg-[#141619]">
          <button
            type="button"
            data-testid="room-export-tab-bundle"
            aria-pressed={activeTab === 'bundle'}
            onClick={() => setActiveTab('bundle')}
            className={`flex items-center gap-1.5 px-3 py-1 font-mono-cad text-[11px] transition-colors ${
              activeTab === 'bundle'
                ? 'bg-[#2563EB] font-semibold text-white'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {translate(language, 'room.export.tabBundle')}
          </button>
          <button
            type="button"
            data-testid="room-export-tab-production"
            aria-pressed={activeTab === 'production'}
            onClick={() => setActiveTab('production')}
            className={`flex items-center gap-1.5 px-3 py-1 font-mono-cad text-[11px] transition-colors ${
              activeTab === 'production'
                ? 'bg-[#2563EB] font-semibold text-white'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            {translate(language, 'room.export.tabProduction')}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {!evaluation.isValid && (
          <div className="flex items-start gap-2 border border-[#F59E0B]/60 bg-[#F59E0B]/10 p-2.5 text-xs text-[#FDE68A]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
            <span>
              {translate(language, 'room.export.validationWarning', {
                collisions: evaluation.collisions.length,
                circulations: evaluation.circulationIssues.length,
              })}
            </span>
          </div>
        )}

        {statusBanner && (
          <div
            role="status"
            data-testid="room-export-status"
            data-status-kind={statusBanner.kind}
            className={`flex items-center gap-2 border px-3 py-2 font-mono-cad text-xs ${
              statusBanner.kind === 'ok'
                ? 'border-[#22C55E]/60 bg-[#22C55E]/12 text-[#86EFAC]'
                : 'border-[#EF4444]/60 bg-[#EF4444]/12 text-[#FCA5A5]'
            }`}
          >
            {statusBanner.kind === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#EF4444]" />
            )}
            <span>{statusBanner.message}</span>
          </div>
        )}

        {activeTab === 'bundle' && plan && bom && cutting && (
          <>
            {/* Hero ZIP Package Card */}
            <div className="border border-[#2563EB]/60 bg-[#0E1013] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="font-mono-cad text-xs font-semibold text-[#F9FAFB]">
                    {translate(language, 'room.export.zipTitle')}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                    {translate(language, 'room.export.zipDesc', { count: plan.items.length })}
                  </p>
                  <p className="mt-1 font-mono-cad text-[10px] text-[#60A5FA]">
                    {plan.zipFilename}
                  </p>
                </div>

                <button
                  type="button"
                  autoFocus
                  data-testid="room-export-zip-btn"
                  disabled={busyAction !== null}
                  onClick={() => void handleDownloadZip()}
                  className="flex shrink-0 items-center gap-2 border border-[#3B82F6] bg-[#2563EB] px-4 py-2 font-mono-cad text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <Download className="h-4 w-4" />
                  {busyAction === 'zip'
                    ? translate(language, 'room.export.generating')
                    : translate(language, 'room.export.zipButton')}
                </button>
              </div>
            </div>

            {/* Individual Room Downloads Grid */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <h3 className="mb-2.5 font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                {translate(language, 'room.export.individualTitle')}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    {
                      kind: 'svg',
                      testId: 'room-download-svg-btn',
                      title: translate(language, 'room.export.dlSvg'),
                      sub: translate(language, 'room.export.dlSvgSub'),
                      Icon: PenTool,
                    },
                    {
                      kind: 'dxf',
                      testId: 'room-download-dxf-btn',
                      title: translate(language, 'room.export.dlDxf'),
                      sub: translate(language, 'room.export.dlDxfSub'),
                      Icon: Layers,
                    },
                    {
                      kind: 'glb',
                      testId: 'room-download-glb-btn',
                      title: translate(language, 'room.export.dlGlb'),
                      sub: translate(language, 'room.export.dlGlbSub'),
                      Icon: Box,
                    },
                    {
                      kind: 'ifc',
                      testId: 'room-download-ifc-btn',
                      title: translate(language, 'room.export.dlIfc'),
                      sub: translate(language, 'room.export.dlIfcSub'),
                      Icon: Globe,
                    },
                    {
                      kind: 'revit_master',
                      testId: 'room-download-revit-master-btn',
                      title: translate(language, 'room.export.dlRevitMaster'),
                      sub: translate(language, 'room.export.dlRevitMasterSub'),
                      Icon: Code2,
                    },
                    {
                      kind: 'bom_csv',
                      testId: 'room-download-bom-btn',
                      title: translate(language, 'room.export.dlBomCsv'),
                      sub: translate(language, 'room.export.dlBomCsvSub'),
                      Icon: FileSpreadsheet,
                    },
                    {
                      kind: 'nesting_csv',
                      testId: 'room-download-nesting-csv-btn',
                      title: translate(language, 'room.export.dlNestingCsv'),
                      sub: translate(language, 'room.export.dlNestingCsvSub'),
                      Icon: Scissors,
                    },
                    {
                      kind: 'nesting_svg',
                      testId: 'room-download-nesting-svg-btn',
                      title: translate(language, 'room.export.dlNestingSvg'),
                      sub: translate(language, 'room.export.dlNestingSvgSub'),
                      Icon: PenTool,
                    },
                  ] as const
                ).map(({ kind, testId, title, sub, Icon }) => (
                  <button
                    key={kind}
                    type="button"
                    data-testid={testId}
                    disabled={busyAction !== null}
                    onClick={() => void handleIndividualDownload(kind)}
                    className="flex flex-col items-start gap-1 border border-[#2A2F38] bg-[#141619] p-2.5 text-left transition-colors hover:border-[#2563EB] disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 font-mono-cad text-[11px] font-semibold text-[#E5E7EB]">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                      <span>
                        {busyAction === kind
                          ? translate(language, 'room.export.generating')
                          : title}
                      </span>
                    </div>
                    <span className="text-[10px] leading-snug text-[#9CA3AF]">{sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Collapsible Floorplan SVG Preview */}
            <div className="border border-[#2A2F38] bg-[#0E1013]">
              <button
                type="button"
                data-testid="room-export-preview-toggle"
                onClick={() => setShowSvgPreview((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-left font-mono-cad text-xs text-[#D1D5DB] hover:bg-[#141619]"
              >
                <span>{translate(language, 'room.export.floorplanPreviewToggle')}</span>
                <span className="text-[10px] text-[#60A5FA]">{showSvgPreview ? '−' : '+'}</span>
              </button>
              {showSvgPreview && previewSvg && (
                <div
                  data-testid="room-export-svg-preview"
                  className="border-t border-[#2A2F38] bg-white p-2"
                  dangerouslySetInnerHTML={{ __html: previewSvg }}
                />
              )}
            </div>

            {/* Deterministic Manifest & Coordinates Table */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <h3 className="mb-2 font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                {translate(language, 'room.export.manifestTitle', { count: plan.items.length })}
              </h3>
              {plan.items.length === 0 ? (
                <p className="text-xs text-[#9CA3AF]">
                  {translate(language, 'room.export.emptyRoom')}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono-cad text-[11px]">
                    <thead>
                      <tr className="border-b border-[#2A2F38] text-left text-[10px] uppercase text-[#9CA3AF]">
                        <th className="py-1.5 pr-2">{translate(language, 'room.export.colCode')}</th>
                        <th className="py-1.5 pr-2">{translate(language, 'room.export.colName')}</th>
                        <th className="py-1.5 pr-2">
                          {translate(language, 'room.export.colCoords')}
                        </th>
                        <th className="py-1.5">{translate(language, 'room.export.colScript')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.items.map((item) => (
                        <tr
                          key={item.instanceId}
                          data-testid={`room-export-row-${item.code}`}
                          className="border-b border-[#1F242D] text-[#D1D5DB]"
                        >
                          <td className="py-1.5 pr-2 font-semibold text-[#93C5FD]">{item.code}</td>
                          <td className="py-1.5 pr-2">
                            <span className="text-[#F3F4F6]">{item.name}</span>
                            <span className="ml-1.5 text-[10px] text-[#6B7280]">
                              ({item.templateId})
                            </span>
                          </td>
                          <td className="py-1.5 pr-2 text-[10px] text-[#9CA3AF]">
                            ({item.position[0].toFixed(2)}, {item.position[1].toFixed(2)},{' '}
                            {item.position[2].toFixed(2)}) m · {item.rotationDeg.toFixed(0)}°
                          </td>
                          <td className="py-1.5 text-[10px] text-[#93C5FD]">
                            {item.scriptFileName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'production' && plan && bom && cutting && (
          <div data-testid="room-export-production-panel" className="space-y-3">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2.5">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.export.kpiPieces')}
                </p>
                <p
                  data-testid="room-kpi-pieces"
                  className="font-mono-cad mt-1 text-base font-bold text-[#F9FAFB]"
                >
                  {bom.totalPieces}
                </p>
              </div>
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2.5">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.export.kpiSheets')}
                </p>
                <p
                  data-testid="room-kpi-sheets"
                  className="font-mono-cad mt-1 text-base font-bold text-[#60A5FA]"
                >
                  {cutting.plan.totalSheets}
                </p>
              </div>
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2.5">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.export.kpiYield')}
                </p>
                <p
                  data-testid="room-kpi-yield"
                  className="font-mono-cad mt-1 text-base font-bold text-[#4ADE80]"
                >
                  {cutting.plan.overallUtilizationPct.toFixed(1)}%
                </p>
              </div>
              <div className="border border-[#2A2F38] bg-[#0E1013] p-2.5">
                <p className="text-[10px] uppercase text-[#9CA3AF]">
                  {translate(language, 'room.export.kpiEdgeBand')}
                </p>
                <p className="font-mono-cad mt-1 text-base font-bold text-[#FBBF24]">
                  {cutting.plan.edgeBanding.totalGrossMeters.toFixed(1)} m
                </p>
              </div>
              <div className="border border-[#2563EB]/60 bg-[#0E1013] p-2.5">
                <p className="text-[10px] uppercase text-[#93C5FD]">
                  {translate(language, 'room.export.kpiBudget')}
                </p>
                <p
                  data-testid="room-kpi-budget"
                  className="font-mono-cad mt-1 text-base font-bold text-[#F9FAFB]"
                >
                  {cutting.estimate.currency} {cutting.estimate.grandTotal.toFixed(2)}
                </p>
              </div>
            </div>

            {/* Quick Production Exports */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleIndividualDownload('bom_csv')}
                className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-3 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#60A5FA]" />
                {translate(language, 'room.export.dlBomCsv')}
              </button>
              <button
                type="button"
                onClick={() => void handleIndividualDownload('nesting_csv')}
                className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-3 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB]"
              >
                <Scissors className="h-3.5 w-3.5 text-[#60A5FA]" />
                {translate(language, 'room.export.dlNestingCsv')}
              </button>
              <button
                type="button"
                onClick={() => void handleIndividualDownload('nesting_svg')}
                className="flex items-center gap-1.5 border border-[#2A2F38] bg-[#0E1013] px-3 py-1.5 font-mono-cad text-[11px] text-[#E5E7EB] hover:border-[#2563EB]"
              >
                <PenTool className="h-3.5 w-3.5 text-[#60A5FA]" />
                {translate(language, 'room.export.dlNestingSvg')}
              </button>
            </div>

            {/* Consolidated Board Groups */}
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <h3 className="mb-2 font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                {translate(language, 'room.export.boardGroupsTitle')}
              </h3>
              {cutting.plan.groups.length === 0 ? (
                <p className="text-xs text-[#9CA3AF]">
                  {translate(language, 'room.export.noPanels')}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {cutting.plan.groups.map((g) => (
                    <div
                      key={g.groupKey}
                      className="flex flex-wrap items-center justify-between gap-2 border border-[#1F242D] bg-[#141619] px-2.5 py-1.5 font-mono-cad text-[11px]"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 shrink-0 border border-white/20"
                          style={{
                            backgroundColor: `rgb(${g.materialRgb[0]}, ${g.materialRgb[1]}, ${g.materialRgb[2]})`,
                          }}
                        />
                        <span className="font-medium text-[#F3F4F6]">{g.materialName}</span>
                        <span className="text-[10px] text-[#9CA3AF]">
                          {g.thicknessMm} mm · {g.sheetSpec.lengthMm}×{g.sheetSpec.widthMm}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px]">
                        <span className="text-[#93C5FD]">{g.sheetCount} pl.</span>
                        <span className="text-[#D1D5DB]">{g.pieceCount} pzs</span>
                        <span className="text-[#4ADE80]">{g.utilizationPct.toFixed(1)}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Per-Furniture Breakdown + Hardware + Cost Summary */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
                <h3 className="mb-2 font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                  {translate(language, 'room.export.perFurnitureTitle')}
                </h3>
                <div className="space-y-1">
                  {bom.perInstance.map((inst) => (
                    <div
                      key={inst.instanceId}
                      className="flex items-center justify-between gap-2 border-b border-[#1F242D] py-1 font-mono-cad text-[11px]"
                    >
                      <span className="truncate text-[#D1D5DB]">
                        <strong className="text-[#93C5FD]">{inst.code}</strong> {inst.name}
                      </span>
                      <span className="shrink-0 text-[10px] text-[#9CA3AF]">
                        {inst.totalPieces} pzs · {inst.totalAreaM2.toFixed(2)} m²
                      </span>
                    </div>
                  ))}
                </div>

                <h4 className="mt-3 mb-1.5 font-mono-cad text-[11px] font-semibold text-[#E5E7EB]">
                  {translate(language, 'room.export.hardwareTitle')}
                </h4>
                {cutting.plan.hardware.items.length === 0 ? (
                  <p className="text-[11px] text-[#9CA3AF]">
                    {translate(language, 'room.export.noHardware')}
                  </p>
                ) : (
                  <div className="space-y-1">
                    {cutting.plan.hardware.items.map((hw) => (
                      <div
                        key={hw.kind}
                        className="flex items-center justify-between font-mono-cad text-[11px] text-[#D1D5DB]"
                      >
                        <span>{getHardwareLabel(hw.kind, language)}</span>
                        <span className="text-[#93C5FD]">
                          {hw.quantity} {getHardwareUnitLabel(hw.unit, language)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
                <h3 className="mb-2 font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                  {translate(language, 'room.export.costTitle')}
                </h3>
                <div className="space-y-1.5 font-mono-cad text-[11px]">
                  <div className="flex justify-between text-[#D1D5DB]">
                    <span>{translate(language, 'room.export.costBoards')}</span>
                    <span>
                      {cutting.estimate.currency} {cutting.estimate.boardsSubtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#D1D5DB]">
                    <span>{translate(language, 'room.export.costEdgeBand')}</span>
                    <span>
                      {cutting.estimate.currency} {cutting.estimate.edgeBandingSubtotal.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#D1D5DB]">
                    <span>{translate(language, 'room.export.costHardware')}</span>
                    <span>
                      {cutting.estimate.currency} {cutting.estimate.hardwareSubtotal.toFixed(2)}
                    </span>
                  </div>
                  {cutting.estimate.laborAndOverheadPct > 0 && (
                    <div className="flex justify-between text-[#9CA3AF]">
                      <span>
                        {translate(language, 'room.export.costOverhead', {
                          pct: cutting.estimate.laborAndOverheadPct,
                        })}
                      </span>
                      <span>
                        {cutting.estimate.currency}{' '}
                        {cutting.estimate.laborAndOverheadAmount.toFixed(2)}
                      </span>
                    </div>
                  )}
                  <div className="mt-2 flex justify-between border-t border-[#2A2F38] pt-2 text-xs font-bold text-[#F9FAFB]">
                    <span>{translate(language, 'room.export.costGrandTotal')}</span>
                    <span className="text-[#60A5FA]">
                      {cutting.estimate.currency} {cutting.estimate.grandTotal.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
