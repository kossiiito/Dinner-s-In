import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  Platform,
  StyleSheet,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MainTabParamList } from '@/app/navigation/types';
import { AddPantryItemModal, type AddPantryItemResult } from '@/features/pantry/components/AddPantryItemModal';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import type { PantryItem, PantryUnit } from '@/features/pantry/state/pantryStore';
import { getPantryItemEmoji } from '@/features/pantry/utils/pantryItemEmoji';
import { bg } from '@/shared/i18n/strings';
import { cardShadow, subtleShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Screen } from '@/shared/ui/Screen';

type Props = BottomTabScreenProps<MainTabParamList, 'Pantry'>;

// expo-blur 15 (Expo SDK 54) supports Dimezis on Android, but the native view
// can still be unavailable in an older/custom client. Keep the tint fallback.
const hasNativeBlurView =
  Boolean(UIManager.getViewManagerConfig('ExpoBlurView'));

function AddMenuBackdrop({ scheme, opacity }: { scheme: 'light' | 'dark'; opacity: Animated.Value }) {
  const backgroundColor = scheme === 'dark' ? 'rgba(0, 0, 0, 0.24)' : 'rgba(15, 23, 42, 0.14)';

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {hasNativeBlurView ? (
        <BlurView
          intensity={32}
          tint={scheme === 'dark' ? 'dark' : 'light'}
          experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor }]} />
    </Animated.View>
  );
}

