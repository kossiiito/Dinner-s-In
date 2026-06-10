import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';

type Props = BottomTabScreenProps<MainTabParamList, 'Pantry'>;

export function PantryScreen(_props: Props) {
  const { palette } = useAppTheme();
  const items = usePantryStore((s) => s.items);
  const addItem = usePantryStore((s) => s.addItem);
  const removeItem = usePantryStore((s) => s.removeItem);
  const [name, setName] = useState('');
  const { userId, syncNow, pullRemote, isSyncing, lastError, lastSyncedAt } = usePantrySyncController();

  const handleAdd = () => {
    if (!name.trim()) return;
    addItem({ name: name.trim() });
    setName('');
    if (userId) void syncNow().catch(() => undefined);
  };

  return (
    <Screen>
      <View style={styles.pad}>
        <AppText variant="title">{bg.pantry.title}</AppText>
        <AppText variant="muted">
          {userId ? bg.pantry.subtitleSync : bg.pantry.subtitleGuest}
        </AppText>

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Input
              value={name}
              onChangeText={setName}
              placeholder={bg.pantry.placeholder}
              onSubmitEditing={handleAdd}
              returnKeyType="done"
            />
          </View>
          <PrimaryButton title={bg.pantry.add} onPress={handleAdd} style={styles.addBtn} />
        </View>

        <View style={styles.syncRow}>
          <PrimaryButton
            title={isSyncing ? bg.pantry.syncing : userId ? bg.pantry.sync : bg.pantry.signInToSync}
            variant="ghost"
            loading={isSyncing}
            disabled={!userId}
            onPress={() => void syncNow().catch(() => undefined)}
            style={{ flex: 1 }}
          />
          {userId ? (
            <PrimaryButton
              title="☁️"
              variant="ghost"
              onPress={() => void pullRemote().catch(() => undefined)}
              style={styles.cloudBtn}
            />
          ) : null}
        </View>

        {lastSyncedAt ? (
          <AppText variant="caption">
            {bg.pantry.lastSynced} {lastSyncedAt.toLocaleTimeString('bg-BG')}
          </AppText>
        ) : null}
        {lastError ? <AppText style={{ color: palette.danger }}>{lastError}</AppText> : null}

        {items.length === 0 ? (
          <Card style={styles.empty}>
            <AppText style={{ fontSize: 48, textAlign: 'center' }}>🧺</AppText>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>{bg.pantry.emptyTitle}</AppText>
            <AppText variant="muted" style={{ textAlign: 'center' }}>{bg.pantry.emptySub}</AppText>
          </Card>
        ) : (
          <FlatList
            data={items}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ paddingBottom: 40 }}
            renderItem={({ item }) => (
              <Pressable
                onLongPress={() => removeItem(item.id)}
                style={({ pressed }) => [
                  styles.item,
                  {
                    borderColor: palette.border,
                    backgroundColor: palette.card,
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="label">{item.name}</AppText>
                  {item.quantity != null ? (
                    <AppText variant="muted">
                      {item.quantity} {item.unit ?? ''}
                    </AppText>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => {
                    removeItem(item.id);
                    if (userId) void syncNow().catch(() => undefined);
                  }}
                  hitSlop={12}
                >
                  <AppText style={{ color: palette.danger, fontSize: 18 }}>✕</AppText>
                </Pressable>
              </Pressable>
            )}
          />
        )}
        <AppText variant="caption">💡 Задръжте артикул за бързо премахване</AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  addBtn: { paddingHorizontal: spacing.md, marginTop: spacing.lg + 4 },
  syncRow: { flexDirection: 'row', gap: spacing.sm },
  cloudBtn: { paddingHorizontal: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: spacing.sm,
  },
  empty: { marginTop: spacing.lg, alignItems: 'center', gap: spacing.sm },
});
