import { Ionicons } from '@expo/vector-icons';

import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';

import { NavigationContainer } from '@react-navigation/native';

import { createNativeStackNavigator } from '@react-navigation/native-stack';

import * as SplashScreen from 'expo-splash-screen';

import React, { useCallback, useEffect } from 'react';

import {
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';



import { AuthScreen } from '@/features/auth/screens/AuthScreen';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';

import { FavoritesScreen } from '@/features/favorites/screens/FavoritesScreen';

import { DinnerShareScreen } from '@/features/family/screens/DinnerShareScreen';

import { FamilyProfilesScreen } from '@/features/family/screens/FamilyProfilesScreen';

import { FamilyScreen } from '@/features/family/screens/FamilyScreen';

import { HomeScreen } from '@/features/home/screens/HomeScreen';

import { MoreMenuScreen, SettingsDetailScreen } from '@/features/more/screens/MoreScreen';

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

import { spacing } from '@/shared/theme/spacing';
import { typography } from '@/shared/theme/typography';

import { LoadingScreen } from '@/shared/ui/LoadingScreen';

import type { FamilyStackParamList, MainTabParamList, MoreStackParamList, RootStackParamList } from './types';
import {
  TabScreenTransition,
  TabTransitionProvider,
  useTabTransitionDirection,
} from './TabScreenTransition';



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

type TabIconName = React.ComponentProps<typeof Ionicons>['name'];



const TAB_ICONS: Record<keyof MainTabParamList, { active: TabIconName; inactive: TabIconName }> = {

  Home: { active: 'home', inactive: 'home-outline' },

  Pantry: { active: 'basket', inactive: 'basket-outline' },

  Suggestions: { active: 'bulb', inactive: 'bulb-outline' },

  Family: { active: 'people', inactive: 'people-outline' },

  More: { active: 'ellipsis-horizontal-circle', inactive: 'ellipsis-horizontal-circle-outline' },

};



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



// Icon + label content area, plus fixed top/bottom breathing room — the home
// indicator / gesture-bar inset is added on top of this via insets.bottom so
// the tappable icon/label area never shrinks on devices with no bottom inset.
const TAB_BAR_BASE_HEIGHT = 56;
const TAB_BAR_PADDING_TOP = 8;
const TAB_BAR_PADDING_BOTTOM = 8;
// External placement only — this must not change the pill's content height.
const TAB_BAR_BOTTOM_GAP = spacing.xxl;

type TabBarButtonProps = PressableProps & {
  accessibilityState?: PressableProps['accessibilityState'];
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
};

function TabBarButton({ accessibilityState, style, ...props }: TabBarButtonProps) {
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={accessibilityState}
      style={({ pressed }) => [
        {
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 24,
          marginHorizontal: 2,
          opacity: pressed ? 0.82 : 1,
        },
        typeof style === 'function' ? style({ pressed }) : style,
      ]}
    />
  );
}

function MainTabs() {

  const { palette, scheme } = useAppTheme();

  const markTabPress = useTabTransitionDirection();

  const insets = useSafeAreaInsets();

  return (

    <Tabs.Navigator
      screenListeners={({ route, navigation: tabNavigation }) => ({
        tabPress: () => {
          const tabOrder = ['Home', 'Pantry', 'Suggestions', 'Family', 'More'] as const;
          const targetIndex = tabOrder.indexOf(route.name);
          if (targetIndex !== tabNavigation.getState().index) markTabPress(targetIndex);
        },
      })}
      screenOptions={({ route }) => ({

        headerShown: false,

        tabBarActiveTintColor: palette.primary,

        tabBarInactiveTintColor: palette.textMuted,

        // Five equal-width tabs leave only a narrow label area on phones.
        // Keep the complete Friends & Family label visible instead of letting
        // React Navigation replace its ending with an ellipsis.
        tabBarItemStyle: { flex: 1, minWidth: 0 },

          tabBarButton: (buttonProps) => (
            <TabBarButton
              {...buttonProps}
              // The callback is rendered inside MainTabs so the active capsule
              // follows the current light/dark palette without changing tabs.
              style={[
                buttonProps.style,
                {
                  marginVertical: 4,
                  backgroundColor: buttonProps.accessibilityState?.selected
                    ? palette.chipBorder
                    : 'transparent',
                },
              ]}
            />
          ),

        tabBarLabelStyle: {
          ...typography.tab,
          // Keep the icon/label group vertically centered in the tab item.
          marginBottom: 0,
          paddingHorizontal: 0,
        },

        tabBarStyle: {

          backgroundColor: scheme === 'light' ? 'rgba(255, 255, 255, 0.94)' : 'rgba(30, 41, 59, 0.94)',

          borderColor: palette.border,

          borderWidth: 1,

          borderRadius: 32,

          marginHorizontal: spacing.md,

          // Keep the island visibly above the physical screen edge. The
          // bottom safe-area inset remains inside the pill as padding.
          marginBottom: TAB_BAR_BOTTOM_GAP,

          paddingHorizontal: spacing.xs,

          overflow: 'hidden',

          elevation: 8,

          shadowColor: '#000',

          shadowOffset: { width: 0, height: -2 },

          shadowOpacity: scheme === 'light' ? 0.06 : 0.2,

          shadowRadius: 8,

          // An overridden tabBarStyle disables react-navigation's own safe-area
          // padding, which is what let labels sit under the home indicator
          // before — so height/paddingBottom account for insets.bottom here.
          height: TAB_BAR_BASE_HEIGHT + insets.bottom,

          paddingTop: TAB_BAR_PADDING_TOP,

          paddingBottom: TAB_BAR_PADDING_BOTTOM + insets.bottom,

        },

        tabBarIcon: ({ color, focused, size }) => {

          const icons = TAB_ICONS[route.name];

          return (

            <Ionicons

              name={focused ? icons.active : icons.inactive}

              size={size}

              color={color}

            />

          );

        },

      })}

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

  // Real content (onboarding, auth, or main tabs) is only decided once the
  // persisted onboarding flag has loaded and, if onboarding is done, auth has
  // resolved too.
  const isReady =
    !authLoading &&
    (!session ||
      isPasswordRecovery ||
      ['ready', 'needs_onboarding', 'error'].includes(preferencesStatus));

  const hideNativeSplash = useCallback(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    // Fast path: state resolved before the JS splash artwork painted, so the
    // navigator is the first real frame and can uncover the native splash.
    if (isReady) {
      hideNativeSplash();
    }
  }, [isReady, hideNativeSplash]);

  // The native splash on Android 12+ can only be a small centred icon, so hand
  // over to the fullscreen artwork as soon as that artwork has painted rather
  // than sitting on the icon-only frame for the whole bootstrap. Both layers
  // share the same terracotta background, so the swap shows no white flash.
  if (!isReady) {
    return <LoadingScreen onArtworkReady={hideNativeSplash} />;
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

          </>

        )}

      </Stack.Navigator>

    </NavigationContainer>

  );

}
