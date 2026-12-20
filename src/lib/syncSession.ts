// Who the background sync is acting as.
//
// Split out of src/lib/sync.ts so the outbox (src/lib/outbox.ts) can read the signed-in account
// without importing sync.ts, which imports the outbox back — a cycle Metro resolves in whichever
// order it happens to reach the modules. sync.ts re-exports all four of these, so every existing
// `from '@/lib/sync'` import of them keeps working.

export let syncUserId: string | null = null;
const userIdListeners = new Set<() => void>();
export function setSyncUserId(id: string | null) {
  if (id === syncUserId) return;
  syncUserId = id;
  userIdListeners.forEach((l) => l());
}
/** Told when the signed-in account changes: a screen drawn before the session was restored (a web reload) can then fetch what it skipped. */
export function onSyncUserIdChange(listener: () => void): () => void {
  userIdListeners.add(listener);
  return () => { userIdListeners.delete(listener); };
}

// Your own profile name, so the person by that name on a trip/home/bill you're on is linked to
// your account (see selfLink in the store). Kept in step with PROFILE_USERNAME_KEY by settings.tsx.
export let syncUserName: string | null = null;
export function setSyncUserName(name: string | null) {
  syncUserName = name?.trim() || null;
}
