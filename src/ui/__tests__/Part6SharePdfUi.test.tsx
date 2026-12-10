// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closetVestidorTemplate, estanteriaTemplate, Language } from '../../core';
import * as exporterService from '../../services/exporter';
import { createDefaultCuttingStudioState } from '../../services/nestingStorage';
import {
  createDefaultPdfTitleBlock,
  PdfTitleBlockConfig,
} from '../../services/pdfDossierStorage';
import { buildDefaultParams } from '../../services/storage';
import { ExportModal } from '../ExportModal';
import { TopBar } from '../TopBar';

function setNativeInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    input instanceof HTMLTextAreaElement
      ? Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')
      : Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function PdfExportHarness({
  language = 'es',
  onCapture3DSnapshot,
}: {
  language?: Language;
  onCapture3DSnapshot?: () => { dataUrl: string; width: number; height: number } | null;
}) {
  const [titleBlock, setTitleBlock] = useState<PdfTitleBlockConfig>(() =>
    createDefaultPdfTitleBlock()
  );
  const raw = {
    ...buildDefaultParams(closetVestidorTemplate),
    Mostrar_Puertas: true,
  };
  const { resolved } = closetVestidorTemplate.resolveParams(raw);
  const mats = Object.fromEntries(closetVestidorTemplate.defaultMaterials.map((m) => [m.id, m]));
  const model = closetVestidorTemplate.buildModel(resolved, mats);

  return (
    <ExportModal
      isOpen={true}
      onClose={() => {}}
      model={model}
      resolvedParams={resolved}
      language={language}
      unitMode="m"
      cuttingState={createDefaultCuttingStudioState()}
      pdfTitleBlock={titleBlock}
      onChangePdfTitleBlock={(patch) => setTitleBlock((prev) => ({ ...prev, ...patch }))}
      onResetPdfTitleBlock={() => setTitleBlock(createDefaultPdfTitleBlock())}
      onCapture3DSnapshot={onCapture3DSnapshot}
    />
  );
}

