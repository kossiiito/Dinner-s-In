import { Ionicons } from '@expo/vector-icons';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Pressable, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MainTabParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useDinnerShare } from '@/features/family/state/useDinnerShare';
import { useFamilySelectionStore } from '@/features/family/state/familySelectionStore';
import { useProfileAvatarStore } from '@/features/family/state/profileAvatarStore';
import { useGettingStartedStore } from '@/features/home/state/gettingStartedStore';
import { useHouseholdProfiles } from '@/features/family/state/useHouseholdProfiles';
import { ProfileAvatar } from '@/features/family/components/ProfileAvatar';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { PremiumCtaCard } from '@/features/home/components/PremiumCtaCard';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { useOpenCookMode } from '@/features/cookMode/hooks/useOpenCookMode';
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { getUseSoonItems } from '@/features/pantry/utils/useSoonItems';
import { keywordsForDietTags, mergeMealPreferences } from '@/features/preferences/mergeMealPreferences';
import {
  DEFAULT_SESSION_MEAL_PREFERENCES,
  servingsCountFromHousehold,
  type MealPreferences,
} from '@/features/preferences/mealPreferences';
import { MealPreferencesSelector } from '@/features/preferences/components/MealPreferencesSelector';
import {
  findAllergenViolations,
  recipeTextFields,
} from '@/features/safety/allergenValidator';
import { useActiveAllergenRestrictions } from '@/features/safety/useActiveAllergenRestrictions';
import { readMutationError, useShoppingList } from '@/features/shopping/hooks/useShoppingList';
import { NutritionStats } from '@/features/suggestions/components/NutritionStats';
import { PantryModeSelector } from '@/features/suggestions/components/PantryModeSelector';
import {
  RecipeGenerationButton,
  RecipeGenerationPreview,
} from '@/features/suggestions/components/RecipeGenerationPreview';
import { RecipeIllustration } from '@/features/suggestions/components/RecipeIllustration';
import { ServingsStepper } from '@/features/suggestions/components/ServingsStepper';
import { useRecipeGenerationProgress } from '@/features/suggestions/hooks/useRecipeGenerationProgress';
import { useIllustrationQuota } from '@/features/suggestions/hooks/useIllustrationQuota';
import { useRecipeIllustration } from '@/features/suggestions/hooks/useRecipeIllustration';
import {
  InsufficientIngredients,
  MealRecipe,
  PantryMode,
  PoolEmptyReason,
  useGenerateSuggestion,
  useServePoolRecipe,
} from '@/features/suggestions/hooks/useSuggestionsQuery';
import {
  RECIPE_REPORT_REASONS,
  recordRecipeInteraction,
  type RecipeReportReason,
} from '@/features/suggestions/services/recipeEvents';
import { formatIngredientLine } from '@/features/suggestions/utils/formatIngredientLine';
import { canRequestRecipe } from '@/features/suggestions/utils/generationGate';
import { assessPantryViability } from '@/features/suggestions/utils/pantryViability';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { track } from '@/shared/analytics/analytics';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { isImplicitlyAvailable, spiceLabelsForIds } from '@/shared/constants/spices';
import { bg } from '@/shared/i18n/strings';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { useRefresh } from '@/shared/ui/useRefresh';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen, useScreenTopInset } from '@/shared/ui/Screen';
import {
  FLOATING_TAB_ISLAND_HEIGHT,
  floatingTabBarBottomOffset,
  useFloatingTabBarInset,
} from '@/shared/ui/useFloatingTabBarInset';

type Props = BottomTabScreenProps<MainTabParamList, 'Suggestions'>;

function generationErrorCopy(message: string): string {
  if (message === 'TIMEOUT') return bg.suggestions.generationTimeout;
  if (message === 'GENERATION_FAILED') return bg.suggestions.generationFailed;
  if (message === 'ALLERGEN_VIOLATION') return bg.safety.allergenBlocked;
  if (message === 'PREFERENCES_UNAVAILABLE') return bg.safety.preferencesUnavailable;
  if (isQuotaExceededError(message)) return bg.suggestions.quotaExceeded;
  if (message === 'Sign in required') return bg.suggestions.signIn;
  if (
    message.startsWith('Cannot reach Supabase') ||
    message.startsWith('Supabase is not configured') ||
    message.startsWith('EXPO_PUBLIC_SUPABASE_URL')
  ) {
    return message;
  }
  return bg.common.error;
}

