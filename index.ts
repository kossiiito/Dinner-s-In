import 'react-native-gesture-handler';
// Must stay above the AppRoot import: installs Sentry's error handlers so a
// crash while app modules evaluate is still reported. No-op without a DSN.
import './src/shared/monitoring/bootstrap';

import { registerRootComponent } from 'expo';
import * as SplashScreen from 'expo-splash-screen';

import { withCrashReporting } from './src/shared/monitoring/sentry';

import { AppRoot } from './src/app/AppRoot';

// Keep the native splash on screen until RootNavigator hands over to the JS
// splash (or to the app itself), so no blank frame appears in between. On
// Android the native layer is only a centred icon on the terracotta background;
// the fullscreen artwork is rendered by LoadingScreen.
void SplashScreen.preventAutoHideAsync();

// iOS-only cross-fade; on Android the seamless handoff relies on the native
// splash and LoadingScreen sharing the same terracotta background colour.
SplashScreen.setOptions({ fade: true, duration: 250 });

registerRootComponent(withCrashReporting(AppRoot));
