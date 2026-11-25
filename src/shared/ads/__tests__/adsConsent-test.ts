import type { AdsRuntime } from '@/shared/ads/adsConsent';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/shared/api/env', () => ({
  env: { admobTestDeviceIds: [], admobDebugGeography: 'EEA' },
}));
jest.mock('@/shared/platform/expoRuntime', () => ({ isExpoGo: () => false }));

const mockInitialize = jest.fn();
const mockSetRequestConfiguration = jest.fn();
const mockRequestInfoUpdate = jest.fn();
const mockGetConsentInfo = jest.fn();

jest.mock('react-native-google-mobile-ads', () => ({
  __esModule: true,
  default: () => ({
    initialize: mockInitialize,
    setRequestConfiguration: mockSetRequestConfiguration,
  }),
  MaxAdContentRating: { G: 'G', PG: 'PG', T: 'T', MA: 'MA' },
  AdsConsentStatus: { REQUIRED: 'REQUIRED', NOT_REQUIRED: 'NOT_REQUIRED', OBTAINED: 'OBTAINED' },
  AdsConsentPrivacyOptionsRequirementStatus: { REQUIRED: 'REQUIRED' },
  AdsConsentDebugGeography: { DISABLED: 0, EEA: 1, REGULATED_US_STATE: 3, OTHER: 4 },
  AdsConsent: {
    requestInfoUpdate: mockRequestInfoUpdate,
    getConsentInfo: mockGetConsentInfo,
    getGdprApplies: jest.fn().mockResolvedValue(false),
    getPurposeConsents: jest.fn().mockResolvedValue(''),
  },
}));

const obtained = {
  status: 'OBTAINED',
  canRequestAds: true,
  isConsentFormAvailable: false,
  privacyOptionsRequirementStatus: 'NOT_REQUIRED',
};

type AdsConsentModule = typeof import('@/shared/ads/adsConsent');

function load(os: 'android' | 'ios' = 'android'): AdsConsentModule {
  jest.resetModules();
  jest.requireMock<{ Platform: { OS: string } }>('react-native').Platform.OS = os;
  return jest.requireActual<AdsConsentModule>('@/shared/ads/adsConsent');
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInitialize.mockResolvedValue([]);
  mockSetRequestConfiguration.mockResolvedValue(undefined);
  mockRequestInfoUpdate.mockResolvedValue(obtained);
  mockGetConsentInfo.mockResolvedValue(obtained);
});

describe('consent decision', () => {
  it('requests no ads when consent info is unavailable', async () => {
    mockRequestInfoUpdate.mockRejectedValue(new Error('offline'));
    mockGetConsentInfo.mockRejectedValue(new Error('no stored state'));
    const { ensureAdsConsent } = load();

    const results = await Promise.all([ensureAdsConsent(), ensureAdsConsent()]);

    expect(results).toEqual([null, null]);
    expect(mockInitialize).not.toHaveBeenCalled();
  });

  it('requests no ads when the info update stalls and nothing is stored', async () => {
    jest.useFakeTimers();
    mockRequestInfoUpdate.mockReturnValue(new Promise(() => undefined));
    mockGetConsentInfo.mockRejectedValue(new Error('no stored state'));
    const { ensureAdsConsent } = load();

    const pending = ensureAdsConsent();
    await jest.advanceTimersByTimeAsync(8000);

    await expect(pending).resolves.toBeNull();
    jest.useRealTimers();
  });

  it('keeps serving non-personalized ads on a stored consent when the update fails', async () => {
    mockRequestInfoUpdate.mockRejectedValue(new Error('offline'));
    const { ensureAdsConsent } = load();

    const runtime: AdsRuntime | null = await ensureAdsConsent();

    expect(runtime?.consent).toMatchObject({ canRequestAds: true, personalized: false });
  });

  it('requests no ads when UMP says they are not allowed', async () => {
    mockRequestInfoUpdate.mockResolvedValue({ ...obtained, canRequestAds: false });
    const { ensureAdsConsent } = load();

    await expect(ensureAdsConsent()).resolves.toBeNull();
    expect(mockInitialize).not.toHaveBeenCalled();
  });
});

describe('request configuration', () => {
  it('caps ad content at PG with the age tags off, before initializing', async () => {
    const { ensureAdsConsent } = load();

    await ensureAdsConsent();

    expect(mockSetRequestConfiguration).toHaveBeenCalledWith({
      maxAdContentRating: 'PG',
      tagForChildDirectedTreatment: false,
      tagForUnderAgeOfConsent: false,
    });
    expect(mockSetRequestConfiguration.mock.invocationCallOrder[0]).toBeLessThan(
      mockInitialize.mock.invocationCallOrder[0],
    );
    expect(mockRequestInfoUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ tagForUnderAgeOfConsent: false }),
    );
  });

  it('requests no ads when the configuration cannot be applied', async () => {
    mockSetRequestConfiguration.mockRejectedValue(new Error('native failure'));
    const { ensureAdsConsent } = load();

    await expect(ensureAdsConsent()).resolves.toBeNull();
    expect(mockInitialize).not.toHaveBeenCalled();
  });
});

describe('adRequestOptions', () => {
  const consented = { canRequestAds: true, personalized: true, privacyOptionsRequired: false };

  it('personalizes on Android only with consent', () => {
    const { adRequestOptions } = load('android');

    expect(adRequestOptions(consented)).toEqual({ requestNonPersonalizedAdsOnly: false });
    expect(adRequestOptions({ ...consented, personalized: false })).toEqual({
      requestNonPersonalizedAdsOnly: true,
    });
  });

  // The app does not ask for App Tracking Transparency permission.
  it('never personalizes on iOS', () => {
    const { adRequestOptions } = load('ios');

    expect(adRequestOptions(consented)).toEqual({ requestNonPersonalizedAdsOnly: true });
  });
});
