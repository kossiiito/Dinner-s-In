import type { MetricUnit, UsDisplayHint } from './recipePool.types.ts';
import { CUP_ML, LB_G, OZ_G, TBSP_ML, TSP_ML } from './units.ts';

export interface MetricDisplayInput {
  amount: number | null;
  unit: MetricUnit | null;
  isToTaste: boolean;
  hint?: UsDisplayHint | null;
}

export interface DisplayAmount {
  amount: number;
  unit: string;
}

const TO_TASTE: DisplayAmount = { amount: 0, unit: '' };

/** Display grid. Thirds are two decimals because the client prints the number. */
const DISPLAY_MARKS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.25, 0.25],
  [1 / 3, 0.33],
  [0.5, 0.5],
  [2 / 3, 0.67],
  [0.75, 0.75],
  [1, 1],
];

export function usDisplay(input: MetricDisplayInput): DisplayAmount {
  if (input.isToTaste || input.amount == null || input.unit == null) return TO_TASTE;
  if (!Number.isFinite(input.amount) || input.amount <= 0) return TO_TASTE;
  if (input.unit === 'piece') {
    const rounded = Math.round(input.amount);
    return { amount: rounded < 1 ? 1 : rounded, unit: 'count' };
  }
  const chosen = input.unit === 'ml' ? volumeUnit(input.amount, input.hint ?? null) : massUnit(input.amount, input.hint ?? null);
  const quantity = snapQuantity(input.amount / chosen.per);
  return { amount: quantity, unit: chosen.unit };
}

function volumeUnit(ml: number, hint: UsDisplayHint | null): { unit: 'cup' | 'tbsp' | 'tsp'; per: number } {
  if (hint === 'cup') return { unit: 'cup', per: CUP_ML };
  if (hint === 'tbsp') return { unit: 'tbsp', per: TBSP_ML };
  if (hint === 'tsp') return { unit: 'tsp', per: TSP_ML };
  if (ml >= CUP_ML * 0.25 - 0.001) return { unit: 'cup', per: CUP_ML };
  if (ml >= TBSP_ML - 0.001) return { unit: 'tbsp', per: TBSP_ML };
  return { unit: 'tsp', per: TSP_ML };
}

function massUnit(grams: number, hint: UsDisplayHint | null): { unit: 'oz' | 'lb'; per: number } {
  if (hint === 'lb') return { unit: 'lb', per: LB_G };
  if (hint === 'oz') return { unit: 'oz', per: OZ_G };
  if (grams >= LB_G - 0.001) return { unit: 'lb', per: LB_G };
  return { unit: 'oz', per: OZ_G };
}

function snapQuantity(value: number): number {
  if (!(value > 0) || !Number.isFinite(value)) return 0.25;
  const whole = Math.floor(value + 1e-9);
  const fraction = value - whole;
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < DISPLAY_MARKS.length; index += 1) {
    const gap = Math.abs(fraction - DISPLAY_MARKS[index][0]);
    if (gap < distance) {
      distance = gap;
      best = index;
    }
  }
  const shown = whole + DISPLAY_MARKS[best][1];
  // shortcut: a positive amount under 1/4 of the unit shows as 1/4, so the line is not "to taste".
  if (shown <= 0) return 0.25;
  return Math.round(shown * 100) / 100;
}
