import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';

import type { RootStackParamList } from '@/app/navigation/types';
import { useGettingStartedStore } from '@/features/home/state/gettingStartedStore';
import { getTodayDateString } from '@/features/nutrition/hooks/useNutritionLogs';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { pantryNameKey, usePantryStore, type PantryItem } from '@/features/pantry/state/pantryStore';
import { ScanDropzone } from '@/features/receipt/components/ScanDropzone';
import { ScanPrivacyNote, ScanTips } from '@/features/receipt/components/ScanTips';
import { UploadActions } from '@/features/receipt/components/UploadActions';
import { UsageQuotaBanner } from '@/features/receipt/components/UsageQuotaBanner';
import { receiptQuotaQueryKey, useReceiptQuota } from '@/features/receipt/hooks/useReceiptQuota';
import { useReceiptScan } from '@/features/receipt/hooks/useReceiptScan';
import { presentReceiptQuota, type ReceiptPlanTier } from '@/features/receipt/utils/receiptQuota';
import type { ReceiptEditableItem, ReminderType } from '@/features/receipt/types';
import { compressReceiptImage } from '@/features/receipt/utils/compressImage';
import { readPdfAsBase64 } from '@/features/receipt/utils/readDocumentFile';
import { schedulePantryReminders } from '@/features/receipt/utils/scheduleReminders';
import { RecipeGenerationPreview } from '@/features/suggestions/components/RecipeGenerationPreview';
import {
  useRecipeGenerationProgress,
  type RecipeGenerationPhase,
} from '@/features/suggestions/hooks/useRecipeGenerationProgress';
import { getBillingService } from '@/services/billing';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { track } from '@/shared/analytics/analytics';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { cardShadow } from '@/shared/theme/shadows';
import { radius, spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';

type Props = NativeStackScreenProps<RootStackParamList, 'ReceiptScan'>;

type Phase = 'pick' | 'scanning' | 'preview';

const genLocalId = () => Math.random().toString(36).slice(2, 10);

function isSyncedPantryId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

function freshnessLabel(item: ReceiptEditableItem): string {
  if (item.reminder_type === 'forgotten_check') {
    return bg.receipt.freshnessLongShelf;
  }
  if (item.estimated_days_fresh != null) {
    return bg.receipt.freshnessEstimate.replace('{days}', String(item.estimated_days_fresh));
  }
  return bg.receipt.freshnessUnknown;
}

type PreviewItemCardProps = {
  item: ReceiptEditableItem;
  showSkipReason: boolean;
  onUpdate: (localId: string, patch: Partial<ReceiptEditableItem>) => void;
  onRemove: (localId: string) => void;
};

function ScanTopBar({ title, pill, onBack }: { title: string; pill: string; onBack: () => void }) {
  const { palette } = useAppTheme();

  return (
    <View style={styles.topBar}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={bg.common.goBack}
        style={({ pressed }) => [styles.backBtn, { opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="chevron-back" size={24} color={palette.text} />
      </Pressable>
      <AppText variant="subtitle" numberOfLines={1} style={styles.topTitle}>
        {title}
      </AppText>
      <View style={[styles.planPill, { backgroundColor: palette.cream, borderColor: palette.border }]}>
        <AppText variant="caption" numberOfLines={1} style={styles.planPillText}>
          {pill}
        </AppText>
      </View>
    </View>
  );
}

function PreviewItemCard({ item, showSkipReason, onUpdate, onRemove }: PreviewItemCardProps) {
  const { palette, scheme } = useAppTheme();

  return (
    <View
      style={[
        styles.item,
        cardShadow(scheme),
        {
          backgroundColor: palette.card,
          borderColor: palette.border,
          opacity: item.included ? 1 : 0.55,
        },
      ]}
    >
      <View style={styles.itemTop}>
        <Switch
          value={item.included}
          onValueChange={(included) => onUpdate(item.localId, { included })}
          trackColor={{ true: palette.primary, false: palette.border }}
        />
        <TextInput
          value={item.name}
          onChangeText={(name) => onUpdate(item.localId, { name })}
          placeholder={bg.receipt.itemNamePlaceholder}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.nameInput,
            { color: palette.text, borderColor: palette.border, backgroundColor: palette.cream },
          ]}
        />
        <Pressable
          onPress={() => onRemove(item.localId)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={bg.receipt.removeItem}
          style={[styles.removeBtn, { backgroundColor: palette.cream }]}
        >
          <Ionicons name="trash-outline" size={18} color={palette.danger} />
        </Pressable>
      </View>

      {showSkipReason ? (
        <AppText variant="caption">{bg.receipt.skippedReason}</AppText>
      ) : null}

      <View style={styles.metaRow}>
        <TextInput
          value={item.quantity != null ? String(item.quantity) : ''}
          onChangeText={(text) => {
            const n = parseFloat(text.replace(',', '.'));
            onUpdate(item.localId, {
              quantity: text.trim() === '' || Number.isNaN(n) ? null : n,
            });
          }}
          keyboardType="decimal-pad"
          placeholder={bg.receipt.qtyPlaceholder}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.qtyInput,
            { color: palette.text, borderColor: palette.border, backgroundColor: palette.cream },
          ]}
        />
        <TextInput
          value={item.unit ?? ''}
          onChangeText={(unit) => onUpdate(item.localId, { unit: unit || null })}
          placeholder={bg.receipt.unitPlaceholder}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.unitInput,
            { color: palette.text, borderColor: palette.border, backgroundColor: palette.cream },
          ]}
        />
        <Badge label={freshnessLabel(item)} variant="default" />
      </View>
    </View>
  );
}

