export const GENERATION_PROGRESS_CAP = 0.85;
export const GENERATION_RAMP_MS = 18000;
export const GENERATION_STEP_MS = 1900;
export const GENERATION_FINISH_MS = 250;

/** Ease-out cubic toward 85% over 18s, then hold while reasoning finishes. */
export function asymptoticProgress(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  const t = Math.min(1, elapsedMs / GENERATION_RAMP_MS);
  return GENERATION_PROGRESS_CAP * (1 - (1 - t) ** 3);
}
