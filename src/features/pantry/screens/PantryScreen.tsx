import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useState } from 'react';
import { FlatList, StyleSheet, TextInput, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { useAppTheme } from '@/shared/theme/ThemeProvider';

type Props = BottomTabScreenProps<MainTabParamList, 'Pantry'>;

export function PantryScreen(_props: Props) {
  const { palette } = useAppTheme();
  const items = usePantryStore((s) => s.items);
  const addItem = usePantryStore((s) => s.addItem);
  const removeItem = usePantryStore((s) => s.removeItem);
  const [name, setName] = useState('');
  const { syncNow, pushState } = usePantrySyncController(undefined);

  return (
    <Screen>
      <View style={styles.pad}>
        <AppText variant="title">Pantry</AppText>
        <AppText variant="muted">Local-first list. Supabase sync hooks are stubbed until auth + URL keys are set.</AppText>
        <View style={styles.row}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Add ingredient"
            placeholderTextColor={palette.textMuted}
            style={[styles.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
          />
          <PrimaryButton
            title="Add"
            onPress={() => {
              if (!name.trim()) return;
              addItem({ name: name.trim() });
              setName('');
            }}
            style={styles.addBtn}
          />
        </View>
        <PrimaryButton
          title={pushState === 'pending' ? 'Syncing…' : 'Sync to Supabase (no-op without user)'}
          variant="ghost"
          onPress={() => void syncNow()}
        />
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 40 }}
          renderItem={({ item }) => (
            <View style={[styles.item, { borderColor: palette.border, backgroundColor: palette.card }]}>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontWeight: '600' }}>{item.name}</AppText>
                {item.quantity != null ? (
                  <AppText variant="muted">
                    {item.quantity} {item.unit ?? ''}
                  </AppText>
                ) : null}
              </View>
              <PrimaryButton title="Remove" variant="ghost" onPress={() => removeItem(item.id)} style={styles.remove} />
            </View>
          )}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { flex: 1, padding: 16, gap: 10 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  addBtn: { paddingHorizontal: 12 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  remove: { paddingVertical: 8, paddingHorizontal: 10 },
});
