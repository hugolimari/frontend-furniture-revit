import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { compileRevit2027, Language, ModelIR } from '../core';
import { RFT_GUIDE } from '../i18n/rftGuide';
import { translate } from '../i18n/strings';
import { copyTextToClipboard, downloadPythonFile } from '../services/exporter';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: ModelIR;
  language: Language;
}

export function ExportModal({ isOpen, onClose, model, language }: ExportModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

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

  const byteLength = compileResult.script.length;
  const guideSections = RFT_GUIDE[language];

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby="export-modal-title"
      onClose={onClose}
      className="m-auto max-h-[88vh] w-[min(860px,94vw)] border border-[#2A2F38] bg-[#141619] p-0 text-[#E5E7EB]"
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
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2A2F38] bg-[#0E1013] px-3 py-2">
              <div className="flex items-center gap-4 font-mono-cad text-xs text-[#9CA3AF]">
                <span>
                  {translate(language, 'export.primitivesCount')}: {model.primitives.length}
                </span>
                <span>
                  {translate(language, 'export.bytes')}: {(byteLength / 1024).toFixed(1)} KB
                </span>
                <span>{model.category}</span>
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

            {copyState === 'failed' && (
              <p className="font-mono-cad text-xs text-[#FCA5A5]">
                {translate(language, 'export.copyFailed')}
              </p>
            )}

            <pre className="font-mono-cad max-h-56 overflow-auto border border-[#2A2F38] bg-[#0E1013] p-3 text-[11px] leading-relaxed text-[#D1D5DB]">
              {compileResult.script}
            </pre>
          </>
        )}

        <details className="border border-[#2A2F38] bg-[#0E1013] p-3" open>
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
