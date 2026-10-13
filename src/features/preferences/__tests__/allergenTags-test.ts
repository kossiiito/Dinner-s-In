import { ONBOARDING_ALLERGENS } from '@/features/onboarding/onboardingOptions';
import { addAllergen } from '@/features/preferences/allergenTags';

const FORTY_ONE = `${'a'.repeat(41)}`;

describe('addAllergen', () => {
  test('ignores empty and whitespace-only text', () => {
    expect(addAllergen(['Dairy'], '   ', ONBOARDING_ALLERGENS)).toEqual({ status: 'empty' });
    expect(addAllergen([], '', ONBOARDING_ALLERGENS)).toEqual({ status: 'empty' });
  });

  test('trims, collapses spaces, and cuts the label at 40 characters', () => {
    expect(addAllergen([], '  soy   sauce  ', ONBOARDING_ALLERGENS)).toEqual({
      status: 'added',
      values: ['soy sauce'],
    });
    expect(addAllergen([], FORTY_ONE, ONBOARDING_ALLERGENS)).toEqual({
      status: 'added',
      values: ['a'.repeat(40)],
    });
  });

  test('keeps the preset spelling and does not add a duplicate', () => {
    expect(addAllergen([], '  sesame ', ONBOARDING_ALLERGENS)).toEqual({
      status: 'added',
      values: ['Sesame'],
    });
    expect(addAllergen(['Sesame'], 'SESAME', ONBOARDING_ALLERGENS)).toEqual({ status: 'duplicate' });
  });

  test('leaves Wheat in place and does not add it for a gluten-free label', () => {
    expect(addAllergen(['Wheat'], 'gluten-free', ONBOARDING_ALLERGENS)).toEqual({
      status: 'added',
      values: ['Wheat', 'gluten-free'],
    });
    expect(addAllergen(['Wheat'], 'wheat', ONBOARDING_ALLERGENS)).toEqual({ status: 'duplicate' });
  });
});
