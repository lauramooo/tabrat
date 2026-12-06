import { Platform, Share } from 'react-native';

/** Whether there's a system share sheet to open (some desktop browsers have none). */
export const hasShareSheet = () => Platform.OS !== 'web' || typeof navigator.share === 'function';

// Opens the system share sheet, which is its own confirmation. A browser without one copies to the
// clipboard instead — the true return value tells the caller to show its own "Copied!" feedback.
export async function shareText(message: string): Promise<boolean> {
  if (hasShareSheet()) {
    try {
      if (Platform.OS === 'web') await navigator.share({ text: message });
      else await Share.share({ message });
    } catch {}
    return false;
  }
  try {
    await navigator.clipboard.writeText(message);
    return true;
  } catch {
    return false;
  }
}
