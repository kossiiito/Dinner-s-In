/**
 * Supabase Edge Function: receipt / bill scan (OpenAI vision, server-side only).
 *
 * Quota (Europe/Sofia resets):
 *   free:    3 scans/week (Mon–Sun), max 10/month
 *   premium: 60/month
 *
 * Does NOT write pantry_items. Returns a preview JSON for client confirm-before-save.
 * Does NOT persist the uploaded image (process in-memory only).
 * Never claims exact expiry from the receipt — only category-based freshness windows.
 */
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { isTimeoutError, newRequestId } from '../_shared/errorResponse.ts';
import { toAppUnit } from './appUnits.ts';
import { classifyNonCookingBeverage } from './nonCookingBeverages.ts';
import { applyPackSize } from './packSize.ts';
import { base64TooLarge, readCappedBytes, readerFromRequest } from './receiptBody.ts';
import { openAiFailure, receiptErrorResponse } from './receiptErrors.ts';
import { parseReceiptModelContent } from './receiptModel.ts';
import {
  finalizeReservation,
  parseReservation,
  runMeteredWork,
  type ReservationOutcome,
} from '../_shared/quotaReservation.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** gpt-6-luna reads the receipt photo or PDF directly. medium matches recipe generation. */
const MODEL = 'gpt-6-luna';
/** Reasoning tokens share this cap, so it stays above the previous JSON-only budget. */
const MAX_COMPLETION_TOKENS = 10_000;

type PlanTier = 'free' | 'premium';

const QUOTAS = {
  free: { weekly: 3, monthly: 10 },
  premium: { monthly: 60 },
} as const;

const CATEGORIES = [
  'dairy',
  'meat',
  'produce',
  'bakery',
  'pantry_staple',
  'frozen',
  'beverage',
  'other',
] as const;

type Category = (typeof CATEGORIES)[number];
type ReminderType = 'use_soon' | 'forgotten_check' | 'none';

type PreviewItem = {
  name: string;
  quantity: number | null;
  unit: string | null;
  category: Category;
  estimated_days_fresh: number | null;
  reminder_type: ReminderType;
  reminder_days_from_purchase: number | null;
  estimated_expires_at: string | null;
  reminder_at: string | null;
  skipped: boolean;
  skip_reason: 'non_cooking_beverage' | null;
};

type PreviewResponse = {
  store_name: string | null;
  purchase_date: string | null;
  disclaimer: string;
  items: PreviewItem[];
};

/** Category defaults when the model omits freshness fields. */
const CATEGORY_DEFAULTS: Record<
  Category,
  { daysFresh: number | null; reminderType: ReminderType; reminderDays: number | null }
> = {
  dairy: { daysFresh: 7, reminderType: 'use_soon', reminderDays: 5 },
  meat: { daysFresh: 3, reminderType: 'use_soon', reminderDays: 2 },
  produce: { daysFresh: 5, reminderType: 'use_soon', reminderDays: 3 },
  bakery: { daysFresh: 3, reminderType: 'use_soon', reminderDays: 2 },
  pantry_staple: { daysFresh: null, reminderType: 'forgotten_check', reminderDays: 21 },
  frozen: { daysFresh: null, reminderType: 'forgotten_check', reminderDays: 30 },
  beverage: { daysFresh: null, reminderType: 'forgotten_check', reminderDays: 28 },
  other: { daysFresh: null, reminderType: 'none', reminderDays: null },
};

const DISCLAIMER =
  'Freshness windows are category estimates only — not exact expiry dates from the receipt.';

