import { normalizeKey } from './ingredientMapper.ts';
import {
  ALLERGEN_GROUPS,
  DIET_TAGS,
  type AllergenGroup,
  type DietTag,
  type IngredientRole,
} from './recipePool.types.ts';

export interface SeedIngredient {
  slug: string;
  displayName: string;
  parentSlug: string | null;
  category: string;
  defaultRole: IngredientRole;
  allergenGroups: readonly AllergenGroup[];
  dietConflicts: readonly DietTag[];
  densityGPerMl: number | null;
  gramsPerPiece: number | null;
  aliases: readonly string[];
}

interface RawIngredient {
  slug: string;
  name: string;
  role: IngredientRole;
  category: string;
  parent?: string;
  allergens?: readonly AllergenGroup[];
  diets?: readonly DietTag[];
  density?: number;
  aliases?: readonly string[];
}

const MEAT: readonly DietTag[] = ['vegetarian', 'vegan', 'pescatarian'];
const SEAFOOD: readonly DietTag[] = ['vegetarian', 'vegan'];
const VEGAN_ONLY: readonly DietTag[] = ['vegan'];
const KETO_ONLY: readonly DietTag[] = ['keto'];

const SLUG_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;

function item(
  slug: string,
  name: string,
  role: IngredientRole,
  category: string,
  extra: Omit<RawIngredient, 'slug' | 'name' | 'role' | 'category'> = {},
): RawIngredient {
  return { slug, name, role, category, ...extra };
}

function ordered<T extends string>(values: readonly T[], order: readonly T[]): T[] {
  const rank = new Map(order.map((value, index) => [value, index]));
  return [...new Set(values)].sort((left, right) => (rank.get(left) ?? 99) - (rank.get(right) ?? 99));
}

function buildSeed(raw: readonly RawIngredient[]): SeedIngredient[] {
  const bySlug = new Map<string, RawIngredient>();
  for (const entry of raw) {
    if (bySlug.has(entry.slug)) throw new Error(`duplicate ingredient slug ${entry.slug}`);
    if (!SLUG_PATTERN.test(entry.slug)) throw new Error(`invalid ingredient slug ${entry.slug}`);
    if (entry.name.trim().length < 1 || entry.name.length > 80) {
      throw new Error(`invalid display name for ${entry.slug}`);
    }
    bySlug.set(entry.slug, entry);
  }

  const seenAliases = new Map<string, string>();
  const seed: SeedIngredient[] = [];
  for (const entry of raw) {
    const parent = entry.parent ? bySlug.get(entry.parent) : undefined;
    if (entry.parent && !parent) throw new Error(`missing parent ${entry.parent} for ${entry.slug}`);
    const allergens = ordered(entry.allergens ?? parent?.allergens ?? [], ALLERGEN_GROUPS);
    const diets = ordered(entry.diets ?? parent?.diets ?? [], DIET_TAGS);
    const aliases = [...new Set([entry.name, ...(entry.aliases ?? [])].map((alias) => normalizeKey(alias)))];
    for (const alias of aliases) {
      if (!alias || alias.length > 120) throw new Error(`invalid alias for ${entry.slug}`);
      const owner = seenAliases.get(alias);
      if (owner) throw new Error(`alias "${alias}" is on ${owner} and ${entry.slug}`);
      seenAliases.set(alias, entry.slug);
    }
    if (entry.density != null && !(entry.density > 0 && entry.density <= 999.999)) {
      throw new Error(`invalid density for ${entry.slug}`);
    }
    seed.push({
      slug: entry.slug,
      displayName: entry.name,
      parentSlug: entry.parent ?? null,
      category: entry.category,
      defaultRole: entry.role,
      allergenGroups: allergens,
      dietConflicts: diets,
      densityGPerMl: entry.density ?? null,
      gramsPerPiece: null,
      aliases,
    });
  }
  return seed;
}

