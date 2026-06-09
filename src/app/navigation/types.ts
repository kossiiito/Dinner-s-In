import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  Home: undefined;
  Pantry: undefined;
  Suggestions: undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  OnboardingWelcome: undefined;
  OnboardingGoals: undefined;
  OnboardingDiet: undefined;
  OnboardingDone: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Paywall: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
