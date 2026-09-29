import React, { useEffect, useState } from 'react';
import { Image, StyleSheet } from 'react-native';

import { radius, spacing } from '@/shared/theme/spacing';

type Props = {
  uri?: string;
};

/**
 * Dish photo for a generated/favorited recipe. Renders nothing when there is
 * no `image_url` (e.g. Unsplash lookup skipped/failed server-side) or if the
 * image itself fails to load — suggestions/favorites must work fine without it.
 */
export function RecipeImage({ uri }: Props) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [uri]);

  if (!uri || failed) return null;

  return (
    <Image
      source={{ uri }}
      style={styles.image}
      resizeMode="cover"
      accessibilityIgnoresInvertColors
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    height: 180,
    borderRadius: radius.xl,
    marginBottom: spacing.md,
  },
});
