/**
 * Deterministic classifier for receipt lines that are long-shelf-life / non-cooking
 * drinks (water, soda, energy drinks, alcohol, mixers). Those should not go into
 * the pantry by default.
 *
 * Keep in sync with supabase/functions/receipt-scan/nonCookingBeverages.ts
 *
 * If unsure (juice, milk, tea bags, coffee grounds), prefer KEEP.
 */

export type NonCookingSkipReason = 'non_cooking_beverage';

export type NonCookingBeverageResult = {
  skipped: boolean;
  reason: NonCookingSkipReason | null;
};

/**
 * Only phrases that would otherwise match SKIP (false friends).
 * Milk / kefir / juice do not need to be listed — they simply do not match skip
 * keywords and default to KEEP. Do not list bare "cream"/"milk" here or cream soda
 * and milk stout would be kept.
 */
const KEEP_ALWAYS_PHRASES = [
  'vinegar',
  'balsamic',
  'red wine vinegar',
  'white wine vinegar',
  'wine vinegar',
  'cooking wine',
  'оцет',
  'балсамов',
  'балсамико',
  'винеен оцет',
  'готварско вино',
  'beer stick',
  'beer sticks',
  'pretzel',
  'бирени пръчици',
  'бирени пръчки',
  'бирени солети',
  'baking soda',
  'bicarbonate',
  'soda bread',
  'soda cracker',
  'soda crackers',
  'сода бикарбонат',
  'сода бикарбон',
  'сода за хляб',
  'соден хляб',
  'rose water',
  'orange blossom water',
  'розова вода',
  'wine gum',
  'wine gums',
  'winegum',
  'vodka sauce',
  'сос водка',
  'rum extract',
  'rum essence',
  'ром есенция',
  'ром аромат',
] as const;

