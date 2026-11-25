import { useCallback, useRef, useState } from 'react';

import { useNutritionLogs } from '@/features/nutrition/hooks/useNutritionLogs';
import { TYPICAL_PORTION_GRAMS } from '@/features/nutrition/utils/scaleFavoriteNutrition';
import { usePantrySyncController } from '@/features/pantry/hooks/usePantrySync';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import {
  applyPlannedDeductions,
  summarizeCooking,
} from '@/features/pantry/utils/applyDeductions';
import { planRecipeDeductions } from '@/features/pantry/utils/deductRecipeIngredients';
import { isRecipeSafeForRestrictions } from '@/features/safety/allergenValidator';
import { useActiveAllergenRestrictions } from '@/features/safety/useActiveAllergenRestrictions';
import type {
  MealRecipe,
  NutritionPer100g,
  RecipeIngredient,
} from '@/features/suggestions/hooks/useSuggestionsQuery';
import { recordRecipeInteraction } from '@/features/suggestions/services/recipeEvents';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { bg } from '@/shared/i18n/strings';
import { type DialogAction, showAppDialog } from '@/shared/ui/dialog/showAppDialog';

// Cooking a dish is not eating all of it, so nothing is logged unless the user picks a portion.
const PORTION_CHOICES_GRAMS = [200, TYPICAL_PORTION_GRAMS, 500] as const;

export type CookRecipeContext = Pick<
  MealRecipe,
  'id' | 'title' | 'servings' | 'nutrition_per_100g' | 'steps' | 'poolRecipeId'
> & {
  sessionId?: string | null;
};

export type StartCookingOptions = {
  /**
   * Runs when the flow is over: a deduction landed and the meal was recorded as cooked, or nothing in the
   * pantry matched. Not when every deduction failed, so the user can retry.
   */
  onFinished?: () => void;
};

export function useStartCooking() {
  const { updateItemAndSync, removeItemAndSync } = usePantrySyncController();
  const { addFromFavorite, userId: nutritionUserId } = useNutritionLogs();
  const { restrictions, ready } = useActiveAllergenRestrictions();
  const [isDeducting, setIsDeducting] = useState(false);
  // Dialogs queue, so a fast double tap can leave two confirms; only one may deduct at a time.
  const deductingRef = useRef(false);

  const logPortion = useCallback(
    (recipe: CookRecipeContext, nutritionPer100g: NutritionPer100g, grams: number) => {
      addFromFavorite({ recipeId: recipe.id, label: recipe.title, grams, nutritionPer100g })
        .then(() => {
          void recordFreemiumAction('nutrition_log');
          showAppDialog({
            title: bg.nutrition.title,
            message: bg.suggestions.portionLogged.replace('{grams}', String(grams)),
          });
        })
        .catch(() => {
          showAppDialog({ title: bg.common.error });
        });
    },
    [addFromFavorite],
  );

  /** "Log my portion" on the success dialog, only when a log is possible. */
  const portionActions = useCallback(
    (recipe: CookRecipeContext | undefined): DialogAction[] => {
      const nutritionPer100g = recipe?.nutrition_per_100g;
      if (!nutritionUserId || !recipe?.title || !nutritionPer100g) return [];
      const askPortion = () =>
        showAppDialog({
          title: bg.suggestions.portionTitle,
          message: bg.suggestions.portionBody,
          actions: [
            ...PORTION_CHOICES_GRAMS.map((grams): DialogAction => ({
              label: bg.suggestions.portionGrams.replace('{grams}', String(grams)),
              tone: 'neutral',
              onPress: () => logPortion(recipe, nutritionPer100g, grams),
            })),
            { label: bg.common.cancel, tone: 'cancel' },
          ],
        });
      return [
        { label: bg.common.ok, tone: 'primary' },
        { label: bg.suggestions.logPortion, tone: 'neutral', onPress: askPortion },
      ];
    },
    [logPortion, nutritionUserId],
  );

  const applyDeductions = useCallback(
    async (
      ingredients: RecipeIngredient[],
      recipe: CookRecipeContext | undefined,
      options: StartCookingOptions,
    ) => {
      const { onFinished } = options;
      const pantryItems = usePantryStore.getState().items;
      const { actions, skipped } = planRecipeDeductions(pantryItems, ingredients);

      if (actions.length === 0) {
        showAppDialog({ title: bg.cookMode.done, message: bg.suggestions.startCookingNothing });
        onFinished?.();
        return;
      }

      const { applied, failed } = await applyPlannedDeductions(actions, {
        remove: removeItemAndSync,
        update: updateItemAndSync,
      });
      const summary = summarizeCooking({ applied, failed, skipped });

      // Nothing was deducted: leave the meal unrecorded so a retry does not record it twice.
      if (!summary.cooked) {
        showAppDialog({ title: bg.cookMode.done, message: summary.message });
        return;
      }

      recordRecipeInteraction({
        poolRecipeId: recipe?.poolRecipeId,
        event: 'cooked',
        sessionId: recipe?.sessionId,
      });

      showAppDialog({
        title: bg.cookMode.done,
        message: summary.message,
        actions: portionActions(recipe),
      });
      void recordFreemiumAction('start_cooking');
      onFinished?.();
    },
    [portionActions, removeItemAndSync, updateItemAndSync],
  );

  const startCooking = useCallback(
    (ingredients: RecipeIngredient[], recipe?: CookRecipeContext, options?: StartCookingOptions) => {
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
        title: bg.cookMode.finishTitle,
        message: bg.cookMode.finishConfirm,
        actions: [
          { label: bg.pantry.cancel, tone: 'cancel' },
          {
            label: bg.cookMode.finishAction,
            tone: 'primary',
            onPress: () => {
              if (deductingRef.current) return;
              deductingRef.current = true;
              setIsDeducting(true);
              recordRecipeInteraction({
                poolRecipeId: recipe?.poolRecipeId,
                event: 'started_cooking',
                sessionId: recipe?.sessionId,
              });
              void applyDeductions(ingredients, recipe, options ?? {}).finally(() => {
                deductingRef.current = false;
                setIsDeducting(false);
              });
            },
          },
        ],
      });
    },
    [applyDeductions, ready, restrictions],
  );

  return { startCooking, isDeducting };
}
