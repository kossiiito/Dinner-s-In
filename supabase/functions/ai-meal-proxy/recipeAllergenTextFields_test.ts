import { assertEquals } from 'jsr:@std/assert@1';

import { findAllergenViolations } from './safePantry.ts';
import { logExcludedPantry, recipeAllergenTextFields } from './recipeAllergenText.ts';

const pasta = {
  title: 'Tomato pasta',
  ingredients: [{ name: 'pasta', amount: 200, unit: 'g', from_pantry: true, notes: 'with parmesan' }],
  steps: ['Boil the pasta.'],
  nutrition_disclaimer: 'contains parmesan',
};

Deno.test('parmesan in ingredient notes is a dairy violation', () => {
  assertEquals(recipeAllergenTextFields(pasta), [
    'pasta',
    'with parmesan',
    'Tomato pasta',
    'Boil the pasta.',
  ]);
  assertEquals(findAllergenViolations(recipeAllergenTextFields(pasta), ['Dairy']), [
    'Dairy → with parmesan',
  ]);
});

Deno.test('chopped and for the salad are not dairy violations', () => {
  for (const notes of ['chopped', 'for the salad']) {
    const recipe = {
      ...pasta,
      ingredients: [{ name: 'pasta', amount: 200, unit: 'g', notes }],
    };
    assertEquals(findAllergenViolations(recipeAllergenTextFields(recipe), ['Dairy']), []);
  }
});

Deno.test('shrimp in notes is a shellfish violation and salmon is not', () => {
  const shrimp = {
    title: 'Rice bowl',
    ingredients: [{ name: 'rice', amount: 150, unit: 'g', notes: 'shrimp' }],
    steps: ['Simmer the rice.'],
    nutrition_disclaimer: 'Informational estimate only.',
  };
  assertEquals(findAllergenViolations(recipeAllergenTextFields(shrimp), ['Shellfish']), [
    'Shellfish → shrimp',
  ]);

  const salmon = {
    ...shrimp,
    ingredients: [{ name: 'rice', amount: 150, unit: 'g', notes: 'salmon' }],
  };
  assertEquals(findAllergenViolations(recipeAllergenTextFields(salmon), ['Shellfish']), []);
});

Deno.test('excluded pantry log records the count and not the name', () => {
  const lines: unknown[][] = [];
  const original = console.info;
  console.info = (...args: unknown[]) => {
    lines.push(args);
  };
  try {
    logExcludedPantry([]);
    logExcludedPantry([{ name: 'Secret Cheese' }]);
  } finally {
    console.info = original;
  }
  assertEquals(lines, [['safePantry excluded', 1]]);
});
