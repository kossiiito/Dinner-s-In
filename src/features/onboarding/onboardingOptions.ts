export const ONBOARDING_GOALS = [
  { id: 'save_money', label: 'Save money', icon: '💰' },
  { id: 'eat_healthier', label: 'Eat healthier', icon: '🥗' },
  { id: 'reduce_waste', label: 'Reduce waste', icon: '♻️' },
  { id: 'new_cuisines', label: 'Try new cuisines', icon: '🌍' },
  { id: 'build_muscle', label: 'Build muscle', icon: '💪' },
  { id: 'plan_weekly', label: 'Plan weekly meals', icon: '📅' },
  { id: 'learn_to_cook', label: 'Learn to cook', icon: '👨‍🍳' },
  { id: 'eat_veggies', label: 'Eat more veggies', icon: '🥦' },
] as const;

export const ONBOARDING_DIETS = [
  { id: 'vegetarian', label: 'Vegetarian', icon: '🥬' },
  { id: 'vegan', label: 'Vegan', icon: '🌱' },
  { id: 'keto', label: 'Keto', icon: '🥑' },
  { id: 'gluten_free', label: 'Gluten-free', icon: '🌾' },
  { id: 'mediterranean', label: 'Mediterranean', icon: '🫒' },
] as const;

export const ONBOARDING_ALLERGENS = [
  'Peanuts',
  'Tree nuts',
  'Dairy',
  'Eggs',
  'Shellfish',
  'Soy',
  'Wheat',
  'Fish',
] as const;

export const ONBOARDING_CUISINES = [
  'American',
  'Italian',
  'Mexican',
  'Asian',
  'Mediterranean',
  'Indian',
] as const;

export const ONBOARDING_MEAL_TYPES = [
  { label: 'Dinner', icon: '🍽️' },
  { label: 'Lunch', icon: '🥙' },
  { label: 'Breakfast', icon: '🍳' },
  { label: 'Snack', icon: '🍎' },
] as const;

export const ONBOARDING_NUTRITION = [
  { label: 'Balanced', icon: '⚖️' },
  { label: 'High protein', icon: '💪' },
  { label: 'Lighter meals', icon: '🥗' },
] as const;

export function labelsForIds(
  ids: readonly string[],
  options: readonly { id: string; label: string }[],
  emptyLabel: string,
): string {
  if (ids.length === 0) return emptyLabel;
  return ids.map((id) => options.find((option) => option.id === id)?.label ?? id).join(', ');
}

export function labelsForValues(values: readonly string[], emptyLabel: string): string {
  if (values.length === 0) return emptyLabel;
  return values.join(', ');
}

export function cookingTimeMins(value: string | undefined): string {
  if (value === 'Up to 15 min') return '15 mins';
  if (value === 'Up to 45 min') return '45 mins';
  if (value === '45+ min') return '45+ mins';
  return '30 mins';
}
