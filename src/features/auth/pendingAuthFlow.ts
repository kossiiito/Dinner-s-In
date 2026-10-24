import AsyncStorage from '@react-native-async-storage/async-storage';

export const PENDING_AUTH_FLOW_KEY = 'mealbuddy.pending-auth-flow';

/** Browser OAuth should finish quickly; a leftover record must not accept a later link. */
export const OAUTH_FLOW_TTL_MS = 10 * 60 * 1000;

/**
 * Recovery links stay valid for the hosted project's Auth `mailer_otp_exp`
 * (3600 seconds). That setting also bounds password-recovery emails.
 */
export const RECOVERY_FLOW_TTL_MS = 3600 * 1000;

export type PendingAuthFlowKind = 'oauth' | 'recovery';

export type PendingAuthFlow = {
  kind: PendingAuthFlowKind;
  redirectTo: string;
  startedAt: number;
};

export type AuthCallbackDecision =
  | { action: 'ignore'; clearPending: boolean }
  | { action: 'reject'; message: string }
  | { action: 'exchange'; code: string; kind: PendingAuthFlowKind };

type CallbackTarget = {
  protocol: string;
  host: string;
  pathname: string;
};

function flowTtlMs(kind: PendingAuthFlowKind): number {
  return kind === 'oauth' ? OAUTH_FLOW_TTL_MS : RECOVERY_FLOW_TTL_MS;
}

function isPendingAuthFlow(value: unknown): value is PendingAuthFlow {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    (record.kind === 'oauth' || record.kind === 'recovery') &&
    typeof record.redirectTo === 'string' &&
    record.redirectTo.length > 0 &&
    typeof record.startedAt === 'number' &&
    Number.isFinite(record.startedAt)
  );
}

function callbackTarget(value: string): CallbackTarget | null {
  try {
    const url = new URL(value);
    return {
      protocol: url.protocol.toLowerCase(),
      host: url.host.toLowerCase(),
      pathname: url.pathname,
    };
  } catch {
    return null;
  }
}

function sameCallbackTarget(url: URL, redirectTo: string): boolean {
  const expected = callbackTarget(redirectTo);
  if (!expected) return false;
  return (
    url.protocol.toLowerCase() === expected.protocol &&
    url.host.toLowerCase() === expected.host &&
    url.pathname === expected.pathname
  );
}

function readErrorDescription(url: URL): string | null {
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  const message = (url.searchParams.get('error_description') ?? hashParams.get('error_description') ?? '').trim();
  return message || null;
}

export function classifyAuthCallback(
  url: string,
  pending: PendingAuthFlow | null,
  now: number,
): AuthCallbackDecision {
  if (!pending) return { action: 'ignore', clearPending: false };
  if (!Number.isFinite(now) || now - pending.startedAt >= flowTtlMs(pending.kind)) {
    return { action: 'ignore', clearPending: true };
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { action: 'ignore', clearPending: false };
  }
  if (!sameCallbackTarget(parsed, pending.redirectTo)) {
    return { action: 'ignore', clearPending: false };
  }

  const errorDescription = readErrorDescription(parsed);
  if (errorDescription) return { action: 'reject', message: errorDescription };

  const code = parsed.searchParams.get('code');
  if (!code?.trim()) return { action: 'ignore', clearPending: false };
  return { action: 'exchange', code, kind: pending.kind };
}

export async function savePendingAuthFlow(flow: PendingAuthFlow): Promise<void> {
  await AsyncStorage.setItem(PENDING_AUTH_FLOW_KEY, JSON.stringify(flow));
}

export async function readPendingAuthFlow(): Promise<PendingAuthFlow | null> {
  const raw = await AsyncStorage.getItem(PENDING_AUTH_FLOW_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isPendingAuthFlow(parsed)) return parsed;
  } catch {
    // Drop unreadable data below.
  }
  await AsyncStorage.removeItem(PENDING_AUTH_FLOW_KEY);
  return null;
}

export async function clearPendingAuthFlow(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_AUTH_FLOW_KEY);
}
