import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  PenTool,
  Printer,
  X,
} from 'lucide-react';
import {
  compileRevit2027,
  exportBomCsv,
  exportCadDxf,
  exportDrawingSvg,
  exportSharedParametersTxt,
  Language,
  ModelIR,
  SHARED_PARAMETERS_FILENAME,
} from '../core';
import { RFT_GUIDE } from '../i18n/rftGuide';
import { translate } from '../i18n/strings';
import {
  copyTextToClipboard,
  downloadBinaryFile,
  downloadPythonFile,
  downloadTextFile,
} from '../services/exporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: ModelIR;
  language: Language;
}

export function ExportModal({ isOpen, onClose, model, language }: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [busyFormat, setBusyFormat] = useState<string | null>(null);
  const [otherError, setOtherError] = useState<string | null>(null);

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

  const handleOptionalExport = async (
    format: 'glb' | 'dxf' | 'svg' | 'csv' | 'stl' | 'obj' | 'shared_params'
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

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {compileResult.error ? (
          <div className="border border-[#EF4444] bg-[#EF4444]/10 p-3">
            <p className="font-mono-cad text-xs font-semibold text-[#FCA5A5]">
              {translate(language, 'export.errorTitle')}
            </p>
            <p className="mt-1 font-mono-cad text-xs text-[#FECACA]">{compileResult.error}</p>
          </div>
        ) : (
          <>
            <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2F38] pb-2.5">
                <div>
                  <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
                    {translate(language, 'export.summaryTitle')}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-cad text-[11px] text-[#9CA3AF]">
                    <span>
                      {translate(language, 'export.familyType')}:{' '}
                      <strong className="font-medium text-[#E5E7EB]">{model.typeName}</strong>
                    </span>
                    <span>{model.category}</span>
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

        <div className="border border-[#2A2F38] bg-[#0E1013] p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-mono-cad text-xs font-semibold text-[#E5E7EB]">
              {translate(language, 'export.otherFormatsTitle')}
            </h2>
            <span className="text-[11px] text-[#9CA3AF]">
              {translate(language, 'export.otherFormatsHint')}
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(
              [
                { id: 'glb', ext: '.GLB', key: 'export.formatGlb', Icon: Box },
                { id: 'dxf', ext: '.DXF', key: 'export.formatDxf', Icon: Layers },
                { id: 'svg', ext: '.SVG', key: 'export.formatSvg', Icon: PenTool },
                { id: 'csv', ext: '.CSV', key: 'export.formatCsv', Icon: FileSpreadsheet },
                { id: 'stl', ext: '.STL', key: 'export.formatStl', Icon: Printer },
                { id: 'obj', ext: '.OBJ', key: 'export.formatObj', Icon: Box },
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
                className="flex items-start gap-2 border border-[#2A2F38] bg-[#141619] px-2.5 py-2 text-left transition-colors hover:border-[#2563EB] disabled:opacity-50"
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
        </div>

        <details className="border border-[#2A2F38] bg-[#0E1013] p-3">
          <summary className="cursor-pointer font-mono-cad text-xs font-semibold text-[#E5E7EB]">
            {translate(language, 'export.guideToggle')}
          </summary>
          <div className="mt-3 space-y-3">
            {guideSections.map((sec) => (
              <div key={sec.title}>
                <h2 className="font-mono-cad text-xs font-semibold text-[#93C5FD]">
                  {sec.title}
                </h2>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#9CA3AF]">
                  {sec.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      </div>
    </dialog>
  );
}