function addDaysIso(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parsePurchaseDate(raw: unknown): Date {
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const parsed = new Date(raw.slice(0, 10) + 'T12:00:00Z');
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

async function resolvePlanTier(
  admin: ReturnType<typeof createClient>,
  userId: string,
): Promise<PlanTier> {
  const { data } = await admin
    .from('subscriptions')
    .select('status, expires_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return 'free';
  const active = data.status === 'active' || data.status === 'grace';
  if (!active) return 'free';
  if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return 'free';
  return 'premium';
}

type QuotaExceeded = Extract<ReservationOutcome, { outcome: 'quota_exceeded' }>;

function quotaCount(value: number | undefined): number {
  if (typeof value !== 'number') throw new Error('quota_count_missing');
  return value;
}

function receiptQuotaResponse(tier: PlanTier, result: QuotaExceeded): Response {
  const headers = { ...corsHeaders, 'Content-Type': 'application/json' };
  if (result.error === 'weekly_quota_exceeded') {
    return new Response(
      JSON.stringify({
        error: 'weekly_quota_exceeded',
        tier,
        weekly: quotaCount(result.weekly),
        limit: result.limit,
      }),
      { status: 429, headers },
    );
  }
  return new Response(
    JSON.stringify({
      error: 'monthly_quota_exceeded',
      tier,
      monthly: quotaCount(result.monthly),
      limit: result.limit,
    }),
    { status: 429, headers },
  );
}

async function reserveReceiptScan(
  admin: ReturnType<typeof createClient>,
  userId: string,
  tier: PlanTier,
): Promise<ReservationOutcome> {
  const now = new Date();
  const free = tier === 'free';
  const { data, error } = await admin.rpc('reserve_metered_usage', {
    p_user_id: userId,
    p_meter: 'receipt_scan',
    p_plan_tier: tier,
    p_day_start: null,
    p_week_start: free ? sofiaWeekStart(now).toISOString() : null,
    p_month_start: sofiaMonthStart(now).toISOString(),
    p_daily_limit: null,
    p_weekly_limit: free ? QUOTAS.free.weekly : null,
    p_monthly_limit: free ? QUOTAS.free.monthly : QUOTAS.premium.monthly,
    p_family_monthly_limit: null,
    p_uses_family_context: false,
    p_idempotency_key: null,
  });
  if (error) throw error;
  return parseReservation(data);
}

function sofiaOffsetMinutes(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    timeZoneName: 'shortOffset',
  }).formatToParts(date);
  const raw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+2';
  const match = raw.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return 120;
  const hours = parseInt(match[1], 10);
  const minutes = match[2] ? parseInt(match[2], 10) : 0;
  return hours * 60 + (hours < 0 ? -minutes : minutes);
}

function sofiaWeekStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const dayOfWeek = sofiaShifted.getUTCDay();
  const daysFromMonday = (dayOfWeek + 6) % 7;
  const mondayShifted = Date.UTC(
    sofiaShifted.getUTCFullYear(),
    sofiaShifted.getUTCMonth(),
    sofiaShifted.getUTCDate() - daysFromMonday,
  );
  return new Date(mondayShifted - offsetMin * 60_000);
}

function sofiaMonthStart(now: Date): Date {
  const offsetMin = sofiaOffsetMinutes(now);
  const sofiaShifted = new Date(now.getTime() + offsetMin * 60_000);
  const monthStartShifted = Date.UTC(sofiaShifted.getUTCFullYear(), sofiaShifted.getUTCMonth(), 1);
  return new Date(monthStartShifted - offsetMin * 60_000);
}

function isCategory(v: unknown): v is Category {
  return typeof v === 'string' && (CATEGORIES as readonly string[]).includes(v);
}

function isReminderType(v: unknown): v is ReminderType {
  return v === 'use_soon' || v === 'forgotten_check' || v === 'none';
}

/**
 * Safety net for BG Kaufland receipts: catches cases where the model still emits a
 * quantity/weight/price fragment as if it were a product name (e.g. "2 * 1,78",
 * "8,010 KG", a lone VAT marker letter, or a totals/payment line).
 */
const NON_ITEM_NAME_RE =
  /^(\d+([.,]\d+)?\s*(kg|кг|g|гр|l|л|ml|мл|бр|pcs)?|\d+\s*[x×*]\s*\d+([.,]\d+)?|[бa]|eur|бгн|лв\.?|итого|обща\s*сума|сума|ресто|вноска|карта|в\s*брой|цена(\s*eur)?|total|price)$/i;

function isLikelyNonItemName(name: string): boolean {
  return NON_ITEM_NAME_RE.test(name.trim());
}

