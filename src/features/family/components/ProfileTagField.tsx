import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, View } from 'react-native';

import { PreferenceChip } from '@/features/preferences/components/MealPreferencesSelector';
import {
  addCustomTag,
  customTags,
  isTagSelected,
  removeTag,
  toggleTag,
} from '@/features/family/profileTags';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

type Props = {
  label: string;
  presets: readonly string[];
  value: readonly string[];
  onChange: (value: string[]) => void;
};

export function ProfileTagField({ label, presets, value, onChange }: Props) {
  const { palette } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const extras = customTags(value, presets);

  const close = () => {
    setOpen(false);
    setDraft('');
  };

  const confirm = () => {
    const result = addCustomTag(value, draft, presets);
    if (!result.ok) {
      showAppDialog({
        title: bg.family.customTagTitle,
        message: bg.family.customTagInvalid,
      });
      return;
    }
    if (result.added) onChange(result.values);
    close();
  };

  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={styles.chips}>
        {presets.map((preset) => (
          <PreferenceChip
            key={preset}
            roomy
            label={preset}
            selected={isTagSelected(value, preset)}
            onPress={() => onChange(toggleTag(value, preset))}
          />
        ))}
        {extras.map((item) => (
          <PreferenceChip
            key={item}
            roomy
            label={`${item} ×`}
            selected
            onPress={() => onChange(removeTag(value, item))}
          />
        ))}
        <PreferenceChip roomy label={bg.family.addTag} onPress={() => setOpen(true)} />
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView
          style={[styles.overlay, { backgroundColor: palette.scrim }]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.modal, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <AppText variant="subtitle">{bg.family.customTagTitle}</AppText>
            <Input
              value={draft}
              onChangeText={setDraft}
              placeholder={bg.family.customTagPlaceholder}
              maxLength={40}
              autoFocus
            />
            <PrimaryButton title={bg.family.addTag} onPress={confirm} />
            <PrimaryButton
              title={bg.family.cancel}
              variant="secondary"
              onPress={close}
              style={{ borderWidth: 1, borderColor: palette.textMuted }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modal: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
});
