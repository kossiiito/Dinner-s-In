import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useShoppingList } from '@/features/shopping/hooks/useShoppingList';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = NativeStackScreenProps<MoreStackParamList, 'Shopping'>;

export function ShoppingScreen(_props: Props) {
  const { palette } = useAppTheme();
  const { items, userId, addItem, toggleItem, removeItem, isAdding, isLoading } = useShoppingList();
  const [name, setName] = useState('');

  const handleAdd = () => {
    if (!name.trim() || !userId) return;
    void addItem(name).then(() => setName('')).catch(() => undefined);
  };

  return (
    <Screen>
      <View style={styles.pad}>
        <AppText variant="muted">{bg.shopping.subtitle}</AppText>
        {!userId ? <AppText style={{ color: palette.danger }}>{bg.shopping.signIn}</AppText> : null}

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
            onPress={handleAdd}
            loading={isAdding}
            disabled={!userId}
            style={styles.addBtn}
          />
        </View>

        {isLoading ? <AppText variant="muted">{bg.common.loading}</AppText> : null}

        {items.length === 0 && !isLoading ? (
          <Card style={styles.empty}>
            <AppText style={{ fontSize: 48, textAlign: 'center' }}>🛒</AppText>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>{bg.shopping.empty}</AppText>
            <AppText variant="muted" style={{ textAlign: 'center' }}>{bg.shopping.emptySub}</AppText>
          </Card>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 40 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => void toggleItem(item.id, !item.checked)}
                style={({ pressed }) => [
                  styles.item,
                  {
                    borderColor: palette.border,
                    backgroundColor: palette.card,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <AppText style={{ fontSize: 20 }}>{item.checked ? '✅' : '⬜'}</AppText>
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
                  <AppText style={{ color: palette.danger }}>✕</AppText>
                </Pressable>
              </Pressable>
            )}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { paddingHorizontal: spacing.md, marginTop: spacing.lg + 4 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: spacing.sm,
  },
  empty: { marginTop: spacing.lg, alignItems: 'center', gap: spacing.sm },
});
