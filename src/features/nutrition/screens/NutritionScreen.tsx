import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { MoreStackParamList } from '@/app/navigation/types';
import { useFavorites } from '@/features/favorites/hooks/useFavorites';
import { useNutritionLogs } from '@/features/nutrition/hooks/useNutritionLogs';
import { useNutritionProfileSync } from '@/features/nutrition/hooks/useNutritionProfileSync';
import type { ActivityLevel, NutritionGoal, NutritionProfileInput, Sex } from '@/features/nutrition/types';
import { NUTRITION_DISCLAIMER } from '@/shared/constants/legal';
import { recordFreemiumAction } from '@/shared/ads/interstitialAds';
import { bg } from '@/shared/i18n/strings';
import { radius, spacing } from '@/shared/theme/spacing';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { sanitizeDecimal, sanitizeDigits } from '@/shared/utils/numericInput';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { Input } from '@/shared/ui/Input';
import { PrimaryButton } from '@/shared/ui/PrimaryButton';
import { Screen } from '@/shared/ui/Screen';
import { ScreenHeader } from '@/shared/ui/ScreenHeader';
import { Skeleton } from '@/shared/ui/Skeleton';

type Props = NativeStackScreenProps<MoreStackParamList, 'Nutrition'>;

const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: 'male', label: bg.nutrition.sexMale },
  { value: 'female', label: bg.nutrition.sexFemale },
];

const GOAL_OPTIONS: { value: NutritionGoal; label: string }[] = [
  { value: 'lose_weight', label: bg.nutrition.goalLose },
  { value: 'maintain', label: bg.nutrition.goalMaintain },
  { value: 'gain_muscle', label: bg.nutrition.goalGain },
];

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', label: bg.nutrition.activitySedentary },
  { value: 'light', label: bg.nutrition.activityLight },
  { value: 'moderate', label: bg.nutrition.activityModerate },
  { value: 'active', label: bg.nutrition.activityActive },
  { value: 'very_active', label: bg.nutrition.activityVeryActive },
];

function ProgressBar({ value, target, color }: { value: number; target: number; color: string }) {
  const { palette } = useAppTheme();
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <View style={[styles.barTrack, { backgroundColor: palette.border }]}>
      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: color }]} />
    </View>
  );
}

