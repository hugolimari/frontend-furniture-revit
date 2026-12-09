import { listTemplates } from '../templates/catalog';
import { ModelIR, REVIT_NAME_REGEX } from '../types';

export const SHARED_PARAMETERS_FILENAME = 'MuebleGen_SharedParameters.txt';

// Fixed namespace UUID for MuebleGen RFC-4122 UUIDv5 deterministic shared parameter GUIDs
const MUEBLEGEN_NAMESPACE_BYTES: readonly number[] = [
  0x6f, 0x8a, 0x9c, 0x40, 0x2b, 0x3d, 0x5e, 0x1f, 0x9a, 0x4c, 0x7d, 0x2e, 0x8b, 0x1a, 0x3c, 0x50,
];

export type SharedParamDataType = 'LENGTH' | 'TEXT' | 'YESNO' | 'CURRENCY' | 'NUMBER' | 'URL';

export interface SharedParameterEntry {
  guid: string;
  name: string;
  dataType: SharedParamDataType;
  groupId: number;
  description: string;
}

export interface ExportSharedParametersOptions {
  /** Include every Info_* parameter across all registered catalog templates (default: true when model is omitted). */
  includeAllCatalogParams?: boolean;
  /** Optional additional Info_* or MuebleGen_* length parameter names to include. */
  extraInfoParamNames?: string[];
}

