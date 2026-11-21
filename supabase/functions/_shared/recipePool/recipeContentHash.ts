export interface ContentHashLine {
  position: number;
  slug: string | null;
  rawText: string;
  amount: number | null;
  unit: string | null;
}

export interface ContentHashInput {
  title: string;
  steps: readonly string[];
  servings: number;
  lines: readonly ContentHashLine[];
}

export function collapseText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function canonicalServings(value: number): number {
  if (!Number.isFinite(value)) throw new Error('servings must be a finite number');
  const servings = Math.round(value);
  if (servings < 1 || servings > 12) throw new Error('servings must be from 1 to 12');
  return servings;
}

function canonicalAmount(value: number | null): number | null {
  if (value == null) return null;
  if (!Number.isFinite(value)) throw new Error('content hash amount must be finite');
  const amount = Math.round(value * 1000) / 1000;
  if (!(amount > 0)) throw new Error('content hash amount must be positive');
  return amount;
}

function canonicalUnit(value: string | null): 'g' | 'ml' | 'piece' | null {
  if (value == null) return null;
  if (value === 'g' || value === 'ml' || value === 'piece') return value;
  throw new Error('content hash unit must be g, ml, or piece');
}

function canonicalSlug(value: string | null): string | null {
  if (value == null) return null;
  if (!value) throw new Error('content hash slug is empty');
  return value;
}

/** Stable JSON for the pool content hash. Key order is part of the hash. */
export function canonicalRecipeContent(input: ContentHashInput): string {
  if (typeof input.title !== 'string') throw new Error('content hash title must be a string');
  const lines = [...input.lines].sort((left, right) => left.position - right.position);
  const body = {
    title: collapseText(input.title),
    steps: input.steps.map((step) => {
      if (typeof step !== 'string') throw new Error('content hash step must be a string');
      return step.trim();
    }),
    servings: canonicalServings(input.servings),
    lines: lines.map((line) => {
      if (!Number.isFinite(line.position)) throw new Error('content hash position must be finite');
      const amount = canonicalAmount(line.amount);
      const unit = canonicalUnit(line.unit);
      if ((amount == null) !== (unit == null)) {
        throw new Error('content hash amount and unit must both be set or null');
      }
      return {
        slug: canonicalSlug(line.slug),
        raw_text: collapseText(line.rawText),
        amount,
        unit,
      };
    }),
  };
  return JSON.stringify(body);
}

export async function recipeContentHash(input: ContentHashInput): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalRecipeContent(input));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
