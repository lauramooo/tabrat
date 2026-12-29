import { Platform } from 'react-native';
import { SaveFormat } from 'expo-image-manipulator';
import { manipulableImage } from '@/utils/manipulableImage';

// The phone's own document scanner (VisionKit on iPhone, Google's on Android): it finds the paper's
// four corners itself and flattens the photo, which a plain camera shot never is. A receipt shot
// from an angle has its price column drift against the names — a rotation can't undo that, because
// it's perspective, not tilt — so reading the flattened copy is what keeps each price on its own row.

export type ScannedPhoto = { uri: string; width: number; height: number; base64: string };

// The native module only exists in a build that includes it (not Expo Go, not the web, not a build
// from before it was added): asking for it any earlier would throw, so it's looked up when used.
function nativeScanner(): { scanDocument: (o: object) => Promise<{ scannedImages?: string[]; status?: string }> } | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('react-native-document-scanner-plugin').default;
  } catch {
    return null;
  }
}

export const hasDocumentScanner = () => nativeScanner() !== null;

/**
 * Opens the scanner. A photo when one was taken, 'cancelled' if the person closed it, and null when
 * there's no scanner here or it failed — the caller falls back to the ordinary camera.
 */
export async function scanReceiptDocument(): Promise<ScannedPhoto | 'cancelled' | null> {
  const scanner = nativeScanner();
  if (!scanner) return null;
  try {
    const res = await scanner.scanDocument({ maxNumDocuments: 1, croppedImageQuality: 90 });
    const path = res.scannedImages?.[0];
    if (!path) return res.status === 'cancel' ? 'cancelled' : null;
    const uri = path.startsWith('file://') || path.includes('://') ? path : `file://${path}`;
    // The manipulator gives back the size and the base64 together, so nothing else has to read the file.
    const { rendered } = await manipulableImage(uri);
    const saved = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG, base64: true });
    if (!saved.base64) return null;
    return { uri: saved.uri, width: saved.width, height: saved.height, base64: saved.base64 };
  } catch {
    return null;
  }
}
