import {
  getFallbackSubscriptionPrices,
  resolveSubscriptionDisplayPrices,
  type StoreIntroPrice,
  type StoreProductPrice,
} from '@/shared/billing/displayPricing';

const monthly: StoreProductPrice = { price: 7.5, priceString: '$7.50', currencyCode: 'USD' };
const yearly: StoreProductPrice = { price: 75, priceString: '$75.00', currencyCode: 'USD' };

const freeMonth: StoreIntroPrice = {
  price: 0,
  priceString: '$0.00',
  periodUnit: 'MONTH',
  periodNumberOfUnits: 1,
  cycles: 1,
};

const halfMonth: StoreIntroPrice = {
  price: 3.75,
  priceString: '$3.75',
  periodUnit: 'MONTH',
  periodNumberOfUnits: 1,
  cycles: 1,
};

describe('resolveSubscriptionDisplayPrices', () => {
  test('fallback prices do not invent an introductory offer', () => {
    expect(getFallbackSubscriptionPrices().monthlyIntro).toBeUndefined();
    expect(resolveSubscriptionDisplayPrices(null, null, freeMonth).monthlyIntro).toBeUndefined();
  });

  test('shows a free first month when the store intro is one free month', () => {
    const prices = resolveSubscriptionDisplayPrices(monthly, yearly, freeMonth);
    expect(prices.monthly).toBe('$7.50');
    expect(prices.monthlyIntro).toEqual({ priceString: null });
  });

  test('shows a discounted first month when the store intro has a price', () => {
    const prices = resolveSubscriptionDisplayPrices(monthly, yearly, halfMonth);
    expect(prices.monthlyIntro).toEqual({ priceString: '$3.75' });
  });

  test('hides an intro that is not a single month', () => {
    const weekTrial: StoreIntroPrice = {
      ...freeMonth,
      periodUnit: 'DAY',
      periodNumberOfUnits: 7,
    };
    const threeMonths: StoreIntroPrice = { ...halfMonth, cycles: 3 };
    expect(resolveSubscriptionDisplayPrices(monthly, yearly, weekTrial).monthlyIntro).toBeUndefined();
    expect(resolveSubscriptionDisplayPrices(monthly, yearly, threeMonths).monthlyIntro).toBeUndefined();
  });

  test('drops the intro when store prices are still the legacy catalog', () => {
    const legacyMonthly: StoreProductPrice = { price: 9.99, priceString: '$9.99', currencyCode: 'USD' };
    const legacyYearly: StoreProductPrice = { price: 79.99, priceString: '$79.99', currencyCode: 'USD' };
    const prices = resolveSubscriptionDisplayPrices(legacyMonthly, legacyYearly, freeMonth);
    expect(prices.monthlyIntro).toBeUndefined();
    expect(prices.monthly).not.toBe('$9.99');
  });
});
