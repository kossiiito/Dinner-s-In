import { render, screen } from '@testing-library/react-native';
import React from 'react';

import { ThemeProvider } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

function renderAppText(label: string) {
  return render(
    <ThemeProvider>
      <AppText>{label}</AppText>
    </ThemeProvider>,
  );
}

describe('AppText', () => {
  test('renders the given text', async () => {
    await renderAppText('Pantry');
    expect(screen.getByText('Pantry')).toBeTruthy();
  });
});
