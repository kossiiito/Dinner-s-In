import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import {
  MEAL_PREFERENCE_GROUPS,
  PERSISTENT_MEAL_PREFERENCE_IDS,
  type MealPreferenceGroupId,
  type MealPreferences,
  type PersistentMealPreferenceGroupId,
  toggleMealPreference,
} from '@/features/preferences/mealPreferences';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { radius, spacing } from '@/shared/theme/spacing';
import { subtleShadow } from '@/shared/theme/shadows';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  value: MealPreferences;
  onChange: (value: MealPreferences) => void;
  /** Ideas keeps one-time filters. Settings passes persistent group ids. */
  layout?: 'full' | 'generate';
  groupIds?: readonly PersistentMealPreferenceGroupId[];
};

const COOKING_TIME_OPTIONS = ['Up to 15 min', 'Up to 30 min', 'Up to 45 min', '45+ min'] as const;
const COOKING_TIME_BADGES = ['15 min', '30 min', '45 min', '45+ min'] as const;
const THUMB_SIZE = 24;
const BADGE_WIDTH = 76;

export function MealPreferencesSelector({ value, onChange, layout = 'full', groupIds }: Props) {
  if (layout === 'generate') {
    return <GenerateMealPreferences value={value} onChange={onChange} />;
  }
  return (
    <PreferenceGroupList
      groupIds={groupIds ?? PERSISTENT_MEAL_PREFERENCE_IDS}
      value={value}
      onChange={onChange}
    />
  );
}

