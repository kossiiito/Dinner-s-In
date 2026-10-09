import {
  presentReceiptQuota,
  sofiaMonthStart,
  sofiaWeekStart,
} from '@/features/receipt/utils/receiptQuota';

describe('sofia quota windows', () => {
  test('starts the week on Monday 00:00 Europe/Sofia', () => {
    expect(sofiaWeekStart(new Date('2026-10-05T12:00:00.000Z')).toISOString()).toBe(
      '2026-10-04T21:00:00.000Z',
    );
    expect(sofiaWeekStart(new Date('2026-10-04T20:00:00.000Z')).toISOString()).toBe(
      '2026-09-27T21:00:00.000Z',
    );
  });

  test('starts the month on the 1st 00:00 Europe/Sofia', () => {
    expect(sofiaMonthStart(new Date('2026-10-05T12:00:00.000Z')).toISOString()).toBe(
      '2026-09-30T21:00:00.000Z',
    );
  });
});

describe('presentReceiptQuota', () => {
  test('shows weekly free usage when that window is tighter', () => {
    expect(presentReceiptQuota('free', { weeklyUsed: 2, monthlyUsed: 2 })).toEqual({
      used: 2,
      limit: 3,
      remaining: 1,
      window: 'week',
      showUpgrade: true,
    });
  });

  test('shows the monthly free cap when it runs out first', () => {
    expect(presentReceiptQuota('free', { weeklyUsed: 1, monthlyUsed: 9 })).toEqual({
      used: 9,
      limit: 10,
      remaining: 1,
      window: 'month',
      showUpgrade: true,
    });
  });

  test('shows premium monthly usage without an upgrade prompt', () => {
    expect(presentReceiptQuota('premium', { weeklyUsed: 3, monthlyUsed: 10 })).toEqual({
      used: 10,
      limit: 60,
      remaining: 50,
      window: 'month',
      showUpgrade: false,
    });
  });
});
