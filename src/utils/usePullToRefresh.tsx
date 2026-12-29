import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C } from '@/constants/colors';
import { refreshFromServer } from '@/lib/authSync';

/**
 * Pull down to read the server again, now — not throttled, as the automatic pulls are. Pass the result as a
 * ScrollView's `refreshControl`. `underStatusBar` is for a page whose cover runs up behind the status bar (a
 * trip, a home, a rat's page): the spinner is moved down past it, so it doesn't sit under the clock or the island.
 */
export function usePullToRefresh({ underStatusBar = false }: { underStatusBar?: boolean } = {}) {
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const top = useSafeAreaInsets().top;

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void refreshFromServer({ force: true }).finally(() => { if (mounted.current) setRefreshing(false); });
  }, []);

  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={C.text}
      colors={[C.text]}
      progressViewOffset={underStatusBar ? top : undefined}
    />
  );
}
