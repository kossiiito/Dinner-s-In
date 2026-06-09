import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';

import { HomeScreen } from '@/features/home/screens/HomeScreen';
import { OnboardingDietScreen } from '@/features/onboarding/screens/OnboardingDietScreen';
import { OnboardingDoneScreen } from '@/features/onboarding/screens/OnboardingDoneScreen';
import { OnboardingGoalsScreen } from '@/features/onboarding/screens/OnboardingGoalsScreen';
import { OnboardingWelcomeScreen } from '@/features/onboarding/screens/OnboardingWelcomeScreen';
import { PantryScreen } from '@/features/pantry/screens/PantryScreen';
import { PaywallScreen } from '@/features/settings/screens/PaywallScreen';
import { SettingsScreen } from '@/features/settings/screens/SettingsScreen';
import { SuggestionsScreen } from '@/features/suggestions/screens/SuggestionsScreen';
import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { useOnboardingStore } from '@/shared/storage/onboardingStore';

import type { MainTabParamList, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator<MainTabParamList>();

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
      <Tabs.Screen name="Home" component={HomeScreen} options={{ title: 'Home' }} />
      <Tabs.Screen name="Pantry" component={PantryScreen} />
      <Tabs.Screen name="Suggestions" component={SuggestionsScreen} />
      <Tabs.Screen name="Settings" component={SettingsScreen} />
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  const { navTheme } = useAppTheme();
  const completed = useOnboardingStore((s) => s.completed);

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator key={completed ? 'post-onboarding' : 'onboarding'} screenOptions={{ headerShown: true }}>
        {!completed ? (
          <>
            <Stack.Screen name="OnboardingWelcome" component={OnboardingWelcomeScreen} options={{ headerShown: false }} />
            <Stack.Screen name="OnboardingGoals" component={OnboardingGoalsScreen} />
            <Stack.Screen name="OnboardingDiet" component={OnboardingDietScreen} />
            <Stack.Screen name="OnboardingDone" component={OnboardingDoneScreen} options={{ title: 'All set' }} />
          </>
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
            <Stack.Screen
              name="Paywall"
              component={PaywallScreen}
              options={{ presentation: 'modal', title: 'Go Premium' }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
