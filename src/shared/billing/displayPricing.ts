import { SUBSCRIPTION_PRICES } from '@/shared/constants/subscriptionPricing';

export type DisplayCurrency = 'USD' | 'EUR';

export type SubscriptionDisplayPrices = {
  monthly: string;
  yearly: string;
  yearlySavingsLabel: string;
  /**
   * Present only for a one-month store introductory offer the user can buy now.
   * `priceString` is null when that month is free.
   */
  monthlyIntro?: {
    priceString: string | null;
  };
};

/** EEA + EU member states — show EUR fallback when store prices are unavailable. */
const EUR_DISPLAY_REGIONS = new Set([
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'HU',
  'IE',
  'IS',
  'IT',
  'LI',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
]);

function getDeviceRegion(): string | undefined {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? 'en-US';
    const parts = locale.split(/[-_]/);
    return parts.length >= 2 ? parts[1]?.toUpperCase() : undefined;
  } catch {
    return undefined;
  }
}

export function getDisplayCurrency(): DisplayCurrency {
  const region = getDeviceRegion();
  if (region && EUR_DISPLAY_REGIONS.has(region)) return 'EUR';
  return 'USD';
}

function formatAmount(amount: number, currency: DisplayCurrency): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return currency === 'EUR' ? `€${amount.toFixed(2)}` : `$${amount.toFixed(2)}`;
  }
}

export function getFallbackSubscriptionPrices(): SubscriptionDisplayPrices {
  const currency = getDisplayCurrency();
  const tier = SUBSCRIPTION_PRICES[currency];
  return {
    monthly: formatAmount(tier.monthly, currency),
    yearly: formatAmount(tier.yearly, currency),
    yearlySavingsLabel: SUBSCRIPTION_PRICES.yearlySavingsLabel,
  };
}

/** Pre-2026 Play/App Store prices — still returned by RevenueCat until store SKUs are updated. */
const LEGACY_STORE_PRICES = {
  USD: { monthly: 9.99, yearly: 79.99 },
  EUR: { monthly: 9.99, yearly: 79.99 },
} as const;

/** Play Console sometimes reports annual price as 79.98 due to tax/rounding. */
const LEGACY_YEARLY_ALIASES = [79.98, 79.99] as const;

export type StoreProductPrice = {
  price: number;
  priceString: string;
  currencyCode?: string;
};

export type StoreIntroPrice = {
  price: number;
  priceString: string;
  periodUnit: string;
  periodNumberOfUnits: number;
  cycles: number;
};

/**
 * Paywall copy says "first month", so only a single monthly intro phase is shown.
 * A longer trial or a multi-month discount stays off the card.
 */
function singleMonthIntro(
  intro: StoreIntroPrice | null | undefined,
): SubscriptionDisplayPrices['monthlyIntro'] {
  if (!intro) return undefined;
  const oneMonth =
    intro.periodUnit === 'MONTH' && intro.periodNumberOfUnits === 1 && intro.cycles === 1;
  if (!oneMonth) return undefined;
  if (intro.price <= 0) return { priceString: null };
  if (!intro.priceString) return undefined;
  return { priceString: intro.priceString };
}

function normalizeStoreCurrency(currencyCode: string | undefined): DisplayCurrency {
  return currencyCode?.toUpperCase() === 'EUR' ? 'EUR' : 'USD';
}

function isLegacyMonthlyPrice(amount: number, currencyCode: string | undefined): boolean {
  const currency = normalizeStoreCurrency(currencyCode);
  return Math.abs(amount - LEGACY_STORE_PRICES[currency].monthly) < 0.02;
}

function isLegacyYearlyPrice(amount: number, currencyCode: string | undefined): boolean {
  const currency = normalizeStoreCurrency(currencyCode);
  const legacy = LEGACY_STORE_PRICES[currency].yearly;
  if (Math.abs(amount - legacy) < 0.02) return true;
  return LEGACY_YEARLY_ALIASES.some((value) => Math.abs(amount - value) < 0.02);
}

/**
 * Prefer localized store price strings when offerings are loaded and prices reflect
 * the current catalog. Fall back to SUBSCRIPTION_PRICES when store still returns
 * legacy SKUs (e.g. $9.99 / $79.98 before Play Console update).
 */
export function resolveSubscriptionDisplayPrices(
  monthly?: StoreProductPrice | null,
  yearly?: StoreProductPrice | null,
  intro?: StoreIntroPrice | null,
): SubscriptionDisplayPrices {
  const fallback = getFallbackSubscriptionPrices();
  if (!monthly?.priceString || !yearly?.priceString) return fallback;

  if (
    isLegacyMonthlyPrice(monthly.price, monthly.currencyCode) ||
    isLegacyYearlyPrice(yearly.price, yearly.currencyCode)
  ) {
    return fallback;
  }

  const monthlyIntro = singleMonthIntro(intro);
  return {
    monthly: monthly.priceString,
    yearly: yearly.priceString,
    yearlySavingsLabel: SUBSCRIPTION_PRICES.yearlySavingsLabel,
    ...(monthlyIntro ? { monthlyIntro } : {}),
  };
}
