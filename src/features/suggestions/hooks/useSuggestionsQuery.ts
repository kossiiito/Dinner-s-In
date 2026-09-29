import { useMutation } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import {
  formatSupabaseNetworkError,
  getSupabase,
  getSupabaseConfigError,
} from '@/shared/api/supabase';

export type RecipeIngredient = {
  name: string;
  amount: number;
  unit: string;
  from_pantry?: boolean;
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
  /** Dish photo looked up server-side (e.g. Unsplash); omitted when unavailable. */
  image_url?: string;
};

export type ExtraRestrictions = {
  allergies?: string[];
  dislikes?: string[];
  likes?: string[];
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
  ingredients: string[];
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

async function extractEdgeFunctionError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === 'object' && 'error' in data && data.error) {
    return String(data.error);
  }

  if (error && typeof error === 'object') {
    const fnError = error as { message?: string; context?: Response };
    if (fnError.context instanceof Response) {
      try {
        const body = (await fnError.context.clone().json()) as { error?: string };
        if (body.error) return body.error;
      } catch {
        // Response body was not JSON — fall through to generic message.
      }
    }
    if (fnError.message) return fnError.message;
  }

  return 'Failed to generate suggestion';
}

export function useGenerateSuggestion() {
  return useMutation({
    mutationFn: async (input: GenerateInput): Promise<MealRecipe> => {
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
          throw new Error(await extractEdgeFunctionError(error, data));
        }

        if (data?.error) {
          throw new Error(String(data.error));
        }

        return data as MealRecipe;
      } catch (error) {
        throw new Error(formatSupabaseNetworkError(error));
      }
    },
  });
}
