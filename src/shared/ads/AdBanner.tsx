import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { getBillingService } from '@/services/billing';
import { env } from '@/shared/api/env';

const CAP_KEY = 'ad-banner-last-shown';
const CAP_MS = 5 * 60 * 1000;

type AdsModule = typeof import('react-native-google-mobile-ads');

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
  const [visible, setVisible] = useState(false);
  const [ads, setAds] = useState<AdsModule | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const show = await shouldShowAd();
        if (!show) return;

        const mod = await import('react-native-google-mobile-ads');
        await mod.default().initialize();
        setAds(mod);
        setVisible(true);
        await markAdShown();
      } catch {
        // Native module unavailable in Expo Go — skip silently.
      }
    })();
  }, []);

  if (!visible || !ads) return null;

  const unitId = __DEV__
    ? ads.TestIds.BANNER
    : Platform.OS === 'ios'
      ? env.admobBannerIos
      : env.admobBannerAndroid;

  if (!unitId && !__DEV__) return null;

  const { BannerAd, BannerAdSize } = ads;

  return (
    <View style={{ alignItems: 'center', marginTop: 12 }}>
      <BannerAd unitId={unitId || ads.TestIds.BANNER} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER} />
    </View>
  );
}
