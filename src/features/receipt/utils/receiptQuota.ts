import { PLAN_LIMITS } from '@/shared/constants/planLimits';

export type ReceiptPlanTier = 'free' | 'premium';

export type ReceiptQuotaCounts = {
  weeklyUsed: number;
  monthlyUsed: number;
};

export type ReceiptQuotaWindow = 'week' | 'month';

export type ReceiptQuotaPresentation = {
  used: number;
  limit: number;
  remaining: number;
  window: ReceiptQuotaWindow;
  showUpgrade: boolean;
};

function remaining(used: number, limit: number): number {
  if (!Number.isFinite(used) || used < 0) return limit;
  return Math.max(0, limit - used);
}

/** Which quota number the scan screen should show. Matches server limits. */
export function presentReceiptQuota(
  tier: ReceiptPlanTier,
  counts: ReceiptQuotaCounts,
): ReceiptQuotaPresentation {
  if (tier === 'premium') {
    const limit = PLAN_LIMITS.premium.receiptMonthly;
    return {
      used: Math.max(0, counts.monthlyUsed),
      limit,
      remaining: remaining(counts.monthlyUsed, limit),
      window: 'month',
      showUpgrade: false,
    };
  }

  const weeklyLimit = PLAN_LIMITS.free.receiptWeekly;
  const monthlyLimit = PLAN_LIMITS.free.receiptMonthly;
  const weeklyLeft = remaining(counts.weeklyUsed, weeklyLimit);
  const monthlyLeft = remaining(counts.monthlyUsed, monthlyLimit);

  if (monthlyLeft < weeklyLeft) {
    return {
      used: Math.max(0, counts.monthlyUsed),
      limit: monthlyLimit,
      remaining: monthlyLeft,
      window: 'month',
      showUpgrade: true,
    };
  }

  return {
    used: Math.max(0, counts.weeklyUsed),
    limit: weeklyLimit,
    remaining: weeklyLeft,
    window: 'week',
    showUpgrade: true,
  };
}

function sofiaOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT+2';
  const match = raw.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 120;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

/** Monday 00:00 Europe/Sofia, matching the receipt-scan edge function. */
export function sofiaWeekStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const dayOfWeek = sofiaShifted.getUTCDay();
  const daysFromMonday = (dayOfWeek + 6) % 7;
  const mondayShifted = Date.UTC(
    sofiaShifted.getUTCFullYear(),
    sofiaShifted.getUTCMonth(),
    sofiaShifted.getUTCDate() - daysFromMonday,
  );
  return new Date(mondayShifted - offsetMin * 60_000);
}

/** First of the month 00:00 Europe/Sofia, matching the receipt-scan edge function. */
export function sofiaMonthStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const monthStartShifted = Date.UTC(sofiaShifted.getUTCFullYear(), sofiaShifted.getUTCMonth(), 1);
  return new Date(monthStartShifted - offsetMin * 60_000);
}
