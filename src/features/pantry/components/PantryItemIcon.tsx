import React from 'react';
import { Image } from 'react-native';

import { PANTRY_ICON_SOURCES } from '@/features/pantry/icons/pantryIconSources';
import { resolvePantryIconId } from '@/features/pantry/utils/pantryItemIcon';

type Props = {
  name: string;
  category?: string;
  size: number;
};

export function PantryItemIcon({ name, category, size }: Props) {
  const id = resolvePantryIconId({ name, category });
  return (
    <Image
      source={PANTRY_ICON_SOURCES[id]}
      style={{ width: size, height: size }}
      resizeMode="contain"
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
    />
  );
}
