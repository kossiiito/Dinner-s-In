import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import { NavigationContainer } from '@react-navigation/native';

import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { Lora_600SemiBold } from '@expo-google-fonts/lora';

import { useFonts } from 'expo-font';

import * as SplashScreen from 'expo-splash-screen';

import React, { useCallback, useEffect } from 'react';



import { AuthScreen } from '@/features/auth/screens/AuthScreen';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';

import { CookModeScreen } from '@/features/cookMode/screens/CookModeScreen';

import { FavoritesScreen } from '@/features/favorites/screens/FavoritesScreen';

import { DinnerShareScreen } from '@/features/family/screens/DinnerShareScreen';

import { FamilyProfilesScreen } from '@/features/family/screens/FamilyProfilesScreen';

import { FamilyScreen } from '@/features/family/screens/FamilyScreen';

import { HomeScreen } from '@/features/home/screens/HomeScreen';

import { MoreMenuScreen, SettingsDetailScreen } from '@/features/more/screens/MoreScreen';

import { OnboardingCookingScreen } from '@/features/onboarding/screens/OnboardingCookingScreen';

import { OnboardingDietScreen } from '@/features/onboarding/screens/OnboardingDietScreen';

import { OnboardingDoneScreen } from '@/features/onboarding/screens/OnboardingDoneScreen';

import { OnboardingGoalsScreen } from '@/features/onboarding/screens/OnboardingGoalsScreen';

import { OnboardingWelcomeScreen } from '@/features/onboarding/screens/OnboardingWelcomeScreen';
import { useAuthenticatedPreferences } from '@/features/preferences/hooks/useAuthenticatedPreferences';

import { PantryScreen } from '@/features/pantry/screens/PantryScreen';

import { NutritionScreen } from '@/features/nutrition/screens/NutritionScreen';

import { ReceiptScanScreen } from '@/features/receipt/screens/ReceiptScanScreen';

import { PaywallScreen } from '@/features/settings/screens/PaywallScreen';

import { ShoppingScreen } from '@/features/shopping/screens/ShoppingScreen';

import { SuggestionsScreen } from '@/features/suggestions/screens/SuggestionsScreen';

import { bg } from '@/shared/i18n/strings';

import { useAppTheme } from '@/shared/theme/ThemeProvider';

import { LoadingScreen } from '@/shared/ui/LoadingScreen';

import { MainTabBar } from './MainTabBar';
import type { FamilyStackParamList, MainTabParamList, MoreStackParamList, RootStackParamList } from './types';
import {
  TabScreenTransition,
  TabTransitionProvider,
  useTabTransitionDirection,
} from './TabScreenTransition';
import { useColdStartSplash } from './useColdStartSplash';



const Stack = createNativeStackNavigator<RootStackParamList>();

const Tabs = createBottomTabNavigator<MainTabParamList>();

const MoreStack = createNativeStackNavigator<MoreStackParamList>();

const FamilyStack = createNativeStackNavigator<FamilyStackParamList>();

function HomeTabScreen(props: BottomTabScreenProps<MainTabParamList, 'Home'>) {
  return <TabScreenTransition><HomeScreen {...props} /></TabScreenTransition>;
}

function PantryTabScreen(props: BottomTabScreenProps<MainTabParamList, 'Pantry'>) {
  return <TabScreenTransition><PantryScreen {...props} /></TabScreenTransition>;
}

function SuggestionsTabScreen(props: BottomTabScreenProps<MainTabParamList, 'Suggestions'>) {
  return <TabScreenTransition><SuggestionsScreen {...props} /></TabScreenTransition>;
}

function MoreNavigator() {

  return (

    <MoreStack.Navigator screenOptions={{ headerShown: false }}>

      <MoreStack.Screen name="MoreMenu" component={MoreMenuScreen} />

      <MoreStack.Screen name="Shopping" component={ShoppingScreen} />

      <MoreStack.Screen name="Favorites" component={FavoritesScreen} />

      <MoreStack.Screen name="SettingsDetail" component={SettingsDetailScreen} />

      <MoreStack.Screen name="Nutrition" component={NutritionScreen} />

    </MoreStack.Navigator>

  );

}



function FamilyNavigator() {

  return (

    <FamilyStack.Navigator screenOptions={{ headerShown: false }}>

      <FamilyStack.Screen name="FamilyHub" component={FamilyScreen} />

      <FamilyStack.Screen name="FamilyProfiles" component={FamilyProfilesScreen} />

      <FamilyStack.Screen name="DinnerShare" component={DinnerShareScreen} />

    </FamilyStack.Navigator>

  );

}

function FamilyTabNavigator() {
  return <TabScreenTransition><FamilyNavigator /></TabScreenTransition>;
}

function MoreTabNavigator() {
  return <TabScreenTransition><MoreNavigator /></TabScreenTransition>;
}



