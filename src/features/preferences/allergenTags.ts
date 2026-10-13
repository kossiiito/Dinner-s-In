export const ALLERGEN_NAME_MAX_LENGTH = 40;

export function sameAllergen(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export type AddAllergenResult =
  | { status: 'empty' }
  | { status: 'duplicate' }
  | { status: 'added'; values: string[] };

/** Trim, collapse spaces, cap length, and keep a preset's spelling. Empty and duplicates do not change the list. */
export function addAllergen(
  values: readonly string[],
  raw: string,
  presets: readonly string[],
): AddAllergenResult {
  const next = raw.trim().replace(/\s+/g, ' ').slice(0, ALLERGEN_NAME_MAX_LENGTH);
  if (!next) return { status: 'empty' };
  const preset = presets.find((item) => sameAllergen(item, next));
  const label = preset ?? next;
  if (values.some((item) => sameAllergen(item, label))) return { status: 'duplicate' };
  return { status: 'added', values: [...values, label] };
}
