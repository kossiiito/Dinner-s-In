import { fireEvent, screen } from '@testing-library/react-native';
import React from 'react';

// Swipeable pulls Reanimated and Worklets, which need a native runtime.
// The row test only checks presses, so render the actions inline.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = require('react');
  const { View } = require('react-native');

  function MockSwipeable({
    children,
    renderRightActions,
  }: {
    children?: React.ReactNode;
    renderRightActions?: () => React.ReactNode;
  }) {
    return React.createElement(View, null, children, renderRightActions?.());
  }

  return { __esModule: true, default: MockSwipeable };
});

// gesture-handler 3 needs its native module and fires RectButton's onPress from
// native gesture events, which fireEvent.press cannot drive.
jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { Pressable } = require('react-native');

  function MockRectButton({
    enabled,
    ...props
  }: React.ComponentProps<typeof Pressable> & { enabled?: boolean }) {
    return React.createElement(Pressable, { ...props, disabled: enabled === false });
  }

  return { RectButton: MockRectButton };
});

import { PantryRow } from '@/features/pantry/screens/PantryScreen';
import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { renderWithTheme } from '@/test/renderWithTheme';

const milk: PantryItem = {
  id: 'milk-1',
  name: 'Milk',
  quantity: 1,
  unit: 'l',
};

describe('PantryRow', () => {
  test('edits on press, keeps delete behind swipe, and ignores long press', async () => {
    const onEdit = jest.fn();
    const onRemove = jest.fn();
    const onChangeQuantity = jest.fn();
    await renderWithTheme(
      <PantryRow item={milk} onEdit={onEdit} onRemove={onRemove} onChangeQuantity={onChangeQuantity} />,
    );

    expect(screen.getByText('1 l')).toBeTruthy();
    expect(screen.queryByLabelText('trash-outline')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Milk'));
    expect(onEdit).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByLabelText('Milk'), 'longPress');
    expect(onRemove).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText(`${bg.pantry.remove} Milk`));
    expect(onRemove).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByLabelText(`${bg.pantry.decreaseQuantity} Milk`));
    expect(onChangeQuantity).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText(`${bg.pantry.increaseQuantity} Milk`));
    expect(onChangeQuantity).toHaveBeenCalledWith(2);
  });

  test('increases a fractional quantity by 0.1', async () => {
    const onChangeQuantity = jest.fn();
    await renderWithTheme(
      <PantryRow
        item={{ ...milk, quantity: 1.5 }}
        onEdit={jest.fn()}
        onRemove={jest.fn()}
        onChangeQuantity={onChangeQuantity}
      />,
    );

    await fireEvent.press(screen.getByLabelText(`${bg.pantry.increaseQuantity} Milk`));
    expect(onChangeQuantity).toHaveBeenCalledWith(1.6);

    await fireEvent.press(screen.getByLabelText(`${bg.pantry.decreaseQuantity} Milk`));
    expect(onChangeQuantity).toHaveBeenCalledWith(1.4);
  });
});
