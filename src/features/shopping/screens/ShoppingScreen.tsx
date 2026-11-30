import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { PantryItemIcon } from '@/features/pantry/components/PantryItemIcon';
import { inferPantryCategory, pantryIconTone } from '@/features/pantry/utils/pantryDisplay';
import { readMutationError, useShoppingList, type ShoppingItem } from '@/features/shopping/hooks/useShoppingList';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { cardShadow } from '@/shared/theme/shadows';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';
import { Skeleton } from '@/shared/ui/Skeleton';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

type Props = NativeStackScreenProps<MoreStackParamList, 'Shopping'>;

export function ShoppingScreen(_props: Props) {
  const { palette } = useAppTheme();
  const { items, userId, addItem, toggleItem, removeItem, clearChecked, isAdding, isClearing, isLoading: listLoading } =
    useShoppingList();
  const { isLoading: authLoading } = useAuthSession();
  // The list query stays disabled until auth resolves.
  const isLoading = listLoading || authLoading;
  const [name, setName] = useState('');
  const openItems = items.filter((item) => !item.checked);
  const doneItems = items.filter((item) => item.checked);

  const handleAdd = () => {
    if (!name.trim() || !userId) return;
    void addItem(name)
      .then((inserted) => {
        setName('');
        if (!inserted) {
          showAppDialog({
            title: bg.shopping.title,
            message: bg.suggestions.addMissingAlreadyThere,
          });
        }
      })
      .catch((error: unknown) => {
        showAppDialog({
          title: bg.shopping.title,
          message: readMutationError(error, bg.common.error),
        });
      });
  };

  const handleClearCompleted = () => {
    showAppDialog({
      title: bg.shopping.clearCompletedTitle,
      message: bg.shopping.clearCompletedBody,
      actions: [
        { label: bg.common.cancel, tone: 'cancel' },
        {
          label: bg.shopping.clearCompleted,
          tone: 'destructive',
          onPress: () => {
            void clearChecked().catch(() => {
              showAppDialog({ title: bg.common.error });
            });
          },
        },
      ],
    });
  };

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader title={bg.shopping.title} showBack />

      <View style={styles.content}>
        {!userId && !authLoading ? <AppText style={{ color: palette.danger }}>{bg.shopping.signIn}</AppText> : null}

        <Card>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Input
                value={name}
                onChangeText={setName}
                placeholder={bg.shopping.placeholder}
                onSubmitEditing={handleAdd}
              />
            </View>
            <PrimaryButton
              title={bg.shopping.add}
              variant="brass"
              compact
              onPress={handleAdd}
              loading={isAdding}
              disabled={!userId}
            />
          </View>
        </Card>

        {isLoading ? (
          <Card>
            <Skeleton height={24} style={{ marginBottom: spacing.sm }} />
            <Skeleton height={16} width="60%" />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
            <Skeleton height={16} width="80%" style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}

        {items.length === 0 && !isLoading ? (
          <Card style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.primaryMuted }]}>
              <Image
                source={require('../../../../assets/pantry-icons/shopping_cart.png')}
                style={styles.emptyGlyph}
                resizeMode="contain"
                accessible={false}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
            </View>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>
              {bg.shopping.empty}
            </AppText>
            <AppText variant="muted" style={{ textAlign: 'center' }}>
              {bg.shopping.emptySub}
            </AppText>
          </Card>
        ) : (
          <View style={styles.list}>
            {openItems.map((item) => (
              <ShoppingListRow
                key={item.id}
                item={item}
                onToggle={() => void toggleItem(item.id, !item.checked)}
                onRemove={() => void removeItem(item.id)}
              />
            ))}
            {doneItems.length > 0 ? (
              <>
                <View style={styles.doneHeader}>
                  <AppText variant="subtitle" style={styles.doneTitle}>
                    {bg.shopping.done}
                  </AppText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={bg.shopping.clearCompletedLabel}
                    accessibilityState={{ disabled: isClearing }}
                    disabled={isClearing}
                    onPress={handleClearCompleted}
                    style={[styles.clearButton, { opacity: isClearing ? 0.5 : 1 }]}
                  >
                    <Ionicons name="trash" size={22} color={palette.danger} />
                  </Pressable>
                </View>
                {doneItems.map((item) => (
                  <ShoppingListRow
                    key={item.id}
                    item={item}
                    onToggle={() => void toggleItem(item.id, !item.checked)}
                    onRemove={() => void removeItem(item.id)}
                  />
                ))}
              </>
            ) : null}
          </View>
        )}
      </View>
    </Screen>
  );
}

function ShoppingListRow({
  item,
  onToggle,
  onRemove,
}: {
  item: ShoppingItem;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const { palette, scheme } = useAppTheme();
  const category = inferPantryCategory(item.name);
  const tone = pantryIconTone({ name: item.name, category });
  const iconBackground =
    tone === 'produce'
      ? `${palette.success}33`
      : tone === 'warm'
        ? palette.primaryMuted
        : tone === 'meat'
          ? `${palette.danger}33`
          : scheme === 'dark'
            ? palette.border
            : palette.cream;

  return (
    <Pressable
      onPress={onToggle}
      style={({ pressed }) => [
        styles.item,
        cardShadow(scheme),
        {
          backgroundColor: item.checked ? palette.cream : palette.card,
          borderColor: item.checked ? palette.primary : palette.border,
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      <Ionicons
        name={item.checked ? 'checkbox' : 'square-outline'}
        size={22}
        color={item.checked ? palette.primary : palette.textMuted}
      />
      <View style={[styles.itemIcon, { backgroundColor: iconBackground }]}>
        <PantryItemIcon name={item.name} category={category} size={24} />
      </View>
      <AppText
        // Android drops the line-through when only the color changes in place,
        // so a theme switch remounts the label.
        key={scheme}
        variant="label"
        style={{
          flex: 1,
          textDecorationLine: item.checked ? 'line-through' : 'none',
          color: item.checked ? palette.textMuted : palette.text,
        }}
      >
        {item.name}
      </AppText>
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`${bg.shopping.remove} ${item.name}`}
        style={styles.removeButton}
      >
        <Ionicons name="close" size={18} color={palette.danger} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  empty: { alignItems: 'center', gap: spacing.md },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyGlyph: { width: 48, height: 48 },
  list: { gap: spacing.sm },
  doneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  doneTitle: { flex: 1 },
  clearButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  removeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
