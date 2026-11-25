export type StepProgress = {
  /** 1-based position; 0 when the recipe has no steps. */
  current: number;
  total: number;
  isFirst: boolean;
  isLast: boolean;
};

export function clampStepIndex(index: number, count: number): number {
  if (count <= 0 || !Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.floor(index), 0), count - 1);
}

export function nextStepIndex(index: number, count: number): number {
  return clampStepIndex(clampStepIndex(index, count) + 1, count);
}

export function prevStepIndex(index: number, count: number): number {
  return clampStepIndex(clampStepIndex(index, count) - 1, count);
}

export function stepProgress(index: number, count: number): StepProgress {
  const total = Math.max(0, count);
  if (total === 0) return { current: 0, total: 0, isFirst: true, isLast: true };
  const safe = clampStepIndex(index, total);
  return { current: safe + 1, total, isFirst: safe === 0, isLast: safe === total - 1 };
}