export function ReceiptScanScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const acceptReceiptItems = usePantryStore((s) => s.acceptReceiptItems);
  const { userId, syncNow, updateItemAndSync } = usePantrySyncController();
  const queryClient = useQueryClient();
  const quotaQuery = useReceiptQuota(userId);
  const scanMutation = useReceiptScan();

  const [phase, setPhase] = useState<Phase>('pick');
  const [loadPhase, setLoadPhase] = useState<RecipeGenerationPhase>('idle');
  const loading = useRecipeGenerationProgress(loadPhase, bg.receipt.scanSteps);
  const [items, setItems] = useState<ReceiptEditableItem[]>([]);
  const [purchaseDate, setPurchaseDate] = useState<string | null>(null);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string>(bg.receipt.disclaimer);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [planTier, setPlanTier] = useState('free');

  React.useEffect(() => {
    void getBillingService()
      .getPlanTier()
      .then(setPlanTier);
  }, []);

  React.useEffect(() => {
    if (loadPhase === 'success' && loading.revealed) {
      setPhase('preview');
    }
  }, [loadPhase, loading.revealed]);

  const includedCount = useMemo(() => items.filter((i) => i.included).length, [items]);
  const kitchenItems = useMemo(() => items.filter((i) => !i.skipped), [items]);
  const skippedItems = useMemo(() => items.filter((i) => i.skipped), [items]);

  const runScanFromPayload = useCallback(
    async (loadPayload: () => Promise<{ base64: string; mimeType: string }>) => {
      setError(null);
      setLoadPhase('pending');
      setPhase('scanning');
      try {
        const { base64, mimeType } = await loadPayload();
        const preview = await scanMutation.mutateAsync({
          imageBase64: base64,
          mimeType,
        });

        setPurchaseDate(preview.purchase_date);
        setStoreName(preview.store_name);
        setDisclaimer(preview.disclaimer || bg.receipt.disclaimer);
        setItems(
          preview.items.map((item) => ({
            ...item,
            localId: genLocalId(),
            skipped: item.skipped === true,
            skip_reason: item.skipped ? (item.skip_reason ?? 'non_cooking_beverage') : null,
            included: item.skipped !== true,
          })),
        );
        setLoadPhase('success');
        void queryClient.invalidateQueries({ queryKey: receiptQuotaQueryKey(userId) });
        useGettingStartedStore.getState().markReceiptScanned();
        // Fire-and-forget: the preview follows the finish animation; the interstitial must not block it.
        void recordFreemiumAction('receipt_scan');
      } catch (err) {
        const message = err instanceof Error ? err.message : bg.common.error;
        setError(message);
        setLoadPhase('error');
        setPhase('pick');
        if (isQuotaExceededError(message)) {
          navigation.navigate('Paywall');
        }
      }
    },
    [navigation, queryClient, scanMutation, userId],
  );

  const runScan = useCallback(
    (uri: string) => runScanFromPayload(() => compressReceiptImage(uri)),
    [runScanFromPayload],
  );

  const runScanPdf = useCallback(
    (uri: string) => runScanFromPayload(() => readPdfAsBase64(uri)),
    [runScanFromPayload],
  );

  const pickFromLibrary = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAppDialog({ title: bg.receipt.permissionTitle, message: bg.receipt.permissionPhotos });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      await runScan(result.assets[0].uri);
    }
  }, [runScan]);

  const takePhoto = useCallback(async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAppDialog({ title: bg.receipt.permissionTitle, message: bg.receipt.permissionCamera });
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 1,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      await runScan(result.assets[0].uri);
    }
  }, [runScan]);

  const pickDocument = useCallback(async () => {
    // Lazy/dynamic import: expo-document-picker may not exist as a native module in an
    // older Dev Client build. A top-level static import would crash the whole app at
    // boot ("[runtime not ready]"). A dynamic import only resolves the native module
    // when the user actually taps this button, and a failure here rejects the promise
    // instead of crashing, so we can show a friendly message and keep the app usable.
    let documentPicker: typeof import('expo-document-picker');
    try {
      documentPicker = await import('expo-document-picker');
    } catch {
      showAppDialog({
        title: bg.receipt.documentPickerUnavailableTitle,
        message: bg.receipt.documentPickerUnavailableBody,
      });
      return;
    }

    try {
      const result = await documentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets[0]) return;

      const asset = result.assets[0];
      const mimeType = asset.mimeType ?? '';
      if (mimeType === 'application/pdf') {
        await runScanPdf(asset.uri);
      } else if (mimeType.startsWith('image/')) {
        await runScan(asset.uri);
      } else {
        showAppDialog({
          title: bg.receipt.unsupportedFileTitle,
          message: bg.receipt.unsupportedFileBody,
        });
      }
    } catch {
      showAppDialog({
        title: bg.receipt.documentPickerUnavailableTitle,
        message: bg.receipt.documentPickerUnavailableBody,
      });
    }
  }, [runScan, runScanPdf]);

  const updateItem = (localId: string, patch: Partial<ReceiptEditableItem>) => {
    setItems((prev) => prev.map((i) => (i.localId === localId ? { ...i, ...patch } : i)));
  };

  const removeItem = (localId: string) => {
    setItems((prev) => prev.filter((i) => i.localId !== localId));
  };

  const addManualItem = () => {
    setItems((prev) => [
      ...prev,
      {
        localId: genLocalId(),
        name: '',
        quantity: null,
        unit: null,
        category: 'other',
        estimated_days_fresh: null,
        reminder_type: 'none' as ReminderType,
        reminder_days_from_purchase: null,
        estimated_expires_at: null,
        reminder_at: null,
        skipped: false,
        skip_reason: null,
        included: true,
      },
    ]);
  };

  const handleAccept = async () => {
    const selected = items.filter((i) => i.included && i.name.trim());
    if (selected.length === 0) {
      showAppDialog({ title: bg.receipt.nothingSelected });
      return;
    }

    setSaving(true);
    try {
      const purchasedAt = purchaseDate ?? getTodayDateString();
      const toAdd: Omit<PantryItem, 'id'>[] = selected.map((item) => ({
        name: item.name.trim(),
        quantity: item.quantity ?? undefined,
        unit: item.unit ?? undefined,
        purchasedAt,
        estimatedExpiresAt: item.estimated_expires_at ?? undefined,
        reminderAt: item.reminder_at ?? undefined,
        reminderType: item.reminder_type === 'none' ? undefined : item.reminder_type,
        category: item.category,
        source: 'receipt',
      }));

      const touchedIds = new Set(acceptReceiptItems(toAdd));
      // The server caps counts at 500.
      track({ name: 'pantry_item_added', props: { count: Math.min(toAdd.length, 500), via: 'receipt' } });
      const mergedItems = usePantryStore.getState().items.filter((item) => touchedIds.has(item.id));
      const touchedKeys = new Set(mergedItems.map((item) => pantryNameKey(item.name)));

      if (userId) {
        for (const item of mergedItems) {
          if (!isSyncedPantryId(item.id)) continue;
          await updateItemAndSync(item.id, {
            quantity: item.quantity,
            unit: item.unit,
            purchasedAt: item.purchasedAt,
            estimatedExpiresAt: item.estimatedExpiresAt,
            reminderAt: item.reminderAt,
            reminderType: item.reminderType,
          }).catch(() => undefined);
        }
        await syncNow().catch(() => undefined);
      }

      const justMerged = usePantryStore
        .getState()
        .items.filter((item) => touchedKeys.has(pantryNameKey(item.name)));
      await schedulePantryReminders(justMerged).catch(() => 0);

      showAppDialog({
        title: bg.receipt.savedTitle,
        message: bg.receipt.savedBody.replace('{count}', String(selected.length)),
        actions: [{ label: bg.common.ok, tone: 'primary', onPress: () => navigation.goBack() }],
      });
    } finally {
      setSaving(false);
    }
  };

  const tier: ReceiptPlanTier = planTier === 'premium' ? 'premium' : 'free';
  const quotaCounts = quotaQuery.data ?? null;
  const planPill = quotaCounts
    ? bg.receipt.planRemaining
        .replace('{plan}', tier === 'premium' ? bg.paywall.premium : bg.receipt.planFree)
        .replace('{count}', String(presentReceiptQuota(tier, quotaCounts).remaining))
    : tier === 'premium'
      ? bg.paywall.premium
      : bg.receipt.planFree;

  return (
    // iOS presents this route as a sheet that already starts below the status bar.
    <Screen
      scroll
      padded
      edges={Platform.OS === 'ios' ? ['left', 'right', 'bottom'] : ['top', 'left', 'right', 'bottom']}
    >
      <View style={[styles.content, Platform.OS === 'ios' ? styles.iosTop : null]}>
        <ScanTopBar title={bg.receipt.title} pill={planPill} onBack={() => navigation.goBack()} />

        {phase === 'pick' ? (
          <>
            <UsageQuotaBanner
              tier={tier}
              counts={quotaCounts}
              onUpgrade={() => navigation.navigate('Paywall')}
            />
            <ScanDropzone onTakePhoto={() => void takePhoto()} />
            <UploadActions
              onChooseGallery={() => void pickFromLibrary()}
              onUploadDocument={() => void pickDocument()}
            />
            {error ? <AppText style={{ color: palette.danger }}>{error}</AppText> : null}
            <View style={styles.support}>
              <ScanTips />
              <ScanPrivacyNote />
            </View>
          </>
        ) : null}

        {phase === 'scanning' ? (
          <RecipeGenerationPreview
            message={loading.message}
            stepIndex={loading.stepIndex}
            reduceMotion={loading.reduceMotion}
            progress={loading.progress}
          />
        ) : null}

        {phase === 'preview' ? (
          <>
            <Card>
              <AppText variant="caption">{disclaimer}</AppText>
              {storeName ? (
                <AppText variant="muted" style={{ marginTop: spacing.xs }}>
                  {bg.receipt.store}: {storeName}
                </AppText>
              ) : null}
              {purchaseDate ? (
                <AppText variant="muted">
                  {bg.receipt.purchaseDate}: {purchaseDate}
                </AppText>
              ) : null}
            </Card>

            <View style={styles.list}>
              {kitchenItems.map((item) => (
                <PreviewItemCard
                  key={item.localId}
                  item={item}
                  showSkipReason={false}
                  onUpdate={updateItem}
                  onRemove={removeItem}
                />
              ))}
            </View>

            {skippedItems.length > 0 ? (
              <View style={styles.skippedSection}>
                <AppText variant="subtitle">{bg.receipt.skippedSectionTitle}</AppText>
                <AppText variant="muted">{bg.receipt.skippedSectionHint}</AppText>
                <View style={styles.list}>
                  {skippedItems.map((item) => (
                    <PreviewItemCard
                      key={item.localId}
                      item={item}
                      showSkipReason
                      onUpdate={updateItem}
                      onRemove={removeItem}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            <PrimaryButton title={bg.receipt.addMissing} variant="secondary" onPress={addManualItem} />

            <PrimaryButton
              title={
                saving
                  ? bg.receipt.saving
                  : bg.receipt.accept.replace('{count}', String(includedCount))
              }
              variant="primary"
              loading={saving}
              disabled={saving || includedCount === 0}
              onPress={() => void handleAccept()}
              style={styles.primaryAction}
            />

            <PrimaryButton
              title={bg.receipt.rescan}
              variant="secondary"
              onPress={() => {
                setItems([]);
                setLoadPhase('idle');
                setPhase('pick');
              }}
            />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, gap: spacing.lg, paddingBottom: spacing.xxl },
  iosTop: { paddingTop: spacing.sm },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.sm,
  },
  topTitle: { flex: 1 },
  planPill: {
    maxWidth: 148,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  planPillText: { fontWeight: '600' },
  support: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: spacing.xl,
    paddingTop: spacing.sm,
  },
  primaryAction: {
    minHeight: 48,
    borderRadius: radius.lg,
  },
  list: { gap: spacing.sm },
  skippedSection: { gap: spacing.sm },
  item: {
    padding: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    gap: spacing.sm,
  },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nameInput: {
    flex: 1,
    ...typography.input,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontWeight: '600',
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  qtyInput: {
    width: 64,
    minHeight: 44,
    ...typography.input,
    // iOS places single-line TextInput text low when lineHeight is set.
    lineHeight: undefined,
    textAlign: 'center',
    textAlignVertical: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    // Narrow side padding so values like "1.502" are not clipped.
    paddingHorizontal: spacing.xs,
    paddingVertical: 0,
  },
  unitInput: {
    width: 72,
    minHeight: 44,
    ...typography.input,
    lineHeight: undefined,
    textAlign: 'center',
    textAlignVertical: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 0,
  },
  removeBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
