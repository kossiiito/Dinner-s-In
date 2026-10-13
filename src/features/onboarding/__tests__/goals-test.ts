import {
  canonicalGoals,
  goalsAreCustomized,
  isLegacyUntouchedSaveMoney,
  ONBOARDING_GOALS,
} from '@/features/onboarding/goals';

describe('canonicalGoals', () => {
  test('keeps known ids in catalog order and drops retired or unknown ids', () => {
    expect(
      canonicalGoals(['learn_to_cook', 'plan_weekly', 'new_cuisines', 'eat_veggies', 'nope', 'save_money']),
    ).toEqual(['save_money', 'learn_to_cook']);
  });

  test('maps build_muscle to higher_protein once', () => {
    expect(canonicalGoals(['build_muscle', 'higher_protein', 'build_muscle'])).toEqual(['higher_protein']);
  });

  test('returns an empty list for missing or non-array input', () => {
    expect(canonicalGoals(undefined)).toEqual([]);
    expect(canonicalGoals(null)).toEqual([]);
    expect(canonicalGoals('save_money')).toEqual([]);
  });

  test('exposes the six current goals in order', () => {
    expect(ONBOARDING_GOALS.map((goal) => goal.id)).toEqual([
      'reduce_waste',
      'save_money',
      'quick_meals',
      'eat_healthier',
      'higher_protein',
      'learn_to_cook',
    ]);
  });
});

describe('isLegacyUntouchedSaveMoney', () => {
  test('clears only the untouched default', () => {
    expect(
      isLegacyUntouchedSaveMoney({ goals: ['save_money'], updatedAt: null, isDirty: false }),
    ).toBe(true);
  });

  test('keeps save_money once any preference edit has a timestamp', () => {
    expect(
      isLegacyUntouchedSaveMoney({
        goals: ['save_money'],
        updatedAt: '2026-10-12T00:00:00.000Z',
        isDirty: false,
      }),
    ).toBe(false);
  });

  test('keeps save_money when a local edit is still unsynced', () => {
    expect(
      isLegacyUntouchedSaveMoney({ goals: ['save_money'], updatedAt: null, isDirty: true }),
    ).toBe(false);
  });

  test('does not treat an empty list or extra goals as the old default', () => {
    expect(isLegacyUntouchedSaveMoney({ goals: [], updatedAt: null, isDirty: false })).toBe(false);
    expect(
      isLegacyUntouchedSaveMoney({
        goals: ['save_money', 'reduce_waste'],
        updatedAt: null,
        isDirty: false,
      }),
    ).toBe(false);
  });
});

describe('goalsAreCustomized', () => {
  test('treats an empty list as the untouched default', () => {
    expect(goalsAreCustomized([])).toBe(false);
  });

  test('treats save_money alone as a real choice', () => {
    expect(goalsAreCustomized(['save_money'])).toBe(true);
  });
});
