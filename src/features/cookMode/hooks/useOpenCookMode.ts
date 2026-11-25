import { CommonActions, type NavigationAction } from '@react-navigation/native';
import { useCallback } from 'react';

import type { CookModeParams, CookModeRecipe } from '@/features/cookMode/types';
import { isRecipeSafeForRestrictions } from '@/features/safety/allergenValidator';
import { useActiveAllergenRestrictions } from '@/features/safety/useActiveAllergenRestrictions';
import { track } from '@/shared/analytics/analytics';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

type Navigation = { dispatch: (action: NavigationAction) => void };

/**
 * Opens cook mode only for a recipe the allergen gate allows, with the same block copy as cook mode's Done.
 * Takes the calling screen's navigation; the navigate action bubbles up from a tab or nested stack to the root.
 */
export function useOpenCookMode(navigation: Navigation) {
  const { restrictions, ready } = useActiveAllergenRestrictions();

  return useCallback(
    (recipe: CookModeRecipe, sessionId: string | null = null) => {
      if (!ready || !isRecipeSafeForRestrictions(recipe, restrictions)) {
        showAppDialog({
          title: bg.suggestions.allergenWarningTitle,
          message: ready ? bg.suggestions.allergenWarningBody : bg.suggestions.restrictionsNotReady,
        });
        return;
      }
      // Copy only the fields cook mode uses, so callers' extra recipe data stays out of route state.
      const snapshot: CookModeRecipe = {
        id: recipe.id,
        title: recipe.title,
        servings: recipe.servings,
        nutrition_per_100g: recipe.nutrition_per_100g,
        steps: recipe.steps,
        ingredients: recipe.ingredients,
        poolRecipeId: recipe.poolRecipeId,
      };
      const params: CookModeParams = { recipe: snapshot, sessionId };
      navigation.dispatch(CommonActions.navigate({ name: 'CookMode', params }));
      track({ name: 'cooking_started', props: {} });
    },
    [navigation, ready, restrictions],
  );
}
