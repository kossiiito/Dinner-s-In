import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

import { UseSoonCard } from '@/features/home/components/UseSoonCard';
import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { renderWithTheme } from '@/test/renderWithTheme';

function localDate(daysFromToday: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + daysFromToday);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function item(id: string, name: string, daysFromToday: number): PantryItem {
  return { id, name, estimatedExpiresAt: localDate(daysFromToday) };
}

describe('UseSoonCard', () => {
  test('renders nothing when no items expire inside the window', async () => {
    await renderWithTheme(<UseSoonCard items={[item('yogurt', 'Yogurt', 10)]} onPress={jest.fn()} />);

    expect(screen.queryByText('Use soon')).toBeNull();
  });

  test('lists expiring items and calls onPress', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <UseSoonCard
        items={[item('milk', 'Milk', 0), item('bread', 'Bread', 2), item('rice', 'Rice', 30)]}
        onPress={onPress}
      />,
    );

    expect(screen.getByText('Use soon')).toBeTruthy();
    expect(screen.getByText('2 items may spoil within 3 days')).toBeTruthy();
    expect(screen.getByText('Milk')).toBeTruthy();
    expect(screen.getByText('Bread')).toBeTruthy();
    expect(screen.queryByText('Rice')).toBeNull();

    await fireEvent.press(screen.getByText('Use soon'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('expands items beyond the four-row preview without leaving the card', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <UseSoonCard
        items={[
          item('1', 'Milk', 0),
          item('2', 'Bread', 0),
          item('3', 'Eggs', 1),
          item('4', 'Spinach', 1),
          item('5', 'Yogurt', 2),
        ]}
        onPress={onPress}
      />,
    );

    expect(screen.queryByText('Yogurt')).toBeNull();
    await fireEvent.press(screen.getByText('+1 more'));
    expect(screen.getByText('Yogurt')).toBeTruthy();
    expect(onPress).not.toHaveBeenCalled();
  });
});
