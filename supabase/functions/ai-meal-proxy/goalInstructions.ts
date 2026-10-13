export const GOAL_IDS = [
  'reduce_waste',
  'save_money',
  'quick_meals',
  'eat_healthier',
  'higher_protein',
  'learn_to_cook',
] as const;

export type GoalId = (typeof GOAL_IDS)[number];

const GOAL_ID_SET = new Set<string>(GOAL_IDS);

const RETIRED_GOAL_IDS: Record<string, GoalId> = {
  build_muscle: 'higher_protein',
};

const GOAL_RULES: Record<GoalId, string> = {
  reduce_waste: 'prefer pantry ingredients, especially items that should be used soon',
  save_money: 'prefer inexpensive staples and avoid specialty ingredients that enlarge the shopping list',
  quick_meals: 'prefer about 30 minutes or less when the pantry allows it',
  eat_healthier: 'more vegetables, less deep-fried food',
  higher_protein: 'include a clear protein source',
  learn_to_cook: 'fewer techniques, plain steps, no specialty equipment',
};

/** Catalog order. Maps build_muscle and drops retired or unknown ids. */
export function canonicalGoalIds(value: unknown): GoalId[] {
  const raw = Array.isArray(value) ? value : [];
  const selected = new Set<GoalId>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = RETIRED_GOAL_IDS[item] ?? item;
    if (GOAL_ID_SET.has(id)) selected.add(id as GoalId);
  }
  return GOAL_IDS.filter((id) => selected.has(id));
}

/** Empty when nothing applies. Soft only: never overrides hard dietary restrictions. */
export function goalSoftInstruction(value: unknown): string {
  const ids = canonicalGoalIds(value);
  if (ids.length === 0) return '';
  const rules = ids.map((id) => GOAL_RULES[id]).join('; ');
  return `\nSoft cooking goals. These never override allergens, diet, or other hard restrictions, and they are not medical or training advice: ${rules}.`;
}
