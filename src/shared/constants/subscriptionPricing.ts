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
  /** Annual plan is 10× monthly: 2 months free, which is 16.67% off and shown as 17%. */
  yearlySavingsLabel: 'Save 17%',
} as const;
