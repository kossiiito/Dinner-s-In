import { BASELINE_STAPLES, SPICE_RACK_CATALOG, type BaselineStapleId, type SpiceCategory } from '@/shared/constants/spices';

export const PANTRY_ICON_IDS = [
  'tomato',
  'onion',
  'garlic',
  'potato',
  'carrot',
  'bell_pepper',
  'leafy_green',
  'broccoli',
  'avocado',
  'mushroom',
  'corn',
  'cucumber',
  'eggplant',
  'lemon',
  'banana',
  'apple',
  'grapes',
  'strawberry',
  'watermelon',
  'blueberries',
  'egg',
  'milk',
  'cheese',
  'butter',
  'chicken',
  'beef',
  'bacon',
  'fish',
  'shrimp',
  'bread',
  'bagel',
  'croissant',
  'rice',
  'pasta',
  'beans',
  'peanut',
  'flour',
  'oil',
  'salt',
  'honey',
  'coffee',
  'tea',
  'water',
  'spice',
  'herb',
  'condiment',
  'cookie',
  'chocolate',
  'candy',
  'popcorn',
  'ice',
  'cup_with_straw',
  'jar',
  'olive',
  'hot_dog',
  'bowl',
] as const;

export type PantryIconId = (typeof PANTRY_ICON_IDS)[number];

const CATEGORY_ICONS: Record<string, PantryIconId> = {
  dairy: 'milk',
  meat: 'beef',
  produce: 'leafy_green',
  bakery: 'bread',
  frozen: 'ice',
  beverage: 'cup_with_straw',
  pantry_staple: 'jar',
};

const SPICE_GROUP_ICONS: Record<SpiceCategory, PantryIconId> = {
  spice: 'spice',
  herb: 'herb',
  condiment: 'condiment',
  sweetener: 'honey',
};

const BASELINE_ICONS: Record<BaselineStapleId, PantryIconId> = {
  water: 'water',
  salt: 'salt',
  black_pepper: 'spice',
  cooking_oil: 'oil',
};

