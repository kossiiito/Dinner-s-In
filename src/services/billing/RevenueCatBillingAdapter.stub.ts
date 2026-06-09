import type { BillingPort, PlanTier } from './types';

/**
 * RevenueCat-backed adapter (stub). Install `react-native-purchases` in a dev client build;
 * keep interfaces swappable for StoreKit 2 direct if needed.
 */
export class RevenueCatBillingAdapter implements BillingPort {
  async configure(): Promise<void> {
    // Purchases.configure({ apiKey: Platform.OS === 'ios' ? IOS_KEY : ANDROID_KEY });
  }

  async presentPaywall(): Promise<void> {
    // Present RC Paywall or native sheet.
  }

  async restorePurchases(): Promise<void> {
    // await Purchases.restorePurchases();
  }

  async getPlanTier(): Promise<PlanTier> {
    return 'free';
  }
}
