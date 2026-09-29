/** Strips everything except digits — used for numeric-keyboard text inputs that must reject letters/symbols. */
export function sanitizeDigits(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

/** Strips everything except digits and a single decimal point (e.g. height/weight in cm/kg). */
export function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
}

export function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}
