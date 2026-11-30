import * as Linking from 'expo-linking';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { createSessionFromUrl } from '@/features/auth/hooks/useAuthActions';
import { bg } from '@/shared/i18n/strings';
import { AppErrorBoundary } from '@/shared/ui/AppErrorBoundary';
import { showAppDialog } from '@/shared/ui/dialog/showAppDialog';

import { AppProviders } from './providers/AppProviders';

function presentAuthCallbackError(error: unknown): void {
  const message = error instanceof Error ? error.message : bg.common.error;
  showAppDialog({ title: bg.common.error, message });
}

export function AppRoot() {
  useEffect(() => {
    const handleUrl = (url: string) => {
      if (!url) return;
      // The pending-flow check lives in createSessionFromUrl. Filtering with
      // includes() would miss provider errors and accept lookalike links.
      void createSessionFromUrl(url).catch(presentAuthCallbackError);
    };

    void Linking.getInitialURL().then((url) => {
      if (url) handleUrl(url);
    });

    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Above AppProviders so a throw in the theme or query providers is
          caught too; "Try again" remounts them with a fresh query cache. */}
      <AppErrorBoundary>
        <AppProviders />
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}
