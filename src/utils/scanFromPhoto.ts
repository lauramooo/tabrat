import { scanFromURLAsync } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';

/**
 * A QR code read from a photo in your library rather than the camera (a code someone sent you, a screenshot), for
 * every code scanner. The code's text; '' when the photo has no code in it; null when nothing was picked.
 */
export async function scanCodeFromPhoto(): Promise<string | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (picked.canceled || !picked.assets?.[0]) return null;
  try {
    const found = await scanFromURLAsync(picked.assets[0].uri, ['qr']);
    return found[0]?.data ?? '';
  } catch (e) {
    console.warn('[scanFromPhoto]', e);
    return '';
  }
}
