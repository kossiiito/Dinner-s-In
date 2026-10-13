import { completionRows, completionTitle, type CompletionInput } from '@/features/onboarding/completionSummary';

const empty: CompletionInput = {
  goals: [],
  dietTags: [],
  allergens: [],
  cuisines: [],
};

function row(key: 'goals' | 'diet' | 'allergens' | 'cuisine', input = empty) {
  const match = completionRows(input).find((item) => item.key === key);
  if (!match) throw new Error(`missing ${key}`);
  return match;
}

describe('completionTitle', () => {
  test('keeps the plain title when the name is empty or blank', () => {
    expect(completionTitle('')).toBe("You're all set!");
    expect(completionTitle('   ')).toBe("You're all set!");
  });

  test('puts the typed name in the title', () => {
    expect(completionTitle('  dori ')).toBe("You're all set, dori!");
  });
});

describe('completionRows', () => {
  test('lists goals, diet, allergens, and cuisine in that order', () => {
    expect(completionRows(empty).map((item) => item.key)).toEqual(['goals', 'diet', 'allergens', 'cuisine']);
  });

  test('leaves empty goals and cuisine unchecked', () => {
    expect(row('goals')).toEqual({
      key: 'goals',
      label: 'Goals',
      value: 'None selected',
      checked: false,
    });
    expect(row('cuisine')).toEqual({
      key: 'cuisine',
      label: 'Cuisine',
      value: 'None selected',
      checked: false,
    });
  });

  test('checks selected goals and cuisine and keeps catalog order for goals', () => {
    const input = { ...empty, goals: ['learn_to_cook', 'save_money'], cuisines: ['Mexican', 'American'] };
    expect(row('goals', input)).toMatchObject({
      value: 'Save money, Learn to cook',
      checked: true,
    });
    expect(row('cuisine', input)).toMatchObject({
      value: 'Mexican, American',
      checked: true,
    });
  });

  test('treats an empty diet as None / Flexible', () => {
    expect(row('diet')).toEqual({
      key: 'diet',
      label: 'Diet',
      value: 'None / Flexible',
      checked: true,
    });
  });

  test('shows an identity diet without None / Flexible', () => {
    expect(row('diet', { ...empty, dietTags: ['vegan'] }).value).toBe('Vegan');
  });

  test('keeps None / Flexible beside add-ons when there is no identity diet', () => {
    expect(row('diet', { ...empty, dietTags: ['gluten_free', 'high_protein'] }).value).toBe(
      'None / Flexible, High protein, Gluten-free',
    );
  });

  test('shows an identity diet with its add-on', () => {
    expect(row('diet', { ...empty, dietTags: ['keto', 'high_protein'] }).value).toBe('Keto, High protein');
    expect(row('diet', { ...empty, dietTags: ['keto', 'high_protein'] }).checked).toBe(true);
  });

  test('treats empty allergens as a confirmed None', () => {
    expect(row('allergens')).toEqual({
      key: 'allergens',
      label: 'Allergens',
      value: 'None',
      checked: true,
    });
  });

  test('joins selected allergens in stored order', () => {
    expect(row('allergens', { ...empty, allergens: ['Peanuts', 'Soy'] })).toMatchObject({
      value: 'Peanuts, Soy',
      checked: true,
    });
  });
});
