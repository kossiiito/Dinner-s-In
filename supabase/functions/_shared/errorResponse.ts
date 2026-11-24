/**
 * Error responses for Edge Functions that never echo internals.
 *
 * A caught error becomes either one of the function's documented codes (matched by exact
 * message or `code`) or the generic `internal_error`. Details go to the server log under a
 * short request id that the client also receives, so a report can be matched to a log line.
 * Logged text is redacted and bounded; `details`, `hint` and response bodies are never logged.
 */

export type KnownErrors = Readonly<Record<string, number>>;

export type PublicError = { code: string; status: number; known: boolean };

export type DescribedError = {
  name?: string;
  code?: string;
  status?: number;
  cause?: string;
  message: string;
};

const MAX_LOGGED_MESSAGE = 200;

const REDACTIONS: RegExp[] = [
  /eyJ[\w-]+\.[\w-]+\.[\w-]+/g,
  /Bearer\s+\S+/gi,
  /\b(?:sk|pk|rk)-[\w-]{6,}/g,
  /[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/g,
];

/** Eight hex characters: enough to find one log line, short enough to read out loud. */
export function newRequestId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 8);
}

function redact(text: string): string {
  let result = text;
  for (const pattern of REDACTIONS) result = result.replace(pattern, '[redacted]');
  return result.slice(0, MAX_LOGGED_MESSAGE);
}

function readString(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === 'string' && field.trim() ? field : undefined;
}

/** A log-safe summary of anything that can be thrown. */
export function describeError(error: unknown): DescribedError {
  if (typeof error === 'string') return { message: redact(error) };
  if (!error || typeof error !== 'object') return { message: 'non_error_thrown' };

  const record = error as Record<string, unknown>;
  const described: DescribedError = { message: redact(readString(error, 'message') ?? 'non_error_thrown') };
  const name = readString(error, 'name');
  if (name) described.name = name;
  const code = readString(error, 'code');
  if (code) described.code = code.slice(0, 40);
  if (typeof record.status === 'number') described.status = record.status;
  const cause = record.cause;
  if (cause && typeof cause === 'object') {
    const causeName = readString(cause, 'name');
    if (causeName) described.cause = causeName;
  }
  return described;
}

export function logServerError(scope: string, requestId: string, action: string, error: unknown): void {
  console.error(`[${scope}]`, JSON.stringify({ request_id: requestId, action: action.slice(0, 40), ...describeError(error) }));
}

/** Known when the exact message or `code` is one of the documented codes; otherwise generic. */
export function resolvePublicError(error: unknown, known: KnownErrors): PublicError {
  const candidates = [typeof error === 'string' ? error : readString(error, 'message'), readString(error, 'code')];
  for (const candidate of candidates) {
    if (candidate && Object.hasOwn(known, candidate)) {
      return { code: candidate, status: known[candidate], known: true };
    }
  }
  return { code: 'internal_error', status: 500, known: false };
}

export function jsonErrorResponse(
  code: string,
  status: number,
  requestId: string,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify({ error: code, request_id: requestId }), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  });
}

/** Logs the error and answers with a documented code or `internal_error`, plus the request id. */
export function publicErrorResponse(
  error: unknown,
  known: KnownErrors,
  requestId: string,
  scope: string,
  action: string,
  headers: Record<string, string>,
): Response {
  logServerError(scope, requestId, action, error);
  const { code, status } = resolvePublicError(error, known);
  return jsonErrorResponse(code, status, requestId, headers);
}

export function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  if (name === 'TimeoutError' || name === 'AbortError') return true;
  const message = (error as { message?: string }).message ?? '';
  return /timed out|timeout/i.test(message);
}
