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
      [pantryItem({ id: 'butter', name: 'Butter' })],
      [ingredient('Butter', 1, 'tsp')],
    );

    expect(plan.actions).toEqual([{ pantryItemId: 'butter', action: 'remove', name: 'Butter' }]);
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

  test('does not match egg inside eggplant', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'plant', name: 'Eggplant', quantity: 1, unit: 'pcs' })],
      [ingredient('Egg', 2, 'pcs')],
    );

    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual(['Egg']);
  });

  test('skips water even when a similar pantry name exists', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'melon', name: 'Watermelon', quantity: 1, unit: 'pcs' })],
      [ingredient('Water', 250, 'ml')],
    );

    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });

  test('matches a plural pantry item to a singular ingredient', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'pcs' })],
      [ingredient('Egg', 2, 'pcs')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'eggs', action: 'update', name: 'Eggs', newQuantity: 4 },
    ]);
  });

  test('a generic recipe ingredient uses a more specific pantry item', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'breast', name: 'Chicken breast', quantity: 500, unit: 'g' })],
      [ingredient('Chicken', 300, 'g')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'breast', action: 'update', name: 'Chicken breast', newQuantity: 200 },
    ]);
  });

  test('a more specific recipe ingredient does not use a generic pantry item', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'chicken', name: 'Chicken', quantity: 500, unit: 'g' })],
      [ingredient('Chicken breast', 300, 'g')],
    );
    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual(['Chicken breast']);
  });

  test('coconut milk does not decrement plain milk', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 1000, unit: 'ml' })],
      [ingredient('Coconut milk', 400, 'ml')],
    );
    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual(['Coconut milk']);
  });

  test('olive oil is a baseline staple and never decrements plain oil', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'oil', name: 'Oil', quantity: 500, unit: 'ml' })],
      [ingredient('Olive oil', 30, 'ml')],
    );
    expect(plan).toEqual({ actions: [], skipped: [] });
  });

  test('peanut butter does not decrement plain butter', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'butter', name: 'Butter', quantity: 250, unit: 'g' })],
      [ingredient('Peanut butter', 50, 'g')],
    );
    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual(['Peanut butter']);
  });

  test('plain milk does not decrement coconut milk or a derivative of the product', () => {
    const coconut = planRecipeDeductions(
      [pantryItem({ id: 'coconut', name: 'Coconut milk', quantity: 400, unit: 'ml' })],
      [ingredient('Milk', 200, 'ml')],
    );
    expect(coconut.actions).toEqual([]);
    expect(coconut.skipped).toEqual(['Milk']);

    const paste = planRecipeDeductions(
      [pantryItem({ id: 'paste', name: 'Tomato paste', quantity: 2, unit: 'pcs' })],
      [ingredient('Tomato', 1, 'pcs')],
    );
    expect(paste.actions).toEqual([]);
  });

  test('an exact match wins over a longer name listed first', () => {
    const plan = planRecipeDeductions(
      [
        pantryItem({ id: 'coconut', name: 'Coconut milk', quantity: 400, unit: 'ml' }),
        pantryItem({ id: 'milk', name: 'Milk', quantity: 1000, unit: 'ml' }),
      ],
      [ingredient('Milk', 200, 'ml')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'milk', action: 'update', name: 'Milk', newQuantity: 800 },
    ]);
  });

  test('the closest fuzzy candidate is used when several fit', () => {
    const plan = planRecipeDeductions(
      [
        pantryItem({ id: 'long', name: 'Sweet cherry tomatoes', quantity: 4, unit: 'pcs' }),
        pantryItem({ id: 'short', name: 'Cherry tomatoes', quantity: 4, unit: 'pcs' }),
      ],
      [ingredient('Tomato', 1, 'pcs')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'short', action: 'update', name: 'Cherry tomatoes', newQuantity: 3 },
    ]);
  });

  test('a pantry item with a quantity but no unit is not wiped by a weight', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'chicken', name: 'Chicken', quantity: 2 })],
      [ingredient('Chicken', 500, 'g')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'chicken', action: 'update', name: 'Chicken', newQuantity: 1 },
    ]);
  });

  test('a unitless pantry quantity of one is used up by a weight', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'chicken', name: 'Chicken', quantity: 1 })],
      [ingredient('Chicken', 500, 'g')],
    );
    expect(plan.actions).toEqual([{ pantryItemId: 'chicken', action: 'remove', name: 'Chicken' }]);
  });

  test('a unitless pantry quantity still subtracts a unitless or count amount', () => {
    const plan = planRecipeDeductions(
      [
        pantryItem({ id: 'eggs', name: 'Eggs', quantity: 6 }),
        pantryItem({ id: 'onion', name: 'Onion', quantity: 4 }),
      ],
      [ingredient('Eggs', 2, ''), ingredient('Onion', 1, 'count')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'eggs', action: 'update', name: 'Eggs', newQuantity: 4 },
      { pantryItemId: 'onion', action: 'update', name: 'Onion', newQuantity: 3 },
    ]);
  });

  test('a recipe amount without a unit does not subtract grams from a weight item', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'flour', name: 'Flour', quantity: 500, unit: 'g' })],
      [ingredient('Flour', 2, '')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'flour', action: 'update', name: 'Flour', newQuantity: 499 },
    ]);
  });

  test('a recipe amount without a unit still subtracts from a piece-counted item', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'eggs', name: 'Eggs', quantity: 6, unit: 'pcs' })],
      [ingredient('Egg', 3, '')],
    );
    expect(plan.actions).toEqual([
      { pantryItemId: 'eggs', action: 'update', name: 'Eggs', newQuantity: 3 },
    ]);
  });

  test('ignores an ingredient with a negative or non-finite amount', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 500, unit: 'ml' })],
      [ingredient('Milk', -100, 'ml'), ingredient('Milk', Number.NaN, 'ml')],
    );
    expect(plan).toEqual({ actions: [], skipped: [] });
  });

  test('removes an item whose quantity is already zero', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 0, unit: 'ml' })],
      [ingredient('Milk', 100, 'ml')],
    );
    expect(plan.actions).toEqual([{ pantryItemId: 'milk', action: 'remove', name: 'Milk' }]);
  });

  test('cooking the same recipe twice cannot go below zero', () => {
    const recipe = [ingredient('Milk', 300, 'ml')];
    const first = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 500, unit: 'ml' })],
      recipe,
    );
    expect(first.actions).toEqual([
      { pantryItemId: 'milk', action: 'update', name: 'Milk', newQuantity: 200 },
    ]);

    const second = planRecipeDeductions(
      [pantryItem({ id: 'milk', name: 'Milk', quantity: 200, unit: 'ml' })],
      recipe,
    );
    expect(second.actions).toEqual([{ pantryItemId: 'milk', action: 'remove', name: 'Milk' }]);
  });

  test('matches a cyrillic word inside a longer pantry name', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'file', name: 'Пилешко филе', quantity: 400, unit: 'g' })],
      [ingredient('пилешко', 200, 'g')],
    );

    expect(plan.actions).toEqual([
      { pantryItemId: 'file', action: 'update', name: 'Пилешко филе', newQuantity: 200 },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  test('does not deduct salt', () => {
    const plan = planRecipeDeductions(
      [pantryItem({ id: 'salt', name: 'Salt', quantity: 20, unit: 'g' })],
      [ingredient('Salt', 5, 'g')],
    );

    expect(plan.actions).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });
});