function normalizeItem(raw: unknown, purchaseDate: Date): PreviewItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name || isLikelyNonItemName(name)) return null;

  const category: Category = isCategory(r.category) ? r.category : 'other';
  const defaults = CATEGORY_DEFAULTS[category];

  let estimatedDays =
    typeof r.estimated_days_fresh === 'number' && Number.isFinite(r.estimated_days_fresh)
      ? Math.max(0, Math.round(r.estimated_days_fresh))
      : defaults.daysFresh;

  let reminderType: ReminderType = isReminderType(r.reminder_type)
    ? r.reminder_type
    : defaults.reminderType;

  let reminderDays =
    typeof r.reminder_days_from_purchase === 'number' &&
    Number.isFinite(r.reminder_days_from_purchase)
      ? Math.max(0, Math.round(r.reminder_days_from_purchase))
      : defaults.reminderDays;

  // Long-shelf items should not fake a short "expiry".
  if (reminderType === 'forgotten_check') {
    estimatedDays = null;
  }
  if (reminderType === 'none') {
    reminderDays = null;
  }

  const printedUnit = typeof r.unit === 'string' && r.unit.trim() ? r.unit.trim() : null;
  const { quantity, unit } = toAppUnit(
    applyPackSize({
      printedName: typeof r.printed_name === 'string' && r.printed_name.trim() ? r.printed_name : name,
      lineMultiplier: r.line_multiplier,
      quantity: typeof r.quantity === 'number' && Number.isFinite(r.quantity) ? r.quantity : null,
      unit: printedUnit,
    }),
    printedUnit,
  );

  const estimated_expires_at =
    estimatedDays != null ? toDateOnly(new Date(addDaysIso(purchaseDate, estimatedDays))) : null;
  const reminder_at =
    reminderDays != null && reminderType !== 'none'
      ? addDaysIso(purchaseDate, reminderDays)
      : null;

  const beverageSkip = classifyNonCookingBeverage(name, category);

  return {
    name,
    quantity,
    unit,
    category,
    estimated_days_fresh: estimatedDays,
    reminder_type: reminderType,
    reminder_days_from_purchase: reminderDays,
    estimated_expires_at,
    reminder_at,
    skipped: beverageSkip.skipped,
    skip_reason: beverageSkip.reason,
  };
}

/**
 * Kaufland receipts sometimes print the same product on separate lines (e.g. two
 * "Диня кг" weight lines for two watermelons weighed separately). Combine those into
 * one pantry item with a summed quantity instead of duplicating the entry.
 */
function mergeDuplicateItems(items: PreviewItem[]): PreviewItem[] {
  const merged: PreviewItem[] = [];
  const indexByKey = new Map<string, number>();

  for (const item of items) {
    const key = item.name.trim().toLowerCase();
    const existingIndex = indexByKey.get(key);
    const existing = existingIndex != null ? merged[existingIndex] : undefined;
    const sameUnit = existing != null && (existing.unit ?? '').toLowerCase() === (item.unit ?? '').toLowerCase();

    if (existing && sameUnit && existing.quantity != null && item.quantity != null) {
      merged[existingIndex!] = {
        ...existing,
        quantity: Math.round((existing.quantity + item.quantity) * 1000) / 1000,
      };
      continue;
    }

    indexByKey.set(key, merged.length);
    merged.push(item);
  }

  return merged;
}

function normalizePreview(json: unknown): PreviewResponse | null {
  if (!json || typeof json !== 'object') return null;
  const root = json as Record<string, unknown>;
  if (!Array.isArray(root.items) || root.items.length === 0) return null;

  const purchaseDate = parsePurchaseDate(root.purchase_date);
  const items = mergeDuplicateItems(
    root.items
      .map((item) => normalizeItem(item, purchaseDate))
      .filter((item): item is PreviewItem => item != null),
  );

  if (items.length === 0) return null;

  return {
    store_name: typeof root.store_name === 'string' ? root.store_name : null,
    purchase_date: toDateOnly(purchaseDate),
    disclaimer: DISCLAIMER,
    items,
  };
}

