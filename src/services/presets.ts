import { ClampNotice, TemplateDefinition, WorkspacePresetV1 } from '../core';
import { listAllTemplates, resolveTemplateById } from './customTemplates';
import { sanitizeWorkspacePreset } from './storage';

export type PresetImportResult =
  | { ok: true; preset: WorkspacePresetV1; notices: ClampNotice[] }
  | { ok: false; errorKey: 'presets.invalidJson' | 'presets.invalidSchema' };

export function exportWorkspacePresetJson(state: WorkspacePresetV1): string {
  const sanitized = sanitizeWorkspacePreset({ ...state, schemaVersion: 1 });
  return JSON.stringify(sanitized ?? state, null, 2);
}

export function parseImportedPresetJson(
  rawJson: string,
  extraCustomTemplates?: readonly TemplateDefinition[]
): PresetImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, errorKey: 'presets.invalidJson' };
  }

  const sanitized = sanitizeWorkspacePreset(parsed, extraCustomTemplates);
  if (!sanitized) {
    return { ok: false, errorKey: 'presets.invalidSchema' };
  }

  const allTemplates = listAllTemplates(extraCustomTemplates);
  const notices: ClampNotice[] = [];
  for (const tpl of allTemplates) {
    const resolvedResult = tpl.resolveParams(sanitized.paramsByTemplate[tpl.id] ?? {});
    sanitized.paramsByTemplate[tpl.id] = { ...resolvedResult.resolved };
    if (tpl.id === sanitized.activeTemplateId || resolvedResult.notices.length > 0) {
      notices.push(...resolvedResult.notices);
    }
  }

  // Deduplicate if active template was already included
  const seen = new Set<string>();
  const uniqueNotices = notices.filter((n) => {
    const key = `${n.paramId}:${n.requested}:${n.applied}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Ensure activeTemplateId resolves to a registered template
  if (!resolveTemplateById(sanitized.activeTemplateId, extraCustomTemplates)) {
    sanitized.activeTemplateId = allTemplates[0].id;
  }

  return { ok: true, preset: sanitized, notices: uniqueNotices };
}

export function downloadPresetJsonFile(state: WorkspacePresetV1): void {
  const json = exportWorkspacePresetJson(state);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mueblegen_${state.activeTemplateId}_preset.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof window !== 'undefined') {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else {
    URL.revokeObjectURL(url);
  }
}
