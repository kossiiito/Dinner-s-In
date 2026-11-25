import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  UIManager,
  View,
} from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { RectButton } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MainTabParamList } from '@/app/navigation/types';
import { AddPantryItemModal, type AddPantryItemResult } from '@/features/pantry/components/AddPantryItemModal';
import { PantryItemIcon } from '@/features/pantry/components/PantryItemIcon';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import {
  mergeManualPantryAdd,
  pantryNameKey,
  type PantryItem,
  type PantryUnit,
} from '@/features/pantry/state/pantryStore';
import {
  QUICK_ADD_ITEMS,
  expiringPantryIds,
  expiryIsoFromDays,
  adjustPantryQuantity,
  formatPantryExpiry,
  formatPantryQuantity,
  pantryIconTone,
  pantryItemMatchesFilter,
  type PantryListFilter,
  type QuickAddItem,
} from '@/features/pantry/utils/pantryDisplay';
import { bg } from '@/shared/i18n/strings';
import { subtleShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { Screen, useScreenTopInset } from '@/shared/ui/Screen';
import { SkeletonCard } from '@/shared/ui/Skeleton';
import {
  FLOATING_TAB_ISLAND_HEIGHT,
  floatingTabBarBottomOffset,
  useFloatingTabBarInset,
} from '@/shared/ui/useFloatingTabBarInset';
import { resolveViewState } from '@/shared/utils/viewState';

type Props = BottomTabScreenProps<MainTabParamList, 'Pantry'>;

const FAB_SIZE = 58;
const MENU_CLOSE_MS = 160;
const hasNativeBlurView = Boolean(UIManager.getViewManagerConfig('ExpoBlurView'));
const FILTERS: readonly { id: PantryListFilter; label: string }[] = [
  { id: 'all', label: bg.pantry.filterAll },
  { id: 'expiring', label: bg.pantry.filterExpiring },
  { id: 'produce', label: bg.pantry.filterProduce },
  { id: 'dairy', label: bg.pantry.filterDairy },
  { id: 'snacks', label: bg.pantry.filterSnacks },
];

function AddMenuBackdrop({ opacity }: { opacity: Animated.Value }) {
  const { palette, scheme } = useAppTheme();
  const scrim = hasNativeBlurView ? palette.scrimBlur : palette.scrim;

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      {hasNativeBlurView ? (
        <BlurView
          intensity={24}
          tint={scheme === 'dark' ? 'dark' : 'light'}
          experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
    </Animated.View>
  );
}

function AddMenuAction({
  label,
  icon,
  progress,
  enabled,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  progress: Animated.Value;
  enabled: boolean;
  onPress: () => void;
}) {
  const { palette, scheme } = useAppTheme();

  return (
    <Animated.View
      pointerEvents={enabled ? 'auto' : 'none'}
      style={[
        styles.menuAnimatedOption,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [spacing.md, 0] }),
            },
          ],
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [
          styles.menuPill,
          subtleShadow(scheme),
          {
            backgroundColor: palette.card,
            borderColor: palette.border,
            opacity: pressed ? 0.88 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          },
        ]}
      >
        <AppText variant="label" numberOfLines={1}>
          {label}
        </AppText>
        <Ionicons name={icon} size={18} color={palette.primary} />
      </Pressable>
    </Animated.View>
  );
}

