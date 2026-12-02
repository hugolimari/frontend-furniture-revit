import { quantizeMeters } from '../geometry/sanitizer';
import { ClampNotice } from '../types';

/**
 * Clamps a numeric length parameter strictly to logical/physical bounds while preserving
 * the raw requested value externally and recording a ClampNotice if adjustment occurred.
 */
export function clampLengthWithNotice(
  rawVal: unknown,
  min: number,
  max: number,
  fallback: number,
  paramId: string,
  code: string,
  notices: ClampNotice[]
): number {
  const num = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : fallback;
  const requested = quantizeMeters(num);
  const lo = quantizeMeters(min);
  const hi = quantizeMeters(Math.max(min, max));
  const applied = quantizeMeters(Math.min(hi, Math.max(lo, requested)));

  if (Math.abs(applied - requested) > 1e-6) {
    notices.push({
      code,
      paramId,
      requested,
      applied,
      reasonKey: 'clamp.generic',
      vars: { requested: `${requested} m`, applied: `${applied} m` },
    });
  }
  return applied;
}

/**
 * Clamps an integer count parameter to logical bounds and records a ClampNotice on mismatch.
 */
export function clampIntWithNotice(
  rawVal: unknown,
  min: number,
  max: number,
  fallback: number,
  paramId: string,
  code: string,
  notices: ClampNotice[],
  reasonKey: 'clamp.generic' | 'clamp.colsMinClear' | 'clamp.levelsMinClear' = 'clamp.generic',
  extraVars?: Record<string, string | number>
): number {
  const num = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : fallback;
  const requested = Math.round(num);
  const hi = Math.max(min, Math.floor(max));
  const applied = Math.min(hi, Math.max(min, requested));

  if (applied !== requested) {
    notices.push({
      code,
      paramId,
      requested,
      applied,
      reasonKey,
      vars: { requested, applied, ...extraVars },
    });
  }
  return applied;
}