const RAW: readonly RawIngredient[] = [
  item('water', 'Water', 'staple', 'liquid', { density: 1 }),
  item('salt', 'Salt', 'staple', 'seasoning', { aliases: ['kosher salt', 'sea salt', 'table salt'] }),
  item('sugar', 'Sugar', 'staple', 'sweetener', {
    diets: KETO_ONLY,
    aliases: ['granulated sugar', 'white sugar'],
  }),
  item('brown_sugar', 'Brown sugar', 'staple', 'sweetener', {
    diets: KETO_ONLY,
    aliases: ['light brown sugar', 'dark brown sugar'],
  }),
  item('powdered_sugar', 'Powdered sugar', 'staple', 'sweetener', {
    diets: KETO_ONLY,
    aliases: ['confectioners sugar', 'icing sugar'],
  }),
  item('honey', 'Honey', 'staple', 'sweetener', { diets: VEGAN_ONLY }),
  item('vinegar', 'Vinegar', 'staple', 'condiment', {
    aliases: ['distilled vinegar', 'white vinegar'],
  }),
  item('apple_cider_vinegar', 'Apple cider vinegar', 'staple', 'condiment', { aliases: ['cider vinegar'] }),
  item('balsamic_vinegar', 'Balsamic vinegar', 'staple', 'condiment'),
  item('rice_vinegar', 'Rice vinegar', 'staple', 'condiment', { aliases: ['rice wine vinegar'] }),
  item('red_wine_vinegar', 'Red wine vinegar', 'staple', 'condiment'),
  item('white_wine_vinegar', 'White wine vinegar', 'staple', 'condiment'),
  item('sherry_vinegar', 'Sherry vinegar', 'staple', 'condiment'),
  item('malt_vinegar', 'Malt vinegar', 'staple', 'condiment', { allergens: ['gluten'] }),
  item('all_purpose_flour', 'All-purpose flour', 'staple', 'baking', {
    allergens: ['gluten'],
    aliases: ['flour', 'plain flour', 'white flour'],
  }),
  item('bread_flour', 'Bread flour', 'staple', 'baking', { allergens: ['gluten'] }),
  item('cake_flour', 'Cake flour', 'staple', 'baking', { allergens: ['gluten'] }),
  item('whole_wheat_flour', 'Whole wheat flour', 'staple', 'baking', { allergens: ['gluten'] }),
  item('vegetable_oil', 'Vegetable oil', 'staple', 'oil', {
    aliases: ['oil', 'neutral oil', 'cooking oil'],
  }),
  item('canola_oil', 'Canola oil', 'staple', 'oil', { aliases: ['rapeseed oil'] }),
  item('olive_oil', 'Olive oil', 'staple', 'oil', { aliases: ['extra virgin olive oil'] }),
  item('sesame_oil', 'Sesame oil', 'staple', 'oil', { allergens: ['sesame'] }),
  item('peanut_oil', 'Peanut oil', 'staple', 'oil', { allergens: ['peanuts'] }),
  item('coconut_oil', 'Coconut oil', 'staple', 'oil', { allergens: ['tree_nuts'] }),
  item('avocado_oil', 'Avocado oil', 'staple', 'oil'),
  item('sunflower_oil', 'Sunflower oil', 'staple', 'oil'),
  item('butter', 'Butter', 'staple', 'dairy', {
    allergens: ['dairy'],
    diets: VEGAN_ONLY,
    aliases: ['unsalted butter'],
  }),
  item('ghee', 'Ghee', 'staple', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('margarine', 'Margarine', 'staple', 'oil'),
  item('chicken_broth', 'Chicken broth', 'staple', 'liquid', {
    diets: MEAT,
    aliases: ['chicken stock', 'chicken bouillon'],
  }),
  item('beef_broth', 'Beef broth', 'staple', 'liquid', {
    diets: MEAT,
    aliases: ['beef stock', 'beef bouillon'],
  }),
  item('vegetable_broth', 'Vegetable broth', 'staple', 'liquid', {
    aliases: ['vegetable stock'],
  }),
  item('fish_broth', 'Fish broth', 'staple', 'liquid', {
    diets: SEAFOOD,
    aliases: ['fish stock'],
  }),
  item('bone_broth', 'Bone broth', 'staple', 'liquid', { diets: MEAT }),

  item('garlic', 'Garlic', 'aromatic', 'produce', { aliases: ['garlic clove'] }),
  item('onion', 'Onion', 'aromatic', 'produce', {
    aliases: ['yellow onion', 'white onion', 'red onion', 'sweet onion'],
  }),
  item('shallot', 'Shallot', 'aromatic', 'produce'),
  item('scallion', 'Scallion', 'aromatic', 'produce', {
    aliases: ['green onion', 'spring onion'],
  }),
  item('ginger', 'Ginger', 'aromatic', 'produce', { aliases: ['fresh ginger'] }),
  item('lemon', 'Lemon', 'aromatic', 'produce'),
  item('lime', 'Lime', 'aromatic', 'produce'),
  item('jalapeno', 'Jalapeno', 'aromatic', 'produce'),
  item('serrano', 'Serrano pepper', 'aromatic', 'produce'),
  item('poblano', 'Poblano', 'aromatic', 'produce'),
  item('habanero', 'Habanero', 'aromatic', 'produce'),
  item('chili_pepper', 'Chili pepper', 'aromatic', 'produce', { aliases: ['chile', 'red chili', 'green chili'] }),
  item('lemongrass', 'Lemongrass', 'aromatic', 'produce'),
  item('cilantro', 'Cilantro', 'aromatic', 'produce', {
    aliases: ['fresh coriander', 'coriander leaf', 'coriander leaves', 'chinese parsley'],
  }),

  item('black_pepper', 'Black pepper', 'spice', 'spice', {
    aliases: ['white pepper', 'peppercorn'],
  }),
  item('paprika', 'Paprika', 'spice', 'spice'),
  item('smoked_paprika', 'Smoked paprika', 'spice', 'spice'),
  item('garlic_powder', 'Garlic powder', 'spice', 'spice'),
  item('onion_powder', 'Onion powder', 'spice', 'spice'),
  item('cumin', 'Cumin', 'spice', 'spice'),
  item('chili_flakes', 'Chili flakes', 'spice', 'spice', {
    aliases: ['chili flake', 'chilli flake', 'red pepper flake', 'pepper flake', 'crushed red pepper'],
  }),
  item('chili_powder', 'Chili powder', 'spice', 'spice', { aliases: ['chilli powder'] }),
  item('cinnamon', 'Cinnamon', 'spice', 'spice'),
  item('cayenne', 'Cayenne', 'spice', 'spice', { aliases: ['cayenne pepper'] }),
  item('turmeric', 'Turmeric', 'spice', 'spice'),
  item('nutmeg', 'Nutmeg', 'spice', 'spice'),
  item('ground_ginger', 'Ground ginger', 'spice', 'spice', { aliases: ['ginger powder'] }),
  item('coriander', 'Coriander', 'spice', 'spice', {
    aliases: ['ground coriander', 'coriander seed', 'coriander seeds'],
  }),
  item('oregano', 'Oregano', 'spice', 'spice'),
  item('italian_seasoning', 'Italian seasoning', 'spice', 'spice'),
  item('basil', 'Basil', 'spice', 'spice'),
  item('thyme', 'Thyme', 'spice', 'spice'),
  item('rosemary', 'Rosemary', 'spice', 'spice'),
  item('parsley', 'Parsley', 'spice', 'spice'),
  item('bay_leaf', 'Bay leaf', 'spice', 'spice', { aliases: ['bay leaves'] }),
  item('dill', 'Dill', 'spice', 'spice'),
  item('allspice', 'Allspice', 'spice', 'spice'),
  item('clove', 'Clove', 'spice', 'spice'),
  item('cardamom', 'Cardamom', 'spice', 'spice'),
  item('mustard_seed', 'Mustard seed', 'spice', 'spice', { allergens: ['mustard'] }),
  item('mustard_powder', 'Mustard powder', 'spice', 'spice', { allergens: ['mustard'] }),
  item('sesame_seed', 'Sesame seed', 'spice', 'spice', { allergens: ['sesame'] }),
  item('fennel_seed', 'Fennel seed', 'spice', 'spice'),
  item('caraway_seed', 'Caraway seed', 'spice', 'spice'),
  item('celery_seed', 'Celery seed', 'spice', 'spice', { allergens: ['celery'] }),
  item('onion_flake', 'Onion flake', 'spice', 'spice'),
  item('garlic_flake', 'Garlic flake', 'spice', 'spice'),
  item('curry_powder', 'Curry powder', 'spice', 'spice'),
  item('garam_masala', 'Garam masala', 'spice', 'spice'),
  item('cajun_seasoning', 'Cajun seasoning', 'spice', 'spice'),
  item('creole_seasoning', 'Creole seasoning', 'spice', 'spice'),
  item('five_spice', 'Five spice', 'spice', 'spice'),
  item('poultry_seasoning', 'Poultry seasoning', 'spice', 'spice'),
  item('taco_seasoning', 'Taco seasoning', 'spice', 'spice'),
  item('everything_bagel_seasoning', 'Everything bagel seasoning', 'spice', 'spice', {
    allergens: ['sesame'],
  }),
  item('saffron', 'Saffron', 'spice', 'spice'),
  item('star_anise', 'Star anise', 'spice', 'spice'),
  item('sage', 'Sage', 'spice', 'spice'),
  item('tarragon', 'Tarragon', 'spice', 'spice'),
  item('marjoram', 'Marjoram', 'spice', 'spice'),
  item('vanilla', 'Vanilla extract', 'spice', 'spice', { aliases: ['vanilla'] }),
  item('pumpkin_pie_spice', 'Pumpkin pie spice', 'spice', 'spice'),
  item('zaatar', 'Zaatar', 'spice', 'spice', { allergens: ['sesame'] }),
  item('fenugreek', 'Fenugreek', 'spice', 'spice'),
  item('poppy_seed', 'Poppy seed', 'spice', 'spice'),
  item('sumac', 'Sumac', 'spice', 'spice'),
  item('herbes_de_provence', 'Herbes de Provence', 'spice', 'spice'),
  item('gochugaru', 'Gochugaru', 'spice', 'spice'),
  item('cream_of_tartar', 'Cream of tartar', 'spice', 'baking'),
  item('monosodium_glutamate', 'Monosodium glutamate', 'spice', 'seasoning', { aliases: ['msg'] }),

  item('chicken', 'Chicken', 'core', 'meat', { diets: MEAT }),
  item('chicken_breast', 'Chicken breast', 'core', 'meat', { parent: 'chicken' }),
  item('chicken_thigh', 'Chicken thigh', 'core', 'meat', { parent: 'chicken' }),
  item('chicken_wing', 'Chicken wing', 'core', 'meat', { parent: 'chicken' }),
  item('chicken_drumstick', 'Chicken drumstick', 'core', 'meat', { parent: 'chicken' }),
  item('ground_chicken', 'Ground chicken', 'core', 'meat', { parent: 'chicken' }),
  item('chicken_tender', 'Chicken tender', 'core', 'meat', { parent: 'chicken', aliases: ['chicken tenderloin'] }),
  item('beef', 'Beef', 'core', 'meat', { diets: MEAT }),
  item('ground_beef', 'Ground beef', 'core', 'meat', { parent: 'beef', aliases: ['beef mince'] }),
  item('beef_chuck', 'Beef chuck', 'core', 'meat', { parent: 'beef' }),
  item('beef_sirloin', 'Beef sirloin', 'core', 'meat', { parent: 'beef' }),
  item('beef_brisket', 'Beef brisket', 'core', 'meat', { parent: 'beef' }),
  item('stew_beef', 'Stew beef', 'core', 'meat', { parent: 'beef', aliases: ['beef stew meat'] }),
  item('flank_steak', 'Flank steak', 'core', 'meat', { parent: 'beef' }),
  item('steak', 'Steak', 'core', 'meat', { parent: 'beef' }),
  item('pork', 'Pork', 'core', 'meat', { diets: MEAT }),
  item('bacon', 'Bacon', 'core', 'meat', { parent: 'pork' }),
  item('ham', 'Ham', 'core', 'meat', { parent: 'pork' }),
  item('pork_chop', 'Pork chop', 'core', 'meat', { parent: 'pork' }),
  item('ground_pork', 'Ground pork', 'core', 'meat', { parent: 'pork' }),
  item('pork_sausage', 'Pork sausage', 'core', 'meat', { parent: 'pork' }),
  item('pork_tenderloin', 'Pork tenderloin', 'core', 'meat', { parent: 'pork' }),
  item('pork_shoulder', 'Pork shoulder', 'core', 'meat', { parent: 'pork', aliases: ['pork butt'] }),
  item('pepperoni', 'Pepperoni', 'core', 'meat', { parent: 'pork' }),
  item('prosciutto', 'Prosciutto', 'core', 'meat', { parent: 'pork' }),
  item('pancetta', 'Pancetta', 'core', 'meat', { parent: 'pork' }),
  item('turkey', 'Turkey', 'core', 'meat', { diets: MEAT }),
  item('ground_turkey', 'Ground turkey', 'core', 'meat', { parent: 'turkey' }),
  item('turkey_breast', 'Turkey breast', 'core', 'meat', { parent: 'turkey' }),
  item('lamb', 'Lamb', 'core', 'meat', { diets: MEAT }),
  item('ground_lamb', 'Ground lamb', 'core', 'meat', { parent: 'lamb' }),
  item('duck', 'Duck', 'core', 'meat', { diets: MEAT }),
  item('hot_dog', 'Hot dog', 'core', 'meat', { diets: MEAT }),
  item('bratwurst', 'Bratwurst', 'core', 'meat', { parent: 'pork' }),
  item('chorizo', 'Chorizo', 'core', 'meat', { parent: 'pork' }),
  item('salami', 'Salami', 'core', 'meat', { parent: 'pork' }),
  item('salmon', 'Salmon', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'], aliases: ['salmon fillet'] }),
  item('tuna', 'Tuna', 'core', 'seafood', {
    diets: SEAFOOD,
    allergens: ['fish'],
    aliases: ['canned tuna', 'tuna fillet'],
  }),
  item('cod', 'Cod', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'], aliases: ['cod fillet'] }),
  item('tilapia', 'Tilapia', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'], aliases: ['tilapia fillet'] }),
  item('halibut', 'Halibut', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('trout', 'Trout', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('haddock', 'Haddock', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('sardine', 'Sardine', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('anchovy', 'Anchovy', 'secondary', 'seafood', {
    diets: SEAFOOD,
    allergens: ['fish'],
    aliases: ['anchovy fillet'],
  }),
  item('catfish', 'Catfish', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('mackerel', 'Mackerel', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'] }),
  item('fish', 'Fish', 'core', 'seafood', { diets: SEAFOOD, allergens: ['fish'], aliases: ['white fish'] }),
  item('shrimp', 'Shrimp', 'core', 'seafood', { diets: SEAFOOD, allergens: ['shellfish'], aliases: ['prawn'] }),
  item('crab', 'Crab', 'core', 'seafood', { diets: SEAFOOD, allergens: ['shellfish'] }),
  item('lobster', 'Lobster', 'core', 'seafood', { diets: SEAFOOD, allergens: ['shellfish'] }),
  item('crayfish', 'Crayfish', 'core', 'seafood', { diets: SEAFOOD, allergens: ['shellfish'] }),
  item('oyster', 'Oyster', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'] }),
  item('clam', 'Clam', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'] }),
  item('mussel', 'Mussel', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'] }),
  item('squid', 'Squid', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'], aliases: ['calamari'] }),
  item('octopus', 'Octopus', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'] }),
  item('scallop', 'Scallop', 'secondary', 'seafood', { diets: SEAFOOD, allergens: ['molluscs'] }),
  item('egg', 'Egg', 'core', 'egg', { allergens: ['eggs'], diets: VEGAN_ONLY, aliases: ['large egg'] }),
  item('egg_white', 'Egg white', 'secondary', 'egg', { allergens: ['eggs'], diets: VEGAN_ONLY }),
  item('egg_yolk', 'Egg yolk', 'secondary', 'egg', { allergens: ['eggs'], diets: VEGAN_ONLY }),
  item('tofu', 'Tofu', 'core', 'protein', { allergens: ['soy'] }),
  item('tempeh', 'Tempeh', 'core', 'protein', { allergens: ['soy'] }),
  item('edamame', 'Edamame', 'secondary', 'protein', { allergens: ['soy'] }),
  item('seitan', 'Seitan', 'core', 'protein', { allergens: ['gluten'] }),
  item('lard', 'Lard', 'staple', 'oil', { diets: MEAT }),

  item('milk', 'Milk', 'secondary', 'liquid', {
    density: 1.03,
    allergens: ['dairy'],
    diets: VEGAN_ONLY,
    aliases: ['whole milk', 'skim milk', '2 milk', '2 percent milk'],
  }),
  item('heavy_cream', 'Heavy cream', 'secondary', 'dairy', {
    allergens: ['dairy'],
    diets: VEGAN_ONLY,
    aliases: ['cream', 'whipping cream', 'heavy whipping cream', 'double cream'],
  }),
  item('half_and_half', 'Half and half', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('buttermilk', 'Buttermilk', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('sour_cream', 'Sour cream', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('yogurt', 'Yogurt', 'secondary', 'dairy', {
    allergens: ['dairy'],
    diets: VEGAN_ONLY,
    aliases: ['greek yogurt', 'plain yogurt', 'yoghurt', 'greek yoghurt'],
  }),
  item('whipped_cream', 'Whipped cream', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('evaporated_milk', 'Evaporated milk', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('sweetened_condensed_milk', 'Sweetened condensed milk', 'secondary', 'dairy', {
    allergens: ['dairy'],
    diets: VEGAN_ONLY,
  }),
  item('cheese', 'Cheese', 'secondary', 'dairy', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('cheddar', 'Cheddar', 'secondary', 'dairy', { parent: 'cheese', aliases: ['cheddar cheese'] }),
  item('mozzarella', 'Mozzarella', 'secondary', 'dairy', { parent: 'cheese' }),
  item('parmesan', 'Parmesan', 'secondary', 'dairy', { parent: 'cheese', aliases: ['parmigiano'] }),
  item('feta', 'Feta', 'secondary', 'dairy', { parent: 'cheese' }),
  item('cream_cheese', 'Cream cheese', 'secondary', 'dairy', { parent: 'cheese' }),
  item('ricotta', 'Ricotta', 'secondary', 'dairy', { parent: 'cheese' }),
  item('swiss', 'Swiss cheese', 'secondary', 'dairy', { parent: 'cheese' }),
  item('provolone', 'Provolone', 'secondary', 'dairy', { parent: 'cheese' }),
  item('cottage_cheese', 'Cottage cheese', 'secondary', 'dairy', { parent: 'cheese' }),
  item('monterey_jack', 'Monterey jack', 'secondary', 'dairy', {
    parent: 'cheese',
    aliases: ['pepper jack'],
  }),
  item('blue_cheese', 'Blue cheese', 'secondary', 'dairy', { parent: 'cheese' }),
  item('goat_cheese', 'Goat cheese', 'secondary', 'dairy', { parent: 'cheese' }),

  item('tomato', 'Tomato', 'core', 'produce', {
    aliases: ['cherry tomato', 'roma tomato', 'grape tomato', 'heirloom tomato', 'canned tomato', 'diced tomato'],
  }),
  item('tomato_paste', 'Tomato paste', 'secondary', 'condiment', { parent: 'tomato' }),
  item('tomato_sauce', 'Tomato sauce', 'secondary', 'condiment', { parent: 'tomato' }),
  item('potato', 'Potato', 'core', 'produce', { aliases: ['russet potato', 'yukon gold potato', 'red potato'] }),
  item('sweet_potato', 'Sweet potato', 'core', 'produce'),
  item('carrot', 'Carrot', 'core', 'produce', { aliases: ['baby carrot'] }),
  item('bell_pepper', 'Bell pepper', 'core', 'produce', {
    aliases: ['red bell pepper', 'green bell pepper', 'yellow bell pepper', 'orange bell pepper', 'sweet pepper'],
  }),
  item('broccoli', 'Broccoli', 'core', 'produce'),
  item('cauliflower', 'Cauliflower', 'core', 'produce'),
  item('spinach', 'Spinach', 'core', 'produce'),
  item('kale', 'Kale', 'core', 'produce'),
  item('cabbage', 'Cabbage', 'core', 'produce'),
  item('zucchini', 'Zucchini', 'core', 'produce', { aliases: ['courgette'] }),
  item('eggplant', 'Eggplant', 'core', 'produce', { aliases: ['aubergine'] }),
  item('mushroom', 'Mushroom', 'core', 'produce', { aliases: ['cremini', 'portobello', 'button mushroom'] }),
  item('corn', 'Corn', 'core', 'produce', { aliases: ['sweet corn', 'corn kernel'] }),
  item('green_bean', 'Green bean', 'core', 'produce', { aliases: ['string bean'] }),
  item('pea', 'Pea', 'core', 'produce', { aliases: ['green pea'] }),
  item('cucumber', 'Cucumber', 'core', 'produce'),
  item('lettuce', 'Lettuce', 'core', 'produce', { aliases: ['romaine', 'iceberg lettuce'] }),
  item('asparagus', 'Asparagus', 'core', 'produce'),
  item('brussels_sprout', 'Brussels sprout', 'secondary', 'produce'),
  item('celery', 'Celery', 'secondary', 'produce', { allergens: ['celery'] }),
  item('celeriac', 'Celeriac', 'secondary', 'produce', { parent: 'celery' }),
  item('beet', 'Beet', 'secondary', 'produce', { aliases: ['beetroot'] }),
  item('radish', 'Radish', 'secondary', 'produce'),
  item('turnip', 'Turnip', 'secondary', 'produce'),
  item('parsnip', 'Parsnip', 'secondary', 'produce'),
  item('leek', 'Leek', 'secondary', 'produce'),
  item('artichoke', 'Artichoke', 'secondary', 'produce'),
  item('okra', 'Okra', 'secondary', 'produce'),
  item('fennel', 'Fennel', 'secondary', 'produce'),
  item('bok_choy', 'Bok choy', 'secondary', 'produce'),
  item('arugula', 'Arugula', 'secondary', 'produce', { aliases: ['rocket'] }),
  item('collard_green', 'Collard green', 'secondary', 'produce'),
  item('swiss_chard', 'Swiss chard', 'secondary', 'produce'),
  item('butternut_squash', 'Butternut squash', 'core', 'produce'),
  item('pumpkin', 'Pumpkin', 'core', 'produce'),
  item('avocado', 'Avocado', 'core', 'produce'),
  item('olive', 'Olive', 'secondary', 'produce', { aliases: ['black olive', 'kalamata olive'] }),
  item('pickle', 'Pickle', 'secondary', 'produce'),
  item('water_chestnut', 'Water chestnut', 'secondary', 'produce'),
  item('bean_sprout', 'Bean sprout', 'secondary', 'produce'),
  item('green_chile', 'Green chile', 'aromatic', 'produce'),

  item('apple', 'Apple', 'secondary', 'produce'),
  item('banana', 'Banana', 'secondary', 'produce'),
  item('strawberry', 'Strawberry', 'secondary', 'produce'),
  item('blueberry', 'Blueberry', 'secondary', 'produce'),
  item('raspberry', 'Raspberry', 'secondary', 'produce'),
  item('blackberry', 'Blackberry', 'secondary', 'produce'),
  item('cranberry', 'Cranberry', 'secondary', 'produce'),
  item('orange', 'Orange', 'secondary', 'produce'),
  item('grapefruit', 'Grapefruit', 'secondary', 'produce'),
  item('pineapple', 'Pineapple', 'secondary', 'produce'),
  item('mango', 'Mango', 'secondary', 'produce'),
  item('peach', 'Peach', 'secondary', 'produce'),
  item('pear', 'Pear', 'secondary', 'produce'),
  item('plum', 'Plum', 'secondary', 'produce'),
  item('cherry', 'Cherry', 'secondary', 'produce'),
  item('grape', 'Grape', 'secondary', 'produce'),
  item('raisin', 'Raisin', 'secondary', 'produce'),
  item('watermelon', 'Watermelon', 'secondary', 'produce'),
  item('lemon_juice', 'Lemon juice', 'secondary', 'liquid', { parent: 'lemon' }),
  item('lime_juice', 'Lime juice', 'secondary', 'liquid', { parent: 'lime' }),
  item('orange_juice', 'Orange juice', 'secondary', 'liquid', { parent: 'orange' }),
  item('applesauce', 'Applesauce', 'secondary', 'produce', { parent: 'apple' }),
  item('coconut', 'Coconut', 'secondary', 'produce', { allergens: ['tree_nuts'], aliases: ['shredded coconut'] }),
  item('date', 'Date', 'secondary', 'produce'),
  item('fig', 'Fig', 'secondary', 'produce'),
  item('pumpkin_puree', 'Pumpkin puree', 'secondary', 'produce', { parent: 'pumpkin' }),

  item('rice', 'Rice', 'core', 'grain', { aliases: ['white rice', 'brown rice', 'jasmine rice', 'basmati rice'] }),
  item('pasta', 'Pasta', 'core', 'grain', { allergens: ['gluten'] }),
  item('spaghetti', 'Spaghetti', 'core', 'grain', { parent: 'pasta' }),
  item('penne', 'Penne', 'core', 'grain', { parent: 'pasta' }),
  item('macaroni', 'Macaroni', 'core', 'grain', { parent: 'pasta', aliases: ['elbow macaroni'] }),
  item('egg_noodle', 'Egg noodle', 'core', 'grain', {
    parent: 'pasta',
    allergens: ['gluten', 'eggs'],
    diets: VEGAN_ONLY,
  }),
  item('lasagna_noodle', 'Lasagna noodle', 'core', 'grain', { parent: 'pasta' }),
  item('ramen_noodle', 'Ramen noodle', 'core', 'grain', { parent: 'pasta' }),
  item('rice_noodle', 'Rice noodle', 'core', 'grain'),
  item('bread', 'Bread', 'core', 'grain', { allergens: ['gluten'], aliases: ['white bread', 'sandwich bread'] }),
  item('flour_tortilla', 'Flour tortilla', 'core', 'grain', { allergens: ['gluten'] }),
  item('corn_tortilla', 'Corn tortilla', 'core', 'grain'),
  item('bagel', 'Bagel', 'core', 'grain', { allergens: ['gluten'] }),
  item('pita', 'Pita', 'core', 'grain', { allergens: ['gluten'] }),
  item('bun', 'Bun', 'core', 'grain', { allergens: ['gluten'], aliases: ['hamburger bun', 'hot dog bun'] }),
  item('dinner_roll', 'Dinner roll', 'core', 'grain', { allergens: ['gluten'] }),
  item('breadcrumb', 'Breadcrumb', 'secondary', 'grain', {
    allergens: ['gluten'],
    aliases: ['bread crumb', 'panko'],
  }),
  item('cracker', 'Cracker', 'secondary', 'grain', { allergens: ['gluten'] }),
  item('crouton', 'Crouton', 'secondary', 'grain', { allergens: ['gluten'] }),
  item('oat', 'Oat', 'core', 'grain', { aliases: ['rolled oat', 'oatmeal'] }),
  item('quinoa', 'Quinoa', 'core', 'grain'),
  item('couscous', 'Couscous', 'core', 'grain', { allergens: ['gluten'] }),
  item('barley', 'Barley', 'core', 'grain', { allergens: ['gluten'] }),
  item('bulgur', 'Bulgur', 'core', 'grain', { allergens: ['gluten'] }),
  item('polenta', 'Polenta', 'core', 'grain', { aliases: ['cornmeal'] }),
  item('grits', 'Grits', 'core', 'grain'),
  item('pie_crust', 'Pie crust', 'secondary', 'baking', { allergens: ['gluten'] }),
  item('puff_pastry', 'Puff pastry', 'secondary', 'baking', {
    allergens: ['gluten', 'dairy'],
    diets: VEGAN_ONLY,
  }),
  item('stuffing', 'Stuffing', 'secondary', 'grain', { allergens: ['gluten'] }),
  item('biscuit', 'Biscuit', 'secondary', 'baking', { allergens: ['gluten'] }),
  item('cornbread', 'Cornbread', 'secondary', 'baking', { allergens: ['gluten'] }),
  item('almond_flour', 'Almond flour', 'secondary', 'baking', { allergens: ['tree_nuts'] }),
  item('coconut_flour', 'Coconut flour', 'secondary', 'baking', { allergens: ['tree_nuts'] }),

  item('bean', 'Bean', 'core', 'legume'),
  item('black_bean', 'Black bean', 'core', 'legume', { parent: 'bean' }),
  item('kidney_bean', 'Kidney bean', 'core', 'legume', { parent: 'bean' }),
  item('pinto_bean', 'Pinto bean', 'core', 'legume', { parent: 'bean' }),
  item('navy_bean', 'Navy bean', 'core', 'legume', { parent: 'bean' }),
  item('cannellini_bean', 'Cannellini bean', 'core', 'legume', { parent: 'bean', aliases: ['white bean'] }),
  item('lima_bean', 'Lima bean', 'core', 'legume', { parent: 'bean' }),
  item('great_northern_bean', 'Great northern bean', 'core', 'legume', { parent: 'bean' }),
  item('lentil', 'Lentil', 'core', 'legume', { aliases: ['red lentil', 'green lentil', 'brown lentil'] }),
  item('chickpea', 'Chickpea', 'core', 'legume', { aliases: ['garbanzo', 'garbanzo bean'] }),
  item('split_pea', 'Split pea', 'core', 'legume'),
  item('black_eyed_pea', 'Black eyed pea', 'core', 'legume'),
  item('refried_bean', 'Refried beans', 'core', 'legume', { parent: 'bean' }),

  item('soy_sauce', 'Soy sauce', 'secondary', 'condiment', {
    allergens: ['soy', 'gluten'],
    aliases: ['soya sauce'],
  }),
  item('worcestershire_sauce', 'Worcestershire sauce', 'secondary', 'condiment', {
    allergens: ['fish'],
    diets: SEAFOOD,
    aliases: ['worcestershire'],
  }),
  item('fish_sauce', 'Fish sauce', 'secondary', 'condiment', { allergens: ['fish'], diets: SEAFOOD }),
  item('oyster_sauce', 'Oyster sauce', 'secondary', 'condiment', {
    allergens: ['shellfish', 'molluscs'],
    diets: SEAFOOD,
  }),
  item('hoisin', 'Hoisin sauce', 'secondary', 'condiment', { allergens: ['soy', 'gluten'], aliases: ['hoisin'] }),
  item('mayonnaise', 'Mayonnaise', 'secondary', 'condiment', {
    allergens: ['eggs'],
    diets: VEGAN_ONLY,
    aliases: ['mayo'],
  }),
  item('ketchup', 'Ketchup', 'secondary', 'condiment'),
  item('mustard', 'Mustard', 'secondary', 'condiment', {
    allergens: ['mustard'],
    aliases: ['dijon mustard', 'yellow mustard'],
  }),
  item('hot_sauce', 'Hot sauce', 'secondary', 'condiment'),
  item('sriracha', 'Sriracha', 'secondary', 'condiment'),
  item('bbq_sauce', 'Barbecue sauce', 'secondary', 'condiment', { aliases: ['bbq sauce'] }),
  item('pesto', 'Pesto', 'secondary', 'condiment', {
    allergens: ['tree_nuts', 'dairy'],
    diets: VEGAN_ONLY,
    aliases: ['basil pesto'],
  }),
  item('caesar_dressing', 'Caesar dressing', 'secondary', 'condiment', {
    allergens: ['fish', 'eggs', 'dairy'],
    diets: SEAFOOD,
  }),
  item('ranch_dressing', 'Ranch dressing', 'secondary', 'condiment', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('italian_dressing', 'Italian dressing', 'secondary', 'condiment'),
  item('tahini', 'Tahini', 'secondary', 'condiment', { allergens: ['sesame'] }),
  item('miso', 'Miso', 'secondary', 'condiment', { allergens: ['soy'] }),
  item('salsa', 'Salsa', 'secondary', 'condiment'),
  item('alfredo_sauce', 'Alfredo sauce', 'secondary', 'condiment', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('marinara', 'Marinara', 'secondary', 'condiment', { parent: 'tomato' }),
  item('cream_of_mushroom_soup', 'Cream of mushroom soup', 'secondary', 'condiment', {
    allergens: ['dairy', 'gluten'],
    diets: VEGAN_ONLY,
  }),
  item('cream_of_chicken_soup', 'Cream of chicken soup', 'secondary', 'condiment', {
    allergens: ['dairy', 'gluten'],
    diets: ['vegetarian', 'vegan', 'pescatarian'],
  }),
  item('coconut_milk', 'Coconut milk', 'secondary', 'liquid', { allergens: ['tree_nuts'] }),
  item('coconut_cream', 'Coconut cream', 'secondary', 'liquid', { allergens: ['tree_nuts'] }),
  item('almond_milk', 'Almond milk', 'secondary', 'liquid', { allergens: ['tree_nuts'] }),
  item('soy_milk', 'Soy milk', 'secondary', 'liquid', { allergens: ['soy'] }),
  item('oat_milk', 'Oat milk', 'secondary', 'liquid'),
  item('peanut_butter', 'Peanut butter', 'secondary', 'condiment', { allergens: ['peanuts'] }),
  item('almond_butter', 'Almond butter', 'secondary', 'condiment', { allergens: ['tree_nuts'] }),
  item('maple_syrup', 'Maple syrup', 'secondary', 'sweetener'),
  item('molasses', 'Molasses', 'secondary', 'sweetener'),
  item('corn_syrup', 'Corn syrup', 'secondary', 'sweetener'),
  item('wine', 'Wine', 'secondary', 'liquid', {
    allergens: ['sulfites'],
    aliases: ['red wine', 'white wine', 'dry white wine', 'dry red wine', 'cooking wine'],
  }),
  item('beer', 'Beer', 'secondary', 'liquid', { allergens: ['gluten'] }),
  item('mirin', 'Mirin', 'secondary', 'liquid', { allergens: ['sulfites'] }),
  item('sake', 'Sake', 'secondary', 'liquid', { allergens: ['sulfites'] }),
  item('sherry', 'Sherry', 'secondary', 'liquid', { allergens: ['sulfites'], parent: 'wine' }),
  item('teriyaki_sauce', 'Teriyaki sauce', 'secondary', 'condiment', { allergens: ['soy', 'gluten'] }),
  item('honey_mustard', 'Honey mustard', 'secondary', 'condiment', { allergens: ['mustard'], diets: VEGAN_ONLY }),
  item('hummus', 'Hummus', 'secondary', 'condiment', { allergens: ['sesame'] }),
  item('enchilada_sauce', 'Enchilada sauce', 'secondary', 'condiment'),
  item('caper', 'Caper', 'secondary', 'condiment'),
  item('nori', 'Nori', 'secondary', 'produce'),
  item('gochujang', 'Gochujang', 'secondary', 'condiment', { allergens: ['soy'] }),
  item('cocoa_powder', 'Cocoa powder', 'secondary', 'baking', { aliases: ['unsweetened cocoa'] }),
  item('chocolate_chip', 'Chocolate chip', 'secondary', 'baking', { allergens: ['dairy'], diets: VEGAN_ONLY }),
  item('unsweetened_chocolate', 'Unsweetened chocolate', 'secondary', 'baking'),
  item('baking_powder', 'Baking powder', 'secondary', 'baking'),
  item('baking_soda', 'Baking soda', 'secondary', 'baking'),
  item('yeast', 'Yeast', 'secondary', 'baking', { aliases: ['active dry yeast', 'instant yeast'] }),
  item('cornstarch', 'Cornstarch', 'secondary', 'baking', { aliases: ['corn starch'] }),
  item('gelatin', 'Gelatin', 'secondary', 'baking', { diets: MEAT }),
  item('shortening', 'Shortening', 'staple', 'oil'),
  item('jam', 'Jam', 'secondary', 'sweetener'),
  item('peanut', 'Peanut', 'secondary', 'nut', { allergens: ['peanuts'] }),
  item('almond', 'Almond', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('walnut', 'Walnut', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('pecan', 'Pecan', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('cashew', 'Cashew', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('pistachio', 'Pistachio', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('hazelnut', 'Hazelnut', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('pine_nut', 'Pine nut', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('macadamia', 'Macadamia', 'secondary', 'nut', { allergens: ['tree_nuts'] }),
  item('sunflower_seed', 'Sunflower seed', 'secondary', 'nut'),
  item('pumpkin_seed', 'Pumpkin seed', 'secondary', 'nut'),
  item('chia_seed', 'Chia seed', 'secondary', 'nut'),
  item('flax_seed', 'Flax seed', 'secondary', 'nut'),
];

function assertHierarchy(seed: readonly SeedIngredient[]): void {
  const index = new Map(seed.map((entry, position) => [entry.slug, position]));
  for (const entry of seed) {
    if (!entry.parentSlug) continue;
    const parentAt = index.get(entry.parentSlug);
    if (parentAt == null) throw new Error(`missing parent ${entry.parentSlug}`);
    if (!(parentAt < index.get(entry.slug)!)) throw new Error(`parent ${entry.parentSlug} is after ${entry.slug}`);
    if (seed[parentAt].parentSlug) {
      throw new Error(`parent ${entry.parentSlug} is not a root`);
    }
    const seen = new Set<string>();
    let cursor: string | null = entry.slug;
    while (cursor) {
      if (seen.has(cursor)) throw new Error(`cycle at ${entry.slug}`);
      seen.add(cursor);
      cursor = seed[index.get(cursor)!].parentSlug;
    }
  }
}

export const INGREDIENT_SEED: readonly SeedIngredient[] = buildSeed(RAW);
assertHierarchy(INGREDIENT_SEED);
