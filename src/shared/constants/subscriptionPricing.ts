/** Fallback display prices when RevenueCat/store offerings are unavailable (Expo Go, offline). */
export const SUBSCRIPTION_PRICES = {
  USD: {
    monthly: 7.5,
    yearly: 75,
    currency: 'USD' as const,
  },
  EUR: {
    monthly: 6.5,
    yearly: 65,
    currency: 'EUR' as const,
  },
  /** Annual plan = 10× monthly (2 months free vs 12× monthly). */
  yearlySavingsLabel: '~2 months free',
} as const;
