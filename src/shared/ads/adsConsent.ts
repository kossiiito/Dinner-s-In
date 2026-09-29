import type {
  AdsConsentInfo,
  AdsConsentInfoOptions,
  RequestOptions,
} from 'react-native-google-mobile-ads';

import { env } from '@/shared/api/env';
import { isExpoGo } from '@/shared/platform/expoRuntime';

type AdsModule = typeof import('react-native-google-mobile-ads');

export type AdsConsentDecision = {
  /** UMP allows ad requests for this user. */
  canRequestAds: boolean;
  /** True only when the user granted the TCF purposes AdMob needs for personalized ads. */
  personalized: boolean;
  /** True when GDPR requires the privacy options form to stay reachable from the UI. */
  privacyOptionsRequired: boolean;
};

export type AdsRuntime = {
  ads: AdsModule;
  consent: AdsConsentDecision;
};

/** Used when the UMP SDK itself cannot be reached — ads stay servable, but never personalized. */
const UNAVAILABLE_CONSENT: AdsConsentDecision = {
  canRequestAds: true,
  personalized: false,
  privacyOptionsRequired: false,
};

/**
 * IAB TCF purposes AdMob requires before an ad request may be personalized:
 * 1 = store/access information on device, 3 = create a personalised ads profile,
 * 4 = select personalised ads.
 */
const PERSONALIZED_AD_PURPOSES = [1, 3, 4];

/** requestInfoUpdate hits the network; never let a stalled call block ad init forever. */
const INFO_UPDATE_TIMEOUT_MS = 8000;

let runtimePromise: Promise<AdsRuntime | null> | null = null;
let cachedDecision: AdsConsentDecision | null = null;

