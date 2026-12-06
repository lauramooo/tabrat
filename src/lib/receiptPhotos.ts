import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { errorMessage } from '@/utils/errors';
import { readReceiptBase64 } from '@/utils/receiptImage';

// Receipt photos live in the public `receipts` Storage bucket, one folder per account
// (supabase/migrations/0018_receipt_photos.sql). A bill's row keeps that upload's public URL in
// `imageUrl`, which is what everyone on the bill sees; `imageUri` stays on whichever device took
// the photo, as a local cache that loads instantly and still works offline.
//
// Every read of a receipt photo goes through `receiptPhotoUri` below, so if the bucket is ever
// made private this is the one place that has to learn about signed URLs.

/** Where to actually load a bill's receipt photo: the copy on this device, else the uploaded one. */
export const receiptPhotoUri = (localUri: string | null | undefined, remoteUrl: string | null | undefined) =>
  localUri || remoteUrl || null;

/** Uploads one receipt photo and returns its public URL, or null if it couldn't be uploaded. */
async function upload(recordId: string, base64: string): Promise<string | null> {
  const uid = syncUserId;
  if (!uid) return null;
  try {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const path = `${uid}/${recordId}/${Date.now()}.jpg`;
    const { error } = await supabase.storage.from('receipts').upload(path, bytes, { contentType: 'image/jpeg' });
    if (error) throw error;
    return supabase.storage.from('receipts').getPublicUrl(path).data.publicUrl;
  } catch (e) {
    console.warn('[receiptPhoto]', errorMessage(e, String(e)));
    return null;
  }
}

/** Removes an uploaded receipt photo, so taking one off a bill takes it out of Storage too. */
export async function deleteReceiptPhoto(url: string | null | undefined): Promise<void> {
  if (!url || !syncUserId) return;
  // …/storage/v1/object/public/receipts/<uid>/<record>/<file>.jpg → <uid>/<record>/<file>.jpg
  const path = url.split('/receipts/')[1];
  if (!path) return;
  try {
    const { error } = await supabase.storage.from('receipts').remove([path]);
    if (error) throw error;
  } catch (e) {
    console.warn('[receiptPhoto] delete', errorMessage(e, String(e)));
  }
}

// One pass at a time: this is called on launch, on foreground and after a scan, and they can
// easily overlap.
let running = false;

/**
 * Uploads any receipt photo that only exists on this device, newest bills first, and puts the
 * resulting URL on the bill so everyone on it can see the photo.
 *
 * This is the only upload path — a scan calls it straight after saving, and it runs again on
 * foreground, so a scan that failed to upload at the restaurant (no signal) is retried rather
 * than silently leaving the photo stranded on the phone.
 */
export async function uploadPendingReceiptPhotos(): Promise<void> {
  if (running || !syncUserId) return;
  running = true;
  try {
    const { history, updateRecord } = useSplitStore.getState();
    // Only bills this account owns: a photo belongs in the uploader's own storage folder, and the
    // policies in 0018 refuse a write anywhere else.
    const pending = history.filter((r) => r.imageUri && !r.imageUrl && (!r.ownerId || r.ownerId === syncUserId));
    for (const record of pending) {
      const base64 = await readReceiptBase64(record.imageUri!).catch(() => null);
      // The local file is gone (camera roll cleared, app reinstalled) — nothing left to upload.
      if (!base64) continue;
      const url = await upload(record.id, base64);
      if (!url) break; // offline or storage is refusing us; try the rest next time round
      // The bill may have been deleted while this was uploading.
      if (!useSplitStore.getState().history.some((r) => r.id === record.id)) continue;
      updateRecord(record.id, { imageUrl: url });
    }
  } finally {
    running = false;
  }
}
