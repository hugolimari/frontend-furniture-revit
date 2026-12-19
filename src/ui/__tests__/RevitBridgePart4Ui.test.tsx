// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { estanteriaTemplate } from '../../core';
import { createDefaultBridgeConfig } from '../../services/revitBridge';
import { buildDefaultParams } from '../../services/storage';
import { ExportModal } from '../ExportModal';
import { TopBar } from '../TopBar';

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  proto?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Next Level Part 4 UI: Direct Revit Bridge indicator, config & 1-click send', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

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

  it('renders discreet Revit Bridge status indicator in TopBar for offline and connected states', () => {
    const onOpenBridge = vi.fn();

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
          bridgeStatus="offline"
          onOpenBridge={onOpenBridge}
        />
      );
    });

    const indicator = container.querySelector(
      '[data-testid="topbar-bridge-indicator"]'
    ) as HTMLButtonElement;
    expect(indicator).not.toBeNull();
    expect(indicator.getAttribute('data-bridge-status')).toBe('offline');
    expect(indicator.textContent).toContain('Enviar a Revit');

    act(() => {
      indicator.click();
    });
    expect(onOpenBridge).toHaveBeenCalledTimes(1);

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
          bridgeStatus="connected"
          bridgeRevitVersion="2026"
          onOpenBridge={onOpenBridge}
        />
      );
    });

    expect(indicator.getAttribute('data-bridge-status')).toBe('connected');
    expect(indicator.textContent).toContain('Revit 2026');
  });

  it('configures bridge port/token, connects, triggers 1-click send, and shows structured feedback while preserving .py export', () => {
    const { resolved } = estanteriaTemplate.resolveParams(buildDefaultParams(estanteriaTemplate));
    const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = estanteriaTemplate.buildModel(resolved, mats);

    const onChangeBridgeConfig = vi.fn();
    const onCheckBridge = vi.fn();
    const onSendToRevit = vi.fn();

    const cfg = {
      ...createDefaultBridgeConfig(),
      token: 'session_token_1234567890',
    };

    act(() => {
      root.render(
        <ExportModal
          isOpen={true}
          onClose={() => {}}
          model={model}
          language="es"
          bridgeConfig={cfg}
          bridgeStatus="connected"
          bridgeHealth={{
            ok: true,
            service: 'mueblegen-revit-bridge',
            protocolVersion: 1,
            bridgeVersion: '1.0.0',
            revitVersion: '2026',
            activeDocumentType: 'family',
            activeDocumentTitle: 'Estanteria.rfa',
            supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
            authRequired: true,
            authenticated: true,
          }}
          bridgeLastResult={{
            ok: true,
            response: {
              ok: true,
              protocolVersion: 1,
              action: 'generate_active_rfa',
              message: 'Familia generada en el documento .rfa activo.',
              summary: {
                solids: 14,
                materialParams: 2,
                referencePlanes: 5,
                symbolicLines: 1,
                mepConnectors: 0,
                familyTypes: 1,
                sharedParams: 0,
              },
            },
          }}
          initialBridgeSettingsOpen={true}
          onChangeBridgeConfig={onChangeBridgeConfig}
          onCheckBridge={onCheckBridge}
          onSendToRevit={onSendToRevit}
        />
      );
    });

    const badge = container.querySelector('[data-testid="bridge-status-badge"]');
    expect(badge?.textContent).toContain('Conectado');
    expect(badge?.textContent).toContain('Revit 2026');
    expect(badge?.textContent).toContain('Familia .rfa');

    // Port & token inputs
    const portInput = container.querySelector('#bridge-port') as HTMLInputElement;
    const tokenInput = container.querySelector('#bridge-token') as HTMLInputElement;
    act(() => {
      setNativeInputValue(portInput, '49500');
    });
    act(() => {
      portInput.focus();
      portInput.blur();
      setNativeInputValue(tokenInput, 'new_session_token_abcdef');
    });
    expect(onChangeBridgeConfig).toHaveBeenCalledWith({ port: 49500 });
    expect(onChangeBridgeConfig).toHaveBeenCalledWith({ token: 'new_session_token_abcdef' });

    // Check & Send buttons
    const checkBtn = container.querySelector('[data-testid="bridge-check-btn"]') as HTMLButtonElement;
    const sendBtn = container.querySelector('[data-testid="bridge-send-btn"]') as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(false);
    act(() => {
      checkBtn.click();
      sendBtn.click();
    });
    expect(onCheckBridge).toHaveBeenCalledTimes(1);
    expect(onSendToRevit).toHaveBeenCalledTimes(1);

    // Feedback banner & traditional .py download intact
    const banner = container.querySelector('[data-testid="bridge-result-banner"]');
    expect(banner?.textContent).toContain('Familia generada en el documento .rfa activo.');
    expect(banner?.textContent).toContain('14 sólidos');
    expect(container.textContent).toContain('Descargar .py');
  });

  it('shows guided connector download when offline and 1-click Pair with Revit button when unauthorized', () => {
    const { resolved } = estanteriaTemplate.resolveParams(buildDefaultParams(estanteriaTemplate));
    const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
    const model = estanteriaTemplate.buildModel(resolved, mats);
    const onPairBridge = vi.fn();

    act(() => {
      root.render(
        <ExportModal
          isOpen={true}
          onClose={() => {}}
          model={model}
          language="es"
          bridgeConfig={createDefaultBridgeConfig()}
          bridgeStatus="offline"
          onPairBridge={onPairBridge}
        />
      );
    });

    const downloadLink = container.querySelector(
      '[data-testid="bridge-download-connector"]'
    ) as HTMLAnchorElement;
    expect(downloadLink).not.toBeNull();
    expect(downloadLink.getAttribute('href')).toContain('KubicBIM-Revit-Bridge.zip');

    act(() => {
      root.render(
        <ExportModal
          isOpen={true}
          onClose={() => {}}
          model={model}
          language="es"
          bridgeConfig={createDefaultBridgeConfig()}
          bridgeStatus="unauthorized"
          bridgeHealth={{
            ok: true,
            service: 'mueblegen-revit-bridge',
            protocolVersion: 1,
            bridgeVersion: '1.1.0',
            supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
            authRequired: true,
            authenticated: false,
            pairingSupported: true,
          }}
          onPairBridge={onPairBridge}
        />
      );
    });

    const pairBtn = container.querySelector('[data-testid="bridge-pair-btn"]') as HTMLButtonElement;
    expect(pairBtn).not.toBeNull();
    act(() => {
      pairBtn.click();
    });
    expect(onPairBridge).toHaveBeenCalledTimes(1);
  });
});