function warn(message: string, error?: unknown): void {
  if (__DEV__) {
    console.warn(`[ads-consent] ${message}`, error ?? '');
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('ads-consent timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/**
 * Debug geography only takes effect on devices listed in `testDeviceIdentifiers`.
 * Run once without IDs and copy the hashed ID the native SDK logs.
 */
function buildInfoOptions(ads: AdsModule): AdsConsentInfoOptions {
  if (!__DEV__) return {};

  const { AdsConsentDebugGeography } = ads;
  const geographies: Record<string, AdsConsentInfoOptions['debugGeography']> = {
    DISABLED: AdsConsentDebugGeography.DISABLED,
    EEA: AdsConsentDebugGeography.EEA,
    REGULATED_US_STATE: AdsConsentDebugGeography.REGULATED_US_STATE,
    OTHER: AdsConsentDebugGeography.OTHER,
  };

  const options: AdsConsentInfoOptions = {
    debugGeography: geographies[env.admobDebugGeography] ?? AdsConsentDebugGeography.EEA,
  };
  if (env.admobTestDeviceIds.length > 0) {
    options.testDeviceIdentifiers = env.admobTestDeviceIds;
  }
  return options;
}

function isPrivacyOptionsRequired(ads: AdsModule, info: AdsConsentInfo): boolean {
  return (
    info.privacyOptionsRequirementStatus ===
    ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED
  );
}

async function isPersonalizedAllowed(ads: AdsModule, info: AdsConsentInfo): Promise<boolean> {
  if (info.status === ads.AdsConsentStatus.NOT_REQUIRED) return true;

  try {
    if (!(await ads.AdsConsent.getGdprApplies())) return true;
  } catch (error) {
    warn('getGdprApplies failed, assuming GDPR applies', error);
  }

  try {
    const purposeConsents = await ads.AdsConsent.getPurposeConsents();
    return PERSONALIZED_AD_PURPOSES.every(
      (purpose) => purposeConsents.charAt(purpose - 1) === '1',
    );
  } catch (error) {
    warn('getPurposeConsents failed, staying non-personalized', error);
    return false;
  }
}

async function toDecision(ads: AdsModule, info: AdsConsentInfo): Promise<AdsConsentDecision> {
  return {
    canRequestAds: info.canRequestAds,
    personalized: await isPersonalizedAllowed(ads, info),
    privacyOptionsRequired: isPrivacyOptionsRequired(ads, info),
  };
}

async function gatherConsent(ads: AdsModule): Promise<AdsConsentDecision> {
  const { AdsConsent, AdsConsentStatus } = ads;

  let info = await withTimeout(
    AdsConsent.requestInfoUpdate(buildInfoOptions(ads)),
    INFO_UPDATE_TIMEOUT_MS,
  );

  if (info.isConsentFormAvailable && info.status === AdsConsentStatus.REQUIRED) {
    info = await AdsConsent.showForm();
  }

  return toDecision(ads, info);
}

/** Falls back to the last session's UMP state so a transient failure does not reset compliance. */
async function readLastKnownConsent(ads: AdsModule): Promise<AdsConsentDecision> {
  try {
    const info = await ads.AdsConsent.getConsentInfo();
    return {
      canRequestAds: info.canRequestAds,
      personalized: false,
      privacyOptionsRequired: isPrivacyOptionsRequired(ads, info),
    };
  } catch (error) {
    warn('getConsentInfo failed, using non-personalized fallback', error);
    return UNAVAILABLE_CONSENT;
  }
}

async function loadRuntime(): Promise<AdsRuntime | null> {
  if (isExpoGo()) return null;

  let ads: AdsModule;
  try {
    ads = await import('react-native-google-mobile-ads');
  } catch (error) {
    warn('native module unavailable (Expo Go or stale dev client)', error);
    return null;
  }

  let consent: AdsConsentDecision;
  try {
    consent = await gatherConsent(ads);
  } catch (error) {
    warn('consent flow failed', error);
    consent = await readLastKnownConsent(ads);
  }
  cachedDecision = consent;

  if (!consent.canRequestAds) return null;

  try {
    await ads.default().initialize();
  } catch (error) {
    warn('Mobile Ads SDK initialize failed', error);
    return null;
  }

  return { ads, consent };
}

/**
 * Resolves GDPR/UMP consent and only then initializes the Mobile Ads SDK.
 * Idempotent: the form is shown at most once per install, and repeat callers
 * share the cached result. Returns `null` whenever ads must not be requested
 * (Expo Go, missing native module, or consent not obtained).
 *
 * Callers are expected to have already excluded premium users, so consent is
 * never gathered for someone who will not see an ad.
 */
export function ensureAdsConsent(): Promise<AdsRuntime | null> {
  if (!runtimePromise) {
    runtimePromise = loadRuntime().catch((error: unknown) => {
      warn('ads bootstrap failed', error);
      return null;
    });
  }
  return runtimePromise;
}

/** Personalized ads for consenting users, non-personalized for everyone else. */
export function adRequestOptions(consent: AdsConsentDecision): RequestOptions {
  return { requestNonPersonalizedAdsOnly: !consent.personalized };
}

/**
 * Whether a "privacy options" entry point must be offered. Reads the cached
 * decision when consent already ran, otherwise the locally stored UMP state.
 */
export async function isAdsPrivacyOptionsRequired(): Promise<boolean> {
  if (cachedDecision) return cachedDecision.privacyOptionsRequired;
  if (isExpoGo()) return false;

  try {
    const ads = await import('react-native-google-mobile-ads');
    const info = await ads.AdsConsent.getConsentInfo();
    return isPrivacyOptionsRequired(ads, info);
  } catch {
    return false;
  }
}

/** Reopens the CMP form so the user can change their choice. Returns false when unavailable. */
export async function openAdsPrivacyOptionsForm(): Promise<boolean> {
  if (isExpoGo()) return false;

  try {
    const ads = await import('react-native-google-mobile-ads');
    const info = await ads.AdsConsent.showPrivacyOptionsForm();
    cachedDecision = await toDecision(ads, info);
    return true;
  } catch (error) {
    warn('showPrivacyOptionsForm failed', error);
    return false;
  }
}

/**
 * DEV-only: wipes the stored UMP state so the consent form appears again.
 * Without this the form can only be re-triggered by reinstalling the app.
 */
export async function resetAdsConsentForTesting(): Promise<boolean> {
  if (!__DEV__ || isExpoGo()) return false;

  try {
    const ads = await import('react-native-google-mobile-ads');
    ads.AdsConsent.reset();
    runtimePromise = null;
    cachedDecision = null;
    return true;
  } catch (error) {
    warn('reset failed', error);
    return false;
  }
}