function encodeUtf8Bytes(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

function rotl32(val: number, shift: number): number {
  return ((val << shift) | (val >>> (32 - shift))) >>> 0;
}

/**
 * Pure TypeScript SHA-1 digest (20 bytes) used exclusively for RFC-4122 UUIDv5
 * deterministic Revit Shared Parameter GUID generation.
 */
function sha1Bytes(message: readonly number[]): number[] {
  const bytes = [...message];
  const bitLenHi = Math.floor((bytes.length * 8) / 0x100000000);
  const bitLenLo = (bytes.length * 8) >>> 0;

  bytes.push(0x80);
  while (bytes.length % 64 !== 56) {
    bytes.push(0);
  }
  bytes.push(
    (bitLenHi >>> 24) & 0xff,
    (bitLenHi >>> 16) & 0xff,
    (bitLenHi >>> 8) & 0xff,
    bitLenHi & 0xff,
    (bitLenLo >>> 24) & 0xff,
    (bitLenLo >>> 16) & 0xff,
    (bitLenLo >>> 8) & 0xff,
    bitLenLo & 0xff
  );

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Array<number>(80);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const idx = offset + i * 4;
      w[i] =
        ((bytes[idx] << 24) |
          (bytes[idx + 1] << 16) |
          (bytes[idx + 2] << 8) |
          bytes[idx + 3]) >>>
        0;
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl32(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = ((b & c) | (~b & d)) >>> 0;
        k = 0x5a827999;
      } else if (i < 40) {
        f = (b ^ c ^ d) >>> 0;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = ((b & c) | (b & d) | (c & d)) >>> 0;
        k = 0x8f1bbcdc;
      } else {
        f = (b ^ c ^ d) >>> 0;
        k = 0xca62c1d6;
      }
      const temp = (rotl32(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl32(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out: number[] = [];
  for (const h of [h0, h1, h2, h3, h4]) {
    out.push((h >>> 24) & 0xff, (h >>> 16) & 0xff, (h >>> 8) & 0xff, h & 0xff);
  }
  return out;
}

/**
 * Normalizes a Revit Info_* parameter name into its canonical `MuebleGen_*`
 * Shared Parameter name (e.g. `Info_Ancho_Total` -> `MuebleGen_Info_Ancho_Total`).
 */
export function toSharedParameterName(revitName: string): string {
  const trimmed = revitName.trim();
  if (trimmed.startsWith('MuebleGen_')) {
    return trimmed;
  }
  return `MuebleGen_${trimmed}`;
}

/**
 * Generates a deterministic RFC-4122 UUIDv5 GUID from a canonical `MuebleGen_*`
 * shared parameter name so schedules remain 100% consistent across projects and exports.
 */
export function deterministicSharedParamGuid(paramName: string): string {
  const canonical = toSharedParameterName(paramName);
  const digest = sha1Bytes([...MUEBLEGEN_NAMESPACE_BYTES, ...encodeUtf8Bytes(canonical)]);
  const uuidBytes = digest.slice(0, 16);
  // Set version 5 (0101) and RFC-4122 variant (10xx)
  uuidBytes[6] = (uuidBytes[6] & 0x0f) | 0x50;
  uuidBytes[8] = (uuidBytes[8] & 0x3f) | 0x80;

  const hex = uuidBytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const CORE_BIM_SHARED_PARAMS: ReadonlyArray<{
  name: string;
  dataType: SharedParamDataType;
  description: string;
}> = [
  {
    name: 'MuebleGen_ClassificationCode',
    dataType: 'TEXT',
    description: 'BIM classification code (OmniClass / Uniclass)',
  },
  {
    name: 'MuebleGen_OriginMode',
    dataType: 'TEXT',
    description: 'MuebleGen family insertion point mode (corner / back-center / center)',
  },
  {
    name: 'MuebleGen_TemplateId',
    dataType: 'TEXT',
    description: 'MuebleGen source parametric template identifier',
  },
];

function asciiCompare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Collects deterministic, sorted Shared Parameter definitions for a single ModelIR
 * and/or the entire registered template catalog.
 */
export function collectSharedParameterEntries(
  model?: ModelIR,
  options?: ExportSharedParametersOptions
): SharedParameterEntry[] {
  const includeAll = options?.includeAllCatalogParams ?? model === undefined;
  const map = new Map<string, SharedParameterEntry>();

  for (const coreParam of CORE_BIM_SHARED_PARAMS) {
    map.set(coreParam.name, {
      guid: deterministicSharedParamGuid(coreParam.name),
      name: coreParam.name,
      dataType: coreParam.dataType,
      groupId: 1,
      description: coreParam.description,
    });
  }

  const addInfoParam = (rawRevitName: string) => {
    const trimmed = rawRevitName.trim();
    if (!trimmed || !REVIT_NAME_REGEX.test(trimmed)) return;
    const sharedName = toSharedParameterName(trimmed);
    if (!map.has(sharedName)) {
      map.set(sharedName, {
        guid: deterministicSharedParamGuid(sharedName),
        name: sharedName,
        dataType: 'LENGTH',
        groupId: 1,
        description: `MuebleGen baked dimension (${trimmed})`,
      });
    }
  };

  if (model) {
    for (const ip of model.infoParams) {
      addInfoParam(ip.revitName);
    }
  }

  if (includeAll) {
    for (const tpl of listTemplates()) {
      for (const p of tpl.params) {
        if (p.revitBinding === 'info_length' && p.revitName) {
          addInfoParam(p.revitName);
        }
      }
    }
  }

  if (options?.extraInfoParamNames) {
    for (const extra of options.extraInfoParamNames) {
      addInfoParam(extra);
    }
  }

  return Array.from(map.values()).sort((a, b) => asciiCompare(a.name, b.name));
}

/**
 * Pure generator for Revit-compatible `MuebleGen_SharedParameters.txt` files.
 * Uses deterministic RFC-4122 UUIDv5 GUIDs keyed by `MuebleGen_*` parameter name.
 */
export function exportSharedParametersTxt(
  model?: ModelIR,
  options?: ExportSharedParametersOptions
): string {
  const entries = collectSharedParameterEntries(model, options);
  const lines: string[] = [
    '# This is a Revit shared parameter file.',
    '# Do not edit manually.',
    '*META\tVERSION\tMINVERSION',
    'META\t2\t1',
    '*GROUP\tID\tNAME',
    'GROUP\t1\tMuebleGen',
    '*PARAM\tGUID\tNAME\tDATATYPE\tDATACATEGORY\tGROUP\tVISIBLE\tDESCRIPTION\tUSERMODIFIABLE\tHIDEWHENNOVALUE',
  ];

  for (const entry of entries) {
    const safeDesc = entry.description.replace(/[\t\r\n]+/g, ' ').trim();
    lines.push(
      `PARAM\t${entry.guid}\t${entry.name}\t${entry.dataType}\t\t${entry.groupId}\t1\t${safeDesc}\t1\t0`
    );
  }

  return `${lines.join('\n')}\n`;
}
