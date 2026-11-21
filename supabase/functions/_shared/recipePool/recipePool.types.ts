export type RecipePoolId = string & { readonly __brand: 'RecipePoolId' };
export type IngredientSlug = string & { readonly __brand: 'IngredientSlug' };

export const RECIPE_POOL_STATUSES = [
  'draft',
  'private',
  'probation',
  'verified',
  'suppressed',
  'archived',
  'blocked',
] as const;
export const INGREDIENT_ROLES = ['core', 'secondary', 'aromatic', 'staple', 'spice'] as const;
export const ALLERGEN_GROUPS = [
  'peanuts',
  'tree_nuts',
  'gluten',
  'dairy',
  'eggs',
  'fish',
  'shellfish',
  'soy',
  'sesame',
  'celery',
  'mustard',
  'sulfites',
  'lupin',
  'molluscs',
] as const;
export const DIET_TAGS = [
  'vegetarian',
  'vegan',
  'pescatarian',
  'keto',
  'high_protein',
  'gluten_free',
] as const;
export const INTERACTION_EVENTS = [
  'impression',
  'opened',
  'started_cooking',
  'cooked',
  'favorited',
  'skipped',
  'disliked',
  'reported',
] as const;

export type RecipePoolStatus = (typeof RECIPE_POOL_STATUSES)[number];
export type RecipeSource = 'seed' | 'ai_generated';
export type IngredientRole = (typeof INGREDIENT_ROLES)[number];
export type MetricUnit = 'g' | 'ml' | 'piece';
export type UsDisplayHint = 'cup' | 'tbsp' | 'tsp' | 'fl_oz' | 'oz' | 'lb' | 'piece' | 'pinch';
export type MappingMethod = 'exact' | 'alias' | 'hierarchy' | 'fuzzy' | 'manual' | 'unmapped';
export type AllergenGroup = (typeof ALLERGEN_GROUPS)[number];
export type DietTag = (typeof DIET_TAGS)[number];
export type InteractionEvent = (typeof INTERACTION_EVENTS)[number];
export type PoolPantryMode = 'pantry_only' | 'mainly_pantry' | 'shopping_trip';
export type PrivacyReason = 'custom_text' | 'child_profile' | 'family_share' | 'low_confidence_mapping';
export type ReportReason = 'allergen' | 'unsafe' | 'wrong' | 'offensive' | 'other';

export interface IngredientRow {
  slug: IngredientSlug;
  display_name: string;
  parent_slug: IngredientSlug | null;
  family_slug: IngredientSlug;
  depth: number;
  category: string;
  default_role: IngredientRole;
  allergen_groups: AllergenGroup[];
  diet_conflicts: DietTag[];
  density_g_per_ml: number | null;
  grams_per_piece: number | null;
  is_active: boolean;
}

export interface IngredientAliasRow {
  id: number;
  alias: string;
  ingredient_slug: IngredientSlug;
  locale: string;
  confidence: number;
  source: 'curated' | 'seed_import' | 'reviewed_auto';
}

export interface RecipePoolRow {
  id: RecipePoolId;
  lineage_id: string;
  version: number;
  parent_version_id: RecipePoolId | null;
  status: RecipePoolStatus;
  source: RecipeSource;
  creator_id: string | null;
  is_private: boolean;
  privacy_reasons: PrivacyReason[];
  locale: string;
  title: string;
  description: string | null;
  steps: string[];
  servings: number;
  total_minutes: number | null;
  cuisine: string | null;
  meal_types: string[];
  nutrition_per_100g: Record<string, number> | null;
  core_slugs: IngredientSlug[];
  core_family_slugs: IngredientSlug[];
  all_ingredient_slugs: IngredientSlug[];
  spice_slugs: IngredientSlug[];
  extra_allergen_groups: AllergenGroup[];
  allergen_groups: AllergenGroup[];
  diet_tags: DietTag[];
  core_count: number;
  content_hash: string;
  generation_key: string | null;
  model: string | null;
  prompt_version: string | null;
  external_source_ref: string | null;
  image_path: string | null;
  status_reason: string | null;
  status_changed_at: string;
  created_at: string;
}

export interface RecipeIngredientRow {
  recipe_id: RecipePoolId;
  position: number;
  raw_text: string;
  display_name: string;
  ingredient_slug: IngredientSlug | null;
  role: IngredientRole;
  amount: number | null;
  unit: MetricUnit | null;
  is_to_taste: boolean;
  is_optional: boolean;
  preparation: string | null;
  us_display_hint: UsDisplayHint | null;
  mapping_method: MappingMethod;
  mapping_confidence: number;
}

export type RecipeIngredientInsert = Omit<RecipeIngredientRow, 'recipe_id'>;

export interface BetaParams {
  readonly alpha: number;
  readonly beta: number;
}

export interface RecipePoolStatsRow extends BetaParams {
  recipe_id: RecipePoolId;
  prior_alpha: number;
  prior_beta: number;
  exposures: number;
  reporters: number;
  posterior_mean: number;
  lower_bound: number;
  refreshed_at: string;
}

export type BetaPrior =
  | ({ kind: 'ai_default' } & BetaParams)
  | ({ kind: 'seed_rating'; rating: number; ratingCount: number } & BetaParams)
  | ({ kind: 'fork_inherited'; parentId: RecipePoolId; discount: number } & BetaParams);

export interface RecommendationSessionRow {
  id: string;
  user_id: string;
  context_hash: string;
  pantry_mode: PoolPantryMode;
  pantry_family_slugs: IngredientSlug[];
  required_diet_tags: DietTag[];
  exploration_eligible: boolean;
  served_recipe_ids: RecipePoolId[];
  served_count: number;
  exploration_count: number;
  algorithm_version: string;
  created_at: string;
  last_served_at: string;
  expires_at: string;
}

export interface UserRecipeInteractionRow {
  id: number;
  user_id: string;
  recipe_id: RecipePoolId;
  session_id: string | null;
  event: InteractionEvent;
  slate_position: number | null;
  was_exploration: boolean;
  client_event_id: string;
  report_reason: ReportReason | null;
  created_at: string;
}

export interface PantryMatchInput {
  pantrySlugs: ReadonlySet<IngredientSlug>;
  pantryFamilySlugs: ReadonlySet<IngredientSlug>;
  spiceRackSlugs: ReadonlySet<IngredientSlug>;
}

export interface PantryMatchResult {
  coverage: number;
  matchedCore: IngredientSlug[];
  familyOnlyCore: IngredientSlug[];
  missingCore: IngredientSlug[];
  missingSecondary: IngredientSlug[];
}

export interface ServeRestrictions {
  allergenGroups: AllergenGroup[];
  freeTextAllergens: string[];
  requiredDietTags: DietTag[];
  excludedSlugs: IngredientSlug[];
  hasFamilyContext: boolean;
}

export interface ExplorationPolicy {
  readonly epsilon: 0.12;
  readonly maxShare: 0.15;
}

export interface PromotionPolicy {
  readonly minExposures: 30;
  readonly suppressMinExposures: 20;
  readonly thetaMin: number;
  readonly z: 1.2816;
  readonly maxReporters: 3;
}

export interface ScoredCandidate {
  recipeId: RecipePoolId;
  status: 'probation' | 'verified';
  theta: number;
  match: PantryMatchResult;
  diversity: number;
  score: number;
}

export type ServeResult =
  | {
      status: 'served';
      sessionId: string;
      wasExploration: boolean;
      recipe: RecipePoolRow;
      ingredients: RecipeIngredientRow[];
    }
  | { status: 'pool_empty'; sessionId: string; reason: 'no_safe_candidates' | 'pantry_too_small' };
