export type PackLine = {
  /** Product line as printed on the receipt; the item name is translated and loses the pack size. */
  printedName: string;
  /** N from the "N * price" line or the "*N" suffix, as read by the model. */
  lineMultiplier: unknown;
  quantity: number | null;
  unit: string | null;
};

// "15бр", "10 бр.", optionally followed by its multiplier ("15бр*3").
const COUNTED_PACK_RE =
  /(?<![\d.,])(\d{1,3})\s*(?:бр(?:оя|ойки)?|pcs)(?!\p{L})\.?(?:\s*[*x×х]\s*(\d{1,3})(?![\d.,]))?/iu;
// "6x", "4x100g". A bare number after the x is a dimension ("30x40"), not a pack.
const COUNT_X_RE =
  /(?<![\p{L}\d.,])(\d{1,3})[x×х](?=\s*$|\s+\D|\s*\d+(?:[.,]\d+)?\s*(?:kg|кг|g|гр|г|ml|мл|l|л)(?!\p{L}))/iu;
// "x10"
const X_COUNT_RE = /(?<=^|\s)[x×х](\d{1,3})(?=$|\s)/iu;

const PIECE_UNITS = ['pcs', 'pc', 'бр', 'бр.'];

/**
 * The model tends to report the number of packs (or 1) as the quantity of a multi-pack.
 * Only those two readings are multiplied, so an already multiplied quantity stays as is.
 */
export function applyPackSize({ printedName, lineMultiplier, quantity, unit }: PackLine): number | null {
  if (quantity == null || !unit || !PIECE_UNITS.includes(unit.toLowerCase())) return quantity;

  const counted = COUNTED_PACK_RE.exec(printedName);
  const match = counted ?? COUNT_X_RE.exec(printedName) ?? X_COUNT_RE.exec(printedName);
  const pack = match ? Number(match[1]) : 0;
  if (pack < 1) return quantity;

  const fromLine =
    typeof lineMultiplier === 'number' && Number.isInteger(lineMultiplier) && lineMultiplier > 0
      ? lineMultiplier
      : 1;
  const multiplier = counted?.[2] ? Number(counted[2]) : fromLine;

  return quantity === 1 || quantity === multiplier ? pack * multiplier : quantity;
}
