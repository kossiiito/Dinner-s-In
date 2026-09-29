import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import {
  MEAL_PREFERENCE_GROUPS,
  MealPreferences,
  toggleMealPreference,
} from '@/features/preferences/mealPreferences';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Chip } from '@/shared/ui/Chip';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = {
  value: MealPreferences;
  onChange: (value: MealPreferences) => void;
};

export function MealPreferencesSelector({ value, onChange }: Props) {
  const { palette } = useAppTheme();
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');

  const addCustom = () => {
    const next = customText.trim();
    if (!next || next.length > 40) {
      Alert.alert(bg.suggestions.customPreferenceTitle, bg.suggestions.customPreferenceInvalid);
      return;
    }
    const custom = value.custom ?? [];
    if (custom.some((item) => item.toLowerCase() === next.toLowerCase())) {
      setCustomOpen(false);
      setCustomText('');
      return;
    }
    onChange({ ...value, custom: [...custom, next] });
    setCustomOpen(false);
    setCustomText('');
  };

  return (
    <View style={styles.container}>
      <AppText variant="label">{bg.suggestions.mealPreferences}</AppText>
      {MEAL_PREFERENCE_GROUPS.map((group) => (
        <View key={group.id} style={styles.group}>
          <AppText variant="caption">{group.label}</AppText>
          {group.id === 'cooking_time' ? (
            <CookingTimeSlider
              value={value[group.id]?.[0]}
              onChange={(option) => onChange({ ...value, cooking_time: [option] })}
            />
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalChips}
            >
              {group.options.map((option, index) => (
                <React.Fragment key={option}>
                  {index === 0 && group.popularOptions.length > 0 ? (
                    <AppText variant="caption" style={[styles.segmentLabel, { color: palette.primary }]}>
                      {bg.suggestions.popularOptions}
                    </AppText>
                  ) : null}
                  {index === group.popularOptions.length && group.popularOptions.length > 0 ? (
                    <>
                      <View style={[styles.optionDivider, { backgroundColor: palette.border }]} />
                      <AppText variant="caption" style={styles.segmentLabel}>
                        {bg.suggestions.moreOptions}
                      </AppText>
                    </>
                  ) : null}
                  <Chip
                    label={option}
                    selected={(value[group.id] ?? []).includes(option)}
                    onPress={() => onChange(toggleMealPreference(value, group.id, option))}
                  />
                </React.Fragment>
              ))}
            </ScrollView>
          )}
        </View>
      ))}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalChips}>
        {(value.custom ?? []).map((item) => (
          <Chip
            key={item}
            label={`${item} ×`}
            selected
            onPress={() => onChange({ ...value, custom: (value.custom ?? []).filter((entry) => entry !== item) })}
          />
        ))}
        <Chip label={bg.suggestions.addCustomPreference} onPress={() => setCustomOpen(true)} />
      </ScrollView>
      <Modal visible={customOpen} transparent animationType="fade" onRequestClose={() => setCustomOpen(false)}>
        <View style={styles.overlay}>
          <View style={[styles.modal, { backgroundColor: palette.surface }]}>
            <AppText variant="subtitle">{bg.suggestions.customPreferenceTitle}</AppText>
            <AppText variant="muted" style={{ marginTop: spacing.xs }}>
              {bg.suggestions.customPreferenceHint}
            </AppText>
            <TextInput
              value={customText}
              onChangeText={setCustomText}
              placeholder={bg.suggestions.customPreferencePlaceholder}
              maxLength={40}
              autoFocus
              style={[styles.input, { color: palette.text, borderColor: palette.border }]}
            />
            <PrimaryButton title={bg.suggestions.addCustomPreference} variant="brass" onPress={addCustom} />
            <Pressable onPress={() => setCustomOpen(false)} style={styles.cancel}>
              <AppText variant="label">{bg.common.cancel}</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const COOKING_TIME_OPTIONS = ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min'] as const;

function CookingTimeSlider({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (value: string) => void;
}) {
  const { palette } = useAppTheme();
  const [sliderWidth, setSliderWidth] = useState(1);
  const index = Math.max(0, COOKING_TIME_OPTIONS.indexOf(value as (typeof COOKING_TIME_OPTIONS)[number]));
  const option = COOKING_TIME_OPTIONS[index];
  const minutes = (index + 1) * 15;

  return (
    <View style={styles.sliderWrap}>
      <AppText variant="label" accessibilityLabel={`Cooking time: ${option}`}>
        {option}
      </AppText>
      <Pressable
        style={styles.slider}
        onLayout={(event) => setSliderWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          const fraction = event.nativeEvent.locationX / sliderWidth;
          const nextIndex = Math.round(fraction * (COOKING_TIME_OPTIONS.length - 1));
          onChange(COOKING_TIME_OPTIONS[Math.min(3, Math.max(0, nextIndex))]);
        }}
        accessibilityRole="adjustable"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const delta = event.nativeEvent.actionName === 'increment' ? 1 : -1;
          onChange(COOKING_TIME_OPTIONS[Math.min(3, Math.max(0, index + delta))]);
        }}
        accessibilityLabel="Cooking time"
        accessibilityValue={{ min: 15, max: 60, now: minutes, text: option }}
      >
        <View style={[styles.sliderTrack, { backgroundColor: palette.border }]}>
          <View
            style={[
              styles.sliderFill,
              { backgroundColor: palette.primary, width: `${(index / (COOKING_TIME_OPTIONS.length - 1)) * 100}%` },
            ]}
          />
          <View
            style={[
              styles.sliderThumb,
              {
                backgroundColor: palette.primary,
                left: `${(index / (COOKING_TIME_OPTIONS.length - 1)) * 100}%`,
              },
            ]}
          />
        </View>
      </Pressable>
      <View style={styles.sliderLabels}>
        <AppText variant="caption">15 min</AppText>
        <AppText variant="caption">60+ min</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  group: { gap: spacing.xs },
  horizontalChips: { alignItems: 'center', gap: spacing.xs, paddingRight: spacing.sm },
  segmentLabel: { paddingHorizontal: spacing.xs },
  optionDivider: { width: 1, height: 28, marginHorizontal: spacing.xs },
  sliderWrap: { gap: spacing.xs },
  slider: { width: '100%', height: 40, justifyContent: 'center' },
  sliderTrack: { height: 4, borderRadius: radius.pill },
  sliderFill: { height: 4, borderRadius: radius.pill },
  sliderThumb: { position: 'absolute', width: 20, height: 20, borderRadius: radius.pill, marginLeft: -10 },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  overlay: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: '#0008' },
  modal: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, minHeight: 44 },
  cancel: { alignItems: 'center', padding: spacing.sm },
});