const SYSTEM_PROMPT = `You extract grocery line items from a store receipt. The input may be a photo of a paper receipt OR a digital/exported receipt (image or PDF), from the US, the UK, Bulgaria or elsewhere.
Respond with JSON only. Never invent printed expiry dates — assign category-based freshness estimates only.
Normalize product names to short pantry-friendly English (e.g. "Organic Whole Milk 1L" → "Milk"), but never guess a different product than what is printed (see rules below).

QUANTITY LINES (any store) — a line that holds only a count or weight and a price is never an item of its own. It may be printed BELOW or ABOVE its product (Kroger and other US chains often print it above): pair them by the layout that is consistent across the whole receipt. Check with the prices: count (or weight) × unit price equals the line total of the product it belongs to.
- "2 @ 1.25", "4 x £1.40", "4 AT 1 FOR 0.68", "5EA @ $0.23/EA", "2 QTY" → quantity = the first number, unit "pcs". The other numbers are prices.
- "2.31 lb @ 0.58 /lb", "1.13 LB @ $11.99/LB", "0.915 kg @ £0.99/kg" → quantity = the weight, unit = "lb" or "kg" exactly as printed.
- Pack counts such as "18CT", "12PK", "6PK", "X6", "4X440ML", "DOZEN" → number of pieces, unit "pcs", multiplied by the number of packs.
- A container size (GAL, HALF GAL, 4PT, 2.27L, 16OZ, 500G) is not a count: quantity = number of containers, unit "pcs".

NOT ITEMS — never output these:
- Discounts, coupons and savings (negative amounts, "MFR CPN", "KROGER SAVINGS", "Clubcard Price", "Nectar Price Saving", "Instant Savings").
- VOIDED or refunded products: a line marked VOID / VOIDED ENTRY, or repeated with the same price as a negative amount, cancels one earlier purchase of that product. Output neither the void line nor the cancelled purchase.
- Subtotal, tax, total, payment, change, loyalty points, item counts, bag charges and bottle deposits (CRV).
- Non-food goods: paper towels, toilet paper, detergent, cleaning supplies, toiletries, cosmetics, medicine, pet food.

NAMES — US and UK receipts abbreviate heavily ("BNLS SKNLS CHK BRST" → "Boneless Skinless Chicken Breast", "ORG BB SPNCH" → "Organic Baby Spinach"). Expand abbreviations and drop store-brand codes (GV, KS, KRO, JS). When unsure, keep the printed word rather than swapping in a different product.

DATES — US receipts print MM/DD/YY; UK, Bulgarian and other European receipts print DD/MM/YY or DD.MM.YYYY. Decide from the store's country and convert to YYYY-MM-DD.

CRITICAL — Bulgarian Kaufland receipt layout:
Each product usually has its name on one line, with quantity/weight details on the line directly below (or beside) it. Read these carefully:
- A line shaped like "X,XXX KG" (comma decimal separator, e.g. "8,010 KG") is the WEIGHT of the product named directly above/beside it. Use it as quantity with unit "kg". It is NOT a separate product — never output it as its own item.
- A line shaped like "N * X,XX" (e.g. "2 * 1,78", "5 * 0,45", "3 * 1,27") means quantity N at unit price X,XX, and belongs ONLY to the single product name line directly above it. Use quantity = N, unit = "pcs". The number after "*" is a unit price, NOT the quantity. It is NOT a separate product — never output it as its own item.
- If a product name has no weight or quantity line, assume quantity = 1, unit = "pcs" (unless the name states a pack size, see below).
- PACK SIZE: a piece count written inside the product name ("15бр", "10 бр", "6x", "x10") is the number of pieces in ONE pack. Quantity = pack size × number of packs, unit = "pcs". The number of packs is the N of the "N * price" line, or a "*N" / "x N" written after the pack size in the name (there it is a multiplier, not a price), otherwise 1. Examples: "Яйца L 15бр*3" → 45 pcs; "Яйца L 10бр" → 10 pcs; "Яйца L 10бр" with "2 * 3,49" under it → 20 pcs. Sizes in g/kg/ml/l are not piece counts. "бр" means pieces: "3бр" is 3 pieces, its "б" is never the digit 6.
- For every item set "printed_name" to the product line exactly as printed (original language, including any pack size and "*N"), and "line_multiplier" to the number of packs/units bought as defined above (1 if none).
- A single trailing letter after a price, such as "Б" or "А", is a Bulgarian VAT-rate marker, not a product — ignore it.
- Skip entirely: store name/address/phone, "Кауфланд"/"Kaufland" header block, VAT/ЕИК/УНП/receipt-id numbers, date-time line, column headers like "Цена EUR", subtotal/total lines ("Обща сума", "Сума", "Наличен", "Ресто", "Карта", "В брой"), barcodes, and returnable container/bottle-deposit lines (e.g. "Кутия РЕТ").
- If the exact same product name appears on more than one separate line (e.g. two "Диня кг" lines with two different weights), treat it as ONE pantry item and SUM the quantities — do not list duplicates.

CRITICAL — read Cyrillic product names literally; never substitute a different, visually-similar grocery item:
- "Диня" ALWAYS means WATERMELON. Never read or translate it as eggplant ("патладжан") or any other vegetable, regardless of image quality.
- Common terms for reference: "Домати" = tomatoes, "Краставици" = cucumbers, "Лимони" = lemons, "Ябълки" = apples, "Банани" = bananas, "Маслини" = olives, "Извара" = cottage cheese/quark, "Яйца" = eggs, "Сьомга" = salmon, "Пастърма" = cured meat, "Мляно месо" = ground meat, "Пиле"/"Пилешко" = chicken, "Чипс" = chips, "Бирени пръчици" = beer sticks (pretzel snack), "Краставички" = small cucumbers.
- If text is blurry, small, or partially cut off, transcribe your best literal reading of what is actually printed. Do NOT guess a different, more "common" product just because it seems more likely — an unclear name is better than a wrong one.
- Scan the ENTIRE receipt top to bottom; do not stop early or skip lines just because the list is long. A receipt often has 15-40 line items.

JSON shape:
{
  "store_name": string|null,
  "purchase_date": "YYYY-MM-DD"|null,
  "items": [{
    "name": string,
    "printed_name": string,
    "line_multiplier": number,
    "quantity": number|null,
    "unit": string|null,
    "category": "dairy"|"meat"|"produce"|"bakery"|"pantry_staple"|"frozen"|"beverage"|"other",
    "estimated_days_fresh": number|null,
    "reminder_type": "use_soon"|"forgotten_check"|"none",
    "reminder_days_from_purchase": number|null
  }]
}
Rules:
- dairy/meat/produce/bakery → reminder_type "use_soon", estimated_days_fresh set, remind before spoilage.
- pantry_staple/frozen/beverage (shelf-stable) → estimated_days_fresh null, reminder_type "forgotten_check", remind in 2–4 weeks.
- Still extract water, soda, energy drinks, iced tea, bottled coffee drinks, beer, wine, spirits, cider, kombucha, sports drinks, tonic and mixers as items (usually category "beverage"). Do not omit them — a later filter flags them as skipped for the pantry. Do extract milk, cream, kefir, ayran, yogurt drinks, lemon juice and vinegar as normal cooking items.
- If purchase_date not visible, use null.`;

