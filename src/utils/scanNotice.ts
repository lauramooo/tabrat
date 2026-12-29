import { notifications, pushAddress } from '@/lib/push';
import { supabase } from '@/lib/supabase';
import { getStorageItem, NOTIFY_SCAN_KEY } from '@/utils/profileStorage';

// "Your receipt is ready", for someone who left the app while it was being read. The read finishes
// on the server either way (see receiptParser's collectScan); this is only how they hear about it.
//
// The phone's push address (src/lib/push.ts) is worked out when a scan starts, written onto the scan's
// row when the app is left and taken off again on coming back. The `read-receipt` function sends the
// one notification if the address is there when it finishes — so nobody looking at the scan gets one.
// Without notifications in the build, a scan behaves exactly as it did.

let address: Promise<string | null> | null = null;

/** Works out where a notification for this phone goes, asking for permission the first time. Never waited on. */
export function prepareScanNotice(): void {
  address = pushAddress();
}

/** The app was left with this scan still reading: leave word of where to send the news. */
export function scanLeft(job: string): void {
  // Turned off on Notifications: no word is left, so the function sends nothing.
  address && Promise.all([address, getStorageItem(NOTIFY_SCAN_KEY)]).then(([push_token, on]) => {
    if (push_token && on !== '0') supabase.from('scan_jobs').upsert({ id: job, push_token }).then(() => {}, () => {});
  });
}

/** Back in the app: no notification is wanted now, and one that already came has done its job. */
export function scanBack(job: string): void {
  if (!address) return;
  supabase.from('scan_jobs').update({ push_token: null }).eq('id', job).then(() => {}, () => {});
  // Only the scan's own: an invite (which carries what it's about in its data) stays until it's read.
  notifications().then(async (N) => {
    if (!N) return;
    for (const n of await N.getPresentedNotificationsAsync()) {
      if (!n.request.content.data?.kind) await N.dismissNotificationAsync(n.request.identifier);
    }
  }).catch(() => {});
}
