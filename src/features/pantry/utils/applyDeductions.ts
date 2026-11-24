import type { PlannedDeduction } from '@/features/pantry/utils/deductRecipeIngredients';
import { bg } from '@/shared/i18n/strings';

export type DeductionOps = {
  remove: (pantryItemId: string) => Promise<void>;
  update: (pantryItemId: string, patch: { quantity: number }) => Promise<void>;
};

export type DeductionResult = {
  applied: PlannedDeduction[];
  failed: PlannedDeduction[];
};

/** Runs every action in order. A failed action is reported, never counted as applied. */
export async function applyPlannedDeductions(
  actions: PlannedDeduction[],
  ops: DeductionOps,
): Promise<DeductionResult> {
  const applied: PlannedDeduction[] = [];
  const failed: PlannedDeduction[] = [];

  for (const action of actions) {
    try {
      if (action.action === 'remove') {
        await ops.remove(action.pantryItemId);
      } else {
        await ops.update(action.pantryItemId, { quantity: action.newQuantity });
      }
      applied.push(action);
    } catch {
      // The sync layer already restored the item and recorded the error.
      failed.push(action);
    }
  }

  return { applied, failed };
}

/**
 * The dialog copy for a cooking attempt. `cooked` is false only when every deduction
 * failed, so the caller can leave the meal unrecorded and a retry does not double-log it.
 */
export function summarizeCooking(
  outcome: DeductionResult & { skipped: string[] },
): { message: string; cooked: boolean } {
  const { applied, failed, skipped } = outcome;
  const notFound = bg.suggestions.startCookingPartial.replace('{names}', skipped.join(', '));

  if (failed.length > 0 && applied.length === 0) {
    return { message: bg.suggestions.startCookingSyncFailed, cooked: false };
  }

  if (failed.length > 0) {
    const syncPartial = bg.suggestions.startCookingSyncPartial
      .replace('{count}', String(applied.length))
      .replace('{names}', failed.map((action) => action.name).join(', '));
    return {
      message: skipped.length > 0 ? `${syncPartial}\n\n${notFound}` : syncPartial,
      cooked: true,
    };
  }

  if (skipped.length > 0) return { message: notFound, cooked: true };

  return {
    message: bg.suggestions.startCookingSuccess.replace('{count}', String(applied.length)),
    cooked: true,
  };
}
