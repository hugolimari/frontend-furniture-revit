import { GeometryValidationError, hasForbiddenRevitChars, validateModelIR } from '../geometry/sanitizer';
import { ModelIR } from '../types';

export const REVIT_BRIDGE_PROTOCOL_VERSION = 1 as const;
export const REVIT_BRIDGE_SERVICE_ID = 'mueblegen-revit-bridge' as const;
export const REVIT_BRIDGE_DEFAULT_HOST = '127.0.0.1' as const;
export const REVIT_BRIDGE_DEFAULT_PORT = 48621;
export const REVIT_BRIDGE_MIN_PORT = 1024;
export const REVIT_BRIDGE_MAX_PORT = 65535;
export const REVIT_BRIDGE_MAX_PAYLOAD_BYTES = 2 * 1024 * 1024;
export const REVIT_BRIDGE_TOKEN_HEADER = 'X-MuebleGen-Token' as const;
export const REVIT_BRIDGE_PROTOCOL_HEADER = 'X-MuebleGen-Protocol' as const;

export type BridgeAction = 'generate_active_rfa' | 'create_and_load_rvt';
export type BridgeActiveDocumentType = 'family' | 'project' | 'none';

export const VALID_BRIDGE_ACTIONS: ReadonlyArray<BridgeAction> = [
  'generate_active_rfa',
  'create_and_load_rvt',
];

export interface BridgeSendOptions {
  rftPath?: string;
  saveDirectory?: string;
  familyFileName?: string;
  overwriteExisting?: boolean;
  overwriteParameterValues?: boolean;
  replaceExistingForms?: boolean;
}

export interface BridgeSendRequestV1 {
  protocolVersion: typeof REVIT_BRIDGE_PROTOCOL_VERSION;
  requestId: string;
  action: BridgeAction;
  model: ModelIR;
  options?: BridgeSendOptions;
}

export interface BridgeHealthResponseV1 {
  ok: boolean;
  service: typeof REVIT_BRIDGE_SERVICE_ID;
  protocolVersion: typeof REVIT_BRIDGE_PROTOCOL_VERSION;
  bridgeVersion: string;
  revitVersion?: string;
  activeDocumentType?: BridgeActiveDocumentType;
  activeDocumentTitle?: string;
  supportedActions: BridgeAction[];
  authRequired: boolean;
  authenticated: boolean;
  configuredRftPath?: string;
  configuredSaveDir?: string;
}

export interface BridgeExecutionSummaryV1 {
  solids: number;
  materialParams: number;
  referencePlanes: number;
  symbolicLines: number;
  mepConnectors: number;
  familyTypes: number;
  sharedParams: number;
  savedRfaPath?: string;
  loadedIntoProject?: boolean;
  familyName?: string;
}

export interface BridgeSendResponseV1 {
  ok: boolean;
  protocolVersion: typeof REVIT_BRIDGE_PROTOCOL_VERSION;
  requestId?: string;
  action?: BridgeAction;
  message: string;
  code?: string;
  summary?: BridgeExecutionSummaryV1;
}

const TOKEN_ASCII_REGEX = /^[\x21-\x7e]{8,128}$/;
const REQUEST_ID_REGEX = /^[A-Za-z0-9_-]{4,64}$/;
const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;

export function isValidBridgePort(port: unknown): port is number {
  return (
    typeof port === 'number' &&
    Number.isInteger(port) &&
    port >= REVIT_BRIDGE_MIN_PORT &&
    port <= REVIT_BRIDGE_MAX_PORT
  );
}

export function sanitizeBridgePort(port: unknown): number {
  if (typeof port === 'number' && Number.isFinite(port)) {
    const rounded = Math.round(port);
    if (isValidBridgePort(rounded)) {
      return rounded;
    }
  }
  if (typeof port === 'string' && /^\d+$/.test(port.trim())) {
    const parsed = Number.parseInt(port.trim(), 10);
    if (isValidBridgePort(parsed)) {
      return parsed;
    }
  }
  return REVIT_BRIDGE_DEFAULT_PORT;
}

export function isValidBridgeToken(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_ASCII_REGEX.test(token.trim());
}

export function isValidBridgeAction(action: unknown): action is BridgeAction {
  return action === 'generate_active_rfa' || action === 'create_and_load_rvt';
}

/**
 * Strictly constructs a loopback-only URL (`127.0.0.1`) so the client
 * can never be redirected to a remote host via port/config tampering.
 */
export function buildBridgeBaseUrl(port: number): string {
  if (!isValidBridgePort(port)) {
    throw new GeometryValidationError(
      'bridgePort',
      'INVALID_BRIDGE_PORT',
      `Invalid local bridge port "${String(port)}": expected integer in [${REVIT_BRIDGE_MIN_PORT}, ${REVIT_BRIDGE_MAX_PORT}]`
    );
  }
  return `http://${REVIT_BRIDGE_DEFAULT_HOST}:${port}`;
}

