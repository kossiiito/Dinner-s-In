import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useOpenCookMode } from '@/features/cookMode/hooks/useOpenCookMode';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { useStartCooking } from '@/features/pantry/hooks/useStartCooking';
import { NutritionStats } from '@/features/suggestions/components/NutritionStats';
import { RecipeIllustration } from '@/features/suggestions/components/RecipeIllustration';
import { useIllustrationQuota } from '@/features/suggestions/hooks/useIllustrationQuota';
import { useRecipeIllustration } from '@/features/suggestions/hooks/useRecipeIllustration';
import type { IllustrationPlanTier } from '@/features/suggestions/utils/illustrationQuota';
import { formatIngredientLine } from '@/features/suggestions/utils/formatIngredientLine';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { AppText } from '@/shared/ui/AppText';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = NativeStackScreenProps<MoreStackParamList, 'Favorites'>;

function FavoriteIllustration({
  recipeId,
  savedUrl,
  usageNote,
  onSaved,
  onQuotaExceeded,
}: {
  recipeId: string;
  savedUrl?: string;
  usageNote: string | null;
  onSaved: (url: string) => void;
  onQuotaExceeded: (tier: IllustrationPlanTier) => void;
}) {
  const illustration = useRecipeIllustration(recipeId, savedUrl, onSaved, onQuotaExceeded);
  return (
    <RecipeIllustration
      url={illustration.url}
      loading={illustration.loading}
      error={illustration.error}
      usageNote={usageNote}
      disabled={!recipeId}
      onPress={() => illustration.request('favorite')}
    />
  );
}

export function FavoritesScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const qc = useQueryClient();
  const { favorites, userId, isLoading, removeFavorite } = useFavorites();
  const pictureQuota = useIllustrationQuota(userId);
  const { startCooking, isDeducting } = useStartCooking();
  const openCookMode = useOpenCookMode(navigation);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [cookingId, setCookingId] = useState<string | null>(null);
  const refreshIllustration = () => {
    if (userId) void qc.invalidateQueries({ queryKey: ['favorites', userId] });
  };

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader title={bg.favorites.title} showBack />

      <View style={styles.content}>
        {!userId ? <AppText style={{ color: palette.danger }}>{bg.favorites.signIn}</AppText> : null}

        {isLoading ? (
          <Card>
            <Skeleton height={24} />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}

        {!isLoading && favorites.length === 0 ? (
          <Card style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.primaryMuted }]}>
              <Image
                source={require('../../../../assets/pantry-icons/red_heart.png')}
                style={styles.emptyGlyph}
                resizeMode="contain"
                accessible={false}
                importantForAccessibility="no"
                accessibilityElementsHidden
              />
            </View>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>
              {bg.favorites.empty}
            </AppText>
            <AppText variant="muted" style={{ textAlign: 'center' }}>
              {bg.favorites.emptySub}
            </AppText>
          </Card>
        ) : null}

        {favorites.map((recipe) => (
          <Card key={recipe.favoriteId}>
            <View style={styles.header}>
              <AppText variant="subtitle" style={styles.title}>
                {recipe.title}
              </AppText>
              <Pressable
                onPress={() => void removeFavorite(recipe.recipeId)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={bg.suggestions.unfavorite}
              >
                <Ionicons name="heart-dislike-outline" size={22} color={palette.danger} />
              </Pressable>
            </View>
            <View style={styles.badges}>
              {recipe.minutes != null ? (
                <Badge label={`⏱ ${recipe.minutes} ${bg.common.min}`} />
              ) : null}
              {recipe.servings != null ? <Badge label={`🍽 ${recipe.servings}`} /> : null}
            </View>

            <FavoriteIllustration
              recipeId={recipe.recipeId}
              savedUrl={recipe.illustration_url}
              usageNote={pictureQuota.label}
              onSaved={refreshIllustration}
              onQuotaExceeded={(tier) => {
                if (tier === 'free') navigation.getParent()?.getParent()?.navigate('Paywall' as never);
              }}
            />

            {recipe.nutrition_per_100g ? (
              <NutritionStats nutrition={recipe.nutrition_per_100g} style={styles.section} />
            ) : null}

            <Pressable
              onPress={() =>
                setExpandedId(expandedId === recipe.favoriteId ? null : recipe.favoriteId)
              }
              style={[styles.expandControl, { borderColor: palette.border }]}
              accessibilityRole="button"
              accessibilityLabel={`${recipe.title}: ${
                expandedId === recipe.favoriteId ? bg.suggestions.collapse : bg.suggestions.expand
              }`}
              accessibilityState={{ expanded: expandedId === recipe.favoriteId }}
            >
              <AppText style={{ color: palette.primary, fontWeight: '600' }}>
                {expandedId === recipe.favoriteId ? bg.suggestions.collapse : bg.suggestions.expand}
              </AppText>
              <Ionicons
                name={expandedId === recipe.favoriteId ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={palette.primary}
              />
            </Pressable>

            {expandedId === recipe.favoriteId ? (
              <>
                <AppText variant="label" style={styles.section}>
                  {bg.suggestions.ingredients}
                </AppText>
                {recipe.ingredients.map((ing, idx) => (
                  <AppText key={idx} variant="muted">
                    • {formatIngredientLine(ing)}
                  </AppText>
                ))}
                <AppText variant="label" style={styles.section}>
                  {bg.suggestions.steps}
                </AppText>
                {recipe.steps.map((step, idx) => (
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
                <AppText variant="caption" style={styles.disclaimer}>
                  {recipe.nutrition_disclaimer || NUTRITION_DISCLAIMER}
                </AppText>
              </>
            ) : null}

            <PrimaryButton
              title={bg.cookMode.open}
              accessibilityLabel={`${bg.cookMode.open}: ${recipe.title}`}
              accessibilityHint={bg.cookMode.openHint}
              variant="secondary"
              iconName="restaurant-outline"
              onPress={() => openCookMode(recipe)}
              style={{ marginTop: spacing.md }}
            />
            <PrimaryButton
              title={bg.suggestions.startCooking}
              variant="primary"
              loading={isDeducting && cookingId === recipe.favoriteId}
              disabled={isDeducting}
              onPress={() => {
                setCookingId(recipe.favoriteId);
                startCooking(recipe.ingredients, {
                  id: recipe.id,
                  title: recipe.title,
                  servings: recipe.servings,
                  nutrition_per_100g: recipe.nutrition_per_100g,
                  steps: recipe.steps,
                  poolRecipeId: recipe.poolRecipeId,
                });
              }}
              style={{ marginTop: spacing.md }}
            />
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  empty: { alignItems: 'center', gap: spacing.md },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyGlyph: { width: 48, height: 48 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  title: { flex: 1 },
  expandControl: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginTop: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  section: { marginTop: spacing.md },
  step: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: { marginTop: spacing.md, lineHeight: 18 },
});
