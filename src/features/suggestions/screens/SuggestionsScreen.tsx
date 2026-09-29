import { Ionicons } from '@expo/vector-icons';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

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
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { getUseSoonItems } from '@/features/pantry/utils/useSoonItems';
import { MealPreferencesSelector } from '@/features/preferences/components/MealPreferencesSelector';
import {
  findAllergenViolations,
  mergeAllergenRestrictions,
  recipeTextFields,
} from '@/features/safety/allergenValidator';
import { useShoppingList } from '@/features/shopping/hooks/useShoppingList';
import { NutritionStats } from '@/features/suggestions/components/NutritionStats';
import { PantryModeSelector } from '@/features/suggestions/components/PantryModeSelector';
import { RecipeImage } from '@/features/suggestions/components/RecipeImage';
import {
  PantryMode,
  useGenerateSuggestion,
} from '@/features/suggestions/hooks/useSuggestionsQuery';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { sanitizeDigits } from '@/shared/utils/numericInput';
import { isQuotaExceededError } from '@/shared/utils/quotaErrors';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = BottomTabScreenProps<MainTabParamList, 'Suggestions'>;

export function SuggestionsScreen({ navigation, route }: Props) {
  const { palette } = useAppTheme();
  const { userId } = useAuthSession();
  const pantryItems = usePantryStore((s) => s.items);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const goals = useOnboardingStore((s) => s.goals);
  const mealPreferences = useOnboardingStore((s) => s.mealPreferences);
  const setMealPreferences = useOnboardingStore((s) => s.setMealPreferences);
  const [servingsInput, setServingsInput] = useState('2');
  const [pantryMode, setPantryMode] = useState<PantryMode>(
    route.params?.useSoon ? 'use_soon' : 'mainly_pantry',
  );
  const [expanded, setExpanded] = useState(true);
  const [generatedTitles, setGeneratedTitles] = useState<string[]>([]);
  const generate = useGenerateSuggestion();
  const { isFavorite, addFavorite, removeFavorite, isToggling } = useFavorites();
  const { startCooking, isDeducting } = useStartCooking();
  const { userId: shoppingUserId, addManyItems, isAddingMany } = useShoppingList();

  const { profiles: familyProfiles } = useHouseholdProfiles();
  const activeProfileIds = useFamilySelectionStore((s) => s.activeProfileIds);
  const avatarSelections = useProfileAvatarStore((s) => s.avatars);
  const toggleFamilyProfile = useFamilySelectionStore((s) => s.toggleProfile);
  const activeShareId = useFamilySelectionStore((s) => s.activeShareId);
  const activeProfiles = familyProfiles.filter((p) => activeProfileIds.includes(p.id));
  const { summary: dinnerShareSummary } = useDinnerShare();
  const isDinnerShareHost = Boolean(
    dinnerShareSummary && userId && dinnerShareSummary.share.hostUserId === userId,
  );

  useEffect(() => {
    if (!route.params?.useSoon) return;
    setPantryMode('use_soon');
  }, [route.params?.useSoon]);

  const useSoonItems = useMemo(() => getUseSoonItems(pantryItems), [pantryItems]);

  const allergenRestrictions = useMemo(
    () =>
      mergeAllergenRestrictions(
        allergens,
        activeProfiles.flatMap((p) => p.allergies),
        isDinnerShareHost && activeShareId ? dinnerShareSummary?.merged.allergens : undefined,
      ),
    [activeProfiles, activeShareId, allergens, dinnerShareSummary?.merged.allergens, isDinnerShareHost],
  );

  const allergenViolations = useMemo(() => {
    if (!generate.data || allergenRestrictions.length === 0) return [];
    return findAllergenViolations(recipeTextFields(generate.data), allergenRestrictions);
  }, [allergenRestrictions, generate.data]);

  const isRecipeUnsafe = allergenViolations.length > 0;

  const missingIngredients = useMemo(
    () => (generate.data?.ingredients ?? []).filter((ing) => ing.from_pantry === false),
    [generate.data?.ingredients],
  );

  const isUseSoonMode = pantryMode === 'use_soon';

  const ingredients = isUseSoonMode
    ? useSoonItems.map((i) => i.name)
    : pantryItems.map((i) => i.name);
  const recipeId = generate.data?.id;
  const favorited = isFavorite(recipeId);
  const canGenerate = Boolean(userId) && ingredients.length > 0;
  const parsedServings = Math.min(12, Math.max(1, Number(servingsInput) || 0));
  const generationContextKey = useMemo(
    () =>
      JSON.stringify({
        ingredients,
        dietTags,
        mealPreferences,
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
        activeShareId: isDinnerShareHost ? activeShareId : null,
        sharedRestrictions: isDinnerShareHost ? dinnerShareSummary?.merged : null,
      }),
    [
      activeProfileIds,
      activeProfiles,
      activeShareId,
      allergens,
      dietTags,
      dinnerShareSummary?.merged,
      goals,
      ingredients,
      mealPreferences,
      pantryMode,
      parsedServings,
      isDinnerShareHost,
    ],
  );

  useEffect(() => {
    setGeneratedTitles([]);
  }, [generationContextKey]);

  const goToFamily = () => {
    navigation.navigate('Family', { screen: 'FamilyHub' });
  };

  const handleGenerate = (options?: { forceRefresh?: boolean }) => {
    if (!userId || ingredients.length === 0) return;
    const extraRestrictions =
      activeProfiles.length > 0
        ? {
            allergies: Array.from(new Set(activeProfiles.flatMap((p) => p.allergies))),
            dislikes: Array.from(new Set(activeProfiles.flatMap((p) => p.dislikes))),
            likes: Array.from(new Set(activeProfiles.flatMap((p) => p.likes))),
          }
        : undefined;
    void generate.mutate(
      {
        ingredients,
        preferences: {
          diet: dietTags,
          allergens,
          goals,
          meal_preferences: mealPreferences,
        },
        forceRefresh: options?.forceRefresh ?? false,
        extraRestrictions,
        sharedShareId: isDinnerShareHost ? activeShareId ?? undefined : undefined,
        servings: parsedServings || undefined,
        pantryMode,
        excludedTitles: generatedTitles,
      },
      {
        onSuccess: (recipe) => {
          useGettingStartedStore.getState().markRecipeGenerated();
          setGeneratedTitles((previous) =>
            [...previous, recipe.title.trim()]
              .filter(Boolean)
              .filter((title, index, titles) => titles.indexOf(title) === index)
              .slice(-20),
          );
          void recordFreemiumAction(
            options?.forceRefresh ? 'recipe_regenerate' : 'recipe_generation',
          );
        },
        onError: (err) => {
          if (isQuotaExceededError(err.message)) {
            navigation.getParent()?.navigate('Paywall' as never);
          }
        },
      },
    );
    setExpanded(true);
  };

  const toggleFavorite = async () => {
    if (!recipeId) return;
    if (favorited) await removeFavorite(recipeId);
    else if (generate.data) await addFavorite(recipeId, generate.data);
  };

  const handleAddMissingToShopping = () => {
    if (missingIngredients.length === 0) {
      Alert.alert(bg.shopping.title, bg.suggestions.addMissingEmpty);
      return;
    }
    if (!shoppingUserId) {
      Alert.alert(bg.shopping.title, bg.suggestions.addMissingSignIn);
      return;
    }
    const names = missingIngredients.map((ing) => ing.name);
    void addManyItems(names)
      .then((addedCount) => {
        Alert.alert(
          bg.shopping.title,
          bg.suggestions.addMissingSuccess.replace('{count}', String(addedCount)),
        );
      })
      .catch(() => undefined);
  };

  const errorMsg = generate.error instanceof Error ? generate.error.message : '';
  const isQuotaError = isQuotaExceededError(errorMsg);
  const isAllergenServerError = errorMsg === 'ALLERGEN_VIOLATION';

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <View style={styles.content}>
        <View style={styles.header}>
          <AppText variant="title">{bg.suggestions.title}</AppText>
          <AppText variant="muted">{bg.suggestions.subtitle}</AppText>
        </View>
        {userId && (familyProfiles.length > 0 || activeShareId) ? (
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
            {activeShareId ? (
              <Badge label={bg.family.activeShare} variant="premium" />
            ) : null}
            {activeProfiles.length === 0 && !activeShareId ? (
              <AppText variant="muted">{bg.family.filtersNone}</AppText>
            ) : null}
          </Card>
        ) : null}

        <Card>
          <View style={{ marginTop: spacing.md }}>
            <PantryModeSelector
              value={pantryMode}
              onChange={setPantryMode}
              useSoonDisabled={useSoonItems.length === 0}
            />
          </View>

          <MealPreferencesSelector value={mealPreferences} onChange={setMealPreferences} />

          <View style={styles.dietServingsRow}>
            <Input
              label={bg.suggestions.servings}
              value={servingsInput}
              onChangeText={(text) => setServingsInput(sanitizeDigits(text))}
              placeholder={bg.suggestions.servingsPlaceholder}
              keyboardType="number-pad"
              maxLength={2}
              style={styles.servingsInput}
            />
          </View>

          {!userId ? <AppText style={{ color: palette.danger }}>{bg.suggestions.signIn}</AppText> : null}
          {userId && !isUseSoonMode && pantryItems.length === 0 ? (
            <AppText style={{ color: palette.danger }}>{bg.suggestions.needIngredients}</AppText>
          ) : null}
          {userId && isUseSoonMode && useSoonItems.length === 0 ? (
            <AppText style={{ color: palette.danger }}>{bg.suggestions.useSoonEmpty}</AppText>
          ) : null}

          <PrimaryButton
            title={generate.isPending ? bg.suggestions.generating : bg.suggestions.generate}
            variant="brass"
            loading={generate.isPending}
            disabled={!canGenerate}
            onPress={() => handleGenerate()}
            style={{ marginTop: spacing.md }}
          />

        </Card>

        {generate.isPending ? (
          <Card>
            <Skeleton height={24} style={{ marginBottom: spacing.sm }} />
            <Skeleton height={16} width="60%" />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
            <Skeleton height={16} width="80%" style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}

        {generate.error && !isQuotaError ? (
          <Card>
            <AppText style={{ color: palette.danger }}>
              {isAllergenServerError ? bg.safety.allergenBlocked : errorMsg || bg.common.error}
            </AppText>
          </Card>
        ) : null}

        {generate.data ? (
          <Card>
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
                  title={
                    generate.isPending
                      ? bg.suggestions.regenerating
                      : bg.suggestions.regenerateSafe
                  }
                  variant="ghost"
                  loading={generate.isPending}
                  disabled={!canGenerate}
                  onPress={() => handleGenerate({ forceRefresh: true })}
                  style={{ marginTop: spacing.sm }}
                />
              </View>
            ) : null}

            <RecipeImage uri={generate.data.image_url} />

            <View style={styles.recipeHeader}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <AppText variant="subtitle">{generate.data.title}</AppText>
                <View style={styles.badges}>
                  {generate.data.minutes != null ? <Badge label={`${generate.data.minutes} ${bg.common.min}`} /> : null}
                  {generate.data.servings != null ? <Badge label={`${generate.data.servings} servings`} /> : null}
                  {generate.data.cached ? <Badge label={bg.suggestions.cached} variant="success" /> : null}
                </View>
              </View>
              {recipeId ? (
                <Pressable
                  onPress={() => void toggleFavorite()}
                  disabled={isToggling}
                  hitSlop={12}
                  accessibilityRole="button"
                  accessibilityLabel={favorited ? bg.suggestions.unfavorite : bg.suggestions.favorite}
                  accessibilityState={{ disabled: isToggling, selected: favorited }}
                >
                  <Ionicons
                    name={favorited ? 'heart' : 'heart-outline'}
                    size={28}
                    color={favorited ? palette.danger : palette.textMuted}
                  />
                </Pressable>
              ) : null}
            </View>

            {generate.data.nutrition_per_100g ? (
              <NutritionStats nutrition={generate.data.nutrition_per_100g} style={styles.recipeNutrition} />
            ) : null}

            <Pressable
              onPress={() => setExpanded((v) => !v)}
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
                {generate.data.ingredients.map((ing, idx) => (
                  <AppText key={`${ing.name}-${idx}`} variant="muted">
                    • {ing.amount} {ing.unit} {ing.name}
                    {ing.from_pantry ? ` (${bg.common.fromPantry})` : ''}
                  </AppText>
                ))}
                <AppText variant="label" style={styles.section}>
                  {bg.suggestions.steps}
                </AppText>
                {generate.data.steps.map((step, idx) => (
                  <View key={idx} style={styles.step}>
                    <View style={[styles.stepNum, { backgroundColor: palette.primary }]}>
                      <AppText style={{ color: palette.primaryContrast, fontWeight: '700', fontSize: 13 }}>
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
              {generate.data.nutrition_disclaimer || NUTRITION_DISCLAIMER}
            </AppText>

            {missingIngredients.length > 0 ? (
              <PrimaryButton
                title={bg.suggestions.addMissingToShopping}
                variant="ghost"
                loading={isAddingMany}
                disabled={isAddingMany}
                onPress={handleAddMissingToShopping}
                style={{ marginTop: spacing.md }}
              />
            ) : null}

            <PrimaryButton
              title={bg.suggestions.startCooking}
              variant="primary"
              loading={isDeducting}
              disabled={isDeducting || isRecipeUnsafe}
              onPress={() =>
                startCooking(generate.data!.ingredients, {
                  id: generate.data!.id,
                  title: generate.data!.title,
                  servings: generate.data!.servings,
                  nutrition_per_100g: generate.data!.nutrition_per_100g,
                })
              }
              style={{ marginTop: spacing.md }}
            />
            <PrimaryButton
              title={bg.suggestions.regenerate}
              variant="ghost"
              loading={generate.isPending}
              disabled={!canGenerate}
              onPress={() => handleGenerate({ forceRefresh: true })}
              style={{ marginTop: spacing.sm }}
            />
          </Card>
        ) : null}

        <PremiumCtaCard
          onExplore={() => navigation.getParent()?.navigate('Paywall' as never)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  header: { gap: spacing.xs, marginBottom: spacing.xs },
  dietServingsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, marginTop: spacing.md },
  servingsInput: { width: 88, marginTop: 0 },
  familyHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recipeHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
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
