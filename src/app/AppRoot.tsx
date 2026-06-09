import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppProviders } from './providers/AppProviders';

export function AppRoot() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders />
    </GestureHandlerRootView>
  );
}
