import { NavigatorScreenParams } from '@react-navigation/native';

import type { CookModeParams } from '@/features/cookMode/types';

export type FamilyStackParamList = {
  FamilyHub: undefined;
  FamilyProfiles: undefined;
  DinnerShare: undefined;
};

export type MoreStackParamList = {
  MoreMenu: undefined;
  Shopping: undefined;
  Favorites: undefined;
  SettingsDetail: undefined;
  Nutrition: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Pantry: undefined;
  Suggestions: { useSoon?: boolean } | undefined;
  Family: NavigatorScreenParams<FamilyStackParamList>;
  More: NavigatorScreenParams<MoreStackParamList>;
};

export type RootStackParamList = {
  OnboardingWelcome: undefined;
  OnboardingGoals: undefined;
  OnboardingDiet: undefined;
  OnboardingCooking: undefined;
  OnboardingDone: undefined;
  Auth: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Paywall: undefined;
  ReceiptScan: undefined;
  CookMode: CookModeParams;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
