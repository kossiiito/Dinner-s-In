import { assertEquals } from 'jsr:@std/assert@1';

import { canonicalGoalIds, goalSoftInstruction } from './goalInstructions.ts';

Deno.test('canonicalGoalIds maps build_muscle and drops retired ids', () => {
  assertEquals(
    canonicalGoalIds(['plan_weekly', 'build_muscle', 'eat_veggies', 'new_cuisines', 'quick_meals', 'unknown']),
    ['quick_meals', 'higher_protein'],
  );
});

Deno.test('goalSoftInstruction is empty when nothing applies', () => {
  assertEquals(goalSoftInstruction([]), '');
  assertEquals(goalSoftInstruction(['plan_weekly']), '');
});

Deno.test('goalSoftInstruction states each soft rule and keeps hard restrictions in charge', () => {
  const text = goalSoftInstruction(['learn_to_cook', 'save_money', 'build_muscle']);
  assertEquals(text.includes('never override allergens, diet, or other hard restrictions'), true);
  assertEquals(text.includes('not medical or training advice'), true);
  assertEquals(text.includes('prefer inexpensive staples'), true);
  assertEquals(text.includes('include a clear protein source'), true);
  assertEquals(text.includes('fewer techniques, plain steps, no specialty equipment'), true);
  assertEquals(text.includes('Plan weekly'), false);
});
