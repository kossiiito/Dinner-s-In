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

  test.each([
    ['AUD', 9.99, 'A$9.99', 99.99, 'A$99.99'],
    ['USD', 9.99, '$9.99', 79.99, '$79.99'],
    ['EUR', 6.49, '€6.49', 79.99, '€79.99'],
  ])('shows the store price as it is (%s %s)', (currencyCode, month, monthText, year, yearText) => {
    const prices = resolveSubscriptionDisplayPrices(
      { price: month, priceString: monthText, currencyCode },
      { price: year, priceString: yearText, currencyCode },
      freeMonth,
    );
    expect(prices.monthly).toBe(monthText);
    expect(prices.yearly).toBe(yearText);
    expect(prices.monthlyIntro).toEqual({ priceString: null });
  });

  test('computes the yearly saving from the store prices', () => {
    const at = (month: number, year: number) =>
      resolveSubscriptionDisplayPrices(
        { price: month, priceString: String(month), currencyCode: 'EUR' },
        { price: year, priceString: String(year), currencyCode: 'EUR' },
      ).yearlySavingsLabel;
    expect(at(6.49, 65)).toBe('Save 17%');
    expect(at(149, 1490)).toBe('Save 17%');
    expect(at(10, 90)).toBe('Save 25%');
  });

  test('shows no saving when the yearly plan is not cheaper', () => {
    const prices = resolveSubscriptionDisplayPrices(monthly, { ...yearly, price: 90, priceString: '$90.00' });
    expect(prices.yearlySavingsLabel).toBe('');
  });
});
