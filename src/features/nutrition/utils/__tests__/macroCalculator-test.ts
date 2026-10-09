import { calculateMacroTargets } from '@/features/nutrition/utils/macroCalculator';
import type { NutritionProfileInput } from '@/features/nutrition/types';

const maleMaintain: NutritionProfileInput = {
  heightCm: 180,
  weightKg: 80,
  sex: 'male',
  age: 30,
  goal: 'maintain',
  activityLevel: 'sedentary',
};

describe('calculateMacroTargets', () => {
  test('uses Mifflin-St Jeor, the activity multiplier, and the maintain goal', () => {
    expect(calculateMacroTargets(maleMaintain)).toEqual({
      calories: 2136,
      proteinG: 128,
      fatG: 59,
      carbsG: 273,
    });
  });

  test('does not drop calories below 1200', () => {
    const targets = calculateMacroTargets({
      heightCm: 140,
      weightKg: 40,
      sex: 'female',
      age: 80,
      goal: 'lose_weight',
      activityLevel: 'sedentary',
    });

    expect(targets.calories).toBe(1200);
    expect(targets).toEqual({
      calories: 1200,
      proteinG: 72,
      fatG: 33,
      carbsG: 154,
    });
  });

  test('adds calories and raises protein for muscle gain', () => {
    const maintain = calculateMacroTargets(maleMaintain);
    const gain = calculateMacroTargets({ ...maleMaintain, goal: 'gain_muscle' });

    expect(gain.calories).toBe(maintain.calories + 300);
    expect(gain.proteinG).toBeGreaterThan(maintain.proteinG);
  });
});
