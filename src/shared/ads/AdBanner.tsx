import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';

import { getBillingService } from '@/services/billing';
import { adRequestOptions, ensureAdsConsent, type AdsRuntime } from '@/shared/ads/adsConsent';
import { env } from '@/shared/api/env';

const CAP_KEY = 'ad-banner-last-shown';
const CAP_MS = 5 * 60 * 1000;

async function shouldShowAd(): Promise<boolean> {
  const tier = await getBillingService().getPlanTier();
  if (tier === 'premium') return false;

  const raw = await AsyncStorage.getItem(CAP_KEY);
  if (!raw) return true;
  const last = Number(raw);
  return Number.isNaN(last) || Date.now() - last >= CAP_MS;
}

async function markAdShown(): Promise<void> {
  await AsyncStorage.setItem(CAP_KEY, String(Date.now()));
}

export function AdBanner() {
  const [runtime, setRuntime] = useState<AdsRuntime | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const billing = getBillingService();
    void (async () => {
      try {
        const show = await shouldShowAd();
        if (!show) return;

        // Resolves GDPR consent before the Mobile Ads SDK is initialized.
        const ready = await ensureAdsConsent();
        if (!ready) return;
        if (!(await shouldShowAd())) return;

        setRuntime(ready);
        await markAdShown();
      } catch {
        // Native module unavailable in Expo Go — skip silently.
      }
    })();
    const refreshOnTierChange = () => {
      setRuntime(null);
      setRefreshTick((value) => value + 1);
    };
    const unsubscribe = billing.subscribeToTierChanges(refreshOnTierChange);
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshOnTierChange();
    });
    return () => {
      unsubscribe();
      appStateSubscription.remove();
    };
  }, [refreshTick]);

  if (!runtime) return null;

  const { ads, consent } = runtime;

  const unitId = __DEV__
    ? ads.TestIds.BANNER
    : Platform.OS === 'ios'
      ? env.admobBannerIos
      : env.admobBannerAndroid;

  if (!unitId && !__DEV__) return null;

  const { BannerAd, BannerAdSize } = ads;

  return (
    <View style={{ alignItems: 'center', marginTop: 12 }}>
      <BannerAd
        unitId={unitId || ads.TestIds.BANNER}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={adRequestOptions(consent)}
        onAdFailedToLoad={(error: Error) => {
          if (__DEV__) {
            console.warn('[ads] Banner failed to load (check network / Play Services on device)', error);
          }
        }}
        onAdLoaded={() => {
          if (__DEV__) {
            console.info('[ads] Banner loaded');
          }
        }}
      />
    </View>
  );
}
