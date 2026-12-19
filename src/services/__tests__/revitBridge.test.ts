import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  estanteriaTemplate,
  REVIT_BRIDGE_PROTOCOL_HEADER,
  REVIT_BRIDGE_SERVICE_ID,
  REVIT_BRIDGE_TOKEN_HEADER,
} from '../../core';
import {
  BRIDGE_CONFIG_STORAGE_KEY,
  BRIDGE_TOKEN_SESSION_KEY,
  checkBridgeHealth,
  consumeBridgePairFromLocation,
  createDefaultBridgeConfig,
  discoverLocalBridge,
  loadBridgeConfig,
  requestBridgePairing,
  saveBridgeConfig,
  sendModelToRevit,
} from '../revitBridge';
import { buildDefaultParams } from '../storage';

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function makeSampleModel() {
  const raw = buildDefaultParams(estanteriaTemplate);
  const { resolved } = estanteriaTemplate.resolveParams(raw);
  const mats = Object.fromEntries(estanteriaTemplate.defaultMaterials.map((m) => [m.id, m]));
  return estanteriaTemplate.buildModel(resolved, mats);
}

describe('revitBridge local HTTP client service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to offline (autoConnect=false) and stores session token only in sessionStorage', () => {
    const local = makeMemoryStorage();
    const session = makeMemoryStorage();

    const initial = loadBridgeConfig(local, session);
    expect(initial.autoConnect).toBe(false);
    expect(initial.port).toBe(48621);
    expect(initial.token).toBe('');

    const updated = {
      ...initial,
      autoConnect: true,
      port: 49200,
      token: 'secret_session_token_9999',
      defaultAction: 'create_and_load_rvt' as const,
      rftPath: 'C:\\Templates\\Metric Furniture.rft',
    };
    expect(saveBridgeConfig(updated, local, session)).toBe(true);

    // Token must NEVER be persisted in localStorage
    const rawLocal = local.getItem(BRIDGE_CONFIG_STORAGE_KEY) ?? '';
    expect(rawLocal).not.toContain('secret_session_token_9999');
    expect(session.getItem(BRIDGE_TOKEN_SESSION_KEY)).toBe('secret_session_token_9999');

    const reloaded = loadBridgeConfig(local, session);
    expect(reloaded.port).toBe(49200);
    expect(reloaded.token).toBe('secret_session_token_9999');
    expect(reloaded.defaultAction).toBe('create_and_load_rvt');
  });

  it('handles unreachable bridge silently without logging console errors', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const failingFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const res = await checkBridgeHealth(
      { port: 48621, token: 'valid_token_123456' },
      { fetchImpl: failingFetch as unknown as typeof fetch }
    );

    expect(res.status).toBe('offline');
    expect(res.errorCode).toBe('BRIDGE_UNREACHABLE');
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    expect(consoleWarnSpy).not.toHaveBeenCalled();
  });

  it('distinguishes connected, unauthorized, and CORS-rejected health responses', async () => {
    const connectedFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          service: REVIT_BRIDGE_SERVICE_ID,
          protocolVersion: 1,
          bridgeVersion: '1.0.0',
          revitVersion: '2027',
          activeDocumentType: 'family',
          activeDocumentTitle: 'Estanteria.rfa',
          supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
          authRequired: true,
          authenticated: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const resOk = await checkBridgeHealth(
      { port: 48621, token: 'valid_token_123456' },
      { fetchImpl: connectedFetch as unknown as typeof fetch }
    );
    expect(resOk.status).toBe('connected');
    expect(resOk.health?.revitVersion).toBe('2027');
    expect(connectedFetch).toHaveBeenCalledWith(
      'http://127.0.0.1:48621/api/v1/health',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          [REVIT_BRIDGE_PROTOCOL_HEADER]: '1',
          [REVIT_BRIDGE_TOKEN_HEADER]: 'valid_token_123456',
        }),
      })
    );

    const unauthFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          service: REVIT_BRIDGE_SERVICE_ID,
          protocolVersion: 1,
          bridgeVersion: '1.0.0',
          supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
          authRequired: true,
          authenticated: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const resUnauth = await checkBridgeHealth(
      { port: 48621, token: '' },
      { fetchImpl: unauthFetch as unknown as typeof fetch }
    );
    expect(resUnauth.status).toBe('unauthorized');

    const corsFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ ok: false, protocolVersion: 1, code: 'ORIGIN_FORBIDDEN', message: 'Origin blocked' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      )
    );
    const resCors = await checkBridgeHealth(
      { port: 48621, token: 'valid_token_123456' },
      { fetchImpl: corsFetch as unknown as typeof fetch }
    );
    expect(resCors.status).toBe('error');
    expect(resCors.errorCode).toBe('ORIGIN_FORBIDDEN');
  });

  it('validates token and ModelIR client-side before performing any network request', async () => {
    const fetchSpy = vi.fn();
    const model = makeSampleModel();

    // Missing/short token rejected locally
    const noTok = await sendModelToRevit(
      model,
      { ...createDefaultBridgeConfig(), token: '123' },
      'generate_active_rfa',
      { fetchImpl: fetchSpy as unknown as typeof fetch }
    );
    expect(noTok.ok).toBe(false);
    expect(noTok.errorCode).toBe('INVALID_TOKEN');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Invalid .rft extension rejected locally
    const badRft = await sendModelToRevit(
      model,
      {
        ...createDefaultBridgeConfig(),
        token: 'valid_session_token_123456',
        defaultAction: 'create_and_load_rvt',
        rftPath: 'C:\\Temp\\not_a_template.py',
      },
      undefined,
      { fetchImpl: fetchSpy as unknown as typeof fetch }
    );
    expect(badRft.ok).toBe(false);
    expect(badRft.errorCode).toBe('INVALID_RFT_EXTENSION');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends strict JSON ModelIR over 127.0.0.1 and parses structured summary response', async () => {
    const model = makeSampleModel();
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          protocolVersion: 1,
          requestId: 'mg_fixed_req',
          action: 'create_and_load_rvt',
          message: 'Familia creada y cargada en .rvt',
          summary: {
            solids: model.primitives.length,
            materialParams: model.materials.length,
            referencePlanes: 5,
            symbolicLines: model.symbolicLines?.length ?? 0,
            mepConnectors: 0,
            familyTypes: 1,
            sharedParams: 0,
            savedRfaPath: 'C:\\BIM\\Estanteria.rfa',
            loadedIntoProject: true,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const cfg = {
      ...createDefaultBridgeConfig(),
      port: 48621,
      token: 'valid_session_token_123456',
      defaultAction: 'create_and_load_rvt' as const,
      rftPath: 'C:\\Templates\\Metric Furniture.rft',
      saveDirectory: 'C:\\BIM',
      overwriteExisting: true,
    };

    const res = await sendModelToRevit(model, cfg, undefined, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      requestId: 'mg_fixed_req',
    });

    expect(res.ok).toBe(true);
    expect(res.response?.summary?.loadedIntoProject).toBe(true);
    expect(res.response?.summary?.savedRfaPath).toBe('C:\\BIM\\Estanteria.rfa');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:48621/api/v1/send');
    expect(init.method).toBe('POST');
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.protocolVersion).toBe(1);
    expect(sentBody.action).toBe('create_and_load_rvt');
    expect(sentBody.model.templateId).toBe('estanteria');
    expect(sentBody.options.rftPath).toBe('C:\\Templates\\Metric Furniture.rft');
    expect(sentBody.python).toBeUndefined();
    expect(sentBody.script).toBeUndefined();
  });

  it('supports 1-click pairing, auto port discovery, and strips #bridge-pair from browser URL', async () => {
    const pairFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          protocolVersion: 1,
          token: 'auto_paired_token_abcdef123456',
          pairingCode: '123456',
          bridgeVersion: '1.1.0',
          revitVersion: '2027',
          activeDocumentType: 'project',
          activeDocumentTitle: 'Demo.rvt',
          detectedRftPath: 'C:\\Templates\\Mobiliario metrico.rft',
          message: 'Paired with Revit successfully.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const pairRes = await requestBridgePairing(48621, {
      pairingCode: '123456',
      fetchImpl: pairFetch as unknown as typeof fetch,
    });
    expect(pairRes.ok).toBe(true);
    expect(pairRes.token).toBe('auto_paired_token_abcdef123456');
    expect(pairRes.health?.activeDocumentType).toBe('project');

    // Auto-discovery falls back to 48622 when 48621 is offline
    const scanFetch = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes(':48622/')) {
        return new Response(
          JSON.stringify({
            ok: true,
            service: REVIT_BRIDGE_SERVICE_ID,
            protocolVersion: 1,
            bridgeVersion: '1.1.0',
            supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
            authRequired: true,
            authenticated: false,
            pairingSupported: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new TypeError('Connection refused');
    });
    const disc = await discoverLocalBridge(
      { port: 48621, token: '' },
      { fetchImpl: scanFetch as unknown as typeof fetch }
    );
    expect(disc.port).toBe(48622);
    expect(disc.status).toBe('unauthorized');

    // Consume #bridge-pair and immediately scrub history
    const replaceState = vi.fn();
    const consumed = consumeBridgePairFromLocation(
      { hash: '#bridge-pair=tok_from_revit_999&port=48623', pathname: '/studio', search: '' },
      { replaceState }
    );
    expect(consumed).toEqual({ token: 'tok_from_revit_999', port: 48623 });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/studio');
  });
});
