import {
  adjustPantryQuantity,
  expiryIsoFromDays,
  formatPantryExpiry,
  formatPantryQuantity,
  pantryItemMatchesFilter,
} from '@/features/pantry/utils/pantryDisplay';
import type { PantryItem } from '@/features/pantry/state/pantryStore';

const now = new Date(2026, 6, 23, 9, 0, 0);

function atNoon(day: number): string {
  return new Date(2026, 6, day, 12, 0, 0).toISOString();
}

describe('formatPantryQuantity', () => {
  test('rounds excess decimals and keeps whole numbers clean', () => {
    expect(formatPantryQuantity(17.285, 'kg')).toBe('17.3 kg');
    expect(formatPantryQuantity(2, 'pcs')).toBe('2 pcs');
    expect(formatPantryQuantity(1)).toBe('1');
  });
});

describe('adjustPantryQuantity', () => {
  test('steps whole amounts by 1 and fractional amounts by 0.1', () => {
    expect(adjustPantryQuantity(2, 1)).toBe(3);
    expect(adjustPantryQuantity(2, -1)).toBe(1);
    expect(adjustPantryQuantity(1.2, 1)).toBe(1.3);
    expect(adjustPantryQuantity(1.2, -1)).toBe(1.1);
    expect(adjustPantryQuantity(1.9, 1)).toBe(2);
    expect(adjustPantryQuantity(0.1, -1)).toBe(0);
  });
});

describe('formatPantryExpiry', () => {
  test('labels overdue, today, soon, and later dates', () => {
    expect(formatPantryExpiry(atNoon(22), now)).toEqual({ tone: 'danger', label: 'Expired' });
    expect(formatPantryExpiry(atNoon(23), now)).toEqual({ tone: 'danger', label: 'Expires today' });
    expect(formatPantryExpiry(atNoon(25), now)).toEqual({ tone: 'soon', label: 'Expires in 2d' });
    expect(formatPantryExpiry(atNoon(23 + 10), now)?.tone).toBe('neutral');
    expect(formatPantryExpiry(atNoon(23 + 10), now)?.label).toBe('Exp: Aug 2');
  });

  test('reads a date-only value on the local calendar', () => {
    expect(formatPantryExpiry('2026-07-23', now)?.label).toBe('Expires today');
  });
});

describe('pantry filters and quick-add dates', () => {
  const milk: PantryItem = { id: 'milk', name: 'Milk', category: 'dairy' };
  const banana: PantryItem = { id: 'banana', name: 'Bananas' };
  const chips: PantryItem = { id: 'chips', name: 'Potato chips' };
  const eggplant: PantryItem = { id: 'eggplant', name: 'Eggplant' };

  test('uses category when present and the name only when it is missing', () => {
    expect(pantryItemMatchesFilter(milk, 'dairy', new Set())).toBe(true);
    expect(pantryItemMatchesFilter(banana, 'produce', new Set())).toBe(true);
    expect(pantryItemMatchesFilter(chips, 'snacks', new Set())).toBe(true);
    expect(pantryItemMatchesFilter(eggplant, 'dairy', new Set())).toBe(false);
  });

  test('stores a freshness window at local noon', () => {
    const iso = expiryIsoFromDays(7, now);
    const parsed = new Date(iso);
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(6);
    expect(parsed.getDate()).toBe(30);
    expect(parsed.getHours()).toBe(12);
  });
});
