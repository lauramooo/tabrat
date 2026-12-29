import { useEffect, useState } from 'react';
import { Image, ImageStyle, StyleProp, View, ViewStyle } from 'react-native';
import { usePersonLinks } from '@/components/PersonLinks';
import { AVATAR_PALETTE } from '@/constants/colors';
import { useSplitStore } from '@/store/useSplitStore';
import { trackPhoto } from '@/utils/photoLoading';
import { useMyName, useMyPhoto } from '@/utils/sortPeople';
import { Text } from '@/components/design/Text';
import { firstName } from '@/utils/firstNames';

function getInitials(name: string, twoLetter: boolean): string {
  // Only the first name is shown anywhere, so the initial is of that.
  const trimmed = firstName(name);
  if (!trimmed) return '';
  if (!twoLetter) return trimmed[0].toUpperCase();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Shared person avatar — circle + initials, colored from the single AVATAR_PALETTE source of truth.
// Use this wherever a person/friend gets a colored initial badge so the palette never drifts out of sync again.
// A real person's photo renders instead of the colored initials whenever there is one, so their picture
// follows them everywhere they're represented: your own (when `name` matches your profile name), or a
// linked rat's uploaded photo — linked via the screen's PersonLinksProvider (a trip/home/bill), or
// via your rat list. Guests and people without a photo keep the initials.
// The palette entry for `index`, over the palette without `avoid` when it's one of its colours.
export function avatarColor(index: number, avoid?: string) {
  const palette = AVATAR_PALETTE.filter((c) => c.bg !== avoid);
  return palette[index % palette.length];
}

export function Avatar({ name, index, size = 36, fontSize, twoLetter = false, photoUri, avoid, style }: {
  name: string;
  index: number;
  /** The colour of the surface it sits on: a palette colour that matches it is skipped, so the bubble never melts into its card. */
  avoid?: string;
  size?: number;
  fontSize?: number;
  twoLetter?: boolean;
  /** A known photo for this person (e.g. an account search result), skipping the lookup. */
  photoUri?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const color = avatarColor(index, avoid);
  const myName = useMyName();
  const myPhoto = useMyPhoto();
  const links = usePersonLinks();
  const friends = useSplitStore((s) => s.friends);
  const accountPhotos = useSplitStore((s) => s.accountPhotos);

  const isMe = !!myName && name.trim().toLowerCase() === myName.trim().toLowerCase();
  // A guest on the trip/home who's linked in your rat list still gets their photo.
  const linkedId = links?.[name]
    ?? friends.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())?.userId;
  const photo = photoUri ?? (isMe ? myPhoto : linkedId ? accountPhotos[linkedId] : null);

  // Remembers which photo failed to load, so a new one gets a fresh try.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);

  const [loadedPhoto, setLoadedPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!photo || photo === loadedPhoto || photo === failedPhoto) return;
    return trackPhoto();
  }, [photo, loadedPhoto, failedPhoto]);

  if (photo && photo !== failedPhoto) {
    return (
      <Image
        source={{ uri: photo }}
        style={[{ width: size, height: size, borderRadius: size / 2 }, style] as StyleProp<ImageStyle>}
        onLoad={() => setLoadedPhoto(photo)}
        onError={() => setFailedPhoto(photo)}
      />
    );
  }

  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color.bg, justifyContent: 'center', alignItems: 'center' },
        style,
      ]}
    >
      <Text style={{ fontFamily: 'Poppins_700Bold', fontSize: fontSize ?? Math.round(size * 0.38), color: color.text }}>
        {getInitials(name, twoLetter)}
      </Text>
    </View>
  );
}
