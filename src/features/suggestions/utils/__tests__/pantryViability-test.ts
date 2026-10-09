import { assessPantryViability, INSUFFICIENT_PANTRY_MESSAGE } from '@/features/suggestions/utils/pantryViability';

describe('assessPantryViability', () => {
  test('rejects oils, salt, and water', () => {
    expect(assessPantryViability(['olive oil', 'salt', 'water'])).toEqual({
      viable: false,
      message: INSUFFICIENT_PANTRY_MESSAGE,
      recommended_staples: ['eggs', 'rice', 'pasta', 'canned beans'],
    });
  });

  test('rejects a single onion and onion with garlic', () => {
    expect(assessPantryViability(['onion']).viable).toBe(false);
    expect(assessPantryViability(['onion', 'garlic']).viable).toBe(false);
  });

  test('rejects one weak vegetable', () => {
    expect(assessPantryViability(['lettuce']).viable).toBe(false);
    expect(assessPantryViability(['bell pepper']).viable).toBe(false);
  });

  test('accepts potatoes or eggs alone', () => {
    expect(assessPantryViability(['potatoes'])).toEqual({ viable: true });
    expect(assessPantryViability(['potato'])).toEqual({ viable: true });
    expect(assessPantryViability(['eggs', 'olive oil', 'salt'])).toEqual({ viable: true });
  });

  test('accepts two ordinary vegetables', () => {
    expect(assessPantryViability(['tomato', 'cucumber'])).toEqual({ viable: true });
    expect(assessPantryViability(['bell pepper', 'tomato'])).toEqual({ viable: true });
  });

  test('does not treat rice vinegar or black pepper as a meal', () => {
    expect(assessPantryViability(['rice vinegar']).viable).toBe(false);
    expect(assessPantryViability(['black pepper', 'oil']).viable).toBe(false);
  });

  test('drops chicken and eggs for a vegan pantry', () => {
    const result = assessPantryViability(['chicken', 'olive oil'], { dietTags: ['vegan'] });
    expect(result).toEqual({
      viable: false,
      message: INSUFFICIENT_PANTRY_MESSAGE,
      recommended_staples: ['rice', 'pasta', 'canned beans', 'potatoes'],
    });
  });

  test('drops eggs when the user is allergic to eggs', () => {
    const result = assessPantryViability(['eggs', 'salt'], { allergens: ['eggs'] });
    expect(result.viable).toBe(false);
    if (!result.viable) {
      expect(result.recommended_staples).not.toContain('eggs');
      expect(result.recommended_staples).toEqual(['rice', 'pasta', 'canned beans', 'potatoes']);
    }
  });

  test('does not treat eggplant as an egg', () => {
    expect(assessPantryViability(['eggplant', 'tomato'], { allergens: ['eggs'] })).toEqual({ viable: true });
  });

  test('drops pasta for gluten-free vegans and still returns at least two ideas', () => {
    const result = assessPantryViability(['oil'], { dietTags: ['vegan', 'gluten_free'] });
    expect(result.viable).toBe(false);
    if (!result.viable) {
      expect(result.recommended_staples).toEqual(['rice', 'canned beans', 'potatoes']);
    }
  });
});
