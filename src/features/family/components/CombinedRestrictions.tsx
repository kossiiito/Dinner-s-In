import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import type { DinnerShareMergedSummary } from '@/features/family/types';
import { DIET_OPTIONS } from '@/features/preferences/dietTags';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';

type BadgeVariant = 'default' | 'warning' | 'success';

type Group = {
  key: string;
  label: string;
  items: { key: string; label: string }[];
  variant: BadgeVariant;
};

type Props = {
  merged: DinnerShareMergedSummary;
  style?: ViewStyle;
};

function dietChipLabel(id: string): string {
  return DIET_OPTIONS.find((option) => option.id === id)?.label ?? id;
}

function chipItems(values: readonly string[], labelFor?: (value: string) => string): Group['items'] {
  return values.map((value, index) => ({
    key: `${value}-${index}`,
    label: labelFor ? labelFor(value) : value,
  }));
}

function restrictionGroups(merged: DinnerShareMergedSummary): Group[] {
  const groups: Group[] = [
    {
      key: 'allergens',
      label: bg.family.combinedAllergens,
      items: chipItems(merged.allergens),
      variant: 'warning',
    },
    {
      key: 'diet',
      label: bg.family.combinedDiet,
      items: chipItems(merged.dietTags, dietChipLabel),
      variant: 'default',
    },
    {
      key: 'dislikes',
      label: bg.family.combinedDislikes,
      items: chipItems(merged.dislikes),
      variant: 'warning',
    },
    {
      key: 'likes',
      label: bg.family.combinedLikes,
      items: chipItems(merged.likes),
      variant: 'success',
    },
  ];
  return groups.filter((group) => group.items.length > 0);
}

export function CombinedRestrictions({ merged, style }: Props) {
  const groups = restrictionGroups(merged);

  return (
    <View style={[styles.root, style]}>
      <AppText variant="subtitle">{bg.family.combinedTitle}</AppText>
      {groups.length === 0 ? (
        <AppText variant="muted">{bg.family.noCombinedRestrictions}</AppText>
      ) : (
        groups.map((group) => (
          <View key={group.key} style={styles.group}>
            <AppText variant="caption">{group.label}</AppText>
            <View style={styles.chips}>
              {group.items.map((item) => (
                <Badge key={item.key} label={item.label} variant={group.variant} />
              ))}
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  group: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
