import { GeometryValidationError, hasForbiddenRevitChars, validateModelIR } from '../geometry/sanitizer';
import { ModelIR } from '../types';
import { REVIT_2027_KERNEL_BODY, REVIT_2027_KERNEL_PREFIX } from './revitKernelTemplate';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Pure TypeScript UTF-8 to Base64 encoder (no DOM `btoa` or Node `Buffer` dependencies).
 */
export function utf8ToBase64(input: string): string {
  const bytes: number[] = [];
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

  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    out += BASE64_CHARS[b0 >> 2];
    out += BASE64_CHARS[((b0 & 0x03) << 4) | (b1 >> 4)];
    out += hasB1 ? BASE64_CHARS[((b1 & 0x0f) << 2) | (b2 >> 6)] : '=';
    out += hasB2 ? BASE64_CHARS[b2 & 0x3f] : '=';
  }
  return out;
}

export interface CompileRevitOptions {
  typeName?: string;
  sharedParametersPath?: string;
  bindSharedInfoParams?: boolean;
}

export function compileRevit2027(model: ModelIR, options?: CompileRevitOptions): string {
  const validated = validateModelIR(model);
  const rawTypeName = (options?.typeName ?? validated.typeName).trim();
  if (!rawTypeName || hasForbiddenRevitChars(rawTypeName)) {
    throw new GeometryValidationError(
      'typeName',
      'INVALID_TYPE_NAME',
      `Invalid Revit typeName "${rawTypeName}": must be non-empty and exclude \\ : { } [ ] | ; < > ? \` ~`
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

  const spPath = (options?.sharedParametersPath ?? validated.sharedParameters?.filePath ?? '').trim();
  const sharedParameters =
    spPath.length > 0
      ? {
          filePath: spPath,
          bindInfoParams:
            options?.bindSharedInfoParams ?? validated.sharedParameters?.bindInfoParams ?? true,
        }
      : undefined;

  const payload: ModelIR = {
    ...validated,
    typeName: rawTypeName,
    originMode: validated.originMode ?? 'corner',
    ...(sharedParameters ? { sharedParameters } : {}),
  };
  if (!sharedParameters) {
    delete payload.sharedParameters;
  }

  const jsonStr = JSON.stringify(payload);
  const b64 = utf8ToBase64(jsonStr);
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    chunks.push(`    "${b64.slice(i, i + 76)}"`);
  }

  const script = `${REVIT_2027_KERNEL_PREFIX}\nPAYLOAD_B64 = (\n${chunks.join('\n')}\n)\n${REVIT_2027_KERNEL_BODY}`;
  return script.replace(/\r\n/g, '\n');
}
