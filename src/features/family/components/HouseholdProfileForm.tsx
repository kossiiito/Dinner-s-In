import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AvatarPicker } from '@/features/family/components/ProfileAvatar';
import { ProfileTagField } from '@/features/family/components/ProfileTagField';
import {
  PROFILE_ALLERGY_PRESETS,
  PROFILE_DISLIKE_PRESETS,
  PROFILE_LIKE_PRESETS,
  parseProfileAge,
  sanitizeProfileAgeInput,
  type HouseholdProfileFormState,
  type ProfileFormKind,
} from '@/features/family/profileTags';
import { PreferenceChip, SegmentedControl } from '@/features/preferences/components/MealPreferencesSelector';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

const KIND_OPTIONS: { value: ProfileFormKind; label: string }[] = [
  { value: 'child', label: bg.family.kindChild },
  { value: 'baby', label: bg.family.kindBaby },
  { value: 'adult_guest', label: bg.family.kindAdultGuest },
];

type Props = {
  value: HouseholdProfileFormState;
  saving: boolean;
  onChange: (value: HouseholdProfileFormState) => void;
  onSubmit: (ageYears: number | null) => void;
  onCancel: () => void;
};

export function HouseholdProfileForm({ value, saving, onChange, onSubmit, onCancel }: Props) {
  const { palette } = useAppTheme();
  const [ageError, setAgeError] = useState<string | null>(null);
  const [kindUsesChips, setKindUsesChips] = useState(false);
  const selectedKind = KIND_OPTIONS.find((option) => option.value === value.kind) ?? KIND_OPTIONS[0];

  const setKind = (kind: ProfileFormKind) => {
    setAgeError(null);
    onChange({ ...value, kind });
  };

  const save = () => {
    const parsed = parseProfileAge(value.ageYears, value.kind);
    if (!parsed.ok) {
      setAgeError(value.kind === 'adult_guest' ? bg.family.ageInvalidAdult : bg.family.ageInvalidChild);
      return;
    }
    setAgeError(null);
    onSubmit(parsed.value);
  };

  return (
    <View style={styles.form}>
      <Input
        label={bg.family.name}
        placeholder={bg.family.namePlaceholder}
        value={value.displayName}
        onChangeText={(displayName) => onChange({ ...value, displayName })}
      />
      <AvatarPicker value={value.avatarId} onChange={(avatarId) => onChange({ ...value, avatarId })} />
      <View style={styles.field}>
        <AppText variant="label">{bg.family.kind}</AppText>
        {kindUsesChips ? (
          <View accessibilityRole="radiogroup" accessibilityLabel={bg.family.kind} style={styles.chips}>
            {KIND_OPTIONS.map((option) => (
              <PreferenceChip
                key={option.value}
                roomy
                label={option.label}
                selected={option.value === value.kind}
                accessibilityRole="radio"
                onPress={() => setKind(option.value)}
              />
            ))}
          </View>
        ) : (
          <SegmentedControl
            options={KIND_OPTIONS.map((option) => option.label)}
            value={selectedKind.label}
            accessibilityLabel={bg.family.kind}
            onChange={(label) => {
              const next = KIND_OPTIONS.find((option) => option.label === label);
              if (next) setKind(next.value);
            }}
            onOverflow={() => setKindUsesChips(true)}
          />
        )}
      </View>
      <Input
        label={value.kind === 'adult_guest' ? bg.family.ageYearsOptional : bg.family.ageYears}
        placeholder={bg.family.agePlaceholder}
        value={value.ageYears}
        onChangeText={(ageYears) => {
          setAgeError(null);
          onChange({ ...value, ageYears: sanitizeProfileAgeInput(ageYears, value.kind) });
        }}
        keyboardType="decimal-pad"
        error={ageError ?? undefined}
      />
      <ProfileTagField
        label={bg.family.allergies}
        presets={PROFILE_ALLERGY_PRESETS}
        value={value.allergies}
        onChange={(allergies) => onChange({ ...value, allergies })}
      />
      <ProfileTagField
        label={bg.family.dislikes}
        presets={PROFILE_DISLIKE_PRESETS}
        value={value.dislikes}
        onChange={(dislikes) => onChange({ ...value, dislikes })}
      />
      <ProfileTagField
        label={bg.family.likes}
        presets={PROFILE_LIKE_PRESETS}
        value={value.likes}
        onChange={(likes) => onChange({ ...value, likes })}
      />
      <Input
        label={bg.family.notes}
        placeholder={bg.family.notesPlaceholder}
        value={value.notes}
        onChangeText={(notes) => onChange({ ...value, notes })}
        multiline
      />
      <PrimaryButton title={saving ? bg.family.saving : bg.family.save} loading={saving} onPress={save} />
      <PrimaryButton
        title={bg.family.cancel}
        variant="secondary"
        onPress={onCancel}
        style={{ borderWidth: 1, borderColor: palette.textMuted }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  field: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
