import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { errorMessage } from '@/utils/errors';

// Profile and trip photos live in the public `avatars` Storage bucket, one folder per account (see
// supabase/migrations/0012_linked_rats.sql), so everyone a rat is linked for sees the same picture.

// Uploads a picked photo (base64 JPEG from expo-image-picker's `base64: true`) into this account's
// folder (plus `subfolder`, e.g. a trip's) and returns its public URL — or null when signed out or the
// upload fails, leaving the photo on this device only. Each upload gets a new file name so nobody's
// cached copy of the old one sticks; the folder's earlier files are removed afterwards.
async function uploadPhoto(base64: string, subfolder?: string): Promise<string | null> {
  const uid = syncUserId;
  if (!uid) return null;
  const folder = subfolder ? `${uid}/${subfolder}` : uid;
  try {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const path = `${folder}/${Date.now()}.jpg`;
    const { error } = await supabase.storage.from('avatars').upload(path, bytes, { contentType: 'image/jpeg' });
    if (error) throw error;
    const { data: old } = await supabase.storage.from('avatars').list(folder);
    // Entries without an id are subfolders (the profile folder holds trips/), not files.
    const stale = (old ?? []).filter((f) => f.id).map((f) => `${folder}/${f.name}`).filter((p) => p !== path);
    if (stale.length) await supabase.storage.from('avatars').remove(stale);
    return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
  } catch (e) {
    console.warn('[photoUpload]', errorMessage(e, String(e)));
    return null;
  }
}

// Profile photos, for profiles.photo_url.
export const uploadProfilePhoto = (base64: string) => uploadPhoto(base64);

// Shows a trip's new photo straight away, then swaps in the uploaded copy so everyone on the trip
// sees it. Without a connection it stays on this device only.
export async function saveTripPhoto(tripId: string, photo: { uri: string; base64: string | null } | null) {
  const { setTripPhoto } = useSplitStore.getState();
  setTripPhoto(tripId, photo?.uri ?? null);
  if (!photo?.base64) return;
  const url = await uploadPhoto(photo.base64, `trips/${tripId}`);
  // Skip if the photo was changed again while this one was uploading.
  if (url && useSplitStore.getState().trips.find((t) => t.id === tripId)?.photoUri === photo.uri) setTripPhoto(tripId, url);
}

// The same for a home's cover photo.
export async function saveHomePhoto(homeId: string, photo: { uri: string; base64: string | null } | null) {
  const { setHomePhoto } = useSplitStore.getState();
  setHomePhoto(homeId, photo?.uri ?? null);
  if (!photo?.base64) return;
  const url = await uploadPhoto(photo.base64, `homes/${homeId}`);
  if (url && useSplitStore.getState().homes.find((h) => h.id === homeId)?.photoUri === photo.uri) setHomePhoto(homeId, url);
}

// Fetches the current photos of the given linked accounts into the store's accountPhotos cache.
export async function refreshAccountPhotos(ids: string[]) {
  const unique = [...new Set(ids)];
  if (!syncUserId || unique.length === 0) return;
  const { data, error } = await supabase.rpc('account_photos', { ids: unique });
  if (error) { console.warn('[accountPhotos]', error.message); return; }
  // Accounts that removed their photo come back with none — clear them so initials show again.
  const photos: Record<string, string> = Object.fromEntries(unique.map((id) => [id, '']));
  for (const row of (data ?? []) as { id: string; photo_url: string }[]) photos[row.id] = row.photo_url;
  useSplitStore.getState().setAccountPhotos(photos);
}

// Fetches the linked accounts' current names and has every rat linked to one go by it — a nickname typed before they
// linked ("Mom", "CJ"), or a name they've since changed, gives way to what they set for themselves.
export async function refreshAccountNames(ids: string[]) {
  const unique = [...new Set(ids)];
  if (!syncUserId || unique.length === 0) return;
  const { data, error } = await supabase.rpc('account_names', { ids: unique });
  if (error) { console.warn('[accountNames]', error.message); return; }
  const names: Record<string, string> = {};
  for (const row of (data ?? []) as { id: string; display_name: string }[]) names[row.id] = row.display_name.trim();
  useSplitStore.getState().adoptAccountNames(names);
}

// One linked account's @username, for a rat's page (Rats tab); null for none, or offline.
export async function fetchAccountUsername(id: string): Promise<string | null> {
  if (!syncUserId) return null;
  const { data, error } = await supabase.rpc('account_usernames', { ids: [id] });
  if (error) { console.warn('[accountUsernames]', error.message); return null; }
  return ((data ?? []) as { id: string; username: string }[])[0]?.username ?? null;
}
