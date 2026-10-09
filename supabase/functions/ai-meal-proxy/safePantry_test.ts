import { assertEquals } from 'jsr:@std/assert@1';

import { filterSafePantry, parsePantryIngredients } from './safePantry.ts';

Deno.test('dairy removes milk and a dairy-category item', () => {
  const result = filterSafePantry(
    [
      { name: 'Milk' },
      { name: 'Feta', category: 'dairy' },
      { name: 'Tomato', category: 'produce' },
    ],
    ['Dairy'],
  );
  assertEquals(
    result.safe.map((item) => item.name),
    ['Tomato'],
  );
  assertEquals(
    result.excluded.map((item) => item.name),
    ['Milk', 'Feta'],
  );
});

Deno.test('eggs does not remove eggplant', () => {
  const result = filterSafePantry([{ name: 'Eggplant' }, { name: 'Eggs' }], ['eggs']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Eggplant'],
  );
});

Deno.test('a dislike removes a pantry item that contains the term', () => {
  const result = filterSafePantry([{ name: 'Fresh cilantro' }, { name: 'Tomato' }], ['Cilantro']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Tomato'],
  );
});

Deno.test('nuts remove cashews and leave coconut', () => {
  const result = filterSafePantry([{ name: 'Cashews' }, { name: 'Coconut oil' }], ['nuts']);
  assertEquals(
    result.safe.map((item) => item.name),
    ['Coconut oil'],
  );
});

Deno.test('empty restrictions keep the whole pantry', () => {
  const items = [{ name: 'Milk' }, { name: 'Rice' }];
  const result = filterSafePantry(items, []);
  assertEquals(result.safe, items);
  assertEquals(result.excluded, []);
});

Deno.test('parsePantryIngredients accepts names and categorized objects', () => {
  assertEquals(parsePantryIngredients(['  Eggs ', { name: 'Feta', category: ' dairy ' }, { name: ' ' }]), [
    { name: 'Eggs' },
    { name: 'Feta', category: 'dairy' },
  ]);
});