export function NutritionScreen(_props: Props) {
  const { palette } = useAppTheme();
  const { profile, targets, userId, isLoading, saveProfile, isSaving, saveSuccess } = useNutritionProfileSync();
  const { favorites } = useFavorites();
  const {
    logs,
    totals,
    isLoading: logsLoading,
    addFromFavorite,
    isAddingFromFavorite,
    addFreeText,
    isAddingFreeText,
    removeLog,
  } = useNutritionLogs();

  const [profileOpen, setProfileOpen] = useState(false);
  const [heightInput, setHeightInput] = useState('');
  const [weightInput, setWeightInput] = useState('');
  const [ageInput, setAgeInput] = useState('');
  const [sex, setSex] = useState<Sex>('female');
  const [goal, setGoal] = useState<NutritionGoal>('maintain');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('moderate');
  const [profileError, setProfileError] = useState<string | null>(null);

  const [gramsInputs, setGramsInputs] = useState<Record<string, string>>({});

  const [foodName, setFoodName] = useState('');
  const [calInput, setCalInput] = useState('');
  const [proteinInput, setProteinInput] = useState('');
  const [carbsInput, setCarbsInput] = useState('');
  const [fatInput, setFatInput] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setHeightInput(String(profile.heightCm));
      setWeightInput(String(profile.weightKg));
      setAgeInput(String(profile.age));
      setSex(profile.sex);
      setGoal(profile.goal);
      setActivityLevel(profile.activityLevel);
    } else if (!isLoading) {
      setProfileOpen(true);
    }
  }, [profile, isLoading]);

  const handleSaveProfile = () => {
    const heightCm = Number(heightInput);
    const weightKg = Number(weightInput);
    const age = Number(ageInput);
    if (!heightCm || !weightKg || !age) {
      setProfileError(bg.nutrition.profileIncomplete);
      return;
    }
    setProfileError(null);
    const input: NutritionProfileInput = { heightCm, weightKg, age, sex, goal, activityLevel };
    void saveProfile(input)
      .then(() => setProfileOpen(false))
      .catch(() => undefined);
  };

  const handleLogFavorite = (favoriteId: string, recipeId: string, label: string, nutritionPer100g: {
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }) => {
    const grams = Number(gramsInputs[favoriteId]);
    if (!grams) return;
    void addFromFavorite({ recipeId, label, grams, nutritionPer100g }).then(() => {
      setGramsInputs((prev) => ({ ...prev, [favoriteId]: '' }));
      void recordFreemiumAction('nutrition_log');
    });
  };

  const handleAddFreeText = () => {
    const label = foodName.trim();
    const calories = Number(calInput);
    if (!label) {
      setEntryError(bg.nutrition.entryNameRequired);
      return;
    }
    if (!calories) {
      setEntryError(bg.nutrition.entryMacrosRequired);
      return;
    }
    setEntryError(null);
    void addFreeText({
      label,
      calories,
      proteinG: Number(proteinInput) || 0,
      carbsG: Number(carbsInput) || 0,
      fatG: Number(fatInput) || 0,
    }).then(() => {
      setFoodName('');
      setCalInput('');
      setProteinInput('');
      setCarbsInput('');
      setFatInput('');
      void recordFreemiumAction('nutrition_log');
    });
  };

  const favoritesWithNutrition = favorites.filter((f) => f.nutrition_per_100g);

  return (
    <Screen scroll padded edges={['top', 'left', 'right']}>
      <ScreenHeader subtitle={bg.nutrition.subtitle} showBack />

      <View style={styles.content}>
        {!userId ? <AppText style={{ color: palette.danger }}>{bg.nutrition.signIn}</AppText> : null}

        {isLoading ? (
          <Card>
            <Skeleton height={24} />
            <Skeleton height={16} style={{ marginTop: spacing.sm }} />
          </Card>
        ) : (
          <Card>
            <Pressable style={styles.rowBetween} onPress={() => setProfileOpen((v) => !v)}>
              <AppText variant="subtitle">{bg.nutrition.profileTitle}</AppText>
              <Ionicons
                name={profileOpen ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={palette.textMuted}
              />
            </Pressable>
            <AppText variant="muted">{bg.nutrition.profileSub}</AppText>

            {profileOpen ? (
              <View style={{ marginTop: spacing.md, gap: spacing.md }}>
                <Input
                  label={bg.nutrition.height}
                  value={heightInput}
                  onChangeText={(t) => setHeightInput(sanitizeDecimal(t))}
                  placeholder={bg.nutrition.heightPlaceholder}
                  keyboardType="decimal-pad"
                />
                <Input
                  label={bg.nutrition.weight}
                  value={weightInput}
                  onChangeText={(t) => setWeightInput(sanitizeDecimal(t))}
                  placeholder={bg.nutrition.weightPlaceholder}
                  keyboardType="decimal-pad"
                />
                <Input
                  label={bg.nutrition.age}
                  value={ageInput}
                  onChangeText={(t) => setAgeInput(sanitizeDigits(t))}
                  placeholder={bg.nutrition.agePlaceholder}
                  keyboardType="number-pad"
                  maxLength={3}
                />

                <View>
                  <AppText variant="label">{bg.nutrition.sex}</AppText>
                  <View style={[styles.badges, { marginTop: spacing.sm }]}>
                    {SEX_OPTIONS.map((opt) => (
                      <Chip
                        key={opt.value}
                        label={opt.label}
                        selected={sex === opt.value}
                        onPress={() => setSex(opt.value)}
                      />
                    ))}
                  </View>
                </View>

                <View>
                  <AppText variant="label">{bg.nutrition.goal}</AppText>
                  <View style={[styles.badges, { marginTop: spacing.sm }]}>
                    {GOAL_OPTIONS.map((opt) => (
                      <Chip
                        key={opt.value}
                        label={opt.label}
                        selected={goal === opt.value}
                        onPress={() => setGoal(opt.value)}
                      />
                    ))}
                  </View>
                </View>

                <View>
                  <AppText variant="label">{bg.nutrition.activity}</AppText>
                  <View style={[styles.badges, { marginTop: spacing.sm }]}>
                    {ACTIVITY_OPTIONS.map((opt) => (
                      <Chip
                        key={opt.value}
                        label={opt.label}
                        selected={activityLevel === opt.value}
                        onPress={() => setActivityLevel(opt.value)}
                      />
                    ))}
                  </View>
                </View>

                {profileError ? <AppText style={{ color: palette.danger }}>{profileError}</AppText> : null}

                <PrimaryButton
                  title={isSaving ? bg.nutrition.savingProfile : saveSuccess ? `✓ ${bg.nutrition.profileSaved}` : bg.nutrition.saveProfile}
                  variant="brass"
                  loading={isSaving}
                  disabled={!userId}
                  onPress={handleSaveProfile}
                />
              </View>
            ) : null}
          </Card>
        )}

        {targets ? (
          <Card>
            <AppText variant="subtitle">{bg.nutrition.targetsTitle}</AppText>
            <View style={[styles.badges, { marginTop: spacing.sm }]}>
              <View style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}>
                <AppText style={{ color: palette.primary, fontWeight: '700', fontSize: 16 }}>
                  {targets.calories}
                </AppText>
                <AppText variant="caption">{bg.suggestions.calories}</AppText>
              </View>
              <View style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}>
                <AppText style={{ color: palette.primary, fontWeight: '700', fontSize: 16 }}>
                  {targets.proteinG}g
                </AppText>
                <AppText variant="caption">{bg.suggestions.protein}</AppText>
              </View>
              <View style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}>
                <AppText style={{ color: palette.primary, fontWeight: '700', fontSize: 16 }}>
                  {targets.carbsG}g
                </AppText>
                <AppText variant="caption">{bg.suggestions.carbs}</AppText>
              </View>
              <View style={[styles.stat, { backgroundColor: palette.cream, borderColor: palette.chipBorder }]}>
                <AppText style={{ color: palette.primary, fontWeight: '700', fontSize: 16 }}>
                  {targets.fatG}g
                </AppText>
                <AppText variant="caption">{bg.suggestions.fat}</AppText>
              </View>
            </View>
          </Card>
        ) : null}

        {targets ? (
          <Card>
            <AppText variant="subtitle">{bg.nutrition.todayTitle}</AppText>
            <View style={{ marginTop: spacing.md, gap: spacing.md }}>
              <View>
                <View style={styles.rowBetween}>
                  <AppText variant="label">{bg.suggestions.calories}</AppText>
                  <AppText variant="muted">
                    {Math.round(totals.calories)} {bg.nutrition.of} {targets.calories}
                  </AppText>
                </View>
                <ProgressBar value={totals.calories} target={targets.calories} color={palette.primary} />
              </View>
              <View>
                <View style={styles.rowBetween}>
                  <AppText variant="label">{bg.suggestions.protein}</AppText>
                  <AppText variant="muted">
                    {Math.round(totals.proteinG)}g {bg.nutrition.of} {targets.proteinG}g
                  </AppText>
                </View>
                <ProgressBar value={totals.proteinG} target={targets.proteinG} color={palette.success} />
              </View>
              <View>
                <View style={styles.rowBetween}>
                  <AppText variant="label">{bg.suggestions.carbs}</AppText>
                  <AppText variant="muted">
                    {Math.round(totals.carbsG)}g {bg.nutrition.of} {targets.carbsG}g
                  </AppText>
                </View>
                <ProgressBar value={totals.carbsG} target={targets.carbsG} color={palette.accent} />
              </View>
              <View>
                <View style={styles.rowBetween}>
                  <AppText variant="label">{bg.suggestions.fat}</AppText>
                  <AppText variant="muted">
                    {Math.round(totals.fatG)}g {bg.nutrition.of} {targets.fatG}g
                  </AppText>
                </View>
                <ProgressBar value={totals.fatG} target={targets.fatG} color={palette.brassMid} />
              </View>
            </View>
          </Card>
        ) : null}

        <Card>
          <AppText variant="subtitle">{bg.nutrition.logFavoriteTitle}</AppText>
          <AppText variant="muted">{bg.nutrition.logFavoriteSub}</AppText>

          {favoritesWithNutrition.length === 0 ? (
            <AppText variant="muted" style={{ marginTop: spacing.sm }}>
              {bg.nutrition.logFavoriteEmpty}
            </AppText>
          ) : (
            <View style={{ marginTop: spacing.md, gap: spacing.md }}>
              {favoritesWithNutrition.map((fav) => (
                <View key={fav.favoriteId} style={styles.favoriteRow}>
                  <AppText style={{ flex: 1 }} numberOfLines={1}>
                    {fav.title}
                  </AppText>
                  <Input
                    value={gramsInputs[fav.favoriteId] ?? ''}
                    onChangeText={(t) =>
                      setGramsInputs((prev) => ({ ...prev, [fav.favoriteId]: sanitizeDigits(t) }))
                    }
                    placeholder={bg.nutrition.gramsPlaceholder}
                    keyboardType="number-pad"
                    style={styles.gramsInput}
                  />
                  <PrimaryButton
                    title={bg.nutrition.logButton}
                    variant="brass"
                    compact
                    loading={isAddingFromFavorite}
                    disabled={!gramsInputs[fav.favoriteId]}
                    onPress={() =>
                      handleLogFavorite(fav.favoriteId, fav.recipeId, fav.title, fav.nutrition_per_100g!)
                    }
                  />
                </View>
              ))}
            </View>
          )}
        </Card>

        <Card>
          <AppText variant="subtitle">{bg.nutrition.logFreeTextTitle}</AppText>
          <AppText variant="muted">{bg.nutrition.logFreeTextSub}</AppText>

          <View style={{ marginTop: spacing.md, gap: spacing.md }}>
            <Input value={foodName} onChangeText={setFoodName} placeholder={bg.nutrition.foodNamePlaceholder} />
            <View style={styles.macroRow}>
              <Input
                value={calInput}
                onChangeText={(t) => setCalInput(sanitizeDigits(t))}
                placeholder={bg.nutrition.caloriesPlaceholder}
                keyboardType="number-pad"
                style={styles.macroInput}
              />
              <Input
                value={proteinInput}
                onChangeText={(t) => setProteinInput(sanitizeDigits(t))}
                placeholder={bg.nutrition.proteinPlaceholder}
                keyboardType="number-pad"
                style={styles.macroInput}
              />
            </View>
            <View style={styles.macroRow}>
              <Input
                value={carbsInput}
                onChangeText={(t) => setCarbsInput(sanitizeDigits(t))}
                placeholder={bg.nutrition.carbsPlaceholder}
                keyboardType="number-pad"
                style={styles.macroInput}
              />
              <Input
                value={fatInput}
                onChangeText={(t) => setFatInput(sanitizeDigits(t))}
                placeholder={bg.nutrition.fatPlaceholder}
                keyboardType="number-pad"
                style={styles.macroInput}
              />
            </View>
            {entryError ? <AppText style={{ color: palette.danger }}>{entryError}</AppText> : null}
            <PrimaryButton
              title={bg.nutrition.addEntry}
              variant="brass"
              loading={isAddingFreeText}
              disabled={!userId}
              onPress={handleAddFreeText}
            />
          </View>
        </Card>

        <Card>
          <AppText variant="subtitle">{bg.nutrition.logListTitle}</AppText>
          {logsLoading ? (
            <Skeleton height={40} style={{ marginTop: spacing.sm }} />
          ) : logs.length === 0 ? (
            <AppText variant="muted" style={{ marginTop: spacing.sm }}>
              {bg.nutrition.logListEmpty}
            </AppText>
          ) : (
            <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
              {logs.map((log) => (
                <View key={log.id} style={[styles.logRow, { borderColor: palette.border }]}>
                  <View style={{ flex: 1 }}>
                    <AppText numberOfLines={1}>{log.label}</AppText>
                    <AppText variant="caption">
                      {log.source === 'favorite' ? bg.nutrition.fromFavorite : bg.nutrition.freeText}
                      {log.grams ? ` · ${log.grams}g` : ''} · {Math.round(log.calories)} kcal · P{Math.round(log.proteinG)}
                      /C{Math.round(log.carbsG)}/F{Math.round(log.fatG)}
                    </AppText>
                  </View>
                  <Pressable onPress={() => void removeLog(log.id)} hitSlop={12}>
                    <Ionicons name="trash-outline" size={20} color={palette.danger} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </Card>

        <AppText variant="caption" style={styles.disclaimer}>
          {NUTRITION_DISCLAIMER}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { marginTop: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: {
    flex: 1,
    minWidth: 70,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  barTrack: {
    height: 8,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: radius.pill,
  },
  favoriteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  gramsInput: { width: 96, minHeight: 44 },
  macroRow: { flexDirection: 'row', gap: spacing.sm },
  macroInput: { flex: 1 },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  disclaimer: { marginTop: spacing.sm, lineHeight: 18, textAlign: 'center' },
});
