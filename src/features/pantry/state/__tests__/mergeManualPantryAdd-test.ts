import { mergeManualPantryAdd } from '@/features/pantry/state/pantryStore';

describe('mergeManualPantryAdd', () => {
  test('adds milliliters onto the existing litre and keeps its id and dates', () => {
    const milk = {
      id: 'X',
      name: 'milk',
      quantity: 1,
      unit: 'l',
      purchasedAt: '2026-04-01',
      estimatedExpiresAt: '2026-04-20',
      reminderAt: '2026-04-10',
      reminderType: 'use_soon' as const,
    };

    expect(mergeManualPantryAdd([milk], { name: 'Milk', quantity: 500, unit: 'ml' })).toEqual([
      { ...milk, quantity: 1.5 },
    ]);
  });

  test('adds pieces of the same product', () => {
    expect(
      mergeManualPantryAdd(
        [{ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'pcs' }],
        { name: 'eggs', quantity: 4, unit: 'pcs' },
      ),
    ).toEqual([{ id: 'eggs', name: 'Eggs', quantity: 10, unit: 'pcs' }]);
  });

  test('keeps an incompatible quantity and the existing dates', () => {
    const rice = {
      id: 'rice',
      name: 'Rice',
      quantity: 2,
      unit: 'pcs',
      purchasedAt: '2026-01-01',
      estimatedExpiresAt: '2026-06-01',
      reminderAt: '2026-01-02',
      reminderType: 'forgotten_check' as const,
    };

    expect(mergeManualPantryAdd([rice], { name: 'Rice', quantity: 1, unit: 'kg' })).toEqual([rice]);
  });
});
