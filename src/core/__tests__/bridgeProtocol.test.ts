import { describe, expect, it } from 'vitest';
import {
  buildBridgeBaseUrl,
  buildBridgeSendRequest,
  estanteriaTemplate,
  GeometryValidationError,
  isValidBridgePort,
  isValidBridgeToken,
  lavamanosTemplate,
  measureUtf8ByteLength,
  parseBridgeHealthResponse,
  parseBridgePairHash,
  parseBridgePairResponse,
  parseBridgeSendResponse,
  resolveAutoBridgeAction,
  REVIT_BRIDGE_DEFAULT_PORT,
  REVIT_BRIDGE_PROTOCOL_VERSION,
  REVIT_BRIDGE_SERVICE_ID,
  sanitizeBridgePort,
} from '../index';

function buildSampleModel(tpl: typeof estanteriaTemplate) {
  const raw: Record<string, number | boolean | string> = {};
  for (const p of tpl.params) raw[p.id] = p.defaultValue;
  const { resolved } = tpl.resolveParams(raw);
  const mats = Object.fromEntries(tpl.defaultMaterials.map((m) => [m.id, m]));
  return tpl.buildModel(resolved, mats);
}

describe('Revit Bridge pure core protocol (Part 4)', () => {
  it('enforces loopback-only URLs and valid port/token ranges', () => {
    expect(isValidBridgePort(48621)).toBe(true);
    expect(isValidBridgePort(1024)).toBe(true);
    expect(isValidBridgePort(65535)).toBe(true);
    expect(isValidBridgePort(80)).toBe(false);
    expect(isValidBridgePort(70000)).toBe(false);
    expect(isValidBridgePort(48621.5)).toBe(false);

    expect(sanitizeBridgePort('49100')).toBe(49100);
    expect(sanitizeBridgePort('999999')).toBe(REVIT_BRIDGE_DEFAULT_PORT);
    expect(sanitizeBridgePort('not-a-port')).toBe(REVIT_BRIDGE_DEFAULT_PORT);

    expect(buildBridgeBaseUrl(48621)).toBe('http://127.0.0.1:48621');
    expect(() => buildBridgeBaseUrl(80)).toThrow(GeometryValidationError);

    expect(isValidBridgeToken('abcd1234efgh5678')).toBe(true);
    expect(isValidBridgeToken('short')).toBe(false);
    expect(isValidBridgeToken('has space inside')).toBe(false);
    expect(isValidBridgeToken('line\nbreak1234')).toBe(false);
  });

  it('builds validated zero-RCE JSON ModelIR envelopes for both active .rfa and .rft->.rvt actions', () => {
    const model = buildSampleModel(lavamanosTemplate);

    const reqRfa = buildBridgeSendRequest(
      model,
      'generate_active_rfa',
      { replaceExistingForms: true },
      'mg_test_01'
    );
    expect(reqRfa.protocolVersion).toBe(REVIT_BRIDGE_PROTOCOL_VERSION);
    expect(reqRfa.action).toBe('generate_active_rfa');
    expect(reqRfa.model.templateId).toBe('lavamanos');
    expect(reqRfa.model.connectors?.length).toBeGreaterThan(0);
    expect(reqRfa.options?.replaceExistingForms).toBe(true);

    const serialized = JSON.stringify(reqRfa);
    expect(serialized).not.toContain('PAYLOAD_B64');
    expect(serialized).not.toContain('#! python2');
    expect(measureUtf8ByteLength(serialized)).toBeGreaterThan(100);

    const reqRvt = buildBridgeSendRequest(
      model,
      'create_and_load_rvt',
      {
        rftPath: 'C:\\Templates\\Metric Plumbing Fixture.rft',
        saveDirectory: 'C:\\BIM\\Families',
        familyFileName: 'Lavamanos_Pro.rfa',
        overwriteExisting: true,
        overwriteParameterValues: true,
      },
      'mg_test_02'
    );
    expect(reqRvt.action).toBe('create_and_load_rvt');
    expect(reqRvt.options?.familyFileName).toBe('Lavamanos_Pro');
    expect(reqRvt.options?.rftPath).toBe('C:\\Templates\\Metric Plumbing Fixture.rft');
  });

  it('rejects path traversal, invalid .rft extension, and forbidden Revit names', () => {
    const model = buildSampleModel(estanteriaTemplate);

    expect(() =>
      buildBridgeSendRequest(model, 'create_and_load_rvt', {
        familyFileName: '../evil_family',
      })
    ).toThrow(GeometryValidationError);

    expect(() =>
      buildBridgeSendRequest(model, 'create_and_load_rvt', {
        rftPath: 'C:\\Temp\\malicious.py',
      })
    ).toThrow(GeometryValidationError);

    expect(() =>
      buildBridgeSendRequest(
        { ...model, typeName: 'Bad:Name/1' },
        'generate_active_rfa'
      )
    ).toThrow(GeometryValidationError);

    expect(() =>
      buildBridgeSendRequest(
        {
          ...model,
          typeVariants: [{ id: 'v1', typeName: model.typeName }],
        },
        'generate_active_rfa'
      )
    ).toThrow(GeometryValidationError);
  });

  it('parses valid bridge health/send responses and rejects malformed payloads', () => {
    const health = parseBridgeHealthResponse({
      ok: true,
      service: REVIT_BRIDGE_SERVICE_ID,
      protocolVersion: 1,
      bridgeVersion: '1.0.0',
      revitVersion: '2026',
      activeDocumentType: 'family',
      activeDocumentTitle: 'Estanteria.rfa',
      supportedActions: ['generate_active_rfa', 'create_and_load_rvt'],
      authRequired: true,
      authenticated: true,
    });
    expect(health).not.toBeNull();
    expect(health?.revitVersion).toBe('2026');
    expect(health?.activeDocumentType).toBe('family');

    expect(
      parseBridgeHealthResponse({
        ok: true,
        service: 'other-service',
        protocolVersion: 1,
        bridgeVersion: '1.0.0',
      })
    ).toBeNull();

    const sendRes = parseBridgeSendResponse({
      ok: true,
      protocolVersion: 1,
      requestId: 'mg_test_01',
      action: 'create_and_load_rvt',
      message: 'Familia cargada en .rvt',
      summary: {
        solids: 14,
        materialParams: 2,
        referencePlanes: 5,
        symbolicLines: 2,
        mepConnectors: 0,
        familyTypes: 1,
        sharedParams: 0,
        savedRfaPath: 'C:\\BIM\\Estanteria.rfa',
        loadedIntoProject: true,
      },
    });
    expect(sendRes?.ok).toBe(true);
    expect(sendRes?.summary?.loadedIntoProject).toBe(true);
    expect(parseBridgeSendResponse({ ok: true, protocolVersion: 99, message: 'bad' })).toBeNull();
  });

  it('parses pairing responses, #bridge-pair hash fragments, and auto-resolves target actions', () => {
    const pairOk = parseBridgePairResponse({
      ok: true,
      protocolVersion: 1,
      token: 'paired_session_token_9876543210',
      pairingCode: '482910',
      revitVersion: '2027',
      activeDocumentType: 'project',
      activeDocumentTitle: 'Torre.rvt',
      detectedRftPath: 'C:\\Templates\\Mobiliario metrico.rft',
      message: 'Paired',
    });
    expect(pairOk?.ok).toBe(true);
    expect(pairOk?.token).toBe('paired_session_token_9876543210');
    expect(pairOk?.activeDocumentType).toBe('project');

    expect(parseBridgePairHash('#bridge-pair=tok_1234567890&port=48622')).toEqual({
      token: 'tok_1234567890',
      port: 48622,
    });
    expect(parseBridgePairHash('#bridge-pair=tok_1234567890&port=80')).toBeNull();
    expect(parseBridgePairHash('#s=someSharePayload')).toBeNull();

    expect(resolveAutoBridgeAction('family', 'create_and_load_rvt')).toBe('generate_active_rfa');
    expect(resolveAutoBridgeAction('project', 'generate_active_rfa')).toBe('create_and_load_rvt');
    expect(resolveAutoBridgeAction('none', 'generate_active_rfa')).toBe('generate_active_rfa');
  });
});