function poolErrorCopy(message: string): { title: string; body?: string } {
  if (
    message.startsWith('Cannot reach Supabase') ||
    message.startsWith('Network request failed') ||
    /failed to fetch/i.test(message)
  ) {
    return { title: bg.suggestions.poolOfflineTitle, body: bg.suggestions.poolOffline };
  }
  if (message.startsWith('Supabase is not configured') || message.startsWith('EXPO_PUBLIC_SUPABASE_URL')) {
    return { title: message };
  }
  if (message === 'POOL_HOURLY_LIMIT') return { title: bg.suggestions.poolHourlyLimit };
  if (isQuotaExceededError(message)) return { title: bg.suggestions.quotaExceeded };
  if (message === 'PREFERENCES_UNAVAILABLE') return { title: bg.safety.preferencesUnavailable };
  if (message === 'Sign in required') return { title: bg.suggestions.signIn };
  return { title: bg.suggestions.poolFailed };
}

const REPORT_LABELS: Record<RecipeReportReason, string> = {
  allergen: bg.suggestions.reportAllergen,
  unsafe: bg.suggestions.reportUnsafe,
  wrong: bg.suggestions.reportWrong,
  offensive: bg.suggestions.reportOffensive,
  other: bg.suggestions.reportOther,
};

type PoolView =
  | { kind: 'idle' }
  | { kind: 'recipe'; recipe: MealRecipe }
  | { kind: 'empty'; reason: PoolEmptyReason };

