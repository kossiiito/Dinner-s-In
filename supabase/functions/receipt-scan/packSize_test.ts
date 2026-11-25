import { assertEquals } from 'jsr:@std/assert@1';

import { applyPackSize, type PackLine } from './packSize.ts';

function quantityFor(
  printedName: string,
  quantity: number | null,
  unit: string | null = 'pcs',
  lineMultiplier?: unknown,
): number | null {
  const line: PackLine = { printedName, quantity, unit, lineMultiplier };
  return applyPackSize(line);
}

Deno.test('pack size times the multiplier in the name', () => {
  assertEquals(quantityFor('Яйца Аквилон L 15бр*3', 3), 45);
  assertEquals(quantityFor('Яйца Аквилон L 15бр*3', 1), 45);
  assertEquals(quantityFor('Яйца 15 бр. х 3', 3), 45);
});

Deno.test('an already multiplied quantity is not multiplied again', () => {
  assertEquals(quantityFor('Яйца Аквилон L 15бр*3', 45), 45);
  assertEquals(quantityFor('Яйца Аквилон L 15бр', 45, 'pcs', 3), 45);
  assertEquals(quantityFor('Яйца L 10бр', 10), 10);
});

Deno.test('pack size alone gives the pack count', () => {
  assertEquals(quantityFor('Яйца L 10бр', 1), 10);
  assertEquals(quantityFor('Яйца L 10 БР.', 1), 10);
  assertEquals(quantityFor('Eggs x10', 1), 10);
  assertEquals(quantityFor('Бира 6x', 1), 6);
  assertEquals(quantityFor('Кисело мляко 4x100g', 1), 4);
});

Deno.test('multiplier from the line under the name', () => {
  assertEquals(quantityFor('Яйца L 10бр', 2, 'pcs', 2), 20);
  assertEquals(quantityFor('Яйца L 10бр', 1, 'бр', 2), 20);
});

Deno.test('an unexplained quantity is left alone', () => {
  assertEquals(quantityFor('Яйца L 10бр', 2), 2);
  assertEquals(quantityFor('Яйца L 10бр', null), null);
  assertEquals(quantityFor('Яйца L 10бр', 0), 0);
  assertEquals(quantityFor('Яйца L 10бр', 2, 'pcs', '2'), 2);
  assertEquals(quantityFor('Яйца L 10бр', 2.5, 'pcs', 2.5), 2.5);
});

Deno.test('weight and volume items are unchanged', () => {
  assertEquals(quantityFor('Диня 15бр*3', 8.01, 'kg'), 8.01);
  assertEquals(quantityFor('Вода 6x1,5л', 1, 'l'), 1);
  assertEquals(quantityFor('Яйца L 10бр', 1, null), 1);
});

Deno.test('a name without a pack size is unchanged', () => {
  assertEquals(quantityFor('Домати', 1), 1);
  assertEquals(quantityFor('Лимони', 3, 'pcs', 3), 3);
  assertEquals(quantityFor('Мляко 3,6% 1л', 1), 1);
  assertEquals(quantityFor('Фолио 30x40 см', 1), 1);
  assertEquals(quantityFor('Сирене 2 бри', 1), 1);
  assertEquals(quantityFor('', 1), 1);
});
