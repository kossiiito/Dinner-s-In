import { formatIngredientLine } from '@/features/suggestions/utils/formatIngredientLine';

describe('formatIngredientLine', () => {
  it('hides a zero amount as to taste', () => {
    expect(formatIngredientLine({ name: 'Black pepper', amount: 0, unit: '' })).toBe('To taste Black pepper');
  });

  it('hides the word count on discrete items', () => {
    expect(formatIngredientLine({ name: 'Eggs', amount: 4, unit: 'count' })).toBe('4 Eggs');
    expect(formatIngredientLine({ name: 'Lemon', amount: 1, unit: 'Count' })).toBe('1 Lemon');
  });

  it('keeps a measured amount, unit, and name', () => {
    expect(formatIngredientLine({ name: 'Chicken breast', amount: 200, unit: 'g' })).toBe('200 g Chicken breast');
  });

  it('appends a portion note when one is present', () => {
    expect(
      formatIngredientLine({
        name: 'Cottage cheese',
        amount: 200,
        unit: 'g',
        notes: 'half for the patties',
      }),
    ).toBe('200 g Cottage cheese (half for the patties)');
  });
});
