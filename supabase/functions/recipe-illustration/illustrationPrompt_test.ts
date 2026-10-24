import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';

import { buildIllustrationPrompt, illustrationSubject } from './illustrationPrompt.ts';

Deno.test('prompt uses the protein, the cooking method, and a few visible foods', () => {
  const recipe = {
    title: 'Weeknight skillet',
    ingredients: [
      { name: 'Chicken breast' },
      { name: 'Tomatoes' },
      { name: 'Rice' },
      { name: 'Olive oil' },
      { name: 'Salt' },
      { name: 'Fish sauce' },
    ],
    steps: ['Roast the chicken until cooked through.', 'Serve with rice and tomatoes.'],
  };

  const subject = illustrationSubject(recipe);
  assertEquals(subject.protein, 'Chicken breast');
  assertEquals(subject.method, 'roasted');
  assertEquals(subject.visible, ['Tomatoes', 'Rice', 'Fish sauce']);

  const prompt = buildIllustrationPrompt(recipe);
  assertStringIncludes(prompt, 'Overhead food photograph');
  assertStringIncludes(prompt, 'Natural daylight');
  assertStringIncludes(prompt, 'no text');
  assertStringIncludes(prompt, 'Main protein: Chicken breast.');
  assertStringIncludes(prompt, 'Cooking method: roasted.');
  assertStringIncludes(prompt, 'Tomatoes, Rice, Fish sauce');
  assertEquals(prompt.includes('Olive oil'), false);
  assertEquals(prompt.includes('Salt'), false);
});

Deno.test('a salad stays uncooked and falls back to the title when nothing is listed', () => {
  assertEquals(
    illustrationSubject({
      title: 'Cucumber salad',
      ingredients: [{ name: 'Cucumber' }, { name: 'Black pepper' }],
      steps: ['Toss the salad and serve.'],
    }).method,
    'fresh and uncooked',
  );

  const empty = illustrationSubject({ title: 'Pantry bowl', ingredients: [], steps: [] });
  assertEquals(empty.protein, 'Pantry bowl');
  assertEquals(empty.method, 'cooked');
  assertEquals(empty.visible, []);
});
