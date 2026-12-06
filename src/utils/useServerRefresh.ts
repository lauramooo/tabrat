import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { refreshFromServer } from '@/lib/authSync';

/**
 * Reads the server again whenever a screen comes into view, so opening a trip or home shows what
 * everyone else has added rather than whatever this device last happened to pull. Throttled inside
 * refreshFromServer, so switching between a group's two tabs costs nothing.
 */
export function useServerRefresh() {
  useFocusEffect(useCallback(() => { void refreshFromServer(); }, []));
}
