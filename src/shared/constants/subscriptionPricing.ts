/** Fallback display prices when RevenueCat/store offerings are unavailable (Expo Go, offline). */
export const SUBSCRIPTION_PRICES = {
  USD: {
    monthly: 7.49,
    yearly: 74.99,
    currency: 'USD' as const,
  },
  EUR: {
    monthly: 6.49,
    yearly: 64.99,
    currency: 'EUR' as const,
  },
  /** Annual is about 10× monthly: 2 months free, about 17% off (64.99 vs 12 × 6.49 EUR, 74.99 vs 12 × 7.49 USD). */
  yearlySavingsLabel: 'Save 17%',
} as const;
