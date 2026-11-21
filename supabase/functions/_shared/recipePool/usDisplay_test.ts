import { assertEquals } from 'jsr:@std/assert@1';

import { CUP_ML, LB_G, OZ_G, TBSP_ML, TSP_ML } from './units.ts';
import { usDisplay } from './usDisplay.ts';

Deno.test('volume snaps onto cups, tablespoons, and teaspoons', () => {
  assertEquals(usDisplay({ amount: CUP_ML, unit: 'ml', isToTaste: false }), { amount: 1, unit: 'cup' });
  assertEquals(usDisplay({ amount: CUP_ML / 2, unit: 'ml', isToTaste: false }), { amount: 0.5, unit: 'cup' });
  assertEquals(usDisplay({ amount: CUP_ML / 4, unit: 'ml', isToTaste: false }), { amount: 0.25, unit: 'cup' });
  assertEquals(usDisplay({ amount: CUP_ML / 3, unit: 'ml', isToTaste: false }), { amount: 0.33, unit: 'cup' });
  assertEquals(usDisplay({ amount: (CUP_ML * 2) / 3, unit: 'ml', isToTaste: false }), { amount: 0.67, unit: 'cup' });
  assertEquals(usDisplay({ amount: TBSP_ML, unit: 'ml', isToTaste: false }), { amount: 1, unit: 'tbsp' });
  assertEquals(usDisplay({ amount: TBSP_ML * 2, unit: 'ml', isToTaste: false }), { amount: 2, unit: 'tbsp' });
  assertEquals(usDisplay({ amount: TSP_ML, unit: 'ml', isToTaste: false }), { amount: 1, unit: 'tsp' });
  assertEquals(usDisplay({ amount: TSP_ML / 2, unit: 'ml', isToTaste: false }), { amount: 0.5, unit: 'tsp' });
  assertEquals(usDisplay({ amount: 0.4, unit: 'ml', isToTaste: false }), { amount: 0.25, unit: 'tsp' });
});

Deno.test('a stored display hint picks the volume unit', () => {
  assertEquals(usDisplay({ amount: CUP_ML, unit: 'ml', isToTaste: false, hint: 'tbsp' }), {
    amount: 16,
    unit: 'tbsp',
  });
});

Deno.test('mass snaps onto ounces and pounds', () => {
  assertEquals(usDisplay({ amount: OZ_G, unit: 'g', isToTaste: false }), { amount: 1, unit: 'oz' });
  assertEquals(usDisplay({ amount: OZ_G * 8, unit: 'g', isToTaste: false }), { amount: 8, unit: 'oz' });
  assertEquals(usDisplay({ amount: LB_G, unit: 'g', isToTaste: false }), { amount: 1, unit: 'lb' });
  assertEquals(usDisplay({ amount: LB_G / 2, unit: 'g', isToTaste: false }), { amount: 8, unit: 'oz' });
  assertEquals(usDisplay({ amount: LB_G / 2, unit: 'g', isToTaste: false, hint: 'lb' }), {
    amount: 0.5,
    unit: 'lb',
  });
});

Deno.test('pieces become whole counts and to-taste stays a zero amount', () => {
  assertEquals(usDisplay({ amount: 2.2, unit: 'piece', isToTaste: false }), { amount: 2, unit: 'count' });
  assertEquals(usDisplay({ amount: 0.4, unit: 'piece', isToTaste: false }), { amount: 1, unit: 'count' });
  assertEquals(usDisplay({ amount: 5, unit: 'g', isToTaste: true }), { amount: 0, unit: '' });
  assertEquals(usDisplay({ amount: null, unit: null, isToTaste: false }), { amount: 0, unit: '' });
});
