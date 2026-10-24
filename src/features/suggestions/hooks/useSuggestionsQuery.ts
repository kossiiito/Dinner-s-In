import { useMutation } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import { INSUFFICIENT_PANTRY_MESSAGE } from '@/features/suggestions/utils/pantryViability';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
  readEdgeFunctionErrorMessage,
} from '@/shared/api/supabase';

export type RecipeIngredient = {
  name: string;
  amount: number;
  unit: string;
  from_pantry?: boolean;
  /** Prep state or portion split. Cooking actions stay in steps. Null when the ingredient has none. */
  notes?: string | null;
};

export type NutritionPer100g = {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number;
  sugar_g?: number;
};

/** Legacy dietary keyword values retained for compatible cached/API clients. */
export const RECIPE_KEYWORDS = [
  'high_protein',
  'low_carb',
  'vegan',
  'vegetarian',
  'low_fat',
  'gluten_free',
  'keto',
  'pescatarian',
] as const;
export type RecipeKeyword = (typeof RECIPE_KEYWORDS)[number];

export type MealRecipe = {
  id?: string;
  title: string;
  minutes?: number;
  /** Number of people the recipe serves — requested by the user and echoed/scaled by the AI. */
  servings?: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  nutrition_disclaimer: string;
  /** AI-estimated nutrition per 100g of the finished dish. */
  nutrition_per_100g?: NutritionPer100g;
  cached?: boolean;
  /** Plated-food illustration saved on the recipe. Absent until the user asks for one. */
  illustration_url?: string;
};

export type InsufficientIngredients = {
  status: 'insufficient_ingredients';
  message: string;
  recommended_staples: string[];
};

/** Flat recipe responses from older caches have no status and still count as success. */
export type MealGenerationResult = ({ status: 'success' } & MealRecipe) | InsufficientIngredients;

export function parseMealGenerationResult(data: unknown): MealGenerationResult {
  if (!data || typeof data !== 'object') {
    throw new Error('Failed to generate suggestion');
  }
  const record = data as Record<string, unknown>;
  if (record.status === 'insufficient_ingredients') {
    const staples = Array.isArray(record.recommended_staples)
      ? record.recommended_staples
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 4)
      : [];
    const message =
      typeof record.message === 'string' && record.message.trim()
        ? record.message.trim()
        : INSUFFICIENT_PANTRY_MESSAGE;
    return {
      status: 'insufficient_ingredients',
      message,
      recommended_staples: staples.length > 0 ? staples : ['eggs', 'rice', 'pasta', 'canned beans'],
    };
  }
  return { ...(data as MealRecipe), status: 'success' };
}

export type ExtraRestrictions = {
  allergies?: string[];
  dislikes?: string[];
  likes?: string[];
};

/** Pantry row sent to ai-meal-proxy. A plain string name is still accepted. */
export type PantryIngredientRef = {
  name: string;
  category?: string;
};

/**
 * Governs how strictly a generated recipe should stick to the user's current
 * pantry vs. intentionally suggest a shopping trip. Sent to `ai-meal-proxy`
 * as `pantry_mode` and folded into the server-side cache key so the three
 * modes never share a cached recipe.
 */
export const PANTRY_MODES = ['pantry_only', 'mainly_pantry', 'shopping_trip', 'use_soon'] as const;
export type PantryMode = (typeof PANTRY_MODES)[number];

/** Server-side pantry mode — `use_soon` maps to mainly_pantry with filtered ingredients. */
export type ApiPantryMode = Exclude<PantryMode, 'use_soon'>;

export function toApiPantryMode(mode: PantryMode): ApiPantryMode {
  return mode === 'use_soon' ? 'mainly_pantry' : mode;
}

type GenerateInput = {
  ingredients: Array<string | PantryIngredientRef>;
  preferences?: Record<string, unknown>;
  /** Bypass the server recipe cache to force a brand-new generation (still counts toward quota). */
  forceRefresh?: boolean;
  /** Premium: merged allergies/dislikes/likes from selected child/baby profiles (computed client-side). */
  extraRestrictions?: ExtraRestrictions;
  /** Premium: an active "Share a dinner" session id — server folds in every member's combined restrictions. */
  sharedShareId?: string;
  /** Number of people the recipe should serve (1-12). */
  servings?: number;
  /** Selected dietary keyword chips (e.g. high_protein, vegan). */
  keywords?: RecipeKeyword[];
  /** Required: how strictly to stick to the pantry vs. suggest a shopping trip. */
  pantryMode: PantryMode;
  /** Recipe titles already generated in the current settings context. */
  excludedTitles?: string[];
};

const MEAL_PROXY_ERROR_CODES = new Set([
  'QUOTA_EXCEEDED',
  'TIMEOUT',
  'GENERATION_FAILED',
  'ALLERGEN_VIOLATION',
  'PREFERENCES_UNAVAILABLE',
  'GENERATION_IN_PROGRESS',
]);

function readMealProxyError(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as { code?: unknown; error?: unknown };
  if (typeof record.code === 'string' && MEAL_PROXY_ERROR_CODES.has(record.code.trim())) {
    return record.code.trim();
  }
  if (typeof record.error === 'string' && record.error.trim()) return record.error.trim();
  return null;
}

function extractEdgeFunctionError(error: unknown, data: unknown): Promise<string> {
  return readEdgeFunctionErrorMessage(error, data, 'Failed to generate suggestion');
}

export function useGenerateSuggestion() {
  return useMutation({
    mutationFn: async (input: GenerateInput): Promise<MealGenerationResult> => {
      if (useOnboardingStore.getState().preferencesLoadFailed) {
        throw new Error('PREFERENCES_UNAVAILABLE');
      }
      const configError = getSupabaseConfigError();
      if (configError) throw new Error(configError);

      try {
        const sb = getSupabase();
        const {
          data: { session },
        } = await sb.auth.getSession();
        if (!session?.access_token) {
          throw new Error('Sign in required');
        }

        const idempotencyKey = Crypto.randomUUID();

        const { data, error } = await sb.functions.invoke('ai-meal-proxy', {
          body: {
            ingredients: input.ingredients,
            preferences: input.preferences ?? {},
            forceRefresh: input.forceRefresh ?? false,
            extra_restrictions: input.extraRestrictions ?? {},
            shared_preferences: input.sharedShareId ? { share_id: input.sharedShareId } : {},
            servings: input.servings,
            keywords: input.keywords ?? [],
            pantry_mode: toApiPantryMode(input.pantryMode),
            use_soon_only: input.pantryMode === 'use_soon',
            excluded_titles: input.excludedTitles ?? [],
          },
          headers: { 'x-idempotency-key': idempotencyKey },
        });

        if (error) {
          throw new Error(readMealProxyError(data) ?? (await extractEdgeFunctionError(error, data)));
        }

        const proxyError = readMealProxyError(data);
        if (proxyError) {
          throw new Error(proxyError);
        }

        return parseMealGenerationResult(data);
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
    },
  });
}
