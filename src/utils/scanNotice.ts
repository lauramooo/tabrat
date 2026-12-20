import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

// "Your receipt is ready", for someone who left the app while it was being read. The read finishes
// on the server either way (see receiptParser's collectScan); this is only how they hear about it.
//
// The phone's push address is worked out when a scan starts, written onto the scan's row when the
// app is left and taken off again on coming back. The `read-receipt` function sends the one
// notification if the address is there when it finishes — so nobody looking at the scan gets one.
//
// Notifications only exist in a build that includes them (not Expo Go, not the web, not a build from
// before they were added), so the package is loaded when first needed and every failure is quiet:
// without it a scan behaves exactly as it did.

type Notifications = typeof import('expo-notifications');
let loaded: Promise<Notifications | null> | null = null;
const notifications = () => (loaded ??= import('expo-notifications').then((m) => m, () => null));

let address: Promise<string | null> | null = null;

/**
 * Works out where a notification for this phone goes, asking for permission the first time. Called
 * as a scan starts and never waited on. iOS only for now: Android needs its own push set-up.
 */
export function prepareScanNotice(): void {
  if (Platform.OS !== 'ios') return;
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
  // Asked again next scan if it came to nothing (permission may have been given in Settings since).
  address.then((a) => { if (!a) address = null; });
}

/** The app was left with this scan still reading: leave word of where to send the news. */
export function scanLeft(job: string): void {
  address?.then((push_token) => {
    if (push_token) supabase.from('scan_jobs').upsert({ id: job, push_token }).then(() => {}, () => {});
  });
}

/** Back in the app: no notification is wanted now, and one that already came has done its job. */
export function scanBack(job: string): void {
  if (!address) return;
  supabase.from('scan_jobs').update({ push_token: null }).eq('id', job).then(() => {}, () => {});
  notifications().then((N) => N?.dismissAllNotificationsAsync()).catch(() => {});
}
