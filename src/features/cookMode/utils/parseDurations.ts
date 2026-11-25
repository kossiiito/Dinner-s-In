/** Longer waits (overnight marinades, 48 h proofs) are not something to keep cook mode open for. */
export const MAX_TIMER_SECONDS = 12 * 60 * 60;

export type DetectedDuration = {
  seconds: number;
  /** The matched text, e.g. "5-7 minutes". */
  text: string;
  start: number;
  end: number;
};

const UNIT_SECONDS = { hour: 3600, minute: 60, second: 1 } as const;
type Unit = keyof typeof UNIT_SECONDS;

// Mixed fraction first ("1 1/2"), then a fraction ("1/2"), then a whole or decimal number.
const NUMBER = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?`;
// Bare "m" and "s" are left out: they collide with metres and plurals more often than they mean time.
const UNIT = String.raw`hours?|hrs?|h|minutes?|mins?|seconds?|secs?`;
const DURATION = new RegExp(
  // The lookbehind stops a match from starting inside a number ("1/2" must not read as "2").
  String.raw`(?<![\w./])(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*(${NUMBER}))?\s*-?\s*(${UNIT})\b`,
  'gi',
);
// Only bare whitespace or "and" joins two parts of one duration ("1 hour 30 minutes").
const COMPOUND_JOIN = /^\s+(?:and\s+)?$/i;

function unitOf(token: string): Unit {
  const lower = token.toLowerCase();
  if (lower.startsWith('h')) return 'hour';
  if (lower.startsWith('m')) return 'minute';
  return 'second';
}

function parseAmount(token: string): number {
  if (!token.includes('/')) return Number(token);
  const parts = token.trim().split(/\s+/);
  const fraction = parts[parts.length - 1] ?? '';
  const whole = parts.length > 1 ? Number(parts[0]) : 0;
  const [numerator, denominator] = fraction.split('/').map(Number);
  if (numerator == null || denominator == null) return Number.NaN;
  return whole + numerator / denominator;
}

type RawMatch = DetectedDuration & { unit: Unit; ranged: boolean };

export function parseStepDurations(step: string): DetectedDuration[] {
  const raw: RawMatch[] = [];
  for (const match of step.matchAll(DURATION)) {
    const [text, low, high, unitToken] = match;
    if (low == null || unitToken == null || match.index == null) continue;
    const unit = unitOf(unitToken);
    const amount = parseAmount(high ?? low);
    raw.push({
      seconds: Math.round(amount * UNIT_SECONDS[unit]),
      text,
      start: match.index,
      end: match.index + text.length,
      unit,
      ranged: high != null,
    });
  }

  const merged: RawMatch[] = [];
  for (const current of raw) {
    const previous = merged[merged.length - 1];
    const joinable =
      previous != null &&
      !previous.ranged &&
      !current.ranged &&
      UNIT_SECONDS[previous.unit] > UNIT_SECONDS[current.unit] &&
      COMPOUND_JOIN.test(step.slice(previous.end, current.start));
    if (previous && joinable) {
      merged[merged.length - 1] = {
        ...current,
        seconds: previous.seconds + current.seconds,
        text: step.slice(previous.start, current.end),
        start: previous.start,
      };
    } else {
      merged.push(current);
    }
  }

  return merged
    .filter((d) => Number.isFinite(d.seconds) && d.seconds > 0 && d.seconds <= MAX_TIMER_SECONDS)
    .map(({ seconds, text, start, end }) => ({ seconds, text, start, end }));
}
