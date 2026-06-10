import * as Linking from 'expo-linking';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { createSessionFromUrl } from '@/features/auth/hooks/useAuthActions';

import { AppProviders } from './providers/AppProviders';

export function AppRoot() {
  useEffect(() => {
    const handleUrl = (url: string) => {
      if (url.includes('access_token') || url.includes('code=')) {
        void createSessionFromUrl(url).catch(() => undefined);
      }
    };

    void Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });

    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders />
    </GestureHandlerRootView>
  );
}