export function PreferenceGroupList({
  groupIds,
  value,
  onChange,
}: {
  groupIds: readonly PersistentMealPreferenceGroupId[];
  value: MealPreferences;
  onChange: (value: MealPreferences) => void;
}) {
  return (
    <View style={styles.container}>
      {groupIds.map((groupId) => {
        const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
        if (!group) return null;
        return (
          <View key={group.id} style={styles.group}>
            <AppText variant="label">{group.label}</AppText>
            <View style={styles.wrapChips}>
              {group.options.map((option) => (
                <PreferenceChip
                  key={option}
                  label={option}
                  selected={(value[group.id] ?? []).includes(option)}
                  accessibilityRole={group.mode === 'single' ? 'radio' : 'button'}
                  onPress={() => onChange(toggleMealPreference(value, group.id, option))}
                />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function orderedOptions(group: (typeof MEAL_PREFERENCE_GROUPS)[number]): string[] {
  const popular = new Set<string>(group.popularOptions);
  const leading = group.popularOptions.filter((option) =>
    (group.options as readonly string[]).includes(option),
  );
  const rest = group.options.filter((option) => !popular.has(option));
  return [...leading, ...rest];
}

function selectionHaptic() {
  // The JS package can load before a dev-client rebuild includes the native module.
  void import('expo-haptics')
    .then((Haptics) => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light))
    .catch(() => undefined);
}

type PreferenceChipProps = {
  label: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityRole?: 'button' | 'radio';
  accessibilityLabel?: string;
  roomy?: boolean;
};

export function PreferenceChip({
  label,
  selected,
  onPress,
  accessibilityRole = 'button',
  accessibilityLabel,
  roomy,
}: PreferenceChipProps) {
  const { palette, scheme } = useAppTheme();
  const active = Boolean(selected);
  const isDark = scheme === 'dark';

  return (
    <Pressable
      onPress={() => {
        selectionHaptic();
        onPress();
      }}
      hitSlop={{ top: spacing.xs, bottom: spacing.xs }}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.chip,
        roomy ? styles.chipRoomy : null,
        {
          backgroundColor: active ? palette.primaryMuted : isDark ? palette.border : palette.cream,
          borderColor: active ? palette.primary : palette.border,
          borderWidth: active ? 1.5 : 1,
          opacity: pressed ? 0.88 : 1,
        },
      ]}
    >
      <AppText
        style={{
          color: active ? palette.brassText : palette.text,
          ...typography.chip,
          fontWeight: active ? '600' : '500',
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

export function CookingTimeSlider({
  value,
  surfaceColor,
  onChange,
  inline = false,
}: {
  value: string | undefined;
  surfaceColor: string;
  onChange: (value: string) => void;
  inline?: boolean;
}) {
  const { palette, scheme } = useAppTheme();
  const [sliderWidth, setSliderWidth] = useState(1);
  const index = Math.max(0, COOKING_TIME_OPTIONS.indexOf(value as (typeof COOKING_TIME_OPTIONS)[number]));
  const option = COOKING_TIME_OPTIONS[index] ?? COOKING_TIME_OPTIONS[0];
  const badge = COOKING_TIME_BADGES[index] ?? COOKING_TIME_BADGES[0];
  const minutes = (index + 1) * 15;
  const usable = Math.max(1, sliderWidth - THUMB_SIZE);
  const thumbCenter = (index / (COOKING_TIME_OPTIONS.length - 1)) * usable + THUMB_SIZE / 2;
  const badgeLeft = Math.min(
    Math.max(0, thumbCenter - BADGE_WIDTH / 2),
    Math.max(0, sliderWidth - BADGE_WIDTH),
  );

  const selectIndex = (nextIndex: number) => {
    const clamped = Math.min(COOKING_TIME_OPTIONS.length - 1, Math.max(0, nextIndex));
    const next = COOKING_TIME_OPTIONS[clamped];
    if (!next || next === value) return;
    selectionHaptic();
    onChange(next);
  };

  const trackHeight = inline ? spacing.xs : spacing.sm;

  return (
    <View style={styles.sliderWrap}>
      {inline ? null : (
        <View style={styles.badgeSlot}>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: palette.primary,
                left: badgeLeft,
              },
            ]}
          >
            <AppText style={{ color: palette.primaryContrast, ...typography.badge }}>{badge}</AppText>
          </View>
        </View>
      )}
      <Pressable
        style={styles.slider}
        onLayout={(event) => setSliderWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          const fraction = (event.nativeEvent.locationX - THUMB_SIZE / 2) / usable;
          selectIndex(Math.round(fraction * (COOKING_TIME_OPTIONS.length - 1)));
        }}
        accessibilityRole="adjustable"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const delta = event.nativeEvent.actionName === 'increment' ? 1 : -1;
          selectIndex(index + delta);
        }}
        accessibilityLabel={bg.settings.cookingTimeLabel}
        accessibilityValue={{ min: 15, max: 60, now: minutes, text: option }}
      >
        <View style={[styles.sliderTrack, { backgroundColor: palette.border, height: trackHeight }]}>
          <View
            style={[
              styles.sliderFill,
              {
                backgroundColor: palette.primary,
                width: thumbCenter,
                height: trackHeight,
              },
            ]}
          />
        </View>
        <View
          style={[
            styles.sliderThumb,
            inline
              ? {
                  backgroundColor: palette.card,
                  borderColor: palette.primary,
                  ...subtleShadow(scheme),
                }
              : {
                  backgroundColor: palette.primary,
                  borderColor: surfaceColor,
                },
            {
              left: thumbCenter - THUMB_SIZE / 2,
            },
          ]}
        />
      </Pressable>
      <View style={styles.sliderLabels}>
        <AppText variant="caption">15 min</AppText>
        <AppText variant="caption">60+ min</AppText>
      </View>
    </View>
  );
}

function SectionHeading({ title }: { title: string }) {
  const { palette } = useAppTheme();
  return (
    <AppText variant="label" style={[styles.sectionHeading, { color: palette.textMuted }]}>
      {title}
    </AppText>
  );
}

function GenerateMealPreferences({
  value,
  onChange,
}: {
  value: MealPreferences;
  onChange: (value: MealPreferences) => void;
}) {
  const { palette } = useAppTheme();
  const [moreOpen, setMoreOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [customText, setCustomText] = useState('');
  const [mealTypeUsesChips, setMealTypeUsesChips] = useState(false);
  const timeIndex = Math.max(
    0,
    COOKING_TIME_OPTIONS.indexOf(value.cooking_time?.[0] as (typeof COOKING_TIME_OPTIONS)[number]),
  );
  const timeBadge = COOKING_TIME_BADGES[timeIndex] ?? COOKING_TIME_BADGES[0];

  const addCustom = () => {
    const next = customText.trim();
    if (!next || next.length > 40) {
      showAppDialog({
        title: bg.suggestions.customPreferenceTitle,
        message: bg.suggestions.customPreferenceInvalid,
      });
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

  const chips = (groupId: MealPreferenceGroupId) => {
    const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
    if (!group) return null;
    return (
      <View key={group.id} style={styles.generateField}>
        <AppText variant="label">{group.label}</AppText>
        <View style={styles.wrapChips}>
          {orderedOptions(group).map((option) => (
            <PreferenceChip
              key={option}
              roomy
              label={option}
              selected={(value[group.id] ?? []).includes(option)}
              accessibilityRole={group.mode === 'single' ? 'radio' : 'button'}
              onPress={() => onChange(toggleMealPreference(value, group.id, option))}
            />
          ))}
        </View>
      </View>
    );
  };

  const segment = (groupId: MealPreferenceGroupId, onOverflow?: () => void) => {
    const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === groupId);
    if (!group) return null;
    return (
      <View key={group.id} style={styles.generateField}>
        <AppText variant="label">{group.label}</AppText>
        <SegmentedControl
          options={group.options}
          value={(value[group.id] ?? [])[0]}
          accessibilityLabel={group.label}
          onChange={(option) => onChange({ ...value, [group.id]: [option] })}
          onOverflow={onOverflow}
        />
      </View>
    );
  };

  const mealType = () => {
    if (!mealTypeUsesChips) return segment('meal_type', () => setMealTypeUsesChips(true));
    const group = MEAL_PREFERENCE_GROUPS.find((item) => item.id === 'meal_type');
    if (!group) return null;
    const selected = value.meal_type?.[0];
    return (
      <View key={group.id} style={styles.generateField}>
        <AppText variant="label">{group.label}</AppText>
        <View accessibilityRole="radiogroup" accessibilityLabel={group.label} style={styles.wrapChips}>
          {group.options.map((option) => (
            <PreferenceChip
              key={option}
              roomy
              label={option}
              selected={option === selected}
              accessibilityRole="radio"
              onPress={() => {
                if (option === selected) return;
                onChange({ ...value, meal_type: [option] });
              }}
            />
          ))}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.generate}>
      <View style={styles.generateSection}>
        <SectionHeading title={bg.suggestions.dietaryRequirements} />
        {mealType()}
      </View>

      <View style={styles.generateSection}>
        <SectionHeading title={bg.suggestions.cookingPreferences} />
        {segment('difficulty')}
        <View style={styles.generateField}>
          <View style={styles.inlineLabel}>
            <AppText variant="label">{bg.suggestions.cookingTime}</AppText>
            <AppText variant="label" style={{ color: palette.primary }}>
              {timeBadge}
            </AppText>
          </View>
          <CookingTimeSlider
            inline
            value={value.cooking_time?.[0]}
            surfaceColor={palette.background}
            onChange={(option) => onChange({ ...value, cooking_time: [option] })}
          />
        </View>
      </View>

      <View style={styles.generateSection}>
        <Pressable
          onPress={() => setMoreOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: moreOpen }}
          accessibilityLabel={bg.suggestions.moreFilters}
          style={styles.accordionHeader}
        >
          <SectionHeading title={bg.suggestions.moreFilters} />
          <Ionicons
            name={moreOpen ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={palette.textMuted}
          />
        </Pressable>
        {moreOpen ? (
          <View style={styles.generateSection}>
            {chips('cooking_style')}
            <View style={styles.wrapChips}>
              {(value.custom ?? []).map((item) => (
                <PreferenceChip
                  key={item}
                  roomy
                  label={`${item} ×`}
                  selected
                  onPress={() =>
                    onChange({ ...value, custom: (value.custom ?? []).filter((entry) => entry !== item) })
                  }
                />
              ))}
              <PreferenceChip
                roomy
                label={bg.suggestions.addCustomPreference}
                onPress={() => setCustomOpen(true)}
              />
            </View>
          </View>
        ) : null}
      </View>

      <Modal visible={customOpen} transparent animationType="fade" onRequestClose={() => setCustomOpen(false)}>
        <View style={[styles.overlay, { backgroundColor: palette.scrim }]}>
          <View style={[styles.modal, { backgroundColor: palette.surface }]}>
            <AppText variant="subtitle">{bg.suggestions.customPreferenceTitle}</AppText>
            <AppText variant="muted" style={{ marginTop: spacing.xs }}>
              {bg.suggestions.customPreferenceHint}
            </AppText>
            <TextInput
              value={customText}
              onChangeText={setCustomText}
              placeholder={bg.suggestions.customPreferencePlaceholder}
              placeholderTextColor={palette.textMuted}
              maxLength={40}
              autoFocus
              style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
            />
            <PrimaryButton title={bg.suggestions.addCustomPreference} variant="brass" onPress={addCustom} />
            <Pressable onPress={() => setCustomOpen(false)} style={styles.cancel} accessibilityRole="button">
              <AppText variant="label">{bg.common.cancel}</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function SegmentedControl({
  options,
  value,
  onChange,
  accessibilityLabel,
  onOverflow,
}: {
  options: readonly string[];
  value: string | undefined;
  onChange: (option: string) => void;
  accessibilityLabel: string;
  onOverflow?: () => void;
}) {
  const { palette, scheme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const selectedIndex = options.findIndex((option) => option === value);
  const segmentWidth = options.length > 0 ? Math.max(0, trackWidth - spacing.xs * 2) / options.length : 0;
  const offset = useSharedValue(0);

  useEffect(() => {
    const next = spacing.xs + Math.max(0, selectedIndex) * segmentWidth;
    offset.value = reducedMotion || segmentWidth === 0 ? next : withSpring(next, { damping: 22, stiffness: 260 });
  }, [offset, reducedMotion, segmentWidth, selectedIndex]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.value }],
  }));

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
      style={[
        styles.segmentTrack,
        { backgroundColor: scheme === 'dark' ? palette.border : palette.cream },
      ]}
    >
      {segmentWidth > 0 && selectedIndex >= 0 ? (
        <Animated.View
          style={[
            styles.segmentPill,
            { width: segmentWidth, backgroundColor: palette.card },
            subtleShadow(scheme),
            pillStyle,
          ]}
        />
      ) : null}
      {options.map((option) => {
        const active = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={option}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (option === value) return;
              selectionHaptic();
              onChange(option);
            }}
            style={styles.segment}
          >
            <AppText
              numberOfLines={2}
              onTextLayout={
                onOverflow
                  ? (event) => {
                      const lines = event.nativeEvent.lines;
                      if (lines.length === 0 || lines.every((line) => line.text.length === 0 || line.width === 0)) return;
                      // A wrap still contains the full label. A shorter result was clipped at 13px.
                      const rendered = lines.map((line) => line.text).join('').replace(/\s/g, '');
                      if (rendered !== option.replace(/\s/g, '')) onOverflow();
                    }
                  : undefined
              }
              style={{
                color: active ? palette.brassText : palette.text,
                fontSize: 13,
                fontWeight: active ? '600' : '500',
                lineHeight: 16,
                textAlign: 'center',
              }}
            >
              {option}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  group: { gap: spacing.sm },
  chip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  chipRoomy: { minHeight: 44, paddingHorizontal: spacing.md },
  generate: { gap: spacing.xxl },
  generateSection: { gap: spacing.lg },
  generateField: { gap: spacing.xs },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  inlineLabel: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  wrapChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  accordionHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  segmentTrack: {
    flexDirection: 'row',
    borderRadius: radius.md,
    padding: spacing.xs,
    position: 'relative',
  },
  segmentPill: {
    position: 'absolute',
    top: spacing.xs,
    bottom: spacing.xs,
    borderRadius: radius.sm,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    zIndex: 1,
  },
  sliderWrap: { gap: spacing.sm },
  badgeSlot: { height: 28, justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 0,
    width: BADGE_WIDTH,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slider: { width: '100%', height: 44, justifyContent: 'center' },
  sliderTrack: { height: spacing.sm, borderRadius: radius.pill, overflow: 'hidden' },
  sliderFill: { height: spacing.sm, borderRadius: radius.pill },
  sliderThumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: radius.pill,
    borderWidth: 2,
    top: (44 - THUMB_SIZE) / 2,
  },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  overlay: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  modal: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  input: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, minHeight: 44 },
  cancel: { alignItems: 'center', minHeight: 44, justifyContent: 'center' },
});
