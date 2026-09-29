import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useShoppingList } from '@/features/shopping/hooks/useShoppingList';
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

type Props = NativeStackScreenProps<MoreStackParamList, 'Shopping'>;

export function ShoppingScreen(_props: Props) {
  const { palette, scheme } = useAppTheme();
  const { items, userId, addItem, toggleItem, removeItem, isAdding, isLoading } = useShoppingList();
  const [name, setName] = useState('');

  const handleAdd = () => {
    if (!name.trim() || !userId) return;
    void addItem(name).then(() => setName('')).catch(() => undefined);
  };

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader subtitle={bg.shopping.subtitle} showBack />

      <View style={styles.content}>
        {!userId ? <AppText style={{ color: palette.danger }}>{bg.shopping.signIn}</AppText> : null}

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
              style={styles.addBtn}
            />
          </View>
        </Card>

        {isLoading ? <AppText variant="muted">{bg.common.loading}</AppText> : null}

        {items.length === 0 && !isLoading ? (
          <Card style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.primaryMuted }]}>
              <AppText style={{ fontSize: 40 }}>🛒</AppText>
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
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => void toggleItem(item.id, !item.checked)}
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
                <AppText
                  variant="label"
                  style={{
                    flex: 1,
                    textDecorationLine: item.checked ? 'line-through' : 'none',
                    color: item.checked ? palette.textMuted : palette.text,
                  }}
                >
                  {item.name}
                </AppText>
                <Pressable onPress={() => void removeItem(item.id)} hitSlop={12}>
                  <Ionicons name="close" size={18} color={palette.danger} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { marginTop: spacing.lg + 4 },
  empty: { alignItems: 'center', gap: spacing.md },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: spacing.sm },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
});
