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
  const { palette } = useAppTheme();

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
                  backgroundColor: active ? palette.primaryMuted : palette.cream,
                  borderWidth: active ? 2 : 1,
                  opacity: modeDisabled ? 0.45 : pressed ? 0.8 : 1,
                  shadowColor: palette.primary,
                  shadowOpacity: active ? 0.28 : 0,
                  shadowRadius: active ? 8 : 0,
                  shadowOffset: { width: 0, height: 0 },
                  elevation: active ? 4 : 0,
                },
              ]}
            >
              <View style={styles.selectionRow}>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={active ? palette.primary : palette.textMuted}
                />
              </View>
              <Image source={MODE_IMAGES[mode]} style={styles.modeImage} resizeMode="cover" />
              <AppText style={{ color: active ? palette.primary : palette.text, fontWeight: active ? '700' : '500' }}>
                {labels.title}
              </AppText>
              <AppText variant="caption">{labels.subtitle}</AppText>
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
    minHeight: 180,
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.lg,
  },
  selectionRow: {
    height: 22,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  modeImage: {
    width: 104,
    height: 104,
    alignSelf: 'center',
    borderRadius: radius.lg,
    marginBottom: spacing.xs,
  },
});
