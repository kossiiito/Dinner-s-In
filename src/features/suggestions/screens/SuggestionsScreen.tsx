import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { MainTabParamList } from '@/app/navigation/types';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { usePantryStore } from '@/features/pantry/state/pantryStore';
import { useGenerateSuggestion } from '@/features/suggestions/hooks/useSuggestionsQuery';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { bg } from '@/shared/i18n/strings';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Badge } from '@/shared/ui/Badge';
import { Card } from '@/shared/ui/Card';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = BottomTabScreenProps<MainTabParamList, 'Suggestions'>;

export function SuggestionsScreen({ navigation }: Props) {
  const { palette } = useAppTheme();
  const { userId } = useAuthSession();
  const pantryItems = usePantryStore((s) => s.items);
  const dietTags = useOnboardingStore((s) => s.dietTags);
  const allergens = useOnboardingStore((s) => s.allergens);
  const goals = useOnboardingStore((s) => s.goals);
  const [cravings, setCravings] = useState('');
  const [expanded, setExpanded] = useState(true);
  const generate = useGenerateSuggestion();
  const { isFavorite, addFavorite, removeFavorite, isToggling } = useFavorites();

  const ingredients = pantryItems.map((i) => i.name);
  const recipeId = generate.data?.id;
  const favorited = isFavorite(recipeId);

  const handleGenerate = () => {
    if (!userId || ingredients.length === 0) return;
    void generate.mutate({
      ingredients,
      cravings: cravings.trim() || undefined,
      preferences: { diet: dietTags, allergens, goals },
    });
    setExpanded(true);
  };

  const toggleFavorite = async () => {
    if (!recipeId) return;
    if (favorited) await removeFavorite(recipeId);
    else await addFavorite(recipeId);
  };

  const errorMsg = generate.error instanceof Error ? generate.error.message : '';
  const isQuotaError = errorMsg.includes('quota');

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="title">{bg.suggestions.title}</AppText>
        <AppText variant="muted">{bg.suggestions.subtitle}</AppText>

        <Input
          value={cravings}
          onChangeText={setCravings}
          placeholder={bg.suggestions.cravings}
        />

        {!userId ? <AppText style={{ color: palette.danger }}>{bg.suggestions.signIn}</AppText> : null}
        {userId && ingredients.length === 0 ? (
          <AppText style={{ color: palette.danger }}>{bg.suggestions.needIngredients}</AppText>
        ) : null}

        <PrimaryButton
          title={generate.isPending ? bg.suggestions.generating : bg.suggestions.generate}
          icon="🍳"
          loading={generate.isPending}
          disabled={!userId || ingredients.length === 0}
          onPress={handleGenerate}
        />

        {generate.isPending ? (
          <Card>
            <Skeleton height={24} style={{ marginBottom: spacing.sm }} />
            <Skeleton height={16} width="60%" />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
            <Skeleton height={16} width="80%" style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}

        {generate.error ? (
          <Card>
            <AppText style={{ color: palette.danger }}>
              {isQuotaError ? bg.suggestions.quotaExceeded : errorMsg || bg.common.error}
            </AppText>
            {isQuotaError ? (
              <PrimaryButton
                title={bg.suggestions.unlockPremium}
                variant="accent"
                onPress={() => navigation.getParent()?.navigate('Paywall' as never)}
                style={{ marginTop: spacing.sm }}
              />
            ) : null}
          </Card>
        ) : null}

        {generate.data ? (
          <Card elevated>
            <View style={styles.recipeHeader}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <AppText variant="subtitle">{generate.data.title}</AppText>
                <View style={styles.badges}>
                  {generate.data.minutes != null ? (
                    <Badge label={`⏱ ${generate.data.minutes} ${bg.common.min}`} />
                  ) : null}
                  {generate.data.cached ? <Badge label={bg.suggestions.cached} variant="success" /> : null}
                </View>
              </View>
              {recipeId ? (
                <Pressable onPress={() => void toggleFavorite()} disabled={isToggling}>
                  <AppText style={{ fontSize: 28 }}>{favorited ? '❤️' : '🤍'}</AppText>
                </Pressable>
              ) : null}
            </View>

            <Pressable onPress={() => setExpanded((v) => !v)}>
              <AppText variant="label" style={{ color: palette.primary }}>
                {expanded ? bg.suggestions.collapse : bg.suggestions.expand}
              </AppText>
            </Pressable>

            {expanded ? (
              <>
                <AppText variant="label" style={styles.section}>{bg.suggestions.ingredients}</AppText>
                {generate.data.ingredients.map((ing, idx) => (
                  <AppText key={`${ing.name}-${idx}`} variant="muted">
                    • {ing.amount} {ing.unit} {ing.name}
                    {ing.from_pantry ? ` (${bg.common.fromPantry})` : ''}
                  </AppText>
                ))}
                <AppText variant="label" style={styles.section}>{bg.suggestions.steps}</AppText>
                {generate.data.steps.map((step, idx) => (
                  <View key={idx} style={styles.step}>
                    <View style={[styles.stepNum, { backgroundColor: palette.primary }]}>
                      <AppText style={{ color: palette.primaryContrast, fontWeight: '700', fontSize: 13 }}>
                        {idx + 1}
                      </AppText>
                    </View>
                    <AppText variant="muted" style={{ flex: 1 }}>{step}</AppText>
                  </View>
                ))}
              </>
            ) : null}

            <AppText variant="caption" style={styles.disclaimer}>
              {generate.data.nutrition_disclaimer || NUTRITION_DISCLAIMER}
            </AppText>
          </Card>
        ) : null}

        <PrimaryButton
          title={bg.suggestions.unlockPremium}
          variant="ghost"
          icon="👑"
          onPress={() => navigation.getParent()?.navigate('Paywall' as never)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md },
  recipeHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  section: { marginTop: spacing.md },
  step: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm, alignItems: 'flex-start' },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disclaimer: { marginTop: spacing.lg, lineHeight: 18 },
});
