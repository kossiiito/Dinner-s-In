import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { bg } from '@/shared/i18n/strings';
import { spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { Card } from '@/shared/ui/Card';
import { Screen } from '@/shared/ui/Screen';
import { AppText } from '@/shared/ui/AppText';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = NativeStackScreenProps<MoreStackParamList, 'Favorites'>;

export function FavoritesScreen(_props: Props) {
  const { palette } = useAppTheme();
  const { favorites, userId, isLoading, removeFavorite } = useFavorites();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <Screen scroll>
      <View style={styles.pad}>
        <AppText variant="muted">{bg.favorites.subtitle}</AppText>
        {!userId ? <AppText style={{ color: palette.danger }}>{bg.favorites.signIn}</AppText> : null}

        {isLoading ? (
          <Card>
            <Skeleton height={24} />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : null}

        {!isLoading && favorites.length === 0 ? (
          <Card style={styles.empty}>
            <AppText style={{ fontSize: 48, textAlign: 'center' }}>❤️</AppText>
            <AppText variant="subtitle" style={{ textAlign: 'center' }}>{bg.favorites.empty}</AppText>
            <AppText variant="muted" style={{ textAlign: 'center' }}>{bg.favorites.emptySub}</AppText>
          </Card>
        ) : null}

        {favorites.map((recipe) => (
          <Card key={recipe.favoriteId}>
            <Pressable onPress={() => setExpandedId(expandedId === recipe.favoriteId ? null : recipe.favoriteId)}>
              <View style={styles.header}>
                <AppText variant="subtitle" style={{ flex: 1 }}>{recipe.title}</AppText>
                <Pressable onPress={() => void removeFavorite(recipe.recipeId)}>
                  <AppText style={{ color: palette.danger }}>✕</AppText>
                </Pressable>
              </View>
              {recipe.minutes != null ? (
                <AppText variant="muted">⏱ {recipe.minutes} {bg.common.min}</AppText>
              ) : null}
            </Pressable>

            {expandedId === recipe.favoriteId ? (
              <>
                <AppText variant="label" style={styles.section}>{bg.suggestions.ingredients}</AppText>
                {recipe.ingredients.map((ing, idx) => (
                  <AppText key={idx} variant="muted">
                    • {ing.amount} {ing.unit} {ing.name}
                  </AppText>
                ))}
                <AppText variant="label" style={styles.section}>{bg.suggestions.steps}</AppText>
                {recipe.steps.map((step, idx) => (
                  <AppText key={idx} variant="muted">{idx + 1}. {step}</AppText>
                ))}
                <AppText variant="caption" style={styles.disclaimer}>
                  {recipe.nutrition_disclaimer || NUTRITION_DISCLAIMER}
                </AppText>
              </>
            ) : null}
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { padding: spacing.lg, gap: spacing.md },
  empty: { alignItems: 'center', gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  section: { marginTop: spacing.md },
  disclaimer: { marginTop: spacing.md },
});
