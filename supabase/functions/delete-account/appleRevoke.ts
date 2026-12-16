/**
 * Revokes a Sign in with Apple refresh token (Apple TN3194). Best effort: the account is
 * already gone when this runs, so every failure becomes `false` and a fixed log code.
 * Tokens, keys, error messages and Apple's response body are never logged.
 */
const APPLE_ORIGIN = 'https://appleid.apple.com';
const REVOKE_URL = `${APPLE_ORIGIN}/auth/revoke`;
const TIMEOUT_MS = 5000;
const SECRET_LIFETIME_S = 300;
const MAX_TOKEN_LENGTH = 2048;

export type AppleConfig = { teamId: string; keyId: string; privateKey: string; servicesId: string };
export type AppleRevokeDeps = {
  env: (name: string) => string | undefined;
  fetch?: typeof fetch;
  timeoutMs?: number;
};

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

const encodeJson = (value: unknown): string => base64Url(new TextEncoder().encode(JSON.stringify(value)));

/** ES256 JWT signed per call from the .p8 key, so no stored secret expires after six months. */
export async function createAppleClientSecret(config: AppleConfig, nowSeconds: number): Promise<string> {
  // A secret set from a shell may carry the line breaks as literal "\n".
  const pem = config.privateKey.replaceAll('\\n', '\n').replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(pem), (char) => char.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const unsigned = `${encodeJson({ alg: 'ES256', kid: config.keyId })}.${encodeJson({
    iss: config.teamId,
    iat: nowSeconds,
    exp: nowSeconds + SECRET_LIFETIME_S,
    aud: APPLE_ORIGIN,
    sub: config.servicesId,
  })}`;
  // WebCrypto returns r||s, which is the form a JWS signature takes.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    new TextEncoder().encode(unsigned),
  );
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`;
}

function readConfig(env: AppleRevokeDeps['env']): AppleConfig | null {
  const teamId = env('APPLE_TEAM_ID')?.trim();
  const keyId = env('APPLE_KEY_ID')?.trim();
  const privateKey = env('APPLE_PRIVATE_KEY')?.trim();
  const servicesId = env('APPLE_SERVICES_ID')?.trim();
  return teamId && keyId && privateKey && servicesId ? { teamId, keyId, privateKey, servicesId } : null;
}

function failed(requestId: string, code: string, status?: number): false {
  console.error('[delete-account]', JSON.stringify({ request_id: requestId, action: 'apple_revoke', code, status }));
  return false;
}

export async function revokeAppleToken(token: unknown, requestId: string, deps: AppleRevokeDeps): Promise<boolean> {
  if (typeof token !== 'string' || !token.trim() || token.length > MAX_TOKEN_LENGTH) {
    return failed(requestId, 'invalid_token');
  }
  const config = readConfig(deps.env);
  if (!config) return failed(requestId, 'not_configured');

  let clientSecret: string;
  try {
    clientSecret = await createAppleClientSecret(config, Math.floor(Date.now() / 1000));
  } catch {
    return failed(requestId, 'signing_failed');
  }

  try {
    const response = await (deps.fetch ?? fetch)(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.servicesId,
        client_secret: clientSecret,
        token,
        token_type_hint: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(deps.timeoutMs ?? TIMEOUT_MS),
    });
    await response.body?.cancel();
    // Apple also answers 200 for a token that was already invalid.
    return response.ok || failed(requestId, 'rejected', response.status);
  } catch {
    return failed(requestId, 'unreachable');
  }
}