/** Whole-word phrases. Longer entries are listed first only for readability; matching sorts by length. */
const FOOD_ALIASES: ReadonlyArray<readonly [string, PantryIconId]> = [
  ['chocolate chip cookies', 'cookie'],
  ['chocolate chip cookie', 'cookie'],
  ['kalamata olives', 'olive'],
  ['cherry tomatoes', 'tomato'],
  ['ruffles chips', 'potato'],
  ['nacho chips', 'corn'],
  ['tortilla chips', 'corn'],
  ['green olives', 'olive'],
  ['black olives', 'olive'],
  ['potato chips', 'potato'],
  ['potato chip', 'potato'],
  ['cottage cheese', 'bowl'],
  ['spring onion', 'onion'],
  ['green onion', 'onion'],
  ['pork fillet', 'beef'],
  ['beef fillet', 'beef'],
  ['ground pepper', 'spice'],
  ['chicken breast', 'chicken'],
  ['chicken thighs', 'chicken'],
  ['chicken wings', 'chicken'],
  ['chicken thigh', 'chicken'],
  ['chicken wing', 'chicken'],
  ['drumsticks', 'chicken'],
  ['drumstick', 'chicken'],
  ['ground beef', 'beef'],
  ['ground pork', 'beef'],
  ['minced meat', 'beef'],
  ['pork chops', 'beef'],
  ['pork chop', 'beef'],
  ['pork loin', 'beef'],
  ['pork neck', 'beef'],
  ['beer sticks', 'hot_dog'],
  ['beer stick', 'hot_dog'],
  ['greek yogurt', 'milk'],
  ['sour cream', 'milk'],
  ['peanut butter', 'peanut'],
  ['cream cheese', 'cheese'],
  ['ice cream', 'ice'],
  ['bell peppers', 'bell_pepper'],
  ['bell pepper', 'bell_pepper'],
  ['sweet peppers', 'bell_pepper'],
  ['sweet pepper', 'bell_pepper'],
  ['green peppers', 'bell_pepper'],
  ['green pepper', 'bell_pepper'],
  ['yellow peppers', 'bell_pepper'],
  ['yellow pepper', 'bell_pepper'],
  ['orange peppers', 'bell_pepper'],
  ['orange pepper', 'bell_pepper'],
  ['red peppers', 'bell_pepper'],
  ['red pepper', 'bell_pepper'],
  ['pepper flakes', 'spice'],
  ['pepper flake', 'spice'],
  ['chili peppers', 'spice'],
  ['chili pepper', 'spice'],
  ['chilli peppers', 'spice'],
  ['chilli pepper', 'spice'],
  ['hot peppers', 'spice'],
  ['hot pepper', 'spice'],
  ['leafy greens', 'leafy_green'],
  ['leafy green', 'leafy_green'],
  ['ground meat', 'beef'],
  ['tomatoes', 'tomato'],
  ['tomato', 'tomato'],
  ['cherry tomato', 'tomato'],
  ['onions', 'onion'],
  ['onion', 'onion'],
  ['scallion', 'onion'],
  ['shallot', 'onion'],
  ['garlic', 'garlic'],
  ['potatoes', 'potato'],
  ['potato', 'potato'],
  ['carrots', 'carrot'],
  ['carrot', 'carrot'],
  ['peppers', 'bell_pepper'],
  ['pepper', 'bell_pepper'],
  ['pepers', 'bell_pepper'],
  ['peper', 'bell_pepper'],
  ['jalapeno', 'spice'],
  ['habanero', 'spice'],
  ['chilli', 'spice'],
  ['chili', 'spice'],
  ['lettuce', 'leafy_green'],
  ['greens', 'leafy_green'],
  ['broccoli', 'broccoli'],
  ['avocados', 'avocado'],
  ['avocado', 'avocado'],
  ['mushrooms', 'mushroom'],
  ['mushroom', 'mushroom'],
  ['corn', 'corn'],
  ['cucumbers', 'cucumber'],
  ['cucumber', 'cucumber'],
  ['courgette', 'cucumber'],
  ['zucchini', 'cucumber'],
  ['eggplants', 'eggplant'],
  ['eggplant', 'eggplant'],
  ['aubergine', 'eggplant'],
  ['lemons', 'lemon'],
  ['lemon', 'lemon'],
  ['bananas', 'banana'],
  ['banana', 'banana'],
  ['apples', 'apple'],
  ['apple', 'apple'],
  ['grapes', 'grapes'],
  ['grape', 'grapes'],
  ['strawberries', 'strawberry'],
  ['strawberry', 'strawberry'],
  ['raspberries', 'strawberry'],
  ['raspberry', 'strawberry'],
  ['watermelons', 'watermelon'],
  ['watermelon', 'watermelon'],
  ['blueberries', 'blueberries'],
  ['blueberry', 'blueberries'],
  ['berries', 'blueberries'],
  ['berry', 'blueberries'],
  ['eggs', 'egg'],
  ['egg', 'egg'],
  ['yogurt', 'milk'],
  ['yoghurt', 'milk'],
  ['kefir', 'milk'],
  ['milk', 'milk'],
  ['cheese', 'cheese'],
  ['curd', 'bowl'],
  ['cereal', 'bowl'],
  ['soup', 'bowl'],
  ['butter', 'butter'],
  ['chicken', 'chicken'],
  ['turkey', 'chicken'],
  ['sausages', 'hot_dog'],
  ['sausage', 'hot_dog'],
  ['salami', 'hot_dog'],
  ['pepperoni', 'hot_dog'],
  ['bratwurst', 'hot_dog'],
  ['frankfurter', 'hot_dog'],
  ['hot dogs', 'hot_dog'],
  ['hot dog', 'hot_dog'],
  ['kielbasa', 'hot_dog'],
  ['kabanos', 'hot_dog'],
  ['steak', 'beef'],
  ['ribeye', 'beef'],
  ['sirloin', 'beef'],
  ['mince', 'beef'],
  ['beef', 'beef'],
  ['pork', 'beef'],
  ['veal', 'beef'],
  ['lamb', 'beef'],
  ['bacon', 'bacon'],
  ['salmon', 'fish'],
  ['sea bass', 'fish'],
  ['trout', 'fish'],
  ['fillet', 'fish'],
  ['tuna', 'fish'],
  ['cod', 'fish'],
  ['fish', 'fish'],
  ['calamari', 'shrimp'],
  ['shrimp', 'shrimp'],
  ['squid', 'shrimp'],
  ['prawns', 'shrimp'],
  ['prawn', 'shrimp'],
  ['croissants', 'croissant'],
  ['croissant', 'croissant'],
  ['bagels', 'bagel'],
  ['bagel', 'bagel'],
  ['tortillas', 'bread'],
  ['tortilla', 'bread'],
  ['bread', 'bread'],
  ['toast', 'bread'],
  ['wraps', 'bread'],
  ['wrap', 'bread'],
  ['pita', 'bread'],
  ['naan', 'bread'],
  ['buns', 'bread'],
  ['bun', 'bread'],
  ['loaf', 'bread'],
  ['rice', 'rice'],
  ['spaghetti', 'pasta'],
  ['noodles', 'pasta'],
  ['noodle', 'pasta'],
  ['pasta', 'pasta'],
  ['beans', 'beans'],
  ['bean', 'beans'],
  ['peanuts', 'peanut'],
  ['peanut', 'peanut'],
  ['almonds', 'peanut'],
  ['almond', 'peanut'],
  ['cashews', 'peanut'],
  ['cashew', 'peanut'],
  ['oatmeal', 'bowl'],
  ['flour', 'flour'],
  ['oats', 'bowl'],
  ['oat', 'bowl'],
  ['wheat', 'flour'],
  ['olives', 'olive'],
  ['olive', 'olive'],
  ['oil', 'oil'],
  ['coffee', 'coffee'],
  ['tea', 'tea'],
  ['cookies', 'cookie'],
  ['cookie', 'cookie'],
  ['chocolate', 'chocolate'],
  ['candies', 'candy'],
  ['candy', 'candy'],
  ['popcorn', 'popcorn'],
  ['crackers', 'popcorn'],
  ['cracker', 'popcorn'],
  ['crisps', 'potato'],
  ['chips', 'potato'],
  ['chip', 'potato'],
  ['ruffles', 'potato'],
  ['doritos', 'corn'],
  ['nachos', 'corn'],
  ['pretzels', 'cookie'],
  ['pretzel', 'cookie'],
];

