import { mergeReceiptIntoPantry, usePantryStore } from '@/features/pantry/state/pantryStore';

describe('mergeReceiptIntoPantry', () => {
  test('adds milliliters of milk onto the existing litre and keeps its id', () => {
    const merged = mergeReceiptIntoPantry(
      [{ id: 'X', name: 'milk', quantity: 1, unit: 'l' }],
      [{ name: 'Milk', quantity: 500, unit: 'ml', source: 'receipt' }],
    );

    expect(merged.items).toHaveLength(1);
    expect(merged.items[0]).toMatchObject({
      id: 'X',
      name: 'milk',
      quantity: 1.5,
      unit: 'l',
    });
    expect(merged.touchedIds).toEqual(['X']);
  });

  test('folds two receipt rows for the same product into one quantity', () => {
    const merged = mergeReceiptIntoPantry(
      [],
      [
        { name: 'Eggs', quantity: 6, unit: 'pcs', source: 'receipt' },
        { name: 'eggs', quantity: 4, unit: 'pcs', source: 'receipt' },
      ],
      () => 'eggs-id',
    );

    expect(merged.items).toHaveLength(1);
    expect(merged.items[0]).toMatchObject({ id: 'eggs-id', quantity: 10, unit: 'pcs' });
  });

  test('keeps an incompatible quantity and refreshes the purchase dates', () => {
    const merged = mergeReceiptIntoPantry(
      [
        {
          id: 'rice',
          name: 'Rice',
          quantity: 2,
          unit: 'pcs',
          purchasedAt: '2026-01-01',
          reminderAt: '2026-01-02',
        },
      ],
      [
        {
          name: 'Rice',
          quantity: 1,
          unit: 'kg',
          purchasedAt: '2026-10-14',
          estimatedExpiresAt: '2026-12-01',
          reminderAt: '2026-11-01',
          reminderType: 'use_soon',
          source: 'receipt',
        },
      ],
    );

    expect(merged.items).toEqual([
      {
        id: 'rice',
        name: 'Rice',
        quantity: 2,
        unit: 'pcs',
        purchasedAt: '2026-10-14',
        estimatedExpiresAt: '2026-12-01',
        reminderAt: '2026-11-01',
        reminderType: 'use_soon',
      },
    ]);
  });
});

describe('acceptReceiptItems', () => {
  beforeEach(() => {
    usePantryStore.getState().reset();
  });

  test('stores one milk row when the receipt repeats the pantry name', () => {
    usePantryStore.setState({
      items: [{ id: 'X', name: 'milk', quantity: 1, unit: 'l' }],
    });

    usePantryStore.getState().acceptReceiptItems([
      { name: 'Milk', quantity: 500, unit: 'ml', source: 'receipt' },
    ]);

    const items = usePantryStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: 'X', quantity: 1.5, unit: 'l' });
  });
});
