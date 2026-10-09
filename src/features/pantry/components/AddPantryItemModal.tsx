import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import type { PantryUnit } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type UnitOption = { value: PantryUnit; label: string };

const UNIT_OPTIONS: UnitOption[] = [
  { value: 'g', label: bg.pantry.unitGram },
  { value: 'kg', label: bg.pantry.unitKilogram },
  { value: 'ml', label: bg.pantry.unitMilliliter },
  { value: 'pcs', label: bg.pantry.unitCount },
];

export type AddPantryItemResult = {
  name: string;
  quantity?: number;
  unit?: PantryUnit;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onSubmit: (item: AddPantryItemResult) => void;
  /** Defaults to 'add'. 'edit' pre-fills the fields from `initialItem` and swaps the copy. */
  mode?: 'add' | 'edit';
  initialItem?: AddPantryItemResult;
  fixedName?: string;
  defaultUnit?: PantryUnit;
  quantityRequired?: boolean;
};

export function AddPantryItemModal({
  visible,
  onClose,
  onSubmit,
  mode = 'add',
  initialItem,
  fixedName,
  defaultUnit = 'pcs',
  quantityRequired = false,
}: Props) {
  const { palette, scheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<PantryUnit>('pcs');
  const [unitOpen, setUnitOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName(fixedName ?? initialItem?.name ?? '');
    setQuantity(initialItem?.quantity != null ? String(initialItem.quantity) : '');
    setUnit(initialItem?.unit ?? defaultUnit);
    setUnitOpen(false);
    setError(null);
  };

  // Seed the fields whenever the modal is (re)opened, so switching between
  // "Add" and editing a different item always starts from the right values.
  useEffect(() => {
    if (visible) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialItem]);

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(bg.pantry.nameRequired);
      return;
    }
    const parsedQuantity = quantity.trim() ? Number(quantity.trim().replace(',', '.')) : undefined;
    if (
      quantityRequired &&
      (parsedQuantity == null || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0)
    ) {
      setError(bg.pantry.quantityRequired);
      return;
    }
    onSubmit({
      name: trimmedName,
      quantity: parsedQuantity != null && !Number.isNaN(parsedQuantity) ? parsedQuantity : undefined,
      unit,
    });
    reset();
  };

  const selectedLabel = UNIT_OPTIONS.find((o) => o.value === unit)?.label ?? '';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        style={[
          styles.overlay,
          { paddingTop: Math.max(spacing.lg, insets.top), paddingBottom: Math.max(spacing.lg, insets.bottom) },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <View
          style={[
            styles.card,
            cardShadow(scheme),
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <AppText variant="title" style={styles.title}>
            {mode === 'edit' ? bg.pantry.editModalTitle : bg.pantry.addModalTitle}
          </AppText>

          {fixedName ? (
            <AppText variant="subtitle" style={{ textAlign: 'center', color: palette.primary }}>
              {fixedName}
            </AppText>
          ) : (
            <View style={styles.field}>
              <Input
                label={bg.pantry.nameLabel}
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (error) setError(null);
                }}
                placeholder={bg.pantry.namePlaceholder}
                autoFocus
                returnKeyType="next"
              />
            </View>
          )}

          <View style={styles.field}>
            <Input
              label={bg.pantry.quantityLabel}
              value={quantity}
              onChangeText={(text) => {
                setQuantity(text);
                if (error) setError(null);
              }}
              placeholder={bg.pantry.quantityPlaceholder}
              autoFocus={Boolean(fixedName)}
              keyboardType="decimal-pad"
              returnKeyType="done"
            />
          </View>

          <View style={styles.field}>
            <AppText variant="label">{bg.pantry.unitLabel}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={bg.pantry.unitLabel}
              accessibilityState={{ expanded: unitOpen }}
              onPress={() => setUnitOpen((v) => !v)}
              style={[
                styles.selectBox,
                { borderColor: palette.chipBorder, backgroundColor: palette.cream },
              ]}
            >
              <AppText style={{ color: palette.text, fontSize: 16 }}>{selectedLabel}</AppText>
              <Ionicons
                name={unitOpen ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={palette.textMuted}
              />
            </Pressable>

            {unitOpen ? (
              <View
                style={[
                  styles.optionsList,
                  { borderColor: palette.chipBorder, backgroundColor: palette.card },
                ]}
              >
                {UNIT_OPTIONS.map((option) => {
                  const active = option.value === unit;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => {
                        setUnit(option.value);
                        setUnitOpen(false);
                      }}
                      style={[
                        styles.optionRow,
                        active ? { backgroundColor: palette.primaryMuted } : null,
                      ]}
                    >
                      <AppText
                        style={{
                          color: active ? palette.primary : palette.text,
                          fontWeight: active ? '600' : '400',
                        }}
                      >
                        {option.label}
                      </AppText>
                      {active ? (
                        <Ionicons name="checkmark" size={18} color={palette.primary} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {error ? <AppText style={{ color: palette.danger, fontSize: 13 }}>{error}</AppText> : null}

          <View style={styles.actions}>
            <PrimaryButton
              title={bg.pantry.cancel}
              variant="secondary"
              onPress={handleClose}
              style={styles.actionBtn}
            />
            <PrimaryButton
              title={mode === 'edit' ? bg.pantry.save : bg.pantry.add}
              variant="brass"
              onPress={handleSubmit}
              style={styles.actionBtn}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { textAlign: 'center' },
  field: { gap: spacing.sm },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 48,
  },
  optionsList: {
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actionBtn: { flex: 1 },
});
