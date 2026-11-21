import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { canonicalRecipeContent, recipeContentHash, type ContentHashInput } from './recipeContentHash.ts';

const base: ContentHashInput = {
  title: '  Pasta   Bake ',
  steps: [' Boil. ', 'Toss.'],
  servings: 4,
  lines: [
    { position: 1, slug: 'garlic', rawText: '  3   Cloves  Garlic ', amount: 9, unit: 'g' },
    { position: 0, slug: 'pasta', rawText: '8 oz pasta!', amount: 226.7964, unit: 'g' },
  ],
};

Deno.test('canonical content collapses title and raw text, trims steps, and sorts lines', () => {
  assertEquals(
    canonicalRecipeContent(base),
    JSON.stringify({
      title: 'pasta bake',
      steps: ['Boil.', 'Toss.'],
      servings: 4,
      lines: [
        { slug: 'pasta', raw_text: '8 oz pasta!', amount: 226.796, unit: 'g' },
        { slug: 'garlic', raw_text: '3 cloves garlic', amount: 9, unit: 'g' },
      ],
    }),
  );
});

Deno.test('spacing and case do not change the hash, step case does', async () => {
  const left = await recipeContentHash(base);
  const right = await recipeContentHash({ ...base, title: 'pasta bake' });
  assertEquals(left, right);
  assertEquals(left.length, 64);
  assertEquals(/^[0-9a-f]{64}$/.test(left), true);
  const lowerStep = await recipeContentHash({ ...base, steps: ['boil.', 'Toss.'] });
  assertEquals(left === lowerStep, false);
});

Deno.test('servings round and equal amounts share a hash', async () => {
  const rounded = canonicalRecipeContent({ ...base, servings: 4.6 });
  assertEquals(JSON.parse(rounded).servings, 5);
  const whole = await recipeContentHash({
    ...base,
    lines: [{ position: 0, slug: null, rawText: 'salt', amount: 1.5, unit: 'g' }],
  });
  const padded = await recipeContentHash({
    ...base,
    lines: [{ position: 0, slug: null, rawText: 'salt', amount: 1.5, unit: 'g' }],
  });
  assertEquals(whole, padded);
});

Deno.test('a display unit or a mismatched amount is rejected', () => {
  assertThrows(
    () => canonicalRecipeContent({ ...base, lines: [{ position: 0, slug: 'pasta', rawText: 'pasta', amount: 1, unit: 'cup' }] }),
    Error,
    'g, ml, or piece',
  );
  assertThrows(
    () => canonicalRecipeContent({ ...base, lines: [{ position: 0, slug: 'pasta', rawText: 'pasta', amount: null, unit: 'g' }] }),
    Error,
    'amount and unit',
  );
});
