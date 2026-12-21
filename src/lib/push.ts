import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

// This phone's push address, and what happens when a notification is tapped. Two things use it: the
// "Your receipt is ready" notice (src/utils/scanNotice.ts) and invites — someone adding you to a bill,
// trip or home (migration 0024 sends those, to every address registered here for your account).
//
// Notifications only exist in a build that includes them (not Expo Go, not the web, not a build from
// before they were added), so the package is loaded when first needed and every failure is quiet:
// without it the app behaves exactly as it did. iOS only for now: Android needs its own push set-up.

export type Notifications = typeof import('expo-notifications');
let loaded: Promise<Notifications | null> | null = null;
// Whether this build has the notifications' native code is checked first, without loading the package:
// a build from before they were added throws while the package loads, and Metro reports that as a
// fatal error (a red screen) before any catch here could quiet it.
export const notifications = () => (loaded ??= requireOptionalNativeModule('ExpoPushTokenManager')
  ? import('expo-notifications').then((m) => m, () => null)
  : Promise.resolve(null));

let address: Promise<string | null> | null = null;

/** Where a notification for this phone goes, asking for permission the first time. Null without one. */
export function pushAddress(): Promise<string | null> {
  if (Platform.OS !== 'ios') return Promise.resolve(null);
  address ??= (async () => {
    try {
      const N = await notifications();
      if (!N) return null;
      let { granted, canAskAgain } = await N.getPermissionsAsync();
      if (!granted && canAskAgain) ({ granted } = await N.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } }));
      if (!granted) return null;
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) return null;
      return (await N.getExpoPushTokenAsync({ projectId })).data;
    } catch {
      return null;
    }
  })();
  // Asked again next time if it came to nothing (permission may have been given in Settings since).
  const asked = address;
  asked.then((a) => { if (!a && address === asked) address = null; });
  return asked;
}

/** Signed in: this phone is where your invites go. Asks for permission the first time. */
export function registerPush(): void {
  pushAddress().then((t) => {
    if (t) supabase.rpc('register_push_token', { t }).then(({ error }) => { if (error) console.warn('[push]', error.message); }, () => {});
  });
}

/** Signing out: this phone stops getting the account's invites. Run while still signed in. */
export async function unregisterPush(): Promise<void> {
  const t = await address?.catch(() => null);
  if (t) await supabase.from('push_tokens').delete().eq('token', t).then(() => {}, () => {});
}

type Open = (target: { kind: 'bill' | 'trip' | 'home'; id: string }) => void;

/**
 * Shows an invite that arrives while the app is open, reads the server again so the new bill or group
 * is there, and hands a tapped one (including the tap that opened the app) to `open`. Returns the
 * teardown.
 */
export function listenForNotifications(refresh: () => void, open: Open): () => void {
  let subs: { remove(): void }[] = [];
  let stopped = false;
  const targetOf = (data: Record<string, unknown> | undefined): Parameters<Open>[0] | null => {
    const kind = data?.kind, id = data?.id;
    return (kind === 'bill' || kind === 'trip' || kind === 'home') && typeof id === 'string' ? { kind, id } : null;
  };
  const tapped = (data: Record<string, unknown> | undefined) => {
    const target = targetOf(data);
    if (target) open(target);
  };
  notifications().then(async (N) => {
    if (!N || stopped) return;
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    subs = [
      N.addNotificationReceivedListener((n) => { if (targetOf(n.request.content.data)) refresh(); }),
      N.addNotificationResponseReceivedListener((r) => tapped(r.notification.request.content.data)),
    ];
    const last = await N.getLastNotificationResponseAsync().catch(() => null);
    if (last && !stopped) {
      tapped(last.notification.request.content.data);
      void N.clearLastNotificationResponseAsync().catch(() => {});
    }
  }).catch(() => {});
  return () => { stopped = true; subs.forEach((s) => s.remove()); };
}
