import { requireOptionalNativeModule } from 'expo';
import { receiptRows, type ReceiptRows, type TextPage } from '@/utils/receiptLayout';

// The phone's own text reader (modules/receipt-text). It only exists in a build that includes it —
// not Expo Go, not the web, not Android yet, not a build from before it was added — so it's looked
// up as optional and everything that uses it has a path without it.
const reader = requireOptionalNativeModule<{ readText(uri: string): Promise<TextPage> }>('ReceiptText');

/** Fewer pieces of text than this and it isn't a reading of a receipt worth leaning on. */
const MIN_PIECES = 8;

/**
 * The receipt's printed rows and the photo's exact tilt, read on the phone. null when there's no
 * reader here, it failed, or it found too little — the scan then goes the way it does without one.
 */
export async function readReceiptRows(uri: string): Promise<ReceiptRows | null> {
  if (!reader) return null;
  try {
    const page = await reader.readText(uri);
    if (!page?.pieces || page.pieces.length < MIN_PIECES) return null;
    const rows = receiptRows(page);
    return rows.text ? rows : null;
  } catch {
    return null;
  }
}
