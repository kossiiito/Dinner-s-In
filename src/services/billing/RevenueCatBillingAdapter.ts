import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesOfferings, LOG_LEVEL } from 'react-native-purchases';

import { getRevenueCatApiKey } from '@/shared/api/env';

import type { BillingPort, PlanTier } from './types';

const PREMIUM_ENTITLEMENT = 'premium';

export class RevenueCatBillingAdapter implements BillingPort {
  private configured = false;
  private cachedTier: PlanTier = 'free';
  private offerings: PurchasesOfferings | null = null;

  async configure(userId?: string): Promise<void> {
    if (this.configured) {
      if (userId) await Purchases.logIn(userId);
      await this.refreshTier();
      return;
    }

    const apiKey = getRevenueCatApiKey();
    if (!apiKey) return;

    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
    await Purchases.configure({ apiKey, appUserID: userId });
    this.configured = true;
    await this.refreshTier();
  }

  async getOfferings(): Promise<PurchasesOfferings | null> {
    if (!this.configured) return null;
    if (!this.offerings) {
      this.offerings = await Purchases.getOfferings();
    }
    return this.offerings;
  }

  async purchasePackage(packageId: 'monthly' | 'yearly'): Promise<void> {
    const offerings = await this.getOfferings();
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
    if (!this.configured) throw new Error('Billing not configured');
    const info = await Purchases.restorePurchases();
    this.applyCustomerInfo(info);
  }

  async getPlanTier(): Promise<PlanTier> {
    if (this.configured) await this.refreshTier();
    return this.cachedTier;
  }

  private applyCustomerInfo(info: CustomerInfo): void {
    const entitlement = info.entitlements.active[PREMIUM_ENTITLEMENT];
    if (entitlement?.isActive) {
      this.cachedTier = 'premium';
      return;
    }
    this.cachedTier = 'free';
  }

  private async refreshTier(): Promise<void> {
    if (!this.configured) return;
    try {
      const info = await Purchases.getCustomerInfo();
      this.applyCustomerInfo(info);
    } catch {
      this.cachedTier = 'free';
    }
  }
}

export function getBillingPlatformLabel(): string {
  return Platform.OS === 'ios' ? 'App Store' : 'Google Play';
}
