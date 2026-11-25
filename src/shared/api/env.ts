import { Platform } from 'react-native';

function commaList(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
  appScheme: process.env.EXPO_PUBLIC_APP_SCHEME ?? 'cookingassistant',
  revenueCatIos: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_IOS ?? '',
  revenueCatAndroid: process.env.EXPO_PUBLIC_REVENUECAT_API_KEY_ANDROID ?? '',
  admobBannerIos: process.env.EXPO_PUBLIC_ADMOB_BANNER_IOS ?? '',
  admobBannerAndroid: process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID ?? '',
  admobInterstitialIos: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_IOS ?? '',
  admobInterstitialAndroid: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID ?? '',
  /** Hashed device IDs allowed to override the UMP consent geography (dev builds only). */
  admobTestDeviceIds: commaList(process.env.EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS),
  /** DISABLED | EEA | REGULATED_US_STATE | OTHER — applied only in dev builds. */
  admobDebugGeography: process.env.EXPO_PUBLIC_ADMOB_DEBUG_GEOGRAPHY ?? 'EEA',
  /** Empty disables crash reporting entirely. */
  sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? '',
  /** Dev builds stay silent unless this is opted into, to protect the event quota. */
  sentryEnableInDev: process.env.EXPO_PUBLIC_SENTRY_ENABLE_IN_DEV === 'true',
  privacyUrl: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  termsUrl: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
  /** Empty hides the "Contact us" row. */
  supportEmail: (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim(),
};

export function getRevenueCatApiKey(): string {
  return Platform.OS === 'ios' ? env.revenueCatIos : env.revenueCatAndroid;
}
