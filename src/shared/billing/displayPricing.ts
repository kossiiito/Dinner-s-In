import { SUBSCRIPTION_PRICES } from '@/shared/constants/subscriptionPricing';
import { bg } from '@/shared/i18n/strings';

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

/** Computed per storefront: the store rounds each currency differently. Empty when not cheaper. */
function yearlySavingsLabel(monthly: number, yearly: number): string {
  const percent = Math.round((1 - yearly / (monthly * 12)) * 100);
  return percent > 0 ? bg.paywall.yearlySavings.replace('{percent}', String(percent)) : '';
}

/**
 * The store's localized price strings are what the user is charged, so they are shown as they are.
 * SUBSCRIPTION_PRICES is used only when the store returned no prices.
 */
export function resolveSubscriptionDisplayPrices(
  monthly?: StoreProductPrice | null,
  yearly?: StoreProductPrice | null,
  intro?: StoreIntroPrice | null,
): SubscriptionDisplayPrices {
  if (!monthly?.priceString || !yearly?.priceString) return getFallbackSubscriptionPrices();

  const monthlyIntro = singleMonthIntro(intro);
  return {
    monthly: monthly.priceString,
    yearly: yearly.priceString,
    yearlySavingsLabel: yearlySavingsLabel(monthly.price, yearly.price),
    ...(monthlyIntro ? { monthlyIntro } : {}),
  };
}