function PantryRow({
  item,
  onEdit,
  onRemove,
}: {
  item: PantryItem;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const { palette, scheme } = useAppTheme();

  return (
    <Pressable
      onPress={onEdit}
      onLongPress={onRemove}
      accessibilityRole="button"
      accessibilityLabel={item.name}
      accessibilityHint={bg.pantry.edit}
      style={({ pressed }) => [
        styles.item,
        cardShadow(scheme),
        {
          backgroundColor: palette.card,
          borderColor: palette.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View style={[styles.itemIcon, { backgroundColor: palette.primaryMuted }]}>
        <AppText style={styles.itemEmoji}>{getPantryItemEmoji(item)}</AppText>
      </View>
      <View style={styles.itemDetails}>
        <AppText variant="cardTitle">{item.name}</AppText>
        {item.quantity != null ? (
          <AppText variant="muted">
            {item.quantity} {item.unit ?? ''}
          </AppText>
        ) : null}
        {item.estimatedExpiresAt ? <AppText variant="meta">Est. use by {item.estimatedExpiresAt}</AppText> : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${bg.pantry.remove} ${item.name}`}
        onPress={onRemove}
        hitSlop={12}
      >
        <Ionicons name="trash-outline" size={20} color={palette.danger} />
      </Pressable>
    </Pressable>
  );
}

export function PantryScreen({ navigation }: Props) {
  const { palette, scheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [isAddVisible, setIsAddVisible] = useState(false);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isAddMenuMounted, setIsAddMenuMounted] = useState(false);
  const overlayOpacity = React.useRef(new Animated.Value(0)).current;
  const menuProgress = React.useRef(new Animated.Value(0)).current;
  const scanProgress = React.useRef(new Animated.Value(0)).current;
  const manualProgress = React.useRef(new Animated.Value(0)).current;
  const [editingItem, setEditingItem] = useState<PantryItem | null>(null);
  const [search, setSearch] = useState('');
  const { items, addItemAndSync, updateItemAndSync, removeItemAndSync, isSyncing, lastError, lastSyncedAt } =
    usePantrySyncController();

  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query ? items.filter((item) => item.name.toLocaleLowerCase().includes(query)) : items;
  }, [items, search]);

  const handleSubmitAdd = (item: AddPantryItemResult) => {
    setIsAddVisible(false);
    void addItemAndSync(item).catch(() => undefined);
  };

  const handleSubmitEdit = (result: AddPantryItemResult) => {
    const id = editingItem?.id;
    setEditingItem(null);
    if (!id) return;
    void updateItemAndSync(id, result).catch(() => undefined);
  };

  const openAddMenu = () => {
    overlayOpacity.stopAnimation();
    menuProgress.stopAnimation();
    scanProgress.stopAnimation();
    manualProgress.stopAnimation();
    setIsAddMenuMounted(true);
    setIsAddMenuOpen(true);
    overlayOpacity.setValue(0);
    menuProgress.setValue(0);
    scanProgress.setValue(0);
    manualProgress.setValue(0);
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(menuProgress, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.timing(scanProgress, {
          toValue: 1,
          duration: 220,
          delay: 35,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(manualProgress, {
          toValue: 1,
          duration: 220,
          delay: 55,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  };

  const closeAddMenu = () => {
    overlayOpacity.stopAnimation();
    menuProgress.stopAnimation();
    scanProgress.stopAnimation();
    manualProgress.stopAnimation();
    setIsAddMenuOpen(false);
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(menuProgress, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scanProgress, {
        toValue: 0,
        duration: 130,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(manualProgress, {
        toValue: 0,
        duration: 130,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) setIsAddMenuMounted(false);
    });
  };

  const header = (
    <View style={styles.header}>
      <View style={[styles.searchWrap, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}>
        <Ionicons name="search" size={20} color={palette.textMuted} />
        <TextInput
          accessibilityLabel={bg.pantry.searchPlaceholder}
          accessibilityHint={bg.pantry.searchPlaceholder}
          placeholder={bg.pantry.searchPlaceholder}
          placeholderTextColor={palette.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={[styles.searchInput, { color: palette.text }]}
        />
      </View>
      {(isSyncing || lastSyncedAt || lastError) && (
        <View style={styles.statusRow}>
          {isSyncing ? (
            <AppText variant="caption">{bg.pantry.syncing}</AppText>
          ) : lastError ? (
            <AppText style={{ color: palette.danger }}>{lastError}</AppText>
          ) : lastSyncedAt ? (
            <AppText variant="caption">
              {bg.pantry.lastSynced} {lastSyncedAt.toLocaleTimeString('en-US')}
            </AppText>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <Screen padded edges={['top', 'left', 'right']}>
      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <PantryRow
            item={item}
            onEdit={() => setEditingItem(item)}
            onRemove={() => void removeItemAndSync(item.id).catch(() => undefined)}
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Card style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.primaryMuted }]}>
              <AppText style={{ fontSize: 40 }}>🧺</AppText>
            </View>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>
              {items.length === 0 ? bg.pantry.emptyTitle : bg.pantry.noSearchResults}
            </AppText>
            {items.length === 0 ? (
              <AppText variant="muted" style={{ textAlign: 'center' }}>
                {bg.pantry.emptySub}
              </AppText>
            ) : null}
          </Card>
        }
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      />

      <Modal
        visible={isAddMenuMounted}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={closeAddMenu}
      >
        <View style={styles.modalLayer}>
          <AddMenuBackdrop scheme={scheme} opacity={overlayOpacity} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close add menu"
            accessibilityHint="Dismisses the add options"
            onPress={closeAddMenu}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="box-none"
            style={[
              styles.fabArea,
              {
                bottom: Math.max(spacing.md, insets.bottom + spacing.xs),
                right: Math.max(spacing.lg, insets.right + spacing.xs),
              },
            ]}
          >
            <View style={styles.fabMenu}>
            <Animated.View
              style={[
                styles.menuAnimatedOption,
                {
                  opacity: scanProgress,
                  transform: [
                    {
                      translateY: scanProgress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }),
                    },
                  ],
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={bg.pantry.scanReceipt}
                onPress={() => {
                  closeAddMenu();
                  navigation.getParent()?.navigate('ReceiptScan');
                }}
                style={({ pressed }) => [
                  styles.menuOption,
                  { opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <AppText style={[styles.menuLabel, { color: '#fff' }]}>{bg.pantry.scanReceipt}</AppText>
                <View style={[styles.menuCircle, subtleShadow(scheme), { backgroundColor: palette.card }]}>
                  <Image
                    source={require('../../../../assets/scan-receipt-transparent.png')}
                    style={styles.scanReceiptIcon}
                    resizeMode="contain"
                  />
                </View>
              </Pressable>
            </Animated.View>
            <Animated.View
              style={[
                styles.menuAnimatedOption,
                {
                  opacity: manualProgress,
                  transform: [
                    {
                      translateY: manualProgress.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }),
                    },
                  ],
                },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={bg.pantry.add}
                onPress={() => {
                  closeAddMenu();
                  setIsAddVisible(true);
                }}
                style={({ pressed }) => [
                  styles.menuOption,
                  { opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <AppText style={[styles.menuLabel, { color: '#fff' }]}>{bg.pantry.add}</AppText>
                <View style={[styles.menuCircle, subtleShadow(scheme), { backgroundColor: palette.card }]}>
                  <Ionicons name="create-outline" size={23} color={palette.primary} />
                </View>
              </Pressable>
            </Animated.View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={bg.pantry.addMenuLabel}
              accessibilityHint={bg.pantry.addMenuHint}
              accessibilityState={{ expanded: isAddMenuOpen }}
              onPress={closeAddMenu}
              style={[styles.fab, { backgroundColor: palette.primary }]}
            >
              <Animated.View
                style={{
                  transform: [
                    {
                      rotate: menuProgress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }),
                    },
                  ],
                }}
              >
                <Ionicons name="add" size={30} color="#fff" />
              </Animated.View>
            </Pressable>
          </View>
        </View>
      </Modal>

      {!isAddMenuMounted ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.fabArea,
            {
              bottom: Math.max(spacing.md, insets.bottom + spacing.xs),
              right: Math.max(spacing.lg, insets.right + spacing.xs),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={bg.pantry.addMenuLabel}
            accessibilityHint={bg.pantry.addMenuHint}
            accessibilityState={{ expanded: false }}
            onPress={openAddMenu}
            style={[styles.fab, { backgroundColor: palette.primary }]}
          >
            <Ionicons name="add" size={30} color="#fff" />
          </Pressable>
        </View>
      ) : null}

      <AddPantryItemModal visible={isAddVisible} onClose={() => setIsAddVisible(false)} onSubmit={handleSubmitAdd} />
      <AddPantryItemModal
        visible={editingItem != null}
        mode="edit"
        initialItem={
          editingItem
            ? { name: editingItem.name, quantity: editingItem.quantity, unit: editingItem.unit as PantryUnit | undefined }
            : undefined
        }
        onClose={() => setEditingItem(null)}
        onSubmit={handleSubmitEdit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.md, marginTop: spacing.lg },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  searchInput: { flex: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, fontSize: 16 },
  statusRow: { alignItems: 'center' },
  listContent: { gap: spacing.sm, paddingBottom: spacing.xxxl * 3 },
  empty: { alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalLayer: { flex: 1 },
  item: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  itemIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  itemEmoji: { fontSize: 24, lineHeight: 30 },
  itemDetails: { flex: 1, gap: spacing.xs },
  // Keep the anchor's box fixed. The menu is absolutely positioned above it,
  // so adding/removing options cannot participate in the FAB's layout.
  fabArea: { position: 'absolute', width: 58, height: 58, zIndex: 6 },
  fabMenu: {
    position: 'absolute',
    right: 0,
    bottom: 58 + spacing.sm,
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  menuAnimatedOption: { alignItems: 'flex-end' },
  menuOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 54,
  },
  menuCircle: {
    width: 54,
    height: 54,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: '700',
    textShadowColor: 'rgba(0, 0, 0, 0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  scanReceiptIcon: {
    width: 20,
    height: 25,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
});
