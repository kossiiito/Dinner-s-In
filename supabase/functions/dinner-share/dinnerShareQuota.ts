const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

export type PlanTier = 'free' | 'premium';

const FREE_DINNER_SHARE_MONTHLY = 2;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  if (error && typeof error === 'object') {
    const candidate = error as { message?: unknown };
    if (typeof candidate.message === 'string' && candidate.message.trim()) {
      return candidate.message;
    }
  }
  return 'internal_error';
}

function sofiaOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
  const match = raw.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 120;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

function sofiaMonthStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const monthStartShifted = Date.UTC(sofiaShifted.getUTCFullYear(), sofiaShifted.getUTCMonth(), 1);
  return new Date(monthStartShifted - offsetMin * 60_000);
}

export function dinnerShareQuotaArgs(tier: PlanTier): { p_month_start: string; p_monthly_limit: number | null } {
  return {
    p_month_start: sofiaMonthStart(new Date()).toISOString(),
    p_monthly_limit: tier === 'premium' ? null : FREE_DINNER_SHARE_MONTHLY,
  };
}

export function dinnerShareQuotaResponse(error: unknown, tier: PlanTier): Response | null {
  const message = errorMessage(error);
  if (!message.includes('dinner_share_quota_exceeded')) return null;
  let monthly = FREE_DINNER_SHARE_MONTHLY;
  let limit = FREE_DINNER_SHARE_MONTHLY;
  const details = error && typeof error === 'object' ? (error as { details?: unknown }).details : null;
  const parsed = typeof details === 'string'
    ? (() => {
        try {
          return JSON.parse(details) as { monthly?: unknown; limit?: unknown };
        } catch {
          return null;
        }
      })()
    : details && typeof details === 'object'
      ? details as { monthly?: unknown; limit?: unknown }
      : null;
  if (parsed && typeof parsed.monthly === 'number') monthly = parsed.monthly;
  if (parsed && typeof parsed.limit === 'number') limit = parsed.limit;
  return jsonResponse({ error: 'dinner_share_quota_exceeded', tier, monthly, limit }, 429);
}
