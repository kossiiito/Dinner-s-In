import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AuthScreen } from '@/features/auth/screens/AuthScreen';
import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { FavoritesScreen } from '@/features/favorites/screens/FavoritesScreen';
import { HomeScreen } from '@/features/home/screens/HomeScreen';
import { MoreMenuScreen, SettingsDetailScreen } from '@/features/more/screens/MoreScreen';
import { OnboardingDietScreen } from '@/features/onboarding/screens/OnboardingDietScreen';
import { OnboardingDoneScreen } from '@/features/onboarding/screens/OnboardingDoneScreen';
import { OnboardingGoalsScreen } from '@/features/onboarding/screens/OnboardingGoalsScreen';
import { OnboardingWelcomeScreen } from '@/features/onboarding/screens/OnboardingWelcomeScreen';
import { PantryScreen } from '@/features/pantry/screens/PantryScreen';
import { PlannerScreen } from '@/features/planner/screens/PlannerScreen';
import { PaywallScreen } from '@/features/settings/screens/PaywallScreen';
import { ShoppingScreen } from '@/features/shopping/screens/ShoppingScreen';
import { SuggestionsScreen } from '@/features/suggestions/screens/SuggestionsScreen';
import { bg } from '@/shared/i18n/strings';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

import type { MainTabParamList, MoreStackParamList, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator<MainTabParamList>();
const MoreStack = createNativeStackNavigator<MoreStackParamList>();

function MoreNavigator() {
  const { palette } = useAppTheme();
  return (
    <MoreStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: palette.card },
        headerTintColor: palette.text,
      }}
    >
      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} options={{ title: bg.more.title }} />
      <MoreStack.Screen name="Shopping" component={ShoppingScreen} options={{ title: bg.shopping.title }} />
      <MoreStack.Screen name="Favorites" component={FavoritesScreen} options={{ title: bg.favorites.title }} />
      <MoreStack.Screen name="SettingsDetail" component={SettingsDetailScreen} options={{ title: bg.settings.title }} />
    </MoreStack.Navigator>
  );
}

function MainTabs() {
  const { palette } = useAppTheme();
  return (
    <Tabs.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: palette.card },
        headerTintColor: palette.text,
        tabBarStyle: { backgroundColor: palette.card, borderTopColor: palette.border },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
      }}
    >
      <Tabs.Screen name="Home" component={HomeScreen} options={{ title: bg.tabs.home, tabBarLabel: bg.tabs.home }} />
      <Tabs.Screen name="Pantry" component={PantryScreen} options={{ title: bg.tabs.pantry, tabBarLabel: bg.tabs.pantry }} />
      <Tabs.Screen
        name="Suggestions"
        component={SuggestionsScreen}
        options={{ title: bg.tabs.suggestions, tabBarLabel: bg.tabs.suggestions }}
      />
      <Tabs.Screen name="Planner" component={PlannerScreen} options={{ title: bg.tabs.planner, tabBarLabel: bg.tabs.planner }} />
      <Tabs.Screen name="More" component={MoreNavigator} options={{ headerShown: false, title: bg.tabs.more, tabBarLabel: bg.tabs.more }} />
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  const { navTheme, palette } = useAppTheme();
  const completed = useOnboardingStore((s) => s.completed);
  const { session, isLoading: authLoading } = useAuthSession();

  if (completed && authLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background }}>
        <ActivityIndicator color={palette.primary} />
      </View>
    );
  }

  const needsAuth = completed && !session;

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        key={!completed ? 'onboarding' : needsAuth ? 'auth' : 'main'}
        screenOptions={{ headerShown: true }}
      >
        {!completed ? (
          <>
            <Stack.Screen name="OnboardingWelcome" component={OnboardingWelcomeScreen} options={{ headerShown: false }} />
            <Stack.Screen name="OnboardingGoals" component={OnboardingGoalsScreen} options={{ title: bg.onboarding.goalsTitle }} />
            <Stack.Screen name="OnboardingDiet" component={OnboardingDietScreen} options={{ title: bg.onboarding.dietTitle }} />
            <Stack.Screen name="OnboardingDone" component={OnboardingDoneScreen} options={{ title: bg.onboarding.doneTitle }} />
          </>
        ) : needsAuth ? (
          <Stack.Screen name="Auth" component={AuthScreen} options={{ title: bg.auth.title }} />
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="Paywall"
              component={PaywallScreen}
              options={{ presentation: 'modal', title: bg.paywall.title }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
