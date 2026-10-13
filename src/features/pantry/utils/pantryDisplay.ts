import type { PantryItem } from '@/features/pantry/state/pantryStore';
import { getUseSoonItems } from '@/features/pantry/utils/useSoonItems';
import { bg } from '@/shared/i18n/strings';

export type PantryListFilter = 'all' | 'expiring' | 'produce' | 'dairy' | 'snacks';

export type PantryIconTone = 'produce' | 'warm' | 'meat' | 'neutral';

export type PantryExpiryBadge = {
  tone: 'danger' | 'soon' | 'neutral';
  label: string;
};

type QuickAddCategory = 'dairy' | 'produce' | 'bakery' | 'meat' | 'pantry_staple';

export type QuickAddItem = {
  name: string;
  category: QuickAddCategory;
  /** Null means no freshness date. Eggs and rice are not in the receipt-scan defaults. */
  daysFresh: number | null;
};

export const QUICK_ADD_ITEMS: readonly QuickAddItem[] = [
  { name: 'Milk', category: 'dairy', daysFresh: 7 },
  { name: 'Eggs', category: 'dairy', daysFresh: 21 },
  { name: 'Bananas', category: 'produce', daysFresh: 5 },
  { name: 'Bread', category: 'bakery', daysFresh: 3 },
  { name: 'Chicken', category: 'meat', daysFresh: 3 },
  { name: 'Rice', category: 'pantry_staple', daysFresh: null },
];

const NAME_KEYWORDS = {
  produce: ['banana', 'apple', 'tomato', 'onion', 'carrot', 'potato', 'pepper', 'lettuce', 'berry'],
  dairy: ['milk', 'cheese', 'yogurt', 'yoghurt', 'butter', 'cream'],
  bakery: ['bread', 'toast', 'bagel', 'bun'],
  meat: ['chicken', 'beef', 'pork', 'salmon', 'fish'],
  snacks: ['chips', 'cookie', 'cracker', 'chocolate', 'snack', 'candy', 'peanut', 'almond', 'cashew'],
} as const;

/** Local noon so a freshness window does not land on the previous calendar day in US timezones. */
export function expiryIsoFromDays(daysFromToday: number, now = new Date()): string {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromToday, 12, 0, 0, 0);
  return date.toISOString();
}

export function formatPantryQuantity(quantity: number, unit?: string): string {
  if (!Number.isFinite(quantity)) return unit ? unit : '';
  const rounded = roundPantryQuantity(quantity);
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  return unit ? `${text} ${unit}` : text;
}

/** Whole amounts move by 1. A visible fractional part moves by 0.1. */
export function adjustPantryQuantity(quantity: number, direction: 1 | -1): number {
  const current = Number.isFinite(quantity) ? roundPantryQuantity(quantity) : 0;
  const step = Number.isInteger(current) ? 1 : 0.1;
  return roundPantryQuantity(current + direction * step);
}

function roundPantryQuantity(quantity: number): number {
  return Math.round(quantity * 10) / 10;
}

export function formatPantryExpiry(isoDate: string, now = new Date()): PantryExpiryBadge | null {
  const expiry = parseExpiry(isoDate);
  if (Number.isNaN(expiry.getTime())) return null;

  const days = calendarDaysBetween(now, expiry);
  if (days < 0) return { tone: 'danger', label: bg.pantry.expired };
  if (days === 0) return { tone: 'danger', label: bg.pantry.expiresToday };
  if (days <= 3) {
    return { tone: 'soon', label: bg.pantry.expiresInDays.replace('{days}', String(days)) };
  }
  const dateLabel = expiry.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return { tone: 'neutral', label: bg.pantry.expiresOn.replace('{date}', dateLabel) };
}

export function pantryItemMatchesFilter(
  item: PantryItem,
  filter: PantryListFilter,
  expiringIds: ReadonlySet<string>,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'expiring') return expiringIds.has(item.id);
  if (filter === 'snacks') return nameHas(item.name, NAME_KEYWORDS.snacks);
  if (filter === 'produce') return matchesCategory(item, 'produce', NAME_KEYWORDS.produce);
  return matchesCategory(item, 'dairy', NAME_KEYWORDS.dairy);
}

export function expiringPantryIds(items: PantryItem[]): Set<string> {
  return new Set(getUseSoonItems(items).map((item) => item.id));
}

export function inferPantryCategory(name: string): string | undefined {
  if (nameHas(name, NAME_KEYWORDS.produce)) return 'produce';
  if (nameHas(name, NAME_KEYWORDS.dairy) || hasEgg(name)) return 'dairy';
  if (nameHas(name, NAME_KEYWORDS.bakery)) return 'bakery';
  if (nameHas(name, NAME_KEYWORDS.meat)) return 'meat';
  return undefined;
}

export function pantryIconTone(item: Pick<PantryItem, 'name' | 'category'>): PantryIconTone {
  const category = item.category ?? inferPantryCategory(item.name);
  if (category === 'produce') return 'produce';
  if (category === 'dairy' || category === 'bakery') return 'warm';
  if (category === 'meat') return 'meat';
  return 'neutral';
}

function matchesCategory(item: PantryItem, category: string, keywords: readonly string[]): boolean {
  if (item.category) return item.category === category;
  return nameHas(item.name, keywords) || (category === 'dairy' && hasEgg(item.name));
}

function nameHas(name: string, keywords: readonly string[]): boolean {
  const normalized = name.trim().toLocaleLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword));
}

function hasEgg(name: string): boolean {
  return /\beggs?\b/.test(name.trim().toLocaleLowerCase());
}

function parseExpiry(isoDate: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12, 0, 0, 0);
  }
  return new Date(isoDate);
}

function calendarDaysBetween(now: Date, expiry: Date): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(expiry.getFullYear(), expiry.getMonth(), expiry.getDate());
  return Math.round((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
}
