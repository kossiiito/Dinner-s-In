export type SpiceCategory = 'spice' | 'herb' | 'condiment' | 'sweetener';

export type SpiceCatalogItem = {
  id: string;
  label: string;
  category: SpiceCategory;
  aliases: readonly string[];
  /** Allergen groups this spice belongs to. Empty when it is not an allergen carrier. */
  allergens: readonly string[];
  common?: boolean;
};

export const SPICE_RACK_CATEGORIES: readonly SpiceCategory[] = [
  'spice',
  'herb',
  'condiment',
  'sweetener',
];

export const SPICE_RACK_CATALOG: readonly SpiceCatalogItem[] = [
  { id: 'paprika', label: 'Paprika', category: 'spice', aliases: ['paprika', 'smoked paprika'], allergens: [], common: true },
  { id: 'garlic_powder', label: 'Garlic powder', category: 'spice', aliases: ['garlic powder'], allergens: [], common: true },
  { id: 'onion_powder', label: 'Onion powder', category: 'spice', aliases: ['onion powder'], allergens: [], common: true },
  { id: 'cumin', label: 'Cumin', category: 'spice', aliases: ['cumin', 'ground cumin'], allergens: [], common: true },
  {
    id: 'chili_flakes',
    label: 'Chili flakes',
    category: 'spice',
    aliases: [
      'chili flakes',
      'chilli flakes',
      'red pepper flakes',
      'crushed red pepper',
      'pepper flakes',
      'red chili flakes',
      'red chilli flakes',
      'hot pepper flakes',
      'chile flakes',
    ],
    allergens: [],
    common: true,
  },
  { id: 'cinnamon', label: 'Cinnamon', category: 'spice', aliases: ['cinnamon', 'ground cinnamon'], allergens: [], common: true },
  { id: 'chili_powder', label: 'Chili powder', category: 'spice', aliases: ['chili powder', 'chilli powder'], allergens: [] },
  { id: 'cayenne', label: 'Cayenne', category: 'spice', aliases: ['cayenne', 'cayenne pepper'], allergens: [] },
  { id: 'turmeric', label: 'Turmeric', category: 'spice', aliases: ['turmeric'], allergens: [] },
  { id: 'nutmeg', label: 'Nutmeg', category: 'spice', aliases: ['nutmeg'], allergens: [] },
  { id: 'ground_ginger', label: 'Ground ginger', category: 'spice', aliases: ['ground ginger', 'ginger powder'], allergens: [] },
  { id: 'coriander', label: 'Coriander', category: 'spice', aliases: ['coriander', 'ground coriander'], allergens: [] },
  { id: 'oregano', label: 'Oregano', category: 'herb', aliases: ['oregano'], allergens: [], common: true },
  { id: 'italian_seasoning', label: 'Italian seasoning', category: 'herb', aliases: ['italian seasoning'], allergens: [], common: true },
  { id: 'basil', label: 'Basil', category: 'herb', aliases: ['basil', 'dried basil'], allergens: [] },
  { id: 'thyme', label: 'Thyme', category: 'herb', aliases: ['thyme'], allergens: [] },
  { id: 'rosemary', label: 'Rosemary', category: 'herb', aliases: ['rosemary'], allergens: [] },
  { id: 'parsley', label: 'Parsley', category: 'herb', aliases: ['parsley', 'dried parsley'], allergens: [] },
  { id: 'bay_leaf', label: 'Bay leaf', category: 'herb', aliases: ['bay leaf', 'bay leaves'], allergens: [] },
  { id: 'dill', label: 'Dill', category: 'herb', aliases: ['dill', 'dried dill'], allergens: [] },
  { id: 'soy_sauce', label: 'Soy sauce', category: 'condiment', aliases: ['soy sauce', 'soya sauce'], allergens: ['soy', 'gluten'] },
  { id: 'vinegar', label: 'Vinegar', category: 'condiment', aliases: ['vinegar', 'white vinegar', 'apple cider vinegar', 'rice vinegar', 'balsamic vinegar'], allergens: [] },
  { id: 'mustard', label: 'Mustard', category: 'condiment', aliases: ['mustard', 'dijon mustard'], allergens: [] },
  { id: 'ketchup', label: 'Ketchup', category: 'condiment', aliases: ['ketchup', 'catsup'], allergens: [] },
  { id: 'hot_sauce', label: 'Hot sauce', category: 'condiment', aliases: ['hot sauce'], allergens: [] },
  { id: 'worcestershire', label: 'Worcestershire sauce', category: 'condiment', aliases: ['worcestershire sauce', 'worcestershire'], allergens: ['fish'] },
  { id: 'mayonnaise', label: 'Mayonnaise', category: 'condiment', aliases: ['mayonnaise', 'mayo'], allergens: ['eggs'] },
  { id: 'fish_sauce', label: 'Fish sauce', category: 'condiment', aliases: ['fish sauce'], allergens: ['fish'] },
  { id: 'sesame_oil', label: 'Sesame oil', category: 'condiment', aliases: ['sesame oil'], allergens: ['sesame'] },
  { id: 'sugar', label: 'Sugar', category: 'sweetener', aliases: ['sugar', 'white sugar', 'granulated sugar'], allergens: [] },
  { id: 'brown_sugar', label: 'Brown sugar', category: 'sweetener', aliases: ['brown sugar'], allergens: [] },
  { id: 'honey', label: 'Honey', category: 'sweetener', aliases: ['honey'], allergens: [] },
  { id: 'maple_syrup', label: 'Maple syrup', category: 'sweetener', aliases: ['maple syrup'], allergens: [] },
];