export function measureUtf8ByteLength(input: string): number {
  let bytes = 0;
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code < 0x10000) {
      bytes += 3;
    } else {
      bytes += 4;
    }
  }
  return bytes;
}

function sanitizeSafeFileName(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 120 ||
    CONTROL_CHAR_REGEX.test(trimmed) ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    hasForbiddenRevitChars(trimmed)
  ) {
    throw new GeometryValidationError(
      'familyFileName',
      'INVALID_FAMILY_FILENAME',
      `Invalid family file name "${raw}": must not contain path separators, "..", control chars, or Revit reserved chars`
    );
  }
  return trimmed.toLowerCase().endsWith('.rfa') ? trimmed.slice(0, -4) : trimmed;
}

function sanitizeLocalPath(raw: string, field: 'rftPath' | 'saveDirectory'): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512 || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new GeometryValidationError(
      field,
      'INVALID_LOCAL_PATH',
      `Invalid ${field}: path contains control characters or exceeds max length`
    );
  }
  if (field === 'rftPath' && !trimmed.toLowerCase().endsWith('.rft')) {
    throw new GeometryValidationError(
      field,
      'INVALID_RFT_EXTENSION',
      `Invalid rftPath "${raw}": expected a .rft Revit family template file`
    );
  }
  return trimmed;
}

function sanitizeBridgeOptions(options?: BridgeSendOptions): BridgeSendOptions | undefined {
  if (!options) return undefined;
  const cleaned: BridgeSendOptions = {};

  if (options.rftPath !== undefined && options.rftPath.trim().length > 0) {
    cleaned.rftPath = sanitizeLocalPath(options.rftPath, 'rftPath');
  }
  if (options.saveDirectory !== undefined && options.saveDirectory.trim().length > 0) {
    cleaned.saveDirectory = sanitizeLocalPath(options.saveDirectory, 'saveDirectory');
  }
  if (options.familyFileName !== undefined && options.familyFileName.trim().length > 0) {
    cleaned.familyFileName = sanitizeSafeFileName(options.familyFileName);
  }
  if (typeof options.overwriteExisting === 'boolean') {
    cleaned.overwriteExisting = options.overwriteExisting;
  }
  if (typeof options.overwriteParameterValues === 'boolean') {
    cleaned.overwriteParameterValues = options.overwriteParameterValues;
  }
  if (typeof options.replaceExistingForms === 'boolean') {
    cleaned.replaceExistingForms = options.replaceExistingForms;
  }

  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/**
 * Builds a schema-validated, zero-RCE JSON ModelIR request envelope for the local Revit bridge.
 * Never embeds executable code; only validated declarative geometry and BIM metadata.
 */
export function buildBridgeSendRequest(
  model: ModelIR,
  action: BridgeAction,
  options?: BridgeSendOptions,
  requestId = 'mg_req_default'
): BridgeSendRequestV1 {
  if (!isValidBridgeAction(action)) {
    throw new GeometryValidationError(
      'action',
      'INVALID_BRIDGE_ACTION',
      `Unsupported bridge action "${String(action)}"`
    );
  }

  const trimmedReqId = requestId.trim();
  if (!REQUEST_ID_REGEX.test(trimmedReqId)) {
    throw new GeometryValidationError(
      'requestId',
      'INVALID_REQUEST_ID',
      `Invalid bridge requestId "${requestId}"`
    );
  }

  const validated = validateModelIR(model);
  const rawTypeName = validated.typeName.trim();
  if (!rawTypeName || hasForbiddenRevitChars(rawTypeName)) {
    throw new GeometryValidationError(
      'typeName',
      'INVALID_TYPE_NAME',
      `Invalid Revit typeName "${rawTypeName}"`
    );
  }

  for (const mat of validated.materials) {
    if (!mat.revitName.trim() || hasForbiddenRevitChars(mat.revitName)) {
      throw new GeometryValidationError(
        mat.id,
        'INVALID_MATERIAL_NAME',
        `Invalid Revit material name "${mat.revitName}"`
      );
    }
  }

  if (validated.typeVariants && validated.typeVariants.length > 0) {
    const primaryLower = rawTypeName.toLowerCase();
    for (const variant of validated.typeVariants) {
      if (variant.typeName.trim().toLowerCase() === primaryLower) {
        throw new GeometryValidationError(
          variant.id,
          'DUPLICATE_TYPE_NAME',
          `Type variant "${variant.typeName}" collides with primary typeName "${rawTypeName}"`
        );
      }
    }
  }

  const spPath = validated.sharedParameters?.filePath?.trim() ?? '';
  const cleanModel: ModelIR = {
    ...validated,
    typeName: rawTypeName,
    originMode: validated.originMode ?? 'corner',
    ...(spPath
      ? {
          sharedParameters: {
            filePath: spPath,
            bindInfoParams: validated.sharedParameters?.bindInfoParams ?? true,
          },
        }
      : {}),
  };
  if (!spPath) {
    delete cleanModel.sharedParameters;
  }

  const cleanOptions = sanitizeBridgeOptions(options);
  const envelope: BridgeSendRequestV1 = {
    protocolVersion: REVIT_BRIDGE_PROTOCOL_VERSION,
    requestId: trimmedReqId,
    action,
    model: cleanModel,
    ...(cleanOptions ? { options: cleanOptions } : {}),
  };

  const payloadBytes = measureUtf8ByteLength(JSON.stringify(envelope));
  if (payloadBytes > REVIT_BRIDGE_MAX_PAYLOAD_BYTES) {
    throw new GeometryValidationError(
      'payload',
      'PAYLOAD_TOO_LARGE',
      `Bridge JSON payload (${payloadBytes} bytes) exceeds maximum limit (${REVIT_BRIDGE_MAX_PAYLOAD_BYTES} bytes)`
    );
  }

  return envelope;
}

export function parseBridgeHealthResponse(raw: unknown): BridgeHealthResponseV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.service !== REVIT_BRIDGE_SERVICE_ID ||
    obj.protocolVersion !== REVIT_BRIDGE_PROTOCOL_VERSION ||
    typeof obj.ok !== 'boolean' ||
    typeof obj.bridgeVersion !== 'string'
  ) {
    return null;
  }

  const supportedActions: BridgeAction[] = Array.isArray(obj.supportedActions)
    ? obj.supportedActions.filter((a): a is BridgeAction => isValidBridgeAction(a))
    : [...VALID_BRIDGE_ACTIONS];

  const activeDocumentType: BridgeActiveDocumentType | undefined =
    obj.activeDocumentType === 'family' ||
    obj.activeDocumentType === 'project' ||
    obj.activeDocumentType === 'none'
      ? obj.activeDocumentType
      : undefined;

  return {
    ok: obj.ok,
    service: REVIT_BRIDGE_SERVICE_ID,
    protocolVersion: REVIT_BRIDGE_PROTOCOL_VERSION,
    bridgeVersion: obj.bridgeVersion,
    ...(typeof obj.revitVersion === 'string' && obj.revitVersion.trim()
      ? { revitVersion: obj.revitVersion.trim() }
      : {}),
    ...(activeDocumentType ? { activeDocumentType } : {}),
    ...(typeof obj.activeDocumentTitle === 'string' && obj.activeDocumentTitle.trim()
      ? { activeDocumentTitle: obj.activeDocumentTitle.trim() }
      : {}),
    supportedActions,
    authRequired: typeof obj.authRequired === 'boolean' ? obj.authRequired : true,
    authenticated: typeof obj.authenticated === 'boolean' ? obj.authenticated : false,
    ...(typeof obj.configuredRftPath === 'string' && obj.configuredRftPath.trim()
      ? { configuredRftPath: obj.configuredRftPath.trim() }
      : {}),
    ...(typeof obj.configuredSaveDir === 'string' && obj.configuredSaveDir.trim()
      ? { configuredSaveDir: obj.configuredSaveDir.trim() }
      : {}),
  };
}

