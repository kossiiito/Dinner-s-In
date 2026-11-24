/** Constant-time compare of the Authorization header against "Bearer <secret>". */
export function isAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const expected = new TextEncoder().encode(`Bearer ${secret}`);
  const actual = new TextEncoder().encode(header);
  let diff = expected.length ^ actual.length;
  const length = Math.max(expected.length, actual.length);
  for (let i = 0; i < length; i += 1) diff |= (expected[i] ?? 0) ^ (actual[i] ?? 0);
  return diff === 0;
}