export function PantryRow({
  item,
  onEdit,
  onRemove,
  onChangeQuantity,
}: {
  item: PantryItem;
  onEdit: () => void;
  onRemove: () => void;
  onChangeQuantity: (quantity: number) => void;
}) {
  const { palette, scheme } = useAppTheme();
  const tone = pantryIconTone(item);
  const expiry = item.estimatedExpiresAt ? formatPantryExpiry(item.estimatedExpiresAt) : null;
  const quantity = item.quantity ?? 0;
  const decreasedQuantity = adjustPantryQuantity(quantity, -1);
  const canDecrease = decreasedQuantity > 0;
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
  const expiryBackground =
    expiry?.tone === 'danger'
      ? `${palette.danger}18`
      : expiry?.tone === 'soon'
        ? palette.primaryMuted
        : scheme === 'dark'
          ? palette.border
          : palette.cream;
  const expiryColor =
    expiry?.tone === 'danger' ? palette.danger : expiry?.tone === 'soon' ? palette.brassText : palette.textMuted;

  return (
    <ReanimatedSwipeable
      overshootRight={false}
      friction={2}
      containerStyle={styles.swipeContainer}
      renderRightActions={() => (
        <RectButton
          accessibilityRole="button"
          accessibilityLabel={`${bg.pantry.remove} ${item.name}`}
          onPress={onRemove}
          style={[styles.deleteAction, { backgroundColor: palette.danger }]}
        >
          <AppText style={[styles.deleteLabel, { color: palette.onGradient }]}>{bg.pantry.remove}</AppText>
        </RectButton>
      )}
    >
      <RectButton
        onPress={onEdit}
        accessibilityRole="button"
        accessibilityLabel={item.name}
        accessibilityHint={bg.pantry.edit}
        style={[
          styles.item,
          subtleShadow(scheme),
          { backgroundColor: palette.card, borderColor: palette.border },
        ]}
      >
        <View style={[styles.itemIcon, { backgroundColor: iconBackground }]}>
          <PantryItemIcon name={item.name} category={item.category} size={24} />
        </View>
        <View style={styles.itemDetails}>
          <AppText variant="cardTitle" numberOfLines={1}>
            {item.name}
          </AppText>
          {item.quantity != null ? (
            <AppText variant="muted">{formatPantryQuantity(item.quantity, item.unit)}</AppText>
          ) : null}
          {expiry ? (
            <View style={[styles.expiryBadge, { backgroundColor: expiryBackground }]}>
              <AppText style={[styles.expiryLabel, { color: expiryColor }]}>{expiry.label}</AppText>
            </View>
          ) : null}
        </View>
        <View style={styles.stepper}>
          <RectButton
            accessibilityRole="button"
            accessibilityLabel={`${bg.pantry.decreaseQuantity} ${item.name}`}
            accessibilityState={{ disabled: !canDecrease }}
            enabled={canDecrease}
            onPress={() => {
              if (!canDecrease) return;
              onChangeQuantity(decreasedQuantity);
            }}
            hitSlop={6}
            style={[
              styles.stepButton,
              { borderColor: palette.border, opacity: canDecrease ? 1 : 0.35 },
            ]}
          >
            <AppText style={{ color: palette.text }}>−</AppText>
          </RectButton>
          <AppText style={styles.stepValue}>{formatPantryQuantity(quantity)}</AppText>
          <RectButton
            accessibilityRole="button"
            accessibilityLabel={`${bg.pantry.increaseQuantity} ${item.name}`}
            onPress={() => onChangeQuantity(adjustPantryQuantity(quantity, 1))}
            hitSlop={6}
            style={[styles.stepButton, { borderColor: palette.border }]}
          >
            <AppText style={{ color: palette.text }}>+</AppText>
          </RectButton>
        </View>
      </RectButton>
    </ReanimatedSwipeable>
  );
}

