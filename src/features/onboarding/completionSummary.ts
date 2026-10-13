import { canonicalGoals } from '@/features/onboarding/goals';
import { labelsForIds, labelsForValues, ONBOARDING_GOALS } from '@/features/onboarding/onboardingOptions';
import { canonicalDietTags, DIET_ADDON_IDS, DIET_OPTIONS, dietIdentity } from '@/features/preferences/dietTags';
import { bg } from '@/shared/i18n/strings';

export type CompletionRowKey = 'goals' | 'diet' | 'allergens' | 'cuisine';

export type CompletionRow = {
  key: CompletionRowKey;
  label: string;
  value: string;
  checked: boolean;
};

export type CompletionInput = {
  goals: readonly string[];
  dietTags: readonly string[];
  allergens: readonly string[];
  cuisines: readonly string[];
};

function dietLabel(id: string): string {
  return DIET_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

function dietValue(dietTags: readonly string[]): string {
  const tags = canonicalDietTags(dietTags);
  const identity = dietIdentity(tags);
  const addonLabels = DIET_ADDON_IDS.filter((id) => tags.includes(id)).map(dietLabel);
  if (!identity) return [bg.onboarding.dietNone, ...addonLabels].join(', ');
  return [dietLabel(identity), ...addonLabels].join(', ');
}

export function completionTitle(displayName: string): string {
  const name = displayName.trim();
  if (!name) return bg.onboarding.doneTitle;
  return bg.onboarding.doneTitleWithName.replace('{name}', name);
}

export function completionRows(input: CompletionInput): CompletionRow[] {
  const goals = canonicalGoals(input.goals);
  const cuisines = input.cuisines;

  return [
    {
      key: 'goals',
      label: bg.settings.goals,
      value: labelsForIds(goals, ONBOARDING_GOALS, bg.onboarding.noneSelected),
      checked: goals.length > 0,
    },
    {
      key: 'diet',
      label: bg.settings.diet,
      value: dietValue(input.dietTags),
      checked: true,
    },
    {
      key: 'allergens',
      label: bg.settings.allergens,
      value: labelsForValues(input.allergens, bg.onboarding.none),
      checked: true,
    },
    {
      key: 'cuisine',
      label: bg.onboarding.cuisine,
      value: labelsForValues(cuisines, bg.onboarding.noneSelected),
      checked: cuisines.length > 0,
    },
  ];
}
