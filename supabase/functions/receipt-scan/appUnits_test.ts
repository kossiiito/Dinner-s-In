import { assertEquals } from 'jsr:@std/assert@1';

import { toAppUnit } from './appUnits.ts';

Deno.test('pounds and ounces become whole grams', () => {
  assertEquals(toAppUnit(2.31, 'lb'), { quantity: 1048, unit: 'g' });
  assertEquals(toAppUnit(1, 'LBS'), { quantity: 454, unit: 'g' });
  assertEquals(toAppUnit(8, 'oz'), { quantity: 227, unit: 'g' });
});

Deno.test('fluid ounces become millilitres', () => {
  assertEquals(toAppUnit(52, 'fl oz'), { quantity: 1538, unit: 'ml' });
  assertEquals(toAppUnit(12, 'fl_oz'), { quantity: 355, unit: 'ml' });
  assertEquals(toAppUnit(16, 'fl. oz.'), { quantity: 473, unit: 'ml' });
});

Deno.test('units the app already understands are left alone', () => {
  assertEquals(toAppUnit(8.01, 'kg'), { quantity: 8.01, unit: 'kg' });
  assertEquals(toAppUnit(3, 'pcs'), { quantity: 3, unit: 'pcs' });
  assertEquals(toAppUnit(1.5, 'l'), { quantity: 1.5, unit: 'l' });
});

Deno.test('a missing quantity or an unknown unit is not guessed', () => {
  assertEquals(toAppUnit(null, 'lb'), { quantity: null, unit: 'lb' });
  assertEquals(toAppUnit(2, null), { quantity: 2, unit: null });
  // A pint or a gallon differs between the US and the UK, so it is not converted.
  assertEquals(toAppUnit(4, 'pt'), { quantity: 4, unit: 'pt' });
  assertEquals(toAppUnit(2, 'bunch'), { quantity: 2, unit: 'bunch' });
});
