import { illustrationUsageLabel } from '@/features/suggestions/utils/illustrationQuota';

describe('illustrationUsageLabel', () => {
  test('shows 4 free pictures and 30 premium pictures in a month', () => {
    expect(illustrationUsageLabel('free', 2)).toBe('2 of 4 pictures used this month');
    expect(illustrationUsageLabel('premium', 10)).toBe('10 of 30 pictures used this month');
  });

  test('treats a missing count as zero', () => {
    expect(illustrationUsageLabel('free', Number.NaN)).toBe('0 of 4 pictures used this month');
    expect(illustrationUsageLabel('premium', -1)).toBe('0 of 30 pictures used this month');
  });
});
