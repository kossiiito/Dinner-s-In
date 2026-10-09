export const MEAL_PREFERENCE_GROUPS = [
  {
    id: 'cuisine',
    label: 'Cuisine',
    mode: 'multiple',
    options: ['American', 'Italian', 'Mexican', 'Asian', 'Mediterranean', 'Indian', 'Middle Eastern', 'Bulgarian'],
    popularOptions: ['American', 'Italian', 'Mexican', 'Asian'],
  },
  {
    id: 'meal_type',
    label: 'Meal type',
    mode: 'multiple',
    options: ['Dinner', 'Lunch', 'Breakfast', 'Snack'],
    popularOptions: ['Dinner', 'Lunch'],
  },
  {
    id: 'cooking_time',
    label: 'Cooking time',
    mode: 'single',
    options: ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min'],
    popularOptions: [],
  },
  {
    id: 'difficulty',
    label: 'Difficulty',
    mode: 'single',
    options: ['Easy', 'Medium', 'Advanced'],
    popularOptions: ['Easy', 'Medium'],
  },
  {
    id: 'nutrition_focus',
    label: 'Nutrition focus',
    mode: 'multiple',
    options: ['Balanced', 'High protein', 'Lighter meals', 'Lower-carb'],
    popularOptions: ['Balanced', 'High protein'],
  },
  {
    id: 'spice_level',
    label: 'Spice level',
    mode: 'single',
    options: ['Mild', 'Medium', 'Spicy'],
    popularOptions: ['Mild', 'Medium'],
  },
  {
    id: 'budget',
    label: 'Budget',
    mode: 'single',
    options: ['Budget-friendly', 'Standard', 'No limit'],
    popularOptions: ['Budget-friendly', 'Standard'],
  },
  {
    id: 'equipment',
    label: 'Equipment available',
    mode: 'multiple',
    options: ['Stovetop', 'Oven', 'Air fryer', 'Slow cooker', 'Blender'],
    popularOptions: ['Stovetop', 'Oven', 'Air fryer'],
  },
  {
    id: 'servings',
    label: 'Household size',
    mode: 'single',
    options: ['2', '1', '3–4', '5+'],
    popularOptions: ['2', '1'],
  },
  {
    id: 'cooking_style',
    label: 'Cooking style',
    mode: 'multiple',
    options: ['Quick', 'One-pot', 'Batch cooking', 'Comfort food', 'Fresh & light'],
    popularOptions: ['Quick', 'One-pot', 'Batch cooking'],
  },
] as const;

export type MealPreferenceGroupId = (typeof MEAL_PREFERENCE_GROUPS)[number]['id'];
export type MealPreferences = Partial<Record<MealPreferenceGroupId, string[]>> & {
  custom?: string[];
};

export const DEFAULT_MEAL_PREFERENCES: MealPreferences = {
  cuisine: ['American'],
  meal_type: ['Dinner'],
  cooking_time: ['Up to 30 min'],
  difficulty: ['Easy'],
  nutrition_focus: ['High protein'],
  spice_level: ['Medium'],
  budget: ['Budget-friendly'],
  equipment: ['Stovetop', 'Oven'],
  servings: ['2'],
  cooking_style: ['Quick'],
};

export function householdSizeBucket(count: number): string {
  const options = MEAL_PREFERENCE_GROUPS.find((group) => group.id === 'servings')?.options;
  const match = (label: string) => options?.find((option) => option === label) ?? label;
  if (count <= 1) return match('1');
  if (count === 2) return match('2');
  if (count <= 4) return match('3–4');
  return match('5+');
}

export function servingsCountFromHousehold(bucket: string | undefined): number {
  if (bucket === '1') return 1;
  if (bucket === '3–4') return 4;
  if (bucket === '5+') return 5;
  return 2;
}

export function toggleMealPreference(
  preferences: MealPreferences,
  groupId: MealPreferenceGroupId,
  option: string,
): MealPreferences {
  const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
  const current = preferences[groupId] ?? [];
  const next = current.includes(option)
    ? current.filter((value) => value !== option)
    : group?.mode === 'single'
      ? [option]
      : [...current, option];
  return { ...preferences, [groupId]: next };
}
