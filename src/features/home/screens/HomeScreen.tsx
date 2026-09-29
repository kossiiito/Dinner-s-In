import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { GettingStartedCard } from '@/features/home/components/GettingStartedCard';
import { HeroCard } from '@/features/home/components/HeroCard';
import { PantrySummaryCard } from '@/features/home/components/PantrySummaryCard';
import { PremiumCtaCard } from '@/features/home/components/PremiumCtaCard';
import { QUICK_ADD_ITEMS, QuickAddGrid, type QuickAddItem } from '@/features/home/components/QuickAddGrid';
import {
  getGettingStartedPercent,
  useGettingStartedStore,
} from '@/features/home/state/gettingStartedStore';
import { AddPantryItemModal, type AddPantryItemResult } from '@/features/pantry/components/AddPantryItemModal';
import { UseSoonCard } from '@/features/home/components/UseSoonCard';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { trackEvent } from '@/shared/analytics/track';
import { bg } from '@/shared/i18n/strings';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';

type Props = BottomTabScreenProps<MainTabParamList, 'Home'>;

function getLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function HomeScreen({ navigation }: Props) {
  const { palette, scheme } = useAppTheme();
  const items = usePantryStore((s) => s.items);
  const gettingStartedProgress = useGettingStartedStore((s) =>
    s.currentUserId ? s.progressByUser[s.currentUserId] : undefined,
  );
  const markPantryReady = useGettingStartedStore((s) => s.markPantryReady);
  const { addItemAndSync, updateItemAndSync } = usePantrySyncController();
  const [quickAddItem, setQuickAddItem] = useState<QuickAddItem | null>(null);
  const [quickAddExistingId, setQuickAddExistingId] = useState<string | null>(null);

  useEffect(() => {
    if (gettingStartedProgress?.active && !gettingStartedProgress.pantryReady && items.length >= 5) {
      markPantryReady();
    }
  }, [gettingStartedProgress, items.length, markPantryReady]);

  const showGettingStarted =
    gettingStartedProgress?.active &&
    getGettingStartedPercent(gettingStartedProgress) < 100;

  const selectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of QUICK_ADD_ITEMS) {
      if (item.id === 'more') continue;
      const inPantry = items.some(
        (i) => i.name.toLowerCase() === item.name.toLowerCase(),
      );
      if (inPantry) ids.add(item.id);
    }
    return ids;
  }, [items]);

  const handleToggleQuickAdd = useCallback(
    (id: string, name: string) => {
      if (id === 'more') {
        trackEvent('home_quick_add_more');
        navigation.navigate('Pantry');
        return;
      }

      const existing = items.find(
        (i) => i.name.toLowerCase() === name.toLowerCase(),
      );
      const item = QUICK_ADD_ITEMS.find((entry) => entry.id === id);
      if (!item) return;
      setQuickAddItem(item);
      setQuickAddExistingId(existing?.id ?? null);
    },
    [items, navigation],
  );

  const handleQuickAddSubmit = useCallback(
    (result: AddPantryItemResult) => {
      const purchasedAt = getLocalDateString(new Date());
      const entry = {
        ...result,
        purchasedAt,
        source: 'app' as const,
      };
      const existingId = quickAddExistingId;
      setQuickAddItem(null);
      setQuickAddExistingId(null);

      if (existingId) {
        void updateItemAndSync(existingId, entry).catch(() => undefined);
      } else {
        void addItemAndSync(entry).catch(() => undefined);
      }
      trackEvent('home_quick_add', { name: result.name, purchasedAt });
    },
    [addItemAndSync, quickAddExistingId, updateItemAndSync],
  );

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        {showGettingStarted ? (
          <GettingStartedCard
            progress={gettingStartedProgress}
            pantryCount={items.length}
            onScanReceipt={() => navigation.getParent()?.navigate('ReceiptScan')}
            onOpenPantry={() => navigation.navigate('Pantry')}
            onGenerateRecipe={() => navigation.navigate('Suggestions')}
          />
        ) : null}

        <HeroCard
          onSeeSuggestions={() => {
            trackEvent('home_cta_suggestions');
            navigation.navigate('Suggestions');
          }}
        />

        <PantrySummaryCard
          count={items.length}
          onAdd={() => navigation.navigate('Pantry')}
        />

        <UseSoonCard
          items={items}
          onPress={() => {
            trackEvent('home_use_soon');
            navigation.navigate('Suggestions', { useSoon: true });
          }}
        />

        <PrimaryButton
          title={bg.receipt.homeCta}
          variant="brass"
          iconImageSource={require('../../../../assets/scan-receipt-transparent.png')}
          style={{
            ...styles.scanButton,
            ...cardShadow(scheme),
            borderColor: palette.brassMid,
          }}
          onPress={() => {
            trackEvent('home_scan_receipt');
            navigation.getParent()?.navigate('ReceiptScan');
          }}
        />

        <QuickAddGrid selectedIds={selectedIds} onToggle={handleToggleQuickAdd} />

        <AddPantryItemModal
          visible={quickAddItem != null}
          fixedName={quickAddItem?.name}
          defaultUnit={quickAddItem?.defaultUnit}
          quantityRequired
          mode={quickAddExistingId ? 'edit' : 'add'}
          initialItem={
            quickAddExistingId
              ? (() => {
                  const item = items.find((entry) => entry.id === quickAddExistingId);
                  return item
                    ? { name: item.name, quantity: item.quantity, unit: item.unit as QuickAddItem['defaultUnit'] }
                    : undefined;
                })()
              : undefined
          }
          onClose={() => {
            setQuickAddItem(null);
            setQuickAddExistingId(null);
          }}
          onSubmit={handleQuickAddSubmit}
        />

        <PremiumCtaCard
          onExplore={() => {
            trackEvent('home_open_paywall');
            navigation.getParent()?.navigate('Paywall');
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    marginTop: spacing.xl,
    gap: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  scanButton: {
    borderWidth: 1,
    borderRadius: radius.pill,
  },
});
