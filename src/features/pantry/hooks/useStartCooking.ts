import { useCallback, useState } from 'react';

import { useNutritionLogs } from '@/features/nutrition/hooks/useNutritionLogs';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { planRecipeDeductions } from '@/features/pantry/utils/deductRecipeIngredients';
import { isRecipeSafeForRestrictions } from '@/features/safety/allergenValidator';
import { useActiveAllergenRestrictions } from '@/features/safety/useActiveAllergenRestrictions';
import type { MealRecipe, RecipeIngredient } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { recordRecipeInteraction } from '@/features/suggestions/services/recipeEvents';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

/** Rough cooked-meal portion used to estimate macros from per-100g nutrition data. */
const ESTIMATED_GRAMS_PER_SERVING = 350;

export type CookRecipeContext = Pick<
  MealRecipe,
  'id' | 'title' | 'servings' | 'nutrition_per_100g' | 'steps' | 'poolRecipeId'
> & {
  sessionId?: string | null;
};

export function useStartCooking() {
  const { updateItemAndSync, removeItemAndSync } = usePantrySyncController();
  const { addFromFavorite, userId: nutritionUserId } = useNutritionLogs();
  const { restrictions, ready } = useActiveAllergenRestrictions();
  const [isDeducting, setIsDeducting] = useState(false);

  const logMealNutrition = useCallback(
    async (recipe: CookRecipeContext | undefined) => {
      if (!nutritionUserId || !recipe?.nutrition_per_100g || !recipe.title) return false;
      try {
        await addFromFavorite({
          recipeId: recipe.id,
          label: recipe.title,
          grams: ESTIMATED_GRAMS_PER_SERVING,
          nutritionPer100g: recipe.nutrition_per_100g,
        });
        void recordFreemiumAction('nutrition_log');
        return true;
      } catch {
        return false;
      }
    },
    [addFromFavorite, nutritionUserId],
  );

  const applyDeductions = useCallback(
    async (ingredients: RecipeIngredient[], recipe?: CookRecipeContext) => {
      const pantryItems = usePantryStore.getState().items;
      const { actions, skipped } = planRecipeDeductions(pantryItems, ingredients);

      if (actions.length === 0) {
        showAppDialog({
          title: bg.suggestions.startCookingTitle,
          message: bg.suggestions.startCookingNothing,
        });
        return;
      }

      for (const action of actions) {
        if (action.action === 'remove') {
          await removeItemAndSync(action.pantryItemId).catch(() => undefined);
        } else {
          await updateItemAndSync(action.pantryItemId, { quantity: action.newQuantity }).catch(
            () => undefined,
          );
        }
      }

      recordRecipeInteraction({
        poolRecipeId: recipe?.poolRecipeId,
        event: 'cooked',
        sessionId: recipe?.sessionId,
      });

      const logged = await logMealNutrition(recipe);
      const mealLoggedSuffix = logged ? `\n\n${bg.suggestions.mealLogged}` : '';

      const deductedNames = actions.map((a) => a.name);
      if (skipped.length > 0) {
        showAppDialog({
          title: bg.suggestions.startCookingTitle,
          message:
            bg.suggestions.startCookingPartial.replace('{names}', skipped.join(', ')) +
            mealLoggedSuffix,
        });
      } else {
        showAppDialog({
          title: bg.suggestions.startCookingTitle,
          message:
            bg.suggestions.startCookingSuccess.replace('{count}', String(deductedNames.length)) +
            mealLoggedSuffix,
        });
      }
      void recordFreemiumAction('start_cooking');
    },
    [logMealNutrition, removeItemAndSync, updateItemAndSync],
  );

  const startCooking = useCallback(
    (ingredients: RecipeIngredient[], recipe?: CookRecipeContext) => {
      const steps = recipe?.steps ?? [];
      const title = recipe?.title ?? '';
      if (ingredients.length === 0 && !title.trim() && steps.length === 0) return;

      const recipeIsSafe = isRecipeSafeForRestrictions(
        { title, ingredients, steps },
        restrictions,
      );
      if (!ready || !recipeIsSafe) {
        showAppDialog({
          title: bg.suggestions.allergenWarningTitle,
          message: ready ? bg.suggestions.allergenWarningBody : bg.suggestions.restrictionsNotReady,
        });
        return;
      }

      if (ingredients.length === 0) return;

      showAppDialog({
        title: bg.suggestions.startCookingTitle,
        message: bg.suggestions.startCookingConfirm,
        actions: [
          { label: bg.pantry.cancel, tone: 'cancel' },
          {
            label: bg.suggestions.startCooking,
            tone: 'primary',
            onPress: () => {
              setIsDeducting(true);
              recordRecipeInteraction({
                poolRecipeId: recipe?.poolRecipeId,
                event: 'started_cooking',
                sessionId: recipe?.sessionId,
              });
              void applyDeductions(ingredients, recipe).finally(() => setIsDeducting(false));
            },
          },
        ],
      });
    },
    [applyDeductions, ready, restrictions],
  );

  return { startCooking, isDeducting };
}
