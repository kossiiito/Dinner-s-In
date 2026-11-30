import { Platform } from 'react-native';

import { getRevenueCatApiKey } from '@/shared/api/env';
import { isExpoGo } from '@/shared/platform/expoRuntime';

import {
  resolveSubscriptionDisplayPrices,
  type StoreIntroPrice,
  type SubscriptionDisplayPrices,
} from '@/shared/billing/displayPricing';

import { BillingIdentityError, type BillingPort, type PlanTier } from './types';

const PREMIUM_ENTITLEMENT = 'premium';

type PurchasesModule = typeof import('react-native-purchases');
type CustomerInfo = import('react-native-purchases').CustomerInfo;
type PurchasesOfferings = import('react-native-purchases').PurchasesOfferings;

let purchasesMod: PurchasesModule | null = null;

async function getPurchases(): Promise<PurchasesModule['default'] | null> {
  if (isExpoGo()) return null;
  if (!purchasesMod) {
    purchasesMod = await import('react-native-purchases');
  }
  return purchasesMod.default;
}

export class RevenueCatBillingAdapter implements BillingPort {
  private configured = false;
  private skippedExpoGo = false;
  private cachedTier: PlanTier = 'free';
  /** Paywall and premium features sit behind sign-in, so signed out is always free. */
  private signedIn = false;
  /** Who auth says is signed in, whether or not the SDK has caught up. */
  private userId: string | undefined;
  private offerings: PurchasesOfferings | null = null;
  private tierListeners = new Set<() => void>();
  private customerInfoListenerRegistered = false;

  subscribeToTierChanges(listener: () => void): () => void {
    this.tierListeners.add(listener);
    return () => this.tierListeners.delete(listener);
  }

  private notifyTierListeners(): void {
    for (const listener of this.tierListeners) listener();
  }

  async configure(userId?: string): Promise<void> {
    this.userId = userId;
    // Expo Go: avoid loading react-native-purchases (Browser Mode + Network spam).
    if (isExpoGo()) {
      if (!this.skippedExpoGo) {
        this.skippedExpoGo = true;
        if (__DEV__) {
          console.info(
            '[billing] Skipping RevenueCat in Expo Go. Use a development build for IAP.',
          );
        }
      }
      this.cachedTier = 'free';
      return;
    }

    const Purchases = await getPurchases();
    if (!Purchases) return;

    // True only once the SDK is on this user, so a cached entitlement of the
    // previous user never shows while logIn is pending or after it fails.
    this.signedIn = false;
    if (this.configured) {
      if (!userId) {
        await this.signOut(Purchases);
        return;
      }
      try {
        this.registerCustomerInfoListener(Purchases);
        await Purchases.logIn(userId);
        // A newer account switch or sign-out ran meanwhile and owns the state.
        if (this.userId !== userId) return;
        this.signedIn = true;
        await this.refreshTier();
      } catch (error) {
        if (this.userId !== userId) return;
        if (__DEV__) {
          console.warn('[billing] RevenueCat refresh failed', error);
        }
        this.cachedTier = 'free';
      }
      return;
    }

    const apiKey = getRevenueCatApiKey();
    if (!apiKey) {
      if (__DEV__) {
        console.warn(
          '[billing] RevenueCat API key missing. Set EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID (goog_ or test_) or EXPO_PUBLIC_REVENUECAT_API_KEY_IOS (appl_ or test_) in .env, then restart Metro with -c.',
        );
      }
      return;
    }

    try {
      if (__DEV__) {
        const { LOG_LEVEL } = await import('react-native-purchases');
        Purchases.setLogLevel(LOG_LEVEL.DEBUG);
      }
      await Purchases.configure({ apiKey, appUserID: userId });
      this.configured = true;
      this.registerCustomerInfoListener(Purchases);
      // A sign-out or account switch during setup owns the state now.
      if (this.userId !== userId) return;
      this.signedIn = Boolean(userId);
      await this.refreshTier();
    } catch (error) {
      this.configured = false;
      this.cachedTier = 'free';
      if (__DEV__) {
        console.warn('[billing] RevenueCat configure failed; continuing as free', error);
      }
    }
  }

  async getOfferings(): Promise<PurchasesOfferings | null> {
    if (!this.configured) return null;
    const Purchases = await getPurchases();
    if (!Purchases) return null;
    if (!this.offerings) {
      this.offerings = await Purchases.getOfferings();
    }
    return this.offerings;
  }

  async getSubscriptionPrices(): Promise<SubscriptionDisplayPrices | null> {
    const offerings = await this.getOfferings();
    const current = offerings?.current;
    if (!current) return null;

    const monthlyPkg =
      current.monthly ?? current.availablePackages.find((p) => p.packageType === 'MONTHLY');
    const yearlyPkg =
      current.annual ?? current.availablePackages.find((p) => p.packageType === 'ANNUAL');

    if (!monthlyPkg || !yearlyPkg) return null;

    const Purchases = await getPurchases();
    const intro = Purchases
      ? await eligibleMonthlyIntro(Purchases, monthlyPkg.product)
      : null;

    return resolveSubscriptionDisplayPrices(
      {
        price: monthlyPkg.product.price,
        priceString: monthlyPkg.product.priceString,
        currencyCode: monthlyPkg.product.currencyCode,
      },
      {
        price: yearlyPkg.product.price,
        priceString: yearlyPkg.product.priceString,
        currencyCode: yearlyPkg.product.currencyCode,
      },
      intro,
    );
  }

