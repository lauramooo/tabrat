// Who the background sync is acting as.
//
// Split out of src/lib/sync.ts so the outbox (src/lib/outbox.ts) can read the signed-in account
// without importing sync.ts, which imports the outbox back — a cycle Metro resolves in whichever
// order it happens to reach the modules. sync.ts re-exports all four of these, so every existing
// `from '@/lib/sync'` import of them keeps working.

export let syncUserId: string | null = null;
export function setSyncUserId(id: string | null) {
  syncUserId = id;
}

// Your own profile name, so the person by that name on a trip/home/bill you're on is linked to
// your account (see selfLink in the store). Kept in step with PROFILE_USERNAME_KEY by settings.tsx.
export let syncUserName: string | null = null;
export function setSyncUserName(name: string | null) {
  syncUserName = name?.trim() || null;
}
