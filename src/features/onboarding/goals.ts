import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';

import { bg } from '@/shared/i18n/strings';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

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

export const ONBOARDING_GOALS: readonly { id: GoalId; label: string; icon: IoniconName }[] = [
  { id: 'reduce_waste', label: bg.onboarding.goalReduceWaste, icon: 'leaf-outline' },
  { id: 'save_money', label: bg.onboarding.goalSaveMoney, icon: 'wallet-outline' },
  { id: 'quick_meals', label: bg.onboarding.goalQuickMeals, icon: 'timer-outline' },
  { id: 'eat_healthier', label: bg.onboarding.goalEatHealthier, icon: 'nutrition-outline' },
  { id: 'higher_protein', label: bg.onboarding.goalHigherProtein, icon: 'barbell-outline' },
  { id: 'learn_to_cook', label: bg.onboarding.goalLearnToCook, icon: 'book-outline' },
];

/** Catalog order, with retired ids mapped and unknown ids dropped. */
export function canonicalGoals(value: unknown): GoalId[] {
  const raw = Array.isArray(value) ? value : [];
  const selected = new Set<GoalId>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = RETIRED_GOAL_IDS[item] ?? item;
    if (GOAL_ID_SET.has(id)) selected.add(id as GoalId);
  }
  return GOAL_IDS.filter((id) => selected.has(id));
}

/**
 * The old store default was exactly save_money before the user edited anything.
 * A later updatedAt means the name, goals, or another preference was saved, so
 * that single goal is a real choice.
 */
export function isLegacyUntouchedSaveMoney(input: {
  goals: readonly string[];
  updatedAt: string | null;
  isDirty: boolean;
}): boolean {
  return (
    !input.isDirty &&
    input.updatedAt == null &&
    input.goals.length === 1 &&
    input.goals[0] === 'save_money'
  );
}

/** Empty goals are the untouched default. Any kept id is a local choice. */
export function goalsAreCustomized(goals: readonly string[]): boolean {
  return goals.length > 0;
}
