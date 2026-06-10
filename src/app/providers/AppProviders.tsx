import { QueryClientProvider } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAuthSession } from '@/features/auth/hooks/useAuthSession';
import { PreferencesSyncBootstrap } from '@/features/preferences/hooks/usePreferencesSync';
import { getBillingService } from '@/services/billing';
import { createAppQueryClient } from '@/shared/api/queryClient';
import { ThemeProvider } from '@/shared/theme/ThemeProvider';

import { RootNavigator } from '../navigation/RootNavigator';

function BillingBootstrap() {
  const { userId } = useAuthSession();

  useEffect(() => {
    void getBillingService().configure(userId);
  }, [userId]);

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
          <PreferencesSyncBootstrap />
          <RootNavigator />
        </SafeAreaProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
