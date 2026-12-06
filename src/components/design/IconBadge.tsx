import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Badge } from '@/constants/spacing';
import { trackPhoto } from '@/utils/photoLoading';

export function IconBadge({
  size = Badge.size, bg, photoUri, children,
}: {
  size?: number; bg: string;
  /** A photo (e.g. a trip's) that fills the badge in place of the icon; the icon shows if it fails to load. */
  photoUri?: string | null;
  children: React.ReactNode;
}) {
  // Remembers which photo failed to load (a stale web blob: URI after reload), so a new one gets a fresh try.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  // So a share image isn't snapshotted before the photo arrives.
  const [loadedPhoto, setLoadedPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!photoUri || photoUri === loadedPhoto || photoUri === failedPhoto) return;
    return trackPhoto();
  }, [photoUri, loadedPhoto, failedPhoto]);
  const circle = { width: size, height: size, borderRadius: size / 2 };

  if (photoUri && photoUri !== failedPhoto) {
    return <Image source={{ uri: photoUri }} style={[circle, { backgroundColor: bg }]} onLoad={() => setLoadedPhoto(photoUri)} onError={() => setFailedPhoto(photoUri)} />;
  }
  return (
    <View style={[circle, { backgroundColor: bg, justifyContent: 'center', alignItems: 'center' }]}>
      {children}
    </View>
  );
}
