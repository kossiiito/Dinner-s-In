import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  SPICE_RACK_CATALOG,
  SPICE_RACK_CATEGORIES,
  type SpiceCategory,
  withCommonSpices,
} from '@/shared/constants/spices';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';

type Props = {
  visible: boolean;
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
};

const CATEGORY_LABELS: Record<SpiceCategory, string> = {
  spice: bg.settings.spiceRackSpices,
  herb: bg.settings.spiceRackHerbs,
  condiment: bg.settings.spiceRackCondiments,
  sweetener: bg.settings.spiceRackSweeteners,
};

export function SpiceRackModal({ visible, selectedIds, onChange, onClose }: Props) {
  const { palette } = useAppTheme();
  const insets = useSafeAreaInsets();
  const selected = new Set(selectedIds);

  const toggle = (id: string) => {
    onChange(selected.has(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={bg.common.cancel}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: palette.card,
              paddingBottom: insets.bottom + spacing.lg,
            },
          ]}
        >
          <AppText variant="title">{bg.settings.spiceRack}</AppText>
          <AppText variant="muted">{bg.settings.spiceRackHint}</AppText>
          <PrimaryButton
            title={bg.settings.spiceRackSelectCommon}
            variant="secondary"
            onPress={() => onChange(withCommonSpices(selectedIds))}
            style={{ borderWidth: 1, borderColor: palette.textMuted }}
          />
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            {SPICE_RACK_CATEGORIES.map((category) => (
              <View key={category} style={styles.group}>
                <AppText variant="label">{CATEGORY_LABELS[category]}</AppText>
                <View style={styles.chips}>
                  {SPICE_RACK_CATALOG.filter((item) => item.category === category).map((item) => {
                    const active = selected.has(item.id);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => toggle(item.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={item.label}
                        style={({ pressed }) => [
                          styles.chip,
                          {
                            backgroundColor: active ? palette.primaryMuted : palette.cream,
                            borderColor: active ? palette.primary : palette.chipBorder,
                            opacity: pressed ? 0.88 : 1,
                          },
                        ]}
                      >
                        <AppText
                          style={{
                            color: active ? palette.primary : palette.text,
                            fontWeight: active ? '600' : '500',
                          }}
                        >
                          {item.label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
          <PrimaryButton title={bg.settings.spiceRackDone} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
  },
  scrollView: { flexShrink: 1 },
  scroll: { gap: spacing.lg, paddingBottom: spacing.sm },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
