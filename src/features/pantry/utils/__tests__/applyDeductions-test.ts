import type { PlannedDeduction } from '@/features/pantry/utils/deductRecipeIngredients';
import {
  applyPlannedDeductions,
  summarizeCooking,
} from '@/features/pantry/utils/applyDeductions';
import { bg } from '@/shared/i18n/strings';

const milkUpdate: PlannedDeduction = {
  pantryItemId: 'milk',
  action: 'update',
  name: 'Milk',
  newQuantity: 300,
};
const eggsRemove: PlannedDeduction = { pantryItemId: 'eggs', action: 'remove', name: 'Eggs' };
const flourUpdate: PlannedDeduction = {
  pantryItemId: 'flour',
  action: 'update',
  name: 'Flour',
  newQuantity: 100,
};

function ops(overrides: { remove?: jest.Mock; update?: jest.Mock } = {}) {
  return {
    remove: overrides.remove ?? jest.fn().mockResolvedValue(undefined),
    update: overrides.update ?? jest.fn().mockResolvedValue(undefined),
  };
}

describe('applyPlannedDeductions', () => {
  test('applies every action and reports them as applied', async () => {
    const o = ops();
    const result = await applyPlannedDeductions([milkUpdate, eggsRemove], o);

    expect(o.update).toHaveBeenCalledWith('milk', { quantity: 300 });
    expect(o.remove).toHaveBeenCalledWith('eggs');
    expect(result).toEqual({ applied: [milkUpdate, eggsRemove], failed: [] });
  });

  test('keeps going after a failure and reports it as failed, not applied', async () => {
    const o = ops({ update: jest.fn().mockRejectedValue(new Error('offline')) });
    const result = await applyPlannedDeductions([milkUpdate, eggsRemove, flourUpdate], o);

    expect(o.remove).toHaveBeenCalledWith('eggs');
    expect(result.applied).toEqual([eggsRemove]);
    expect(result.failed).toEqual([milkUpdate, flourUpdate]);
  });

  test('an offline remove failure is not counted as a deduction', async () => {
    const o = ops({ remove: jest.fn().mockRejectedValue(new Error('offline')) });
    const result = await applyPlannedDeductions([eggsRemove], o);

    expect(result).toEqual({ applied: [], failed: [eggsRemove] });
  });

  test('an empty plan does nothing', async () => {
    const o = ops();
    expect(await applyPlannedDeductions([], o)).toEqual({ applied: [], failed: [] });
    expect(o.update).not.toHaveBeenCalled();
    expect(o.remove).not.toHaveBeenCalled();
  });
});

describe('summarizeCooking', () => {
  test('counts only applied deductions in the success message', () => {
    const summary = summarizeCooking({ applied: [milkUpdate, eggsRemove], failed: [], skipped: [] });

    expect(summary.cooked).toBe(true);
    expect(summary.message).toBe(bg.suggestions.startCookingSuccess.replace('{count}', '2'));
  });

  test('names ingredients that were not found in the pantry', () => {
    const summary = summarizeCooking({ applied: [milkUpdate], failed: [], skipped: ['Basil'] });

    expect(summary.cooked).toBe(true);
    expect(summary.message).toBe(bg.suggestions.startCookingPartial.replace('{names}', 'Basil'));
  });

  test('reports a partial sync failure with the count and the failed names', () => {
    const summary = summarizeCooking({
      applied: [eggsRemove],
      failed: [milkUpdate, flourUpdate],
      skipped: [],
    });

    expect(summary.cooked).toBe(true);
    expect(summary.message).toBe(
      bg.suggestions.startCookingSyncPartial.replace('{count}', '1').replace('{names}', 'Milk, Flour'),
    );
  });

  test('adds the not-found names to a partial sync failure', () => {
    const summary = summarizeCooking({
      applied: [eggsRemove],
      failed: [milkUpdate],
      skipped: ['Basil'],
    });

    expect(summary.message).toContain(
      bg.suggestions.startCookingSyncPartial.replace('{count}', '1').replace('{names}', 'Milk'),
    );
    expect(summary.message).toContain(bg.suggestions.startCookingPartial.replace('{names}', 'Basil'));
  });

  test('reports a total failure and does not count the meal as cooked', () => {
    const summary = summarizeCooking({ applied: [], failed: [milkUpdate], skipped: [] });

    expect(summary.cooked).toBe(false);
    expect(summary.message).toBe(bg.suggestions.startCookingSyncFailed);
  });
});
