import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { getBillingService } from '@/services/billing';
import { adRequestOptions, ensureAdsConsent } from '@/shared/ads/adsConsent';
import { env } from '@/shared/api/env';

type AdsModule = typeof import('react-native-google-mobile-ads');
type Interstitial = ReturnType<AdsModule['InterstitialAd']['createForAdRequest']>;

/** Counted freemium actions — every 2nd action (across all types) may show an interstitial. */
export type FreemiumAction =
  | 'receipt_scan'
  | 'recipe_generation'
  | 'recipe_regenerate'
  | 'dinner_share_create'
  | 'dinner_share_join'
  | 'nutrition_log'
  | 'start_cooking';

const ACTION_COUNT_KEY = 'ads-freemium-action-count';

/** Show a skippable interstitial after every 2nd counted action (2nd, 4th, 6th…). */
const SHOW_EVERY = 2;
/** Give a not-yet-loaded interstitial a short window to finish loading before giving up silently. */
const READY_WAIT_MS = 4000;

/** Returns '' in release builds when no real unit is configured — never serve test ads in production. */
function getInterstitialUnitId(ads: AdsModule): string {
  if (__DEV__) return ads.TestIds.INTERSTITIAL;
  return Platform.OS === 'ios' ? env.admobInterstitialIos : env.admobInterstitialAndroid;
}

/** Holds one preloaded interstitial and knows how to refill itself after showing. */
class InterstitialSlot {
  private ad: Interstitial | null = null;
  private pending: Promise<void> | null = null;

  preload(): Promise<void> {
    if (this.ad?.loaded) return Promise.resolve();
    if (this.pending) return this.pending;

    this.pending = (async () => {
      // Resolves GDPR consent and initializes the SDK before any ad is requested.
      const runtime = await ensureAdsConsent();
      if (!runtime) return;
      const { ads, consent } = runtime;
      try {
        const unitId = getInterstitialUnitId(ads);
        if (!unitId) return;
        const ad = ads.InterstitialAd.createForAdRequest(unitId, adRequestOptions(consent));
        await new Promise<void>((resolve) => {
          const unsubLoaded = ad.addAdEventListener(ads.AdEventType.LOADED, () => {
            unsubLoaded();
            unsubError();
            resolve();
          });
          const unsubError = ad.addAdEventListener(ads.AdEventType.ERROR, () => {
            unsubLoaded();
            unsubError();
            resolve();
          });
          ad.load();
        });
        this.ad = ad;
      } catch {
        // A fresh instance will be created on the next preload() call.
      } finally {
        this.pending = null;
      }
    })();

    return this.pending;
  }

  async showIfReady(): Promise<void> {
    await Promise.race([this.preload(), new Promise((resolve) => setTimeout(resolve, READY_WAIT_MS))]);

    const runtime = await ensureAdsConsent();
    const ads = runtime?.ads;
    const ad = this.ad;
    if (!ads || !ad || !ad.loaded) return;

    this.ad = null;
    try {
      await new Promise<void>((resolve) => {
        const unsubClosed = ad.addAdEventListener(ads.AdEventType.CLOSED, () => {
          unsubClosed();
          unsubError();
          resolve();
        });
        const unsubError = ad.addAdEventListener(ads.AdEventType.ERROR, () => {
          unsubClosed();
          unsubError();
          resolve();
        });
        void ad.show();
      });
    } catch {
      // Never let a show failure surface to the caller — core UX already happened.
    } finally {
      void this.preload();
    }
  }
}

const interstitialSlot = new InterstitialSlot();

async function isFreeTier(): Promise<boolean> {
  try {
    const tier = await getBillingService().getPlanTier();
    return tier !== 'premium';
  } catch {
    return true;
  }
}

/** Kick off loading the interstitial ahead of time so it is ready when needed. */
export function prewarmInterstitialAds(): void {
  void isFreeTier().then((free) => {
    if (!free) return;
    void interstitialSlot.preload();
  });
}

async function bumpGlobalActionCount(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(ACTION_COUNT_KEY);
    const next = (Number(raw) || 0) + 1;
    await AsyncStorage.setItem(ACTION_COUNT_KEY, String(next));
    return next;
  } catch {
    return SHOW_EVERY;
  }
}

/**
 * Call after a successful free-tier action. Shows a skippable interstitial on
 * every 2nd counted action across all action types. Never blocks or throws.
 */
export async function recordFreemiumAction(_action: FreemiumAction): Promise<void> {
  try {
    if (!(await isFreeTier())) return;

    const count = await bumpGlobalActionCount();
    if (count % SHOW_EVERY !== 0) return;

    await interstitialSlot.showIfReady();
  } catch {
    // Ads must never break the app's core flow.
  }
}

/** @deprecated Use recordFreemiumAction instead. */
export async function maybeShowInterstitial(
  action: 'recipe' | 'receipt',
): Promise<void> {
  const mapped: FreemiumAction = action === 'receipt' ? 'receipt_scan' : 'recipe_generation';
  return recordFreemiumAction(mapped);
}