const SKIP_PHRASES = [
  // Water / sparkling water
  'water',
  'sparkling water',
  'sparkling',
  'mineral water',
  'газирана',
  'изворна',
  'still water',
  'table water',
  'bottled water',
  'soda water',
  'spring water',
  'drinking water',
  'вода',
  'минерална вода',
  'газирана вода',
  'трапезна вода',
  'изворна вода',
  'питейна вода',
  'devin',
  'девин',
  'bankya',
  'банкя',
  'hisar',
  'хисар',
  'evian',
  'borjomi',
  'боржоми',
  'perrier',
  'перие',
  'san pellegrino',
  'сан пелегрино',
  'aquarel',
  // Soda / cola / lemonade
  'soda',
  'cola',
  'coke',
  'coca cola',
  'pepsi',
  'fanta',
  'sprite',
  'schweppes',
  '7up',
  '7 up',
  'seven up',
  'mirinda',
  'dr pepper',
  'mountain dew',
  'soft drink',
  'fizzy drink',
  'сода',
  'кола',
  'кока кола',
  'пепси',
  'фанта',
  'спрайт',
  'швепс',
  'миринда',
  'лимонада',
  'газирана напитка',
  'безалкохолна напитка',
  // Energy drinks
  'energy drink',
  'energy drinks',
  'red bull',
  'redbull',
  'monster energy',
  'burn energy',
  'hell energy',
  'енергийна напитка',
  'ред бул',
  'редбул',
  'монстър енерджи',
  // Iced tea (dry tea bags are kept above / by default)
  'iced tea',
  'ice tea',
  'icetea',
  'cold tea',
  'fuze tea',
  'lipton ice',
  'nestea',
  'arizona tea',
  'bubble tea',
  'студен чай',
  'леден чай',
  'айс ти',
  'нестия',
  'фюз ти',
  'бабъл ти',
  // Bottled / ready-to-drink coffee (beans/grounds kept above)
  'iced coffee',
  'ice coffee',
  'cold coffee',
  'coffee drink',
  'bottled coffee',
  'frappuccino',
  'frappe',
  'iced latte',
  'iced mocha',
  'cold brew',
  'студено кафе',
  'ледено кафе',
  'кафе напитка',
  'фрапе',
  'фрапучино',
  // Beer
  'beer',
  'beers',
  'ipa',
  'ale',
  'lager',
  'pils',
  'pilsner',
  'stout',
  'weizen',
  'weissbier',
  'radler',
  'ginger beer',
  'root beer',
  'non alcoholic beer',
  'alcohol free beer',
  'бира',
  'пиво',
  'радлер',
  'безалкохолна бира',
  'heineken',
  'хайнекен',
  'stella artois',
  'budweiser',
  'carlsberg',
  'карлсберг',
  'tuborg',
  'туборг',
  'staropramen',
  'старопрамен',
  'becks',
  'amstel',
  'амстел',
  'zagorka',
  'загорка',
  'kamenitza',
  'каменица',
  'ariana',
  'ариана',
  'shumensko',
  'шуменско',
  'pirinsko',
  'пиринско',
  'astika',
  'астика',
  'bolyarka',
  'болярка',
  'burgasko',
  'бургаско',
  'corona extra',
  // Wine
  'wine',
  'wines',
  'prosecco',
  'champagne',
  'chardonnay',
  'merlot',
  'cabernet',
  'pinot',
  'sauvignon',
  'sparkling wine',
  'rose wine',
  'vermouth',
  'вино',
  'шампанско',
  'просеко',
  'просекко',
  'пенливо вино',
  'червено вино',
  'бяло вино',
  'розе вино',
  'розе',
  'вермут',
  // Spirits / rakia
  'vodka',
  'whiskey',
  'whisky',
  'bourbon',
  'rum',
  'gin',
  'brandy',
  'cognac',
  'tequila',
  'liqueur',
  'liquor',
  'rakia',
  'rakiya',
  'rakija',
  'mastika',
  'ouzo',
  'absinthe',
  'sambuca',
  'jagermeister',
  'baileys',
  'водка',
  'уиски',
  'ром',
  'джин',
  'бренди',
  'коняк',
  'текила',
  'ликьор',
  'ракия',
  'мастика',
  'узо',
  'абсент',
  'самбука',
  'йегермайстер',
  'бейлис',
  // Cider
  'cider',
  'cidre',
  'сайдер',
  'сидр',
  // Kombucha / sports / tonic / mixers
  'kombucha',
  'комбуча',
  'gatorade',
  'powerade',
  'isotonic',
  'sports drink',
  'sport drink',
  'electrolyte drink',
  'гаторейд',
  'пауърейд',
  'изотонична',
  'спортна напитка',
  'tonic',
  'tonic water',
  'тоник',
  'indian tonic',
  'индиан тоник',
  'ginger ale',
  'club soda',
  'bitter lemon',
] as const;

function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-z0-9а-я]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasPhrase(normalized: string, phrase: string): boolean {
  if (!normalized || !phrase) return false;
  return ` ${normalized} `.includes(` ${phrase} `);
}

function hasAnyPhrase(normalized: string, phrases: readonly string[]): boolean {
  return phrases.some((phrase) => hasPhrase(normalized, phrase));
}

/**
 * True when the line is a non-cooking beverage that should be unchecked
 * in the receipt preview (user can still override).
 */
export function classifyNonCookingBeverage(
  name: string,
  category?: string | null,
): NonCookingBeverageResult {
  const normalized = normalizeProductName(name);
  if (!normalized) {
    return { skipped: false, reason: null };
  }

  // Milk / kefir / ayran are cooking-relevant even if the model tagged them as beverage.
  if (category === 'dairy') {
    return { skipped: false, reason: null };
  }

  if (hasAnyPhrase(normalized, KEEP_ALWAYS_PHRASES)) {
    return { skipped: false, reason: null };
  }

  if (hasAnyPhrase(normalized, SKIP_PHRASES)) {
    return { skipped: true, reason: 'non_cooking_beverage' };
  }

  return { skipped: false, reason: null };
}

export function isNonCookingBeverage(name: string, category?: string | null): boolean {
  return classifyNonCookingBeverage(name, category).skipped;
}
