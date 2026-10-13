import { assertEquals } from 'jsr:@std/assert@1';

import { canonicalGroupsFor } from './safePantry.ts';
import { labelsForSpiceIds } from './spiceCatalog.ts';

Deno.test('mayonnaise is removed when eggs are restricted', () => {
  assertEquals(labelsForSpiceIds(['mayonnaise'], canonicalGroupsFor(['Eggs'])), []);
});

Deno.test('fish sauces drop and paprika stays', () => {
  assertEquals(
    labelsForSpiceIds(['worcestershire', 'fish_sauce', 'paprika'], canonicalGroupsFor(['Fish'])),
    ['Paprika'],
  );
});

Deno.test('soy sauce is removed when wheat is restricted', () => {
  assertEquals(labelsForSpiceIds(['soy_sauce'], canonicalGroupsFor(['Wheat'])), []);
});

Deno.test('sesame oil is removed when sesame is restricted', () => {
  assertEquals(labelsForSpiceIds(['sesame_oil'], canonicalGroupsFor(['Sesame'])), []);
});

Deno.test('unknown spice ids and body labels are dropped', () => {
  assertEquals(labelsForSpiceIds(['msg'], canonicalGroupsFor([]), ['Special sauce']), []);
});
