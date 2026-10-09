import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import { PANTRY_MODES, type PantryMode } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';

const MODE_LABELS: Record<PantryMode, { title: string; subtitle: string }> = {
  pantry_only: {
    title: bg.suggestions.pantryModeOnlyAvailable,
    subtitle: bg.suggestions.pantryModeOnlyAvailableSub,
  },
  mainly_pantry: {
    title: bg.suggestions.pantryModeMainlyAvailable,
    subtitle: bg.suggestions.pantryModeMainlyAvailableSub,
  },
  shopping_trip: {
    title: bg.suggestions.pantryModeShoppingTrip,
    subtitle: bg.suggestions.pantryModeShoppingTripSub,
  },
  use_soon: {
    title: bg.suggestions.pantryModeUseSoon,
    subtitle: bg.suggestions.pantryModeUseSoonSub,
  },
};

const MODE_IMAGES: Record<PantryMode, number> = {
  pantry_only: require('../../../../assets/pantry-purist.png'),
  mainly_pantry: require('../../../../assets/pantry-first.png'),
  shopping_trip: require('../../../../assets/shop-to-cook.png'),
  use_soon: require('../../../../assets/expire-watch.png'),
};

type Props = {
  value: PantryMode;
  onChange: (mode: PantryMode) => void;
  /** When true, the use_soon option cannot be selected (no expiring items). */
  useSoonDisabled?: boolean;
};

/** Required, single-select choice governing how strictly a generated recipe sticks to the pantry vs. suggests a shopping trip. */
export function PantryModeSelector({ value, onChange, useSoonDisabled }: Props) {
  const { palette, scheme } = useAppTheme();
  const wellColor = scheme === 'dark' ? palette.border : palette.cream;

  return (
    <View style={styles.list}>
      <AppText variant="label">{bg.suggestions.pantryModeTitle}</AppText>
      <View style={styles.grid}>
        {PANTRY_MODES.map((mode) => {
          const active = mode === value;
          const labels = MODE_LABELS[mode];
          const modeDisabled = mode === 'use_soon' && useSoonDisabled;
          return (
            <Pressable
              key={mode}
              onPress={() => {
                if (!modeDisabled) onChange(mode);
              }}
              disabled={modeDisabled}
              accessibilityRole="radio"
              accessibilityLabel={`${labels.title}. ${labels.subtitle}`}
              accessibilityState={{ selected: active, disabled: Boolean(modeDisabled) }}
              style={({ pressed }) => [
                styles.card,
                {
                  borderColor: active ? palette.primary : palette.chipBorder,
                  backgroundColor: active ? palette.primaryMuted : palette.card,
                  borderWidth: active ? 1.5 : 1,
                  opacity: modeDisabled ? 0.45 : pressed ? 0.88 : 1,
                },
              ]}
            >
              {active ? (
                <View style={[styles.badge, { backgroundColor: palette.primary }]}>
                  <Ionicons name="checkmark" size={12} color={palette.primaryContrast} />
                </View>
              ) : null}
              <View style={[styles.imageWell, { backgroundColor: wellColor }]}>
                <Image source={MODE_IMAGES[mode]} style={styles.modeImage} resizeMode="cover" />
              </View>
              <AppText
                numberOfLines={2}
                style={[styles.title, { color: active ? palette.brassText : palette.text }]}
              >
                {labels.title}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  card: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 148,
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
  },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    zIndex: 1,
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageWell: {
    height: 88,
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeImage: {
    width: '100%',
    height: '100%',
  },
  title: {
    minHeight: 36,
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 18,
  },
});
