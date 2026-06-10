import { useMutation } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import { getSupabase } from '@/shared/api/supabase';

export type RecipeIngredient = {
  name: string;
  amount: number;
  unit: string;
  from_pantry?: boolean;
};

export type MealRecipe = {
  id?: string;
  title: string;
  minutes?: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  nutrition_disclaimer: string;
  cached?: boolean;
};

type GenerateInput = {
  ingredients: string[];
  cravings?: string;
  preferences?: Record<string, unknown>;
};

export function useGenerateSuggestion() {
  return useMutation({
    mutationFn: async (input: GenerateInput): Promise<MealRecipe> => {
      const sb = getSupabase();
      const idempotencyKey = Crypto.randomUUID();

      const { data, error } = await sb.functions.invoke('ai-meal-proxy', {
        body: {
          ingredients: input.ingredients,
          cravings: input.cravings ?? '',
          preferences: input.preferences ?? {},
        },
        headers: { 'x-idempotency-key': idempotencyKey },
      });

      if (error) {
        const message =
          typeof error === 'object' && error !== null && 'message' in error
            ? String((error as { message: string }).message)
            : 'Failed to generate suggestion';
        throw new Error(message);
      }

      if (data?.error) {
        throw new Error(String(data.error));
      }

      return data as MealRecipe;
    },
  });
}