function MainTabs() {
  const markTabPress = useTabTransitionDirection();

  return (
    <Tabs.Navigator
      screenListeners={({ route, navigation: tabNavigation }) => ({
        tabPress: () => {
          const tabOrder = ['Home', 'Pantry', 'Suggestions', 'Family', 'More'] as const;
          const targetIndex = tabOrder.indexOf(route.name);
          if (targetIndex !== tabNavigation.getState().index) markTabPress(targetIndex);
        },
      })}
      tabBar={(props) => <MainTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
    >

      <Tabs.Screen name="Home" component={HomeTabScreen} options={{ title: bg.tabs.home, tabBarLabel: bg.tabs.home }} />

      <Tabs.Screen name="Pantry" component={PantryTabScreen} options={{ title: bg.tabs.pantry, tabBarLabel: bg.tabs.pantry }} />

      <Tabs.Screen

        name="Suggestions"

        component={SuggestionsTabScreen}

        options={{ title: bg.tabs.suggestions, tabBarLabel: bg.tabs.suggestions }}

      />

      <Tabs.Screen name="Family" component={FamilyTabNavigator} options={{ title: bg.tabs.family, tabBarLabel: bg.tabs.family }} />

      <Tabs.Screen name="More" component={MoreTabNavigator} options={{ title: bg.tabs.more, tabBarLabel: bg.tabs.more }} />

    </Tabs.Navigator>

  );

}

function MainTabsWithTransitions() {
  return (
    <TabTransitionProvider>
      <MainTabs />
    </TabTransitionProvider>
  );
}



export function RootNavigator() {

  const { navTheme } = useAppTheme();

  const { session, isLoading: authLoading, isPasswordRecovery } = useAuthSession();
  const { status: preferencesStatus } = useAuthenticatedPreferences();
  const [fontsLoaded, fontError] = useFonts({ Lora_600SemiBold });

  // Real content (onboarding, auth, or main tabs) is only decided once the
  // persisted onboarding flag has loaded and, if onboarding is done, auth has
  // resolved too. A font failure still continues, so a missing face cannot
  // leave the splash up.
  const isReady =
    (fontsLoaded || fontError != null) &&
    !authLoading &&
    (!session ||
      isPasswordRecovery ||
      ['ready', 'needs_onboarding', 'error'].includes(preferencesStatus));

  const { showSplash, onArtworkShown } = useColdStartSplash(isReady);

  const hideNativeSplash = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  const handleArtworkReady = useCallback(() => {
    hideNativeSplash();
    onArtworkShown();
  }, [hideNativeSplash, onArtworkShown]);

  useEffect(() => {
    // Covers the case where the JS splash artwork never reported: the navigator
    // is then the first real frame and has to uncover the native splash. While
    // the artwork is still loading, the native splash must stay up.
    if (!showSplash) {
      hideNativeSplash();
    }
  }, [showSplash, hideNativeSplash]);

  // The native splash on Android 12+ can only be a small centred icon, so hand
  // over to the fullscreen artwork as soon as that artwork has painted rather
  // than sitting on the icon-only frame for the whole bootstrap. Both layers
  // share the same terracotta background, so the swap shows no white flash.
  if (showSplash) {
    return <LoadingScreen onArtworkReady={handleArtworkReady} />;
  }



  const needsAuth = !session || isPasswordRecovery;
  const needsOnboarding = Boolean(session && !isPasswordRecovery && preferencesStatus === 'needs_onboarding');



  return (

    <NavigationContainer theme={navTheme}>

      <Stack.Navigator

        key={needsAuth ? (isPasswordRecovery ? 'auth-recovery' : 'auth') : needsOnboarding ? 'onboarding' : 'main'}

        screenOptions={{ headerShown: false }}

      >

        {needsAuth ? (
          <Stack.Screen name="Auth" component={AuthScreen} />

        ) : needsOnboarding ? (

          <>

            <Stack.Screen name="OnboardingWelcome" component={OnboardingWelcomeScreen} />

            <Stack.Screen name="OnboardingGoals" component={OnboardingGoalsScreen} />

            <Stack.Screen name="OnboardingDiet" component={OnboardingDietScreen} />

            <Stack.Screen name="OnboardingCooking" component={OnboardingCookingScreen} />

            <Stack.Screen name="OnboardingDone" component={OnboardingDoneScreen} />

          </>

        ) : (

          <>

            <Stack.Screen name="MainTabs" component={MainTabsWithTransitions} />

            <Stack.Screen

              name="Paywall"

              component={PaywallScreen}

              options={{ presentation: 'modal', headerShown: true, title: bg.paywall.title }}

            />

            <Stack.Screen

              name="ReceiptScan"

              component={ReceiptScanScreen}

              options={{ presentation: 'modal', headerShown: false }}

            />

            <Stack.Screen
              name="CookMode"
              component={CookModeScreen}
              // Full screen with no swipe-to-dismiss: a stray swipe must not end a cooking session.
              options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }}
            />

          </>

        )}

      </Stack.Navigator>

    </NavigationContainer>

  );

}
