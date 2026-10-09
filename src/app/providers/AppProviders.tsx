import { QueryClientProvider } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { PreferencesSyncBootstrap } from '@/features/preferences/hooks/usePreferencesSync';
import { getBillingService } from '@/services/billing';
import { createAppQueryClient } from '@/shared/api/queryClient';
import { prewarmInterstitialAds } from '@/shared/ads/interstitialAds';
import { ThemeProvider } from '@/shared/theme/ThemeProvider';
import { AppDialogHost } from '@/shared/ui/dialog/AppDialogHost';

import { RootNavigator } from '../navigation/RootNavigator';

function BillingBootstrap() {
  const { userId } = useAuthSession();

  useEffect(() => {
    void getBillingService()
      .configure(userId)
      .catch((error: unknown) => {
        if (__DEV__) {
          console.warn('[billing] configure failed', error);
        }
      });
  }, [userId]);

  return null;
}

function AdsBootstrap() {
  useEffect(() => {
    prewarmInterstitialAds();
  }, []);

  return null;
}

function AuthQueryCacheBootstrap({ client }: { client: ReturnType<typeof createAppQueryClient> }) {
  const { userId } = useAuthSession();
  const previousUserId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (previousUserId.current === userId) return;
    previousUserId.current = userId;
    // Query keys are user-scoped, but remove all old entries at the auth
    // boundary so no previously rendered/cache-only data survives an account
    // switch or sign-out.
    client.clear();
  }, [client, userId]);

  return null;
}

export function AppProviders() {
  const [client] = useState(() => createAppQueryClient());
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <SafeAreaProvider>
          <StatusBar style="auto" />
          <BillingBootstrap />
          <AdsBootstrap />
          <AuthQueryCacheBootstrap client={client} />
          <PreferencesSyncBootstrap />
          <RootNavigator />
          <AppDialogHost />
        </SafeAreaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