export function SuggestionsScreen({ navigation, route }: Props) {
  const { palette } = useAppTheme();
  const { userId, isLoading: authLoading } = useAuthSession();
  const pantryItems = usePantryStore((s) => s.items);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const goals = useOnboardingStore((s) => s.goals);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const spiceRack = useOnboardingStore((s) => s.spiceRack);
  const storedServings = mealPreferences.servings?.[0];
  const [sessionPreferences, setSessionPreferences] = useState<MealPreferences>(DEFAULT_SESSION_MEAL_PREFERENCES);
  const servingsTouched = useRef(false);
  const [servingsCount, setServingsCount] = useState(() => servingsCountFromHousehold(storedServings));
  const [pantryMode, setPantryMode] = useState<PantryMode>(
    route.params?.useSoon ? 'use_soon' : 'mainly_pantry',
  );
  const [expanded, setExpanded] = useState(true);
  const [generatedTitles, setGeneratedTitles] = useState<string[]>([]);
  const [pantryBlock, setPantryBlock] = useState<InsufficientIngredients | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [poolClosed, setPoolClosed] = useState(false);
  const [poolView, setPoolView] = useState<PoolView>({ kind: 'idle' });
  const [dislikedId, setDislikedId] = useState<string | null>(null);
  const generate = useGenerateSuggestion();
  const pool = useServePoolRecipe();
  const seenUserId = useRef(userId);
  const serveGeneration = useRef(0);
  const openedFor = useRef<string | null>(null);
  const skippedFor = useRef<string | null>(null);
  const dislikedFor = useRef<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollToNewRecipe = useRef(false);
  const generateResetRef = useRef(generate.reset);
  const poolResetRef = useRef(pool.reset);
  generateResetRef.current = generate.reset;
  poolResetRef.current = pool.reset;
  const { isFavorite, addFavorite, removeFavorite, isToggling } = useFavorites();
  const { startCooking, isDeducting } = useStartCooking();
  const openCookMode = useOpenCookMode(navigation);
  const { userId: shoppingUserId, addManyItems, isAddingMany } = useShoppingList();

  const { profiles: familyProfiles, refetch: refetchProfiles } = useHouseholdProfiles();
  const activeProfileIds = useFamilySelectionStore((s) => s.activeProfileIds);
  const avatarSelections = useProfileAvatarStore((s) => s.avatars);
  const toggleFamilyProfile = useFamilySelectionStore((s) => s.toggleProfile);
  const activeProfiles = familyProfiles.filter((p) => activeProfileIds.includes(p.id));
  const {
    summary: dinnerShareSummary,
    activeShareId: liveShareId,
    refetch: refetchShare,
  } = useDinnerShare();
  // Only re-reads household and guest restrictions. It never asks for a recipe.
  const { refreshControl } = useRefresh(() => Promise.all([refetchProfiles(), refetchShare()]));
  const isDinnerShareHost = Boolean(
    dinnerShareSummary && userId && dinnerShareSummary.share.hostUserId === userId,
  );
  const hostShareId = isDinnerShareHost ? liveShareId : null;

  useEffect(() => {
    if (!route.params?.useSoon) return;
    setPantryMode('use_soon');
  }, [route.params?.useSoon]);

  useEffect(() => {
    if (servingsTouched.current) return;
    setServingsCount(servingsCountFromHousehold(storedServings));
  }, [storedServings]);

  useEffect(() => {
    if (seenUserId.current === userId) return;
    seenUserId.current = userId;
    serveGeneration.current += 1;
    openedFor.current = null;
    skippedFor.current = null;
    dislikedFor.current = null;
    setSessionId(null);
    setPoolClosed(false);
    setPoolView({ kind: 'idle' });
    setDislikedId(null);
    setExpanded(true);
    generateResetRef.current();
    poolResetRef.current();
  }, [userId]);

  const useSoonItems = useMemo(() => getUseSoonItems(pantryItems), [pantryItems]);

  const { restrictions: allergenRestrictions, ready: restrictionsReady } = useActiveAllergenRestrictions();

  const aiRecipe = generate.data?.status === 'success' ? generate.data : undefined;
  const poolEnabled = !poolClosed && aiRecipe?.poolEnabled === true;
  const generatedRecipe = poolView.kind === 'recipe' ? poolView.recipe : poolView.kind === 'empty' ? undefined : aiRecipe;
  const showingPool = poolView.kind === 'recipe' && Boolean(poolView.recipe.poolRecipeId);

  const allergenViolations = useMemo(() => {
    if (!generatedRecipe || allergenRestrictions.length === 0) return [];
    return findAllergenViolations(recipeTextFields(generatedRecipe), allergenRestrictions);
  }, [allergenRestrictions, generatedRecipe]);

  const isRecipeUnsafe = allergenViolations.length > 0;
  const recipeActionsBlocked = !restrictionsReady || isRecipeUnsafe;

  const missingIngredients = useMemo(
    () =>
      (generatedRecipe?.ingredients ?? []).filter(
        (ing) => ing.from_pantry === false && !isImplicitlyAvailable(ing.name, spiceRack),
      ),
    [generatedRecipe, spiceRack],
  );

  const isUseSoonMode = pantryMode === 'use_soon';

  const pantrySource = isUseSoonMode ? useSoonItems : pantryItems;
  const ingredients = pantrySource.map((item) => item.name);
  const pantryIngredients = pantrySource.map((item) =>
    item.category ? { name: item.name, category: item.category } : { name: item.name },
  );
  const recipeId = generatedRecipe?.id;
  const pictureQuota = useIllustrationQuota(userId);
  const illustration = useRecipeIllustration(
    recipeId,
    generatedRecipe?.illustration_url,
    undefined,
    (tier) => {
      if (tier === 'free') navigation.getParent()?.navigate('Paywall' as never);
    },
  );
  const favorited = isFavorite(recipeId);
  const canGenerate = canRequestRecipe({
    userId,
    ingredientCount: ingredients.length,
    restrictionsReady,
  });
  const parsedServings = Math.min(12, Math.max(1, servingsCount));
  const mealPreferencesForGeneration = useMemo(
    () => mergeMealPreferences(mealPreferences, sessionPreferences),
    [mealPreferences, sessionPreferences],
  );
  const generationContextKey = useMemo(
    () =>
      JSON.stringify({
        pantryIngredients,
        dietTags,
        mealPreferences: mealPreferencesForGeneration,
        spiceRack,
        allergens,
        goals,
        pantryMode,
        servings: parsedServings,
        activeProfileIds: [...activeProfileIds].sort(),
        profileRestrictions: activeProfiles.map((profile) => ({
          id: profile.id,
          allergies: profile.allergies,
          dislikes: profile.dislikes,
          likes: profile.likes,
        })),
        activeShareId: hostShareId,
        sharedRestrictions: isDinnerShareHost ? dinnerShareSummary?.merged : null,
      }),
    [
      activeProfileIds,
      activeProfiles,
      hostShareId,
      allergens,
      dietTags,
      dinnerShareSummary?.merged,
      goals,
      pantryIngredients,
      mealPreferencesForGeneration,
      spiceRack,
      pantryMode,
      parsedServings,
      isDinnerShareHost,
    ],
  );

  useEffect(() => {
    setGeneratedTitles([]);
    setPantryBlock(null);
  }, [generationContextKey]);

  const updateServings = (next: number) => {
    const clamped = Math.min(12, Math.max(1, next));
    servingsTouched.current = true;
    setServingsCount(clamped);
  };

  const goToFamily = () => {
    navigation.navigate('Family', { screen: 'FamilyHub' });
  };

  const handleGenerate = (options?: { forceRefresh?: boolean; pantryMode?: PantryMode }) => {
    const mode = options?.pantryMode ?? pantryMode;
    if (!canGenerate) return;
    if (mode === 'pantry_only') {
      const dietForViability = [
        ...dietTags,
        ...(isDinnerShareHost ? dinnerShareSummary?.merged.dietTags ?? [] : []),
      ];
      const assessment = assessPantryViability(ingredients, {
        dietTags: dietForViability,
        allergens: allergenRestrictions,
      });
      if (!assessment.viable) {
        generate.reset();
        setPantryBlock({
          status: 'insufficient_ingredients',
          message: assessment.message,
          recommended_staples: assessment.recommended_staples,
        });
        return;
      }
    }
    setPantryBlock(null);
    const extraRestrictions =
      activeProfiles.length > 0
        ? {
            allergies: Array.from(new Set(activeProfiles.flatMap((p) => p.allergies))),
            dislikes: Array.from(new Set(activeProfiles.flatMap((p) => p.dislikes))),
            likes: Array.from(new Set(activeProfiles.flatMap((p) => p.likes))),
          }
        : undefined;
    const suggestionInput = {
      ingredients: pantryIngredients,
      preferences: {
        diet: dietTags,
        allergens,
        goals,
        meal_preferences: mealPreferencesForGeneration,
        available_spices: spiceLabelsForIds(spiceRack),
      },
      keywords: keywordsForDietTags(dietTags),
      extraRestrictions,
      sharedShareId: hostShareId ?? undefined,
      servings: parsedServings || undefined,
      pantryMode: mode,
      excludedTitles: generatedTitles,
    };
    const requestId = ++serveGeneration.current;
    void generate.mutate(
      { ...suggestionInput, forceRefresh: options?.forceRefresh ?? false },
      {
        onSuccess: (result) => {
          if (serveGeneration.current !== requestId) return;
          if (result.status === 'insufficient_ingredients') {
            setPoolView({ kind: 'idle' });
            setPantryBlock(result);
            return;
          }
          setPoolView({ kind: 'idle' });
          setExpanded(true);
          scrollToNewRecipe.current = true;
          track({ name: 'recipe_generated', props: { source: result.cached ? 'cache' : 'ai' } });
          useGettingStartedStore.getState().markRecipeGenerated();
          setGeneratedTitles((previous) =>
            [...previous, result.title.trim()]
              .filter(Boolean)
              .filter((title, index, titles) => titles.indexOf(title) === index)
              .slice(-20),
          );
          void recordFreemiumAction(
            options?.forceRefresh ? 'recipe_regenerate' : 'recipe_generation',
          );
        },
        onError: (err) => {
          if (serveGeneration.current !== requestId) return;
          if (isQuotaExceededError(err.message)) {
            navigation.getParent()?.navigate('Paywall' as never);
          }
        },
      },
    );
    if (poolView.kind !== 'recipe') setExpanded(true);
  };

  const handleShowAnother = () => {
    if (!canGenerate || pool.isPending) return;
    if (poolView.kind === 'recipe') {
      const poolRecipeId = poolView.recipe.poolRecipeId;
      if (poolRecipeId && openedFor.current !== poolRecipeId && skippedFor.current !== poolRecipeId) {
        skippedFor.current = poolRecipeId;
        recordRecipeInteraction({ poolRecipeId, event: 'skipped', sessionId });
      }
    }
    const extraRestrictions =
      activeProfiles.length > 0
        ? {
            allergies: Array.from(new Set(activeProfiles.flatMap((p) => p.allergies))),
            dislikes: Array.from(new Set(activeProfiles.flatMap((p) => p.dislikes))),
            likes: Array.from(new Set(activeProfiles.flatMap((p) => p.likes))),
          }
        : undefined;
    const requestId = ++serveGeneration.current;
    void pool.mutate(
      {
        ingredients: pantryIngredients,
        preferences: {
          diet: dietTags,
          allergens,
          goals,
          meal_preferences: mealPreferencesForGeneration,
          available_spices: spiceLabelsForIds(spiceRack),
        },
        keywords: keywordsForDietTags(dietTags),
        extraRestrictions,
        sharedShareId: hostShareId ?? undefined,
        servings: parsedServings || undefined,
        pantryMode,
        excludedTitles: generatedTitles,
        sessionId,
      },
      {
        onSuccess: (result) => {
          if (serveGeneration.current !== requestId) return;
          if (result.status === 'pool_disabled') {
            setPoolClosed(true);
            return;
          }
          setSessionId(result.sessionId);
          setPantryBlock(null);
          if (result.status === 'pool_empty') {
            setPoolView({ kind: 'empty', reason: result.reason });
            return;
          }
          setPoolView({ kind: 'recipe', recipe: result.recipe });
          setExpanded(false);
          track({ name: 'recipe_generated', props: { source: 'pool' } });
        },
        onError: (err) => {
          if (serveGeneration.current !== requestId) return;
          if (isQuotaExceededError(err.message)) {
            navigation.getParent()?.navigate('Paywall' as never);
          }
        },
      },
    );
  };

  const toggleDetails = () => {
    const poolRecipeId = poolView.kind === 'recipe' ? poolView.recipe.poolRecipeId : undefined;
    if (!expanded && poolRecipeId && openedFor.current !== poolRecipeId) {
      openedFor.current = poolRecipeId;
      recordRecipeInteraction({ poolRecipeId, event: 'opened', sessionId });
    }
    setExpanded((open) => !open);
  };

  const dislikePoolRecipe = () => {
    if (poolView.kind !== 'recipe') return;
    const poolRecipeId = poolView.recipe.poolRecipeId;
    if (!poolRecipeId || dislikedFor.current === poolRecipeId) return;
    dislikedFor.current = poolRecipeId;
    setDislikedId(poolRecipeId);
    recordRecipeInteraction({ poolRecipeId, event: 'disliked', sessionId });
  };

  const reportPoolRecipe = () => {
    if (poolView.kind !== 'recipe' || !poolView.recipe.poolRecipeId) return;
    const poolRecipeId = poolView.recipe.poolRecipeId;
    showAppDialog({
      title: bg.suggestions.reportRecipe,
      presentation: 'sheet',
      actions: RECIPE_REPORT_REASONS.map((reason) => ({
        label: REPORT_LABELS[reason],
        onPress: () => {
          showAppDialog({
            title: bg.suggestions.reportConfirmTitle,
            message: bg.suggestions.reportConfirmBody,
            actions: [
              { label: bg.common.cancel, tone: 'cancel' },
              {
                label: bg.suggestions.reportSend,
                tone: 'destructive',
                onPress: () => {
                  recordRecipeInteraction({
                    poolRecipeId,
                    event: 'reported',
                    sessionId,
                    reportReason: reason,
                  });
                },
              },
            ],
          });
        },
      })),
    });
  };

  const showRecipeSafetyBlock = () => {
    showAppDialog({
      title: bg.suggestions.allergenWarningTitle,
      message: restrictionsReady ? bg.suggestions.allergenWarningBody : bg.suggestions.restrictionsNotReady,
    });
  };

  const toggleFavorite = async () => {
    if (!recipeId) return;
    if (favorited) {
      await removeFavorite(recipeId);
      return;
    }
    if (recipeActionsBlocked || !generatedRecipe) {
      if (recipeActionsBlocked) showRecipeSafetyBlock();
      return;
    }
    await addFavorite(recipeId, {
      ...generatedRecipe,
      ...(illustration.url ? { illustration_url: illustration.url } : {}),
    });
    recordRecipeInteraction({
      poolRecipeId: generatedRecipe.poolRecipeId,
      event: 'favorited',
      sessionId,
    });
  };

  const reportAddedItems = (names: string[]) => {
    void addManyItems(names)
      .then((addedCount) => {
        showAppDialog({
          title: bg.shopping.title,
          message:
            addedCount === 0
              ? bg.suggestions.addMissingAlreadyThere
              : addedCount === 1
                ? bg.suggestions.addMissingSuccessOne
                : bg.suggestions.addMissingSuccess.replace('{count}', String(addedCount)),
        });
      })
      .catch((error: unknown) => {
        showAppDialog({
          title: bg.shopping.title,
          message: readMutationError(error, bg.common.error),
        });
      });
  };

  const handleAddBasicsToShopping = () => {
    if (!pantryBlock) return;
    if (!shoppingUserId) {
      showAppDialog({ title: bg.shopping.title, message: bg.suggestions.addMissingSignIn });
      return;
    }
    reportAddedItems(pantryBlock.recommended_staples);
  };

  const handleAddMissingToShopping = () => {
    if (recipeActionsBlocked) {
      showRecipeSafetyBlock();
      return;
    }
    if (missingIngredients.length === 0) {
      showAppDialog({ title: bg.shopping.title, message: bg.suggestions.addMissingEmpty });
      return;
    }
    if (!shoppingUserId) {
      showAppDialog({ title: bg.shopping.title, message: bg.suggestions.addMissingSignIn });
      return;
    }
    const names = missingIngredients
      .map((ing) => ing.name)
      .filter((name) => !isImplicitlyAvailable(name, spiceRack));
    if (names.length === 0) {
      showAppDialog({ title: bg.shopping.title, message: bg.suggestions.addMissingEmpty });
      return;
    }
    reportAddedItems(names);
  };

  const poolErrorMessage = pool.error instanceof Error ? pool.error.message : '';
  const poolFailure = pool.isError ? poolErrorCopy(poolErrorMessage) : null;
  const errorMsg = generate.error instanceof Error ? generate.error.message : '';
  const isQuotaError = isQuotaExceededError(errorMsg);
  const generation = useRecipeGenerationProgress(
    generate.isPending
      ? 'pending'
      : generate.isError
        ? 'error'
        : generate.data?.status === 'insufficient_ingredients'
          ? 'insufficient'
          : generate.data?.status === 'success'
            ? 'success'
            : 'idle',
  );

  const insets = useSafeAreaInsets();
  const topInset = useScreenTopInset();
  const tabInset = useFloatingTabBarInset();
  const dockBottom =
    tabInset > 0
      ? floatingTabBarBottomOffset(insets.bottom) + FLOATING_TAB_ISLAND_HEIGHT + spacing.sm
      : insets.bottom + spacing.sm;

  const blockMessage = !userId
    ? authLoading
      ? null
      : bg.suggestions.signIn
    : userId && !isUseSoonMode && pantryItems.length === 0
      ? bg.suggestions.needIngredients
      : userId && isUseSoonMode && useSoonItems.length === 0
        ? bg.suggestions.useSoonEmpty
        : !restrictionsReady
          ? bg.suggestions.restrictionsNotReady
          : null;
  const dockExtra = blockMessage ? 36 : 0;
  // Mirrors the recipe card branch below. The card has its own actions, so the
  // floating button only stays to show a generation in progress.
  const recipeShown =
    poolView.kind !== 'empty' &&
    !pantryBlock &&
    Boolean(generatedRecipe) &&
    (showingPool || generation.revealed);
  const showGenerateButton = !recipeShown || generation.busy;

  // The card mounts after the progress animation, so scroll from its first layout.
  const handleRecipeLayout = (event: LayoutChangeEvent) => {
    if (!scrollToNewRecipe.current) return;
    scrollToNewRecipe.current = false;
    scrollRef.current?.scrollTo({
      y: Math.max(0, event.nativeEvent.layout.y - topInset),
      animated: !generation.reduceMotion,
    });
  };

  return (
    <Screen padded edges={['left', 'right']} statusBarBackground>
      <View style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: topInset,
              paddingBottom: dockBottom + (showGenerateButton ? 56 : 0) + dockExtra + spacing.xl,
            },
          ]}
        >
          {userId && (familyProfiles.length > 0 || hostShareId) ? (
          <Card onPress={goToFamily}>
            <View style={styles.familyHeaderRow}>
              <AppText variant="subtitle">{bg.family.filtersTitle}</AppText>
              <AppText variant="label" style={{ color: palette.primary }}>
                {bg.family.manage}
              </AppText>
            </View>
            {familyProfiles.length > 0 ? (
              <View style={[styles.badges, { marginTop: spacing.sm }]}>
                {familyProfiles.map((profile) => {
                  const selected = activeProfileIds.includes(profile.id);
                  return (
                    <Pressable
                      key={profile.id}
                      onPress={() => toggleFamilyProfile(profile.id)}
                      accessibilityRole="radio"
                      accessibilityLabel={`${profile.displayName}, ${selected ? 'selected' : 'select'}`}
                      accessibilityState={{ selected }}
                      style={styles.profileChoice}
                    >
                      <ProfileAvatar
                        profileId={profile.id}
                        avatarId={avatarSelections[profile.id]}
                        selected={selected}
                        size="small"
                      />
                      <AppText variant="caption" style={{ color: selected ? palette.primary : palette.text }}>
                        {profile.displayName}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {hostShareId ? (
              <Badge label={bg.family.activeShare} variant="premium" />
            ) : null}
          </Card>
        ) : null}

        <PantryModeSelector
          value={pantryMode}
          onChange={setPantryMode}
          useSoonDisabled={useSoonItems.length === 0}
        />

        <MealPreferencesSelector
          layout="generate"
          value={sessionPreferences}
          onChange={setSessionPreferences}
        />

        <ServingsStepper value={servingsCount} onChange={updateServings} />

        {generation.busy ? (
          <RecipeGenerationPreview
            message={generation.message}
            stepIndex={generation.stepIndex}
            reduceMotion={generation.reduceMotion}
          />
        ) : null}

        {generate.error && !isQuotaError ? (
          <Card>
            <AppText style={{ color: palette.danger }}>
              {generationErrorCopy(errorMsg)}
            </AppText>
          </Card>
        ) : null}

        {poolFailure ? (
          <Card>
            <AppText variant="subtitle">{poolFailure.title}</AppText>
            {poolFailure.body ? (
              <AppText variant="muted" style={{ marginTop: spacing.xs }}>
                {poolFailure.body}
              </AppText>
            ) : null}
          </Card>
        ) : null}

        {poolView.kind === 'empty' ? (
          <Card>
            <AppText variant="subtitle">{bg.suggestions.poolEmptyTitle}</AppText>
            <AppText variant="muted" style={{ marginTop: spacing.xs }}>
              {poolView.reason === 'pantry_too_small'
                ? bg.suggestions.poolEmptyPantry
                : bg.suggestions.poolEmptyNone}
            </AppText>
            <PrimaryButton
              title={bg.suggestions.createCustomWithAi}
              variant="secondary"
              disabled={!canGenerate || generation.busy || pool.isPending}
              onPress={() => handleGenerate({ forceRefresh: true })}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        ) : pantryBlock ? (
          <Card>
            <AppText variant="subtitle">{bg.suggestions.insufficientTitle}</AppText>
            <AppText variant="muted" style={{ marginTop: spacing.xs }}>
              {pantryBlock.message}
            </AppText>
            <View style={[styles.badges, { marginTop: spacing.md }]}>
              {pantryBlock.recommended_staples.map((item) => (
                <Badge key={item} label={item} />
              ))}
            </View>
            <PrimaryButton
              title={bg.suggestions.addBasicsToShopping}
              variant="primary"
              loading={isAddingMany}
              disabled={isAddingMany}
              onPress={handleAddBasicsToShopping}
              style={{ marginTop: spacing.md }}
            />
            <PrimaryButton
              title={bg.suggestions.relaxPantryMode}
              variant="secondary"
              disabled={generation.busy || !userId}
              onPress={() => {
                setPantryMode('mainly_pantry');
                handleGenerate({ pantryMode: 'mainly_pantry' });
              }}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        ) : generatedRecipe && (showingPool || generation.revealed) ? (
          <Card testID="generated-recipe" onLayout={handleRecipeLayout}>
            {isRecipeUnsafe ? (
              <View
                style={[
                  styles.allergenWarning,
                  { backgroundColor: `${palette.danger}12`, borderColor: palette.danger },
                ]}
              >
                <AppText variant="subtitle" style={{ color: palette.danger }}>
                  {bg.suggestions.allergenWarningTitle}
                </AppText>
                <AppText variant="muted" style={{ marginTop: spacing.xs }}>
                  {bg.suggestions.allergenWarningBody}
                </AppText>
                <AppText variant="label" style={{ marginTop: spacing.sm }}>
                  {bg.suggestions.allergenViolationsLabel}
                </AppText>
                {allergenViolations.map((violation) => (
                  <AppText key={violation} variant="muted">
                    • {violation}
                  </AppText>
                ))}
                <PrimaryButton
                  title={bg.suggestions.regenerateSafe}
                  variant="ghost"
                  disabled={!canGenerate || generation.busy}
                  onPress={() => handleGenerate({ forceRefresh: true })}
                  style={{ marginTop: spacing.sm }}
                />
              </View>
            ) : null}

            <View style={styles.recipeHeader}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <AppText variant="subtitle">{generatedRecipe.title}</AppText>
                <View style={styles.badges}>
                  {generatedRecipe.minutes != null ? <Badge label={`${generatedRecipe.minutes} ${bg.common.min}`} /> : null}
                  {generatedRecipe.servings != null ? <Badge label={`${generatedRecipe.servings} servings`} /> : null}
                  {generatedRecipe.cached ? <Badge label={bg.suggestions.cached} variant="success" /> : null}
                </View>
              </View>
              {recipeId ? (
                <Pressable
                  onPress={() => void toggleFavorite()}
                  disabled={isToggling || (!favorited && recipeActionsBlocked)}
                  accessibilityRole="button"
                  accessibilityLabel={favorited ? bg.suggestions.unfavorite : bg.suggestions.favorite}
                  accessibilityState={{ disabled: isToggling, selected: favorited }}
                  style={styles.favoriteButton}
                >
                  <Ionicons
                    name={favorited ? 'heart' : 'heart-outline'}
                    size={28}
                    color={favorited ? palette.danger : palette.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>

            <RecipeIllustration
              url={illustration.url}
              loading={illustration.loading}
              error={illustration.error}
              usageNote={pictureQuota.label}
              disabled={!recipeId}
              onPress={() => {
                if (recipeActionsBlocked) {
                  showRecipeSafetyBlock();
                  return;
                }
                illustration.request('recipe');
              }}
            />

            {generatedRecipe.nutrition_per_100g ? (
              <NutritionStats nutrition={generatedRecipe.nutrition_per_100g} style={styles.recipeNutrition} />
            ) : null}

            <Pressable
              onPress={toggleDetails}
              style={styles.expandRow}
              accessibilityRole="button"
              accessibilityLabel={expanded ? bg.suggestions.collapse : bg.suggestions.expand}
              hitSlop={4}
            >
              <AppText variant="label" style={{ color: palette.primary }}>
                {expanded ? bg.suggestions.collapse : bg.suggestions.expand}
              </AppText>
              <Ionicons
                name={expanded ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={palette.primary}
              />
            </Pressable>

            {expanded ? (
              <>
                <AppText variant="label" style={styles.section}>
                  {bg.suggestions.ingredients}
                </AppText>
                {generatedRecipe.ingredients.map((ing, idx) => (
                  <AppText key={`${ing.name}-${idx}`} variant="muted">
                    • {formatIngredientLine(ing)}
                    {ing.from_pantry ? ` (${bg.common.fromPantry})` : ''}
                  </AppText>
                ))}
                <AppText variant="label" style={styles.section}>
                  {bg.suggestions.steps}
                </AppText>
                {generatedRecipe.steps.map((step, idx) => (
                  <View key={idx} style={styles.step}>
                    <View style={[styles.stepNum, { backgroundColor: palette.primary }]}>
                      <AppText variant="captionStrong" style={{ color: palette.primaryContrast }}>
                        {idx + 1}
                      </AppText>
                    </View>
                    <AppText variant="muted" style={{ flex: 1 }}>
                      {step}
                    </AppText>
                  </View>
                ))}
              </>
            ) : null}

            <AppText variant="caption" style={styles.disclaimer}>
              {generatedRecipe.nutrition_disclaimer || NUTRITION_DISCLAIMER}
            </AppText>

            {missingIngredients.length > 0 ? (
              <PrimaryButton
                title={bg.suggestions.addMissingToShopping}
                variant="secondary"
                iconName="cart-outline"
                loading={isAddingMany}
                disabled={isAddingMany || recipeActionsBlocked}
                onPress={handleAddMissingToShopping}
                style={{ marginTop: spacing.md }}
              />
            ) : null}

            <PrimaryButton
              title={bg.cookMode.open}
              accessibilityHint={bg.cookMode.openHint}
              variant="secondary"
              iconName="restaurant-outline"
              disabled={recipeActionsBlocked}
              onPress={() => {
                if (recipeActionsBlocked) {
                  showRecipeSafetyBlock();
                  return;
                }
                openCookMode(generatedRecipe, sessionId);
              }}
              style={{ marginTop: spacing.md }}
            />
            <PrimaryButton
              title={bg.suggestions.startCooking}
              variant="primary"
              loading={isDeducting}
              disabled={isDeducting || recipeActionsBlocked}
              onPress={() =>
                startCooking(generatedRecipe.ingredients, {
                  id: generatedRecipe.id,
                  title: generatedRecipe.title,
                  servings: generatedRecipe.servings,
                  nutrition_per_100g: generatedRecipe.nutrition_per_100g,
                  steps: generatedRecipe.steps,
                  poolRecipeId: generatedRecipe.poolRecipeId,
                  sessionId,
                })
              }
              style={{ marginTop: spacing.md }}
            />
            {poolEnabled ? (
              <>
                <PrimaryButton
                  title={bg.suggestions.showAnother}
                  accessibilityLabel={pool.isPending ? bg.suggestions.poolLoading : bg.suggestions.showAnother}
                  variant="secondary"
                  iconName="refresh-outline"
                  loading={pool.isPending}
                  disabled={!canGenerate || generation.busy}
                  onPress={handleShowAnother}
                  style={{ marginTop: spacing.sm }}
                />
                <PrimaryButton
                  title={bg.suggestions.createCustomWithAi}
                  variant="ghost"
                  disabled={!canGenerate || generation.busy || pool.isPending}
                  onPress={() => handleGenerate({ forceRefresh: true })}
                  style={{ marginTop: spacing.sm }}
                />
                {showingPool ? (
                  <View style={[styles.badges, { marginTop: spacing.sm }]}>
                    <PrimaryButton
                      title={bg.suggestions.notForMe}
                      variant="ghost"
                      compact
                      disabled={dislikedId === generatedRecipe.poolRecipeId}
                      onPress={dislikePoolRecipe}
                    />
                    <PrimaryButton
                      title={bg.suggestions.reportRecipe}
                      variant="ghost"
                      compact
                      onPress={reportPoolRecipe}
                    />
                  </View>
                ) : null}
              </>
            ) : (
              <PrimaryButton
                title={bg.suggestions.regenerate}
                variant="secondary"
                iconName="refresh-outline"
                disabled={!canGenerate || generation.busy}
                onPress={() => handleGenerate({ forceRefresh: true })}
                style={{ marginTop: spacing.sm }}
              />
            )}
          </Card>
        ) : null}

        <PremiumCtaCard
          onExplore={() => navigation.getParent()?.navigate('Paywall' as never)}
        />
        </ScrollView>
        {showGenerateButton || blockMessage ? (
          <View style={[styles.dock, { bottom: dockBottom, backgroundColor: palette.background }]}>
            <LinearGradient
              pointerEvents="none"
              colors={[`${palette.background}00`, palette.background]}
              style={styles.dockFade}
            />
            {blockMessage ? (
              <AppText variant="caption" style={[styles.blockMessage, { color: palette.danger }]}>
                {blockMessage}
              </AppText>
            ) : null}
            {showGenerateButton ? (
              <RecipeGenerationButton
                title={bg.suggestions.generate}
                busyLabel={generation.message}
                busy={generation.busy}
                progress={generation.progress}
                disabled={!canGenerate || generation.busy}
                onPress={() => handleGenerate()}
                style={styles.generateButton}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: spacing.xxl, paddingBottom: spacing.xxxl },
  dock: { position: 'absolute', left: 0, right: 0 },
  dockFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -spacing.xxxl,
    height: spacing.xxxl,
  },
  generateButton: { minHeight: 56 },
  blockMessage: { marginBottom: spacing.sm, textAlign: 'center' },
  familyHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recipeHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  favoriteButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recipeNutrition: { marginTop: spacing.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  profileChoice: { alignItems: 'center', gap: spacing.xs, minWidth: 56, minHeight: 76 },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    minHeight: 44,
  },
  section: { marginTop: spacing.md },
  step: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: { marginTop: spacing.lg, lineHeight: 18 },
  allergenWarning: {
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
});