describe('Next Level Part 6 UI: Shareable URL Copy Button & Multi-Page PDF Dossier Modal Card', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders TopBar "Copiar enlace" / "Copy link" button with live status region and never disables on copied feedback', () => {
    const onCopyShareLink = vi.fn();

    act(() => {
      root.render(
        <TopBar
          templates={[estanteriaTemplate]}
          activeTemplateId={estanteriaTemplate.id}
          onSelectTemplate={() => {}}
          viewMode="iso"
          onSelectViewMode={() => {}}
          onFitView={() => {}}
          unitMode="m"
          onChangeUnitMode={() => {}}
          language="es"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onCopyShareLink={onCopyShareLink}
          shareCopyState="idle"
          shareAnnouncement=""
        />
      );
    });

    const btn = container.querySelector('[data-testid="topbar-share-link-btn"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    expect(btn.textContent).toContain('Copiar enlace');
    expect(btn.disabled).toBe(false);

    act(() => {
      btn.click();
    });
    expect(onCopyShareLink).toHaveBeenCalledTimes(1);

    // Rerender in copied state (ES) and verify live region is outside button and button stays enabled
    act(() => {
      root.render(
        <TopBar
          templates={[estanteriaTemplate]}
          activeTemplateId={estanteriaTemplate.id}
          onSelectTemplate={() => {}}
          viewMode="iso"
          onSelectViewMode={() => {}}
          onFitView={() => {}}
          unitMode="m"
          onChangeUnitMode={() => {}}
          language="es"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onCopyShareLink={onCopyShareLink}
          shareCopyState="copied"
          shareAnnouncement="Enlace copiado"
        />
      );
    });

    expect(btn.textContent).toContain('Enlace copiado');
    expect(btn.disabled).toBe(false);
    const liveStatus = btn.nextElementSibling as HTMLElement;
    expect(liveStatus?.getAttribute('role')).toBe('status');
    expect(liveStatus?.textContent).toBe('Enlace copiado');

    // Bilingual EN label check
    act(() => {
      root.render(
        <TopBar
          templates={[estanteriaTemplate]}
          activeTemplateId={estanteriaTemplate.id}
          onSelectTemplate={() => {}}
          viewMode="iso"
          onSelectViewMode={() => {}}
          onFitView={() => {}}
          unitMode="m"
          onChangeUnitMode={() => {}}
          language="en"
          onChangeLanguage={() => {}}
          isInspectorOpen={true}
          onToggleInspector={() => {}}
          onResetTemplate={() => {}}
          onImportJsonFile={() => {}}
          onExportJson={() => {}}
          onOpenExport={() => {}}
          onCopyShareLink={onCopyShareLink}
          shareCopyState="idle"
        />
      );
    });
    expect(btn.textContent).toContain('Copy link');
  });

  it('configures title block fields in ExportModal and lazy-loads multi-page PDF dossier export in ES and EN', async () => {
    const downloadBinarySpy = vi
      .spyOn(exporterService, 'downloadBinaryFile')
      .mockImplementation(() => {});
    const captureSpy = vi.fn(() => null);

    act(() => {
      root.render(<PdfExportHarness language="es" onCapture3DSnapshot={captureSpy} />);
    });

    const card = container.querySelector('[data-testid="pdf-dossier-card"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain('Ficha Técnica / Dossier PDF Multipágina');

    // Expand configurable title block panel
    const toggleBtn = container.querySelector(
      '[data-testid="pdf-titleblock-toggle"]'
    ) as HTMLButtonElement;
    act(() => {
      toggleBtn.click();
    });
    expect(container.querySelector('[data-testid="pdf-titleblock-panel"]')).not.toBeNull();

    // Edit studio, project, code, and notes
    act(() => {
      setNativeInputValue(
        container.querySelector('#pdf-studio-name') as HTMLInputElement,
        'Estudio Taller Sur'
      );
      setNativeInputValue(
        container.querySelector('#pdf-project-name') as HTMLInputElement,
        'Casa Roble'
      );
      setNativeInputValue(
        container.querySelector('#pdf-furniture-code') as HTMLInputElement,
        'CL-04'
      );
      setNativeInputValue(
        container.querySelector('#pdf-notes') as HTMLTextAreaElement,
        'Acabado mate con bisagras cierre suave.'
      );
    });

    // Click download PDF dossier (triggers dynamic import('../services/pdfDossier'))
    const downloadBtn = container.querySelector(
      '[data-testid="export-pdf-dossier-btn"]'
    ) as HTMLButtonElement;
    await act(async () => {
      downloadBtn.click();
      await vi.waitFor(
        () => {
          expect(downloadBinarySpy).toHaveBeenCalledTimes(1);
        },
        { timeout: 5000 }
      );
      await new Promise((r) => setTimeout(r, 10));
    });

    expect(
      container.querySelector('[data-testid="pdf-dossier-status"]')?.textContent
    ).toMatch(/Ficha Técnica PDF generada \(\d+ páginas\)\./);

    expect(captureSpy).toHaveBeenCalledTimes(1);
    const [filename, mime, bytes] = downloadBinarySpy.mock.calls[0];
    expect(filename).toBe('closet_vestidor_ficha_tecnica.pdf');
    expect(mime).toBe('application/pdf');
    expect(bytes).toBeInstanceOf(Uint8Array);
    const header = new TextDecoder('latin1').decode((bytes as Uint8Array).subarray(0, 8));
    expect(header.startsWith('%PDF-')).toBe(true);

    // Reset title block restores default studio name
    const resetBtn = container.querySelector(
      '[data-testid="pdf-titleblock-reset-btn"]'
    ) as HTMLButtonElement;
    act(() => {
      resetBtn.click();
    });
    expect((container.querySelector('#pdf-studio-name') as HTMLInputElement).value).toBe(
      'MuebleGen Studio'
    );

    // Bilingual EN check
    act(() => {
      root.render(<PdfExportHarness language="en" onCapture3DSnapshot={captureSpy} />);
    });
    expect(container.querySelector('[data-testid="pdf-dossier-card"]')?.textContent).toContain(
      'Multi-Page Technical Dossier (PDF)'
    );
  });
});