type PhraseMatch = {
  phrase: string;
  id: PantryIconId;
  pattern: RegExp;
};

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPhrases(): PhraseMatch[] {
  const entries: Array<{ phrase: string; id: PantryIconId }> = FOOD_ALIASES.map(([alias, id]) => ({
    phrase: normalizeName(alias),
    id,
  }));

  for (const item of SPICE_RACK_CATALOG) {
    for (const alias of item.aliases) {
      entries.push({ phrase: normalizeName(alias), id: SPICE_GROUP_ICONS[item.category] });
    }
  }

  for (const staple of BASELINE_STAPLES) {
    for (const alias of staple.aliases) {
      entries.push({ phrase: normalizeName(alias), id: BASELINE_ICONS[staple.id] });
    }
  }

  entries.sort((left, right) => right.phrase.length - left.phrase.length);

  const seen = new Set<string>();
  const phrases: PhraseMatch[] = [];
  for (const entry of entries) {
    if (!entry.phrase || seen.has(entry.phrase)) continue;
    seen.add(entry.phrase);
    phrases.push({
      ...entry,
      pattern: new RegExp(`(?:^|\\s)${escapeRegExp(entry.phrase)}(?:\\s|$)`),
    });
  }
  return phrases;
}

const PHRASES = buildPhrases();

function matchPhrase(normalized: string): PantryIconId | undefined {
  return PHRASES.find((entry) => entry.pattern.test(normalized))?.id;
}

/** Last-token plurals only, tried when no phrase matches. Skips words ending in "ss". */
function pluralFolds(normalized: string): string[] {
  const tokens = normalized.split(' ');
  const last = tokens[tokens.length - 1];
  if (!last) return [];

  const folds: string[] = [];
  const withLast = (next: string) => {
    const copy = tokens.slice();
    copy[copy.length - 1] = next;
    return copy.join(' ');
  };

  if (last.length > 3 && last.endsWith('s') && !last.endsWith('ss')) {
    folds.push(withLast(last.slice(0, -1)));
  }
  if (last.length > 4 && last.endsWith('es')) {
    folds.push(withLast(last.slice(0, -2)));
  }
  if (last.length > 4 && last.endsWith('ies')) {
    folds.push(withLast(`${last.slice(0, -3)}y`));
  }
  return folds;
}

export function resolvePantryIconId(item: { name: string; category?: string }): PantryIconId {
  const normalized = normalizeName(item.name);
  if (normalized) {
    const direct = matchPhrase(normalized);
    if (direct) return direct;
    for (const folded of pluralFolds(normalized)) {
      const match = matchPhrase(folded);
      if (match) return match;
    }
  }
  if (item.category && CATEGORY_ICONS[item.category]) return CATEGORY_ICONS[item.category];
  return 'jar';
}
