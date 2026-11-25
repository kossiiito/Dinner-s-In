import React, { useRef, useState } from 'react';
import { RefreshControl } from 'react-native';

import { useAppTheme } from '@/shared/theme/ThemeProvider';
import { useScreenTopInset } from '@/shared/ui/Screen';

/**
 * Shared state for pull-to-refresh and retry buttons. The task must report its
 * own failures; it is not called again while one run is still in flight.
 */
export function useRefresh(task: () => Promise<unknown>) {
  const { palette } = useAppTheme();
  const topInset = useScreenTopInset();
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const onRefresh = () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    void task().finally(() => {
      busy.current = false;
      setRefreshing(false);
    });
  };

  const refreshControl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      // Screens pad their content below the status bar, so the spinner moves too.
      progressViewOffset={topInset}
      tintColor={palette.primary}
      colors={[palette.primary]}
      progressBackgroundColor={palette.card}
    />
  );

  return { refreshing, onRefresh, refreshControl };
}