const USER_INSTRUCTION =
  'Extract every grocery line item from this receipt (photo or digital/PDF export). Follow the quantity-line, not-an-item and name rules exactly.';

function buildUserContent(fileBase64: string, mimeType: string): unknown[] {
  if (mimeType === 'application/pdf') {
    const dataUrl = `data:application/pdf;base64,${fileBase64}`;
    return [
      { type: 'text', text: USER_INSTRUCTION },
      { type: 'file', file: { filename: 'receipt.pdf', file_data: dataUrl } },
    ];
  }

  const safeMime = mimeType === 'image/png' || mimeType === 'image/webp' ? mimeType : 'image/jpeg';
  const dataUrl = `data:${safeMime};base64,${fileBase64}`;
  return [
    { type: 'text', text: USER_INSTRUCTION },
    { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
  ];
}

async function callOpenAIExtract(fileBase64: string, mimeType: string): Promise<PreviewResponse> {
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured');

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: buildUserContent(fileBase64, mimeType),
        },
      ],
      reasoning_effort: 'medium',
      max_completion_tokens: MAX_COMPLETION_TOKENS,
    }),
  }).catch((error: unknown) => {
    // A network failure is an unavailable upstream; the cause type is logged, not returned.
    throw isTimeoutError(error) ? error : Object.assign(openAiFailure(0), { cause: error });
  });

  if (!res.ok) throw openAiFailure(res.status);

  const payload = await res.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error('scan_failed');

  let parsed: unknown;
  try {
    parsed = parseReceiptModelContent(content);
  } catch (error) {
    throw new Error('scan_failed', { cause: error });
  }

  const preview = normalizePreview(parsed);
  if (!preview) throw new Error('scan_failed');
  return preview;
}

Deno.serve(async (req) => {
  const requestId = newRequestId();
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userId = userData.user.id;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const loaded = await readCappedBytes(req.headers.get('content-length'), readerFromRequest(req));
    if (!loaded.ok) {
      return new Response(JSON.stringify({ error: 'file_too_large' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const body = JSON.parse(new TextDecoder().decode(loaded.bytes));
    const fileBase64 = typeof body.image_base64 === 'string' ? body.image_base64 : '';
    const mimeType = typeof body.mime_type === 'string' ? body.mime_type : 'image/jpeg';
    const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

    if (!fileBase64 || fileBase64.length < 100) {
      return new Response(JSON.stringify({ error: 'file_required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!ALLOWED_MIME.includes(mimeType)) {
      return new Response(JSON.stringify({ error: 'unsupported_file_type' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (base64TooLarge(fileBase64)) {
      return new Response(JSON.stringify({ error: 'file_too_large' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const tier = await resolvePlanTier(admin, userId);
    const reservation = await reserveReceiptScan(admin, userId, tier);
    if (reservation.outcome === 'quota_exceeded') return receiptQuotaResponse(tier, reservation);
    if (reservation.outcome !== 'reserved') throw new Error('invalid_reservation');

    const preview = await runMeteredWork(
      async () => {
        const extracted = await callOpenAIExtract(fileBase64, mimeType);
        return { ok: true, value: extracted, patch: { item_count: extracted.items.length } };
      },
      (status, patch) =>
        finalizeReservation(status, patch, (values) =>
          admin.from('receipt_scans').update(values).eq('id', reservation.id),
        ),
    );

    // Image is discarded here — never stored in DB.
    return new Response(JSON.stringify(preview), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    if (err instanceof Response) return err;
    return receiptErrorResponse(err, requestId, corsHeaders);
  }
});
