import { NavigatorScreenParams } from '@react-navigation/native';

export type MoreStackParamList = {
  MoreMenu: undefined;
  Shopping: undefined;
  Favorites: undefined;
  SettingsDetail: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Pantry: undefined;
  Suggestions: undefined;
  Planner: undefined;
  More: NavigatorScreenParams<MoreStackParamList>;
};

export type RootStackParamList = {
  OnboardingWelcome: undefined;
  OnboardingGoals: undefined;
  OnboardingDiet: undefined;
  OnboardingDone: undefined;
  Auth: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Paywall: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
