import { useState } from 'react';
import { Image, View } from 'react-native';
import { Badge } from '@/constants/spacing';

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
  const circle = { width: size, height: size, borderRadius: size / 2 };

  if (photoUri && photoUri !== failedPhoto) {
    return <Image source={{ uri: photoUri }} style={[circle, { backgroundColor: bg }]} onError={() => setFailedPhoto(photoUri)} />;
  }
  return (
    <View style={[circle, { backgroundColor: bg, justifyContent: 'center', alignItems: 'center' }]}>
      {children}
    </View>
  );
}