export function PantryScreen({ navigation }: Props) {
  const { palette, scheme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const topInset = useScreenTopInset();
  const tabInset = useFloatingTabBarInset();
  const [isAddVisible, setIsAddVisible] = useState(false);
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isAddMenuMounted, setIsAddMenuMounted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const openAddAfterMenu = React.useRef(false);
  const pendingAddTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayOpacity = React.useRef(new Animated.Value(0)).current;
  const menuProgress = React.useRef(new Animated.Value(0)).current;
  const scanProgress = React.useRef(new Animated.Value(0)).current;
  const manualProgress = React.useRef(new Animated.Value(0)).current;
  const [editingItem, setEditingItem] = useState<PantryItem | null>(null);
  const [search, setSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [filter, setFilter] = useState<PantryListFilter>('all');
  const { items, addItemAndSync, updateItemAndSync, removeItemAndSync, remote, isSyncing, lastError } =
    usePantrySyncController();
  const viewState = resolveViewState({
    isLoading: isSyncing || remote.isLoading,
    error: lastError,
    hasData: items.length > 0,
  });

  const expiringIds = useMemo(() => expiringPantryIds(items), [items]);
  const filteredItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      if (query && !item.name.toLocaleLowerCase().includes(query)) return false;
      return pantryItemMatchesFilter(item, filter, expiringIds);
    });
  }, [expiringIds, filter, items, search]);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (pendingAddTimer.current) clearTimeout(pendingAddTimer.current);
    };
  }, []);

  const showQuickAdd = !searchFocused && search.trim().length === 0;
  const fabBottom =
    tabInset > 0
      ? floatingTabBarBottomOffset(insets.bottom) + FLOATING_TAB_ISLAND_HEIGHT + spacing.lg
      : Math.max(spacing.lg, insets.bottom + spacing.lg);

  const handleSubmitAdd = (item: AddPantryItemResult) => {
    setIsAddVisible(false);
    const key = pantryNameKey(item.name);
    const existing = key ? items.find((entry) => pantryNameKey(entry.name) === key) : undefined;
    if (!existing) {
      void addItemAndSync(item).catch(() => undefined);
      return;
    }
    const merged = mergeManualPantryAdd([existing], item)[0];
    void updateItemAndSync(existing.id, {
      quantity: merged?.quantity,
      unit: merged?.unit,
    }).catch(() => undefined);
  };

  const handleSubmitEdit = (result: AddPantryItemResult) => {
    const id = editingItem?.id;
    setEditingItem(null);
    if (!id) return;
    void updateItemAndSync(id, result).catch(() => undefined);
  };

  const handleQuickAdd = (preset: QuickAddItem) => {
    const existing = items.find((item) => item.name.toLocaleLowerCase() === preset.name.toLocaleLowerCase());
    if (existing) {
      void updateItemAndSync(existing.id, {
        quantity: (existing.quantity ?? 0) + 1,
        ...(existing.unit ? {} : { unit: 'pcs' }),
      }).catch(() => undefined);
      return;
    }
    void addItemAndSync({
      name: preset.name,
      quantity: 1,
      unit: 'pcs',
      category: preset.category,
      source: 'manual',
      ...(preset.daysFresh == null ? {} : { estimatedExpiresAt: expiryIsoFromDays(preset.daysFresh) }),
    }).catch(() => undefined);
  };

  const openAddMenu = () => {
    overlayOpacity.stopAnimation();
    menuProgress.stopAnimation();
    scanProgress.stopAnimation();
    manualProgress.stopAnimation();
    setIsAddMenuMounted(true);
    setIsAddMenuOpen(true);
    if (reduceMotion) {
      overlayOpacity.setValue(1);
      menuProgress.setValue(1);
      scanProgress.setValue(1);
      manualProgress.setValue(1);
      return;
    }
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
        Animated.timing(manualProgress, {
          toValue: 1,
          duration: 200,
          delay: 40,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(scanProgress, {
          toValue: 1,
          duration: 200,
          delay: 40,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  };

  const showPendingAdd = () => {
    if (pendingAddTimer.current) {
      clearTimeout(pendingAddTimer.current);
      pendingAddTimer.current = null;
    }
    if (!openAddAfterMenu.current) return;
    openAddAfterMenu.current = false;
    setIsAddVisible(true);
  };

  const closeAddMenu = (openAdd = false) => {
    openAddAfterMenu.current = openAdd;
    overlayOpacity.stopAnimation();
    menuProgress.stopAnimation();
    scanProgress.stopAnimation();
    manualProgress.stopAnimation();
    setIsAddMenuOpen(false);
    const unmountMenu = () => {
      setIsAddMenuMounted(false);
      if (Platform.OS === 'ios') {
        pendingAddTimer.current = setTimeout(showPendingAdd, 300);
        return;
      }
      showPendingAdd();
    };
    if (reduceMotion) {
      overlayOpacity.setValue(0);
      menuProgress.setValue(0);
      scanProgress.setValue(0);
      manualProgress.setValue(0);
      unmountMenu();
      return;
    }
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: MENU_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scanProgress, {
        toValue: 0,
        duration: MENU_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(manualProgress, {
        toValue: 0,
        duration: MENU_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(menuProgress, {
        toValue: 0,
        duration: MENU_CLOSE_MS,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) unmountMenu();
    });
  };

  const header = (
    <View style={styles.header}>
      <View style={[styles.searchWrap, { backgroundColor: scheme === 'dark' ? palette.border : palette.cream }]}>
        <Ionicons name="search" size={20} color={palette.textMuted} />
        <TextInput
          accessibilityLabel={bg.pantry.searchPlaceholder}
          accessibilityHint={bg.pantry.searchPlaceholder}
          placeholder={bg.pantry.searchPlaceholder}
          placeholderTextColor={palette.textMuted}
          value={search}
          onChangeText={setSearch}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={[styles.searchInput, { color: palette.text }]}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((option) => (
          <Chip
            key={option.id}
            label={option.label}
            selected={option.id === filter}
            accessibilityLabel={option.label}
            onPress={() => setFilter(option.id)}
          />
        ))}
      </ScrollView>
      {showQuickAdd ? (
        <View style={styles.shelf}>
          <AppText variant="label">{bg.pantry.quickAdd}</AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            contentContainerStyle={styles.shelfRow}
          >
            {QUICK_ADD_ITEMS.map((preset) => (
              <Pressable
                key={preset.name}
                accessibilityRole="button"
                accessibilityLabel={`${bg.pantry.quickAdd} ${preset.name}`}
                onPress={() => handleQuickAdd(preset)}
                style={[
                  styles.quickChip,
                  { backgroundColor: scheme === 'dark' ? palette.border : palette.cream, borderColor: palette.border },
                ]}
              >
                <PantryItemIcon name={preset.name} category={preset.category} size={16} />
                <AppText style={{ color: palette.text }}>{preset.name}</AppText>
                <View style={[styles.plusBadge, { backgroundColor: palette.primary }]}>
                  <AppText style={[styles.plusLabel, { color: palette.primaryContrast }]}>+</AppText>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {(isSyncing || lastError) && (
        <View style={styles.statusRow}>
          {isSyncing ? (
            <AppText variant="caption">{bg.pantry.syncing}</AppText>
          ) : lastError ? (
            <AppText style={{ color: palette.danger }}>{lastError}</AppText>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <Screen padded edges={['left', 'right']} statusBarBackground>
      <FlatList
        data={filteredItems}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <PantryRow
            item={item}
            onEdit={() => setEditingItem(item)}
            onRemove={() => void removeItemAndSync(item.id).catch(() => undefined)}
            onChangeQuantity={(quantity) =>
              void updateItemAndSync(item.id, {
                quantity,
                ...(item.unit ? {} : { unit: 'pcs' }),
              }).catch(() => undefined)
            }
          />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          viewState === 'loading' ? <SkeletonCard /> : <Card style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.primaryMuted }]}>
              <Image
                source={require('../../../../assets/pantry-icons/basket.png')}
                style={styles.emptyGlyph}
                resizeMode="contain"
                accessible={false}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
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
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: topInset,
            paddingBottom: (tabInset || spacing.xxxl * 3) + FAB_SIZE + spacing.lg,
          },
        ]}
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
        onRequestClose={() => closeAddMenu()}
        onDismiss={showPendingAdd}
      >
        <View style={styles.modalLayer}>
          <AddMenuBackdrop opacity={overlayOpacity} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={bg.pantry.closeAddMenu}
            accessibilityHint={bg.pantry.closeAddMenuHint}
            onPress={() => closeAddMenu()}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="box-none"
            style={[
              styles.fabCluster,
              {
                bottom: fabBottom,
                right: Math.max(spacing.lg, insets.right + spacing.xs),
              },
            ]}
          >
            <View style={styles.fabMenu}>
              <AddMenuAction
                label={bg.pantry.scanReceipt}
                icon="receipt-outline"
                progress={scanProgress}
                enabled={isAddMenuOpen}
                onPress={() => {
                  closeAddMenu();
                  navigation.getParent()?.navigate('ReceiptScan');
                }}
              />
              <AddMenuAction
                label={bg.pantry.addProduct}
                icon="create-outline"
                progress={manualProgress}
                enabled={isAddMenuOpen}
                onPress={() => closeAddMenu(true)}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={bg.pantry.addMenuLabel}
              accessibilityHint={bg.pantry.addMenuHint}
              accessibilityState={{ expanded: isAddMenuOpen }}
              onPress={() => closeAddMenu()}
              style={[styles.fab, subtleShadow(scheme), { backgroundColor: palette.primary }]}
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
                <Ionicons name="add" size={30} color={palette.primaryContrast} />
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
              bottom: fabBottom,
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
            style={[styles.fab, subtleShadow(scheme), { backgroundColor: palette.primary }]}
          >
            <Ionicons name="add" size={30} color={palette.primaryContrast} />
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
  header: { gap: spacing.md },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  searchInput: { flex: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, fontSize: 16 },
  filterRow: { alignItems: 'center', gap: spacing.sm, paddingRight: spacing.sm },
  shelf: { gap: spacing.sm },
  shelfRow: { alignItems: 'center', gap: spacing.sm, paddingRight: spacing.sm },
  quickChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.sm,
    paddingRight: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  plusBadge: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusLabel: { fontSize: 14, fontWeight: '700', lineHeight: 16 },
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
  emptyGlyph: { width: 48, height: 48 },
  modalLayer: { flex: 1 },
  swipeContainer: { borderRadius: radius.lg },
  item: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  itemIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  itemDetails: { flex: 1, gap: spacing.xs },
  expiryBadge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  expiryLabel: { fontSize: 12, fontWeight: '600', lineHeight: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: spacing.sm },
  stepButton: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { minWidth: 28, textAlign: 'center', fontWeight: '600' },
  deleteAction: {
    width: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteLabel: { fontWeight: '700' },
  fabArea: { position: 'absolute', width: FAB_SIZE, height: FAB_SIZE, zIndex: 6 },
  fabCluster: { position: 'absolute', alignItems: 'flex-end', zIndex: 6 },
  fabMenu: {
    alignItems: 'flex-end',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  menuAnimatedOption: { alignSelf: 'flex-end' },
  menuPill: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
