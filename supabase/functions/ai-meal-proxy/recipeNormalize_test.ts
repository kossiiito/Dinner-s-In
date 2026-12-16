import { assertEquals } from 'jsr:@std/assert@1';

import {
  cucumberIsCookedWithHeat,
  findCulinaryViolations,
  normalizeIngredient,
  stripUnusedIngredients,
} from './recipeNormalize.ts';

Deno.test('to-taste amounts become 0 with an empty unit', () => {
  assertEquals(normalizeIngredient({ name: 'Black pepper', amount: 'To taste', unit: 'g', from_pantry: true }), {
    name: 'Black pepper',
    amount: 0,
    unit: '',
    from_pantry: true,
    notes: null,
  });
  assertEquals(normalizeIngredient({ name: 'Salt', amount: 0, unit: 'tsp' })?.unit, '');
  assertEquals(normalizeIngredient({ name: 'Salt', amount: '0', unit: 'g' })?.amount, 0);
});

Deno.test('unit aliases and countable plurals', () => {
  assertEquals(normalizeIngredient({ name: 'egg', amount: 1, unit: 'count' }), {
    name: 'Egg',
    amount: 1,
    unit: 'count',
    from_pantry: false,
    notes: null,
  });
  assertEquals(normalizeIngredient({ name: 'lemon', amount: 2, unit: 'count' })?.name, 'Lemons');
  assertEquals(normalizeIngredient({ name: 'Chicken', amount: 200, unit: 'grams' }), {
    name: 'Chicken',
    amount: 200,
    unit: 'g',
    from_pantry: false,
    notes: null,
  });
  assertEquals(normalizeIngredient({ name: 'Oil', amount: 1, unit: 'tablespoons' })?.unit, 'tbsp');
  assertEquals(normalizeIngredient({ name: 'egg', amount: 2, unit: 'g' })?.name, 'egg');
});

Deno.test('unused ingredients and cucumber heat are separate violations', () => {
  const cookedApart = {
    ingredients: [{ name: 'Cucumber' }, { name: 'Chicken' }],
    steps: ['Slice the cucumber.', 'Roast the chicken.'],
  };
  assertEquals(cucumberIsCookedWithHeat(cookedApart.steps), false);
  assertEquals(findCulinaryViolations(cookedApart), []);

  const fried = {
    ingredients: [{ name: 'Cucumber' }, { name: 'Tap water' }],
    steps: ['Pan-fry the cucumber until soft.'],
  };
  assertEquals(findCulinaryViolations(fried), [
    'unused ingredient: Tap water',
    'cucumber is baked, roasted, or fried',
  ]);
});

Deno.test('a later word of a multi-word ingredient counts as used', () => {
  assertEquals(
    findCulinaryViolations({
      ingredients: [{ name: 'Black pepper' }, { name: 'Eggs' }],
      steps: ['Season with pepper and crack the eggs.'],
    }),
    [],
  );
});

Deno.test('strip unused ingredients and keep the recipe when every item is unused', () => {
  const recipe = {
    title: 'Skillet',
    ingredients: [{ name: 'Eggs' }, { name: 'Tap water' }],
    steps: ['Scramble the eggs.'],
  };
  assertEquals(
    stripUnusedIngredients(recipe).ingredients.map((item) => item.name),
    ['Eggs'],
  );

  const empty = {
    ingredients: [{ name: 'Tap water' }],
    steps: ['Rest the pan.'],
  };
  assertEquals(stripUnusedIngredients(empty), empty);
});

Deno.test('a cut or a cheese counts as used when the steps name the food itself', () => {
  const recipe = {
    ingredients: [
      { name: 'Chicken thighs' },
      { name: 'Boneless skinless chicken breasts' },
      { name: 'Cheddar cheese' },
      { name: 'Garlic cloves' },
    ],
    steps: ['Sear the chicken, then add the garlic.', 'Top with the grated cheddar.'],
  };
  assertEquals(findCulinaryViolations(recipe), []);
  assertEquals(stripUnusedIngredients(recipe), recipe);
});

Deno.test('a different food that shares the first word does not count as use', () => {
  for (const [name, step] of [
    ['Chicken thighs', 'Pour in the chicken broth.'],
    ['Chicken breast', 'Stir in the chicken stock.'],
    ['Garlic cloves', 'Season with garlic powder.'],
    ['Cream cheese', 'Serve with ice cream.'],
    ['Cottage cheese', 'Bake the cottage pie.'],
    ['Cheddar cheese', 'Cook the rice.'],
  ]) {
    assertEquals(findCulinaryViolations({ ingredients: [{ name }], steps: [step] }), [`unused ingredient: ${name}`]);
  }
});