function parseSummary(raw: unknown): BridgeExecutionSummaryV1 | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  return {
    solids: num(obj.solids),
    materialParams: num(obj.materialParams),
    referencePlanes: num(obj.referencePlanes),
    symbolicLines: num(obj.symbolicLines),
    mepConnectors: num(obj.mepConnectors),
    familyTypes: num(obj.familyTypes),
    sharedParams: num(obj.sharedParams),
    ...(typeof obj.savedRfaPath === 'string' && obj.savedRfaPath.trim()
      ? { savedRfaPath: obj.savedRfaPath.trim() }
      : {}),
    ...(typeof obj.loadedIntoProject === 'boolean'
      ? { loadedIntoProject: obj.loadedIntoProject }
      : {}),
    ...(typeof obj.familyName === 'string' && obj.familyName.trim()
      ? { familyName: obj.familyName.trim() }
      : {}),
  };
}

export function parseBridgeSendResponse(raw: unknown): BridgeSendResponseV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.protocolVersion !== REVIT_BRIDGE_PROTOCOL_VERSION ||
    typeof obj.ok !== 'boolean' ||
    typeof obj.message !== 'string'
  ) {
    return null;
  }

  const summary = parseSummary(obj.summary);
  return {
    ok: obj.ok,
    protocolVersion: REVIT_BRIDGE_PROTOCOL_VERSION,
    ...(typeof obj.requestId === 'string' ? { requestId: obj.requestId } : {}),
    ...(isValidBridgeAction(obj.action) ? { action: obj.action } : {}),
    message: obj.message,
    ...(typeof obj.code === 'string' ? { code: obj.code } : {}),
    ...(summary ? { summary } : {}),
  };
}
