import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { planRecipeDeductions } from '@/features/pantry/utils/deductRecipeIngredients';
import type { RecipeIngredient } from '@/features/suggestions/hooks/useSuggestionsQuery';

function pantryItem(item: Pick<PantryItem, 'id' | 'name'> & Partial<PantryItem>): PantryItem {
  return item;
}

function ingredient(name: string, amount: number, unit: string): RecipeIngredient {
  return { name, amount, unit };
}

describe('planRecipeDeductions', () => {
  test('subtracts a matching quantity in the same unit', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 500, unit: 'ml' })],
      [ingredient('milk', 200, 'ml')],
    );

    expect(plan.skipped).toEqual([]);
    expect(plan.actions).toEqual([
      { pantryItemId: 'milk', action: 'update', name: 'Milk', newQuantity: 300 },
    ]);
  });

  test('converts grams to kilograms before subtracting', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'flour', name: 'Flour', quantity: 0.2, unit: 'kg' })],
      [ingredient('Flour', 100, 'g')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'flour', action: 'update', name: 'Flour', newQuantity: 0.1 },
    ]);
  });

  test('removes an item when the recipe uses it up', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'eggs', name: 'Eggs', quantity: 2, unit: 'pcs' })],
      [ingredient('Eggs', 2, 'pcs')],
    );

    expect(plan.actions).toEqual([{ pantryItemId: 'eggs', action: 'remove', name: 'Eggs' }]);
  });

  test('decrements by one when units cannot be converted', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'onion', name: 'Onion', quantity: 3, unit: 'pcs' })],
      [ingredient('Onion', 100, 'g')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'onion', action: 'update', name: 'Onion', newQuantity: 2 },
    ]);
  });

  test('removes an item that has no stored quantity', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'salt', name: 'Salt' })],
      [ingredient('Salt', 1, 'tsp')],
    );

    expect(plan.actions).toEqual([{ pantryItemId: 'salt', action: 'remove', name: 'Salt' }]);
  });

  test('matches a longer pantry name and skips unknown ingredients', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'tomatoes', name: 'Cherry tomatoes', quantity: 4, unit: 'pcs' })],
      [ingredient('tomato', 1, 'pcs'), ingredient('basil', 1, 'pcs')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'tomatoes', action: 'update', name: 'Cherry tomatoes', newQuantity: 3 },
    ]);
    expect(plan.skipped).toEqual(['basil']);
  });

  test('does not deduct the same pantry item twice', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 500, unit: 'ml' })],
      [ingredient('Milk', 100, 'ml'), ingredient('Milk', 100, 'ml')],
    );

    expect(plan.actions).toHaveLength(1);
    expect(plan.skipped).toEqual(['Milk']);
  });

  test('returns an empty plan when there are no ingredients', () => {
    expect(planRecipeDeductions([pantryItem({ id: 'milk', name: 'Milk', quantity: 1, unit: 'l' })], [])).toEqual({
      actions: [],
      skipped: [],
    });
  });

  test('does not deduct a to-taste ingredient', () => {
    const plan = planRecipeDeductions(
      [
        pantryItem({ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'count' }),
        pantryItem({ id: 'pepper', name: 'Black pepper', quantity: 20, unit: 'g' }),
      ],
      [ingredient('Eggs', 2, 'count'), ingredient('Black pepper', 0, '')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'eggs', action: 'update', name: 'Eggs', newQuantity: 4 },
    ]);
    expect(plan.skipped).toEqual([]);
  });
});