export type BaselineStapleId = 'water' | 'salt' | 'black_pepper' | 'cooking_oil';

export type BaselineStaple = {
  id: BaselineStapleId;
  label: string;
  aliases: readonly string[];
};

export const BASELINE_STAPLES: readonly BaselineStaple[] = [
  { id: 'water', label: 'Water', aliases: ['water'] },
  { id: 'salt', label: 'Salt', aliases: ['salt', 'sea salt', 'kosher salt', 'table salt'] },
  { id: 'black_pepper', label: 'Black pepper', aliases: ['black pepper', 'ground black pepper', 'cracked pepper', 'peppercorn', 'peppercorns'] },
  { id: 'cooking_oil', label: 'Cooking oil', aliases: ['olive oil', 'sunflower oil', 'cooking oil', 'vegetable oil'] },
];

const CATALOG_IDS = new Set(SPICE_RACK_CATALOG.map((item) => item.id));

export function knownSpiceIds(ids: readonly string[]): string[] {
  return Array.from(new Set(ids.filter((id) => CATALOG_IDS.has(id))));
}

export function withCommonSpices(ids: readonly string[]): string[] {
  const common = SPICE_RACK_CATALOG.filter((item) => item.common).map((item) => item.id);
  return knownSpiceIds([...ids, ...common]);
}

export function spiceLabelsForIds(ids: readonly string[]): string[] {
  const selected = new Set(knownSpiceIds(ids));
  return SPICE_RACK_CATALOG.filter((item) => selected.has(item.id)).map((item) => item.label);
}

function normalizeIngredientName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Drop only these neutral descriptors. The remaining name must equal an alias. */
function withoutNeutralDescriptors(name: string): string {
  return name
    .replace(/\bfreshly ground\b/g, ' ')
    .replace(/\bextra virgin\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsPhrase(name: string, phrase: string): boolean {
  const normalized = withoutNeutralDescriptors(normalizeIngredientName(name));
  const target = normalizeIngredientName(phrase);
  if (!normalized || !target) return false;
  return normalized === target;
}

function isVegetablePepper(name: string): boolean {
  return name === 'peppers' || /\b(bell|sweet|red|green|yellow|orange)\s+peppers?\b/.test(name);
}

function isPepperFlakes(name: string): boolean {
  return /\b(pepper|chili|chilli)\s+flakes?\b/.test(name) || containsPhrase(name, 'crushed red pepper');
}

function matchesAlias(name: string, aliases: readonly string[]): boolean {
  return aliases.some((alias) => containsPhrase(name, alias));
}

/** Bare "pepper" is black pepper. Bell pepper and pepper flakes are not. */
function matchesBlackPepper(name: string): boolean {
  if (isPepperFlakes(name) || isVegetablePepper(name)) return false;
  if (name === 'pepper' || name === 'ground pepper') return true;
  const staple = BASELINE_STAPLES.find((item) => item.id === 'black_pepper');
  return staple ? matchesAlias(name, staple.aliases) : false;
}

function matchesCookingOil(name: string): boolean {
  if (name === 'oil') return true;
  const staple = BASELINE_STAPLES.find((item) => item.id === 'cooking_oil');
  return staple ? matchesAlias(name, staple.aliases) : false;
}

function matchesBaseline(name: string): boolean {
  const core = withoutNeutralDescriptors(name);
  if (!core) return false;
  if (matchesBlackPepper(core) || matchesCookingOil(core)) return true;
  return BASELINE_STAPLES.some((staple) => {
    if (staple.id === 'black_pepper' || staple.id === 'cooking_oil') return false;
    return matchesAlias(core, staple.aliases);
  });
}

function matchesSelectedSpice(name: string, selectedIds: readonly string[]): boolean {
  const core = withoutNeutralDescriptors(name);
  if (!core) return false;
  const selected = new Set(selectedIds);
  return SPICE_RACK_CATALOG.some((item) => {
    if (!selected.has(item.id)) return false;
    return matchesAlias(core, [item.label, ...item.aliases]);
  });
}

/** Water, salt, black pepper, and cooking oil. Owned spices are a separate check. */
export function isBaselineStaple(name: string): boolean {
  const normalized = normalizeIngredientName(name);
  if (!normalized) return false;
  return matchesBaseline(normalized);
}

/** True for baseline staples and for spices the user marked as always at hand. */
export function isImplicitlyAvailable(name: string, selectedIds: readonly string[]): boolean {
  const normalized = normalizeIngredientName(name);
  if (!normalized) return false;
  return matchesBaseline(normalized) || matchesSelectedSpice(normalized, selectedIds);
}
