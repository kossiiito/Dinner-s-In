import { screen } from '@testing-library/react-native';
import React from 'react';

import { NutritionStats } from '@/features/suggestions/components/NutritionStats';
import { renderWithTheme } from '@/test/renderWithTheme';

describe('NutritionStats', () => {
  test('rounds per-100g values and shows each macro label', async () => {
    await renderWithTheme(
      <NutritionStats
        nutrition={{
          calories: 199.6,
          protein_g: 12.2,
          carbs_g: 20.5,
          fat_g: 8,
        }}
      />,
    );

    expect(screen.getByText('Nutrition per 100g')).toBeTruthy();
    expect(screen.getByText('200')).toBeTruthy();
    expect(screen.getByText('12g')).toBeTruthy();
    expect(screen.getByText('21g')).toBeTruthy();
    expect(screen.getByText('8g')).toBeTruthy();
    expect(screen.getByText('Calories')).toBeTruthy();
    expect(screen.getByText('Protein')).toBeTruthy();
    expect(screen.getByText('Carbs')).toBeTruthy();
    expect(screen.getByText('Fat')).toBeTruthy();
  });
});
