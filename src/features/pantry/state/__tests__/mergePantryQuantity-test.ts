import { mergePantryQuantity, mergeReceiptIntoPantry } from '@/features/pantry/state/pantryStore';

describe('mergePantryQuantity', () => {
  test('adopts the incoming quantity and unit when the existing item has none', () => {
    expect(mergePantryQuantity({}, { quantity: 1, unit: 'l' })).toEqual({ quantity: 1, unit: 'l' });
  });

  test('adopts the incoming values when the existing quantity is missing but the unit is set', () => {
    expect(mergePantryQuantity({ unit: 'g' }, { quantity: 1, unit: 'l' })).toEqual({
      quantity: 1,
      unit: 'l',
    });
  });

  test('adopts the incoming values when the existing unit is missing', () => {
    expect(mergePantryQuantity({ quantity: 2 }, { quantity: 1, unit: 'l' })).toEqual({
      quantity: 1,
      unit: 'l',
    });
  });

  test('sums two unitless quantities instead of replacing one with the other', () => {
    expect(mergePantryQuantity({ quantity: 6 }, { quantity: 4 })).toEqual({
      quantity: 10,
      unit: undefined,
    });
  });

  test('keeps the existing amount when the incoming one has no quantity', () => {
    expect(mergePantryQuantity({ quantity: 2, unit: 'pcs' }, { unit: 'pcs' })).toEqual({
      quantity: 2,
      unit: 'pcs',
    });
    expect(mergePantryQuantity({ quantity: 2 }, {})).toEqual({ quantity: 2, unit: undefined });
  });

  test('keeps the existing amount when both units are set and cannot be converted', () => {
    expect(mergePantryQuantity({ quantity: 2, unit: 'pcs' }, { quantity: 500, unit: 'g' })).toEqual({
      quantity: 2,
      unit: 'pcs',
    });
  });

  test('keeps the existing amount when the incoming unit is missing', () => {
    expect(mergePantryQuantity({ quantity: 2, unit: 'pcs' }, { quantity: 3 })).toEqual({
      quantity: 2,
      unit: 'pcs',
    });
  });

  test('still sums convertible units', () => {
    expect(mergePantryQuantity({ quantity: 1, unit: 'l' }, { quantity: 500, unit: 'ml' })).toEqual({
      quantity: 1.5,
      unit: 'l',
    });
  });

  test('a receipt line merged into a unitless pantry row keeps its quantity', () => {
    const result = mergeReceiptIntoPantry(
      [{ id: 'milk', name: 'milk' }],
      [{ name: 'Milk', quantity: 1, unit: 'l', purchasedAt: '2026-11-24' }],
    );
    expect(result.items).toEqual([
      expect.objectContaining({ id: 'milk', name: 'milk', quantity: 1, unit: 'l' }),
    ]);
  });
});
