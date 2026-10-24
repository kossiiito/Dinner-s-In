import { assertEquals } from 'jsr:@std/assert@1';

import { assessPantryViability } from './pantryViability.ts';

Deno.test('counts a staple word inside a food name as food', () => {
  assertEquals(assessPantryViability(['water chestnuts', 'sugar snap peas']), { viable: true });
  assertEquals(assessPantryViability(['salt pork']), { viable: true });
  assertEquals(assessPantryViability(['mustard greens', 'tomato']), { viable: true });
  assertEquals(assessPantryViability(['salted peanuts', 'tomato']), { viable: true });
});

Deno.test('keeps real seasonings and liquids from making a meal', () => {
  const pantries = [
    ['water'],
    ['salt'],
    ['olive oil', 'salt', 'water'],
    ['rice vinegar'],
    ['black pepper', 'oil'],
    ['garlic powder'],
    ['dijon mustard'],
  ];
  for (const pantry of pantries) {
    assertEquals(assessPantryViability(pantry).viable, false);
  }
});