  async purchasePackage(packageId: 'monthly' | 'yearly'): Promise<void> {
    if (isExpoGo()) {
      throw new Error(
        'In-app purchases require a development build (not Expo Go). Run: npx expo run:android',
      );
    }

    const offerings = await this.getOfferings();
    // After the offerings await: the account can change while they load.
    const Purchases = await this.requireOwnIdentity();
    const current = offerings?.current;
    if (!current) throw new Error('No subscription offerings available');

    const pkg =
      packageId === 'monthly'
        ? current.monthly ?? current.availablePackages.find((p) => p.packageType === 'MONTHLY')
        : current.annual ?? current.availablePackages.find((p) => p.packageType === 'ANNUAL');

    if (!pkg) throw new Error(`No ${packageId} package configured in RevenueCat`);

    const { customerInfo } = await Purchases.purchasePackage(pkg);
    this.applyCustomerInfo(customerInfo);
  }

  async presentPaywall(): Promise<void> {
    // Navigation handled in PaywallScreen; purchase via purchasePackage.
  }

  async restorePurchases(): Promise<void> {
    if (isExpoGo()) {
      throw new Error(
        'Restore purchases requires a development build (not Expo Go). Run: npx expo run:android',
      );
    }
    const Purchases = await this.requireOwnIdentity();
    const info = await Purchases.restorePurchases();
    this.applyCustomerInfo(info);
  }

  async getPlanTier(): Promise<PlanTier> {
    if (this.configured) await this.refreshTier();
    return this.cachedTier;
  }

  /**
   * Money must only move while the SDK is on the signed-in user; otherwise it
   * lands on an anonymous or the previous account. A refusal retries the login,
   * so the user's next attempt can succeed.
   */
  private async requireOwnIdentity(): Promise<PurchasesModule['default']> {
    const Purchases = await getPurchases();
    if (!Purchases) {
      throw new Error('Billing SDK unavailable');
    }
    if (this.configured) {
      const appUserId = await Purchases.getAppUserID();
      // Read after the await, so a switch made meanwhile is seen.
      if (this.signedIn && appUserId === this.userId) return Purchases;
    }
    if (this.userId) await this.configure(this.userId);
    throw new BillingIdentityError();
  }

  private applyCustomerInfo(info: CustomerInfo): void {
    const previousTier = this.cachedTier;
    const entitlement = info.entitlements.active[PREMIUM_ENTITLEMENT];
    if (this.signedIn && entitlement?.isActive) {
      this.cachedTier = 'premium';
    } else {
      this.cachedTier = 'free';
    }
    if (previousTier !== this.cachedTier) this.notifyTierListeners();
  }

  /**
   * Drops the previous user's entitlement before logOut settles. An offline or
   * failed logOut leaves the SDK on the old user; signedIn stays false, so its
   * cached entitlement never shows. Error 22 means the SDK is already anonymous.
   */
  private async signOut(Purchases: PurchasesModule['default']): Promise<void> {
    const previousTier = this.cachedTier;
    this.cachedTier = 'free';
    if (previousTier !== 'free') this.notifyTierListeners();
    try {
      await Purchases.logOut();
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code !== Purchases.PURCHASES_ERROR_CODE.LOG_OUT_ANONYMOUS_USER_ERROR && __DEV__) {
        console.warn('[billing] RevenueCat logOut failed', error);
      }
    }
  }

  private registerCustomerInfoListener(Purchases: PurchasesModule['default']): void {
    if (this.customerInfoListenerRegistered) return;
    Purchases.addCustomerInfoUpdateListener((info) => this.applyCustomerInfo(info));
    this.customerInfoListenerRegistered = true;
  }

  private async refreshTier(): Promise<void> {
    if (!this.configured) return;
    const Purchases = await getPurchases();
    if (!Purchases) return;
    const userId = this.userId;
    try {
      const info = await Purchases.getCustomerInfo();
      // Info requested for a previous account must not label the current one.
      if (this.userId !== userId) return;
      this.applyCustomerInfo(info);
    } catch {
      if (this.userId !== userId) return;
      this.cachedTier = 'free';
    }
  }
}

/**
 * iOS reports introPrice even after the user has already used the trial.
 * Android always returns an unknown eligibility status; Play only attaches
 * introPrice when that user can still buy the offer.
 */
async function eligibleMonthlyIntro(
  Purchases: PurchasesModule['default'],
  product: {
    identifier: string;
    introPrice: {
      price: number;
      priceString: string;
      periodUnit: string;
      periodNumberOfUnits: number;
      cycles: number;
    } | null;
  },
): Promise<StoreIntroPrice | null> {
  const intro = toStoreIntroPrice(product.introPrice);
  if (!intro || Platform.OS !== 'ios') return intro;

  try {
    const eligibility = await Purchases.checkTrialOrIntroductoryPriceEligibility([product.identifier]);
    const status = eligibility[product.identifier]?.status;
    if (status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE) {
      return intro;
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[billing] Intro eligibility check failed', error);
    }
  }
  return null;
}

function toStoreIntroPrice(
  intro: {
    price: number;
    priceString: string;
    periodUnit: string;
    periodNumberOfUnits: number;
    cycles: number;
  } | null,
): StoreIntroPrice | null {
  if (!intro) return null;
  return {
    price: intro.price,
    priceString: intro.priceString,
    periodUnit: intro.periodUnit,
    periodNumberOfUnits: intro.periodNumberOfUnits,
    cycles: intro.cycles,
  };
}

export function getBillingPlatformLabel(): string {
  return Platform.OS === 'ios' ? 'App Store' : 'Google Play';
}
