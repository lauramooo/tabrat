import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { PencilIcon } from '@/components/FigmaIcons';
import { measureAnchor, type PhotoAnchor } from '@/components/PhotoSourceModal';
import { PressBtn } from '@/components/PressBtn';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { C } from '@/constants/colors';

// The tappable profile photo + edit badge, used identically on Profile and the
// "Set up your profile" onboarding screen — one place to change the badge for both. Trips reuse it
// with their own picture as `children` (an IconBadge showing the photo or the plane). `onPress` is
// given where the button sits, so the photo menu's pills come out of it.
export function ProfilePhotoButton({ photoUri, size = 64, onPress, children }: {
  photoUri?: string | null; size?: number; onPress: (anchor: PhotoAnchor | null) => void;
  /** Replaces the profile avatar with another picture. */
  children?: React.ReactNode;
}) {
  // Full size from 64px up; smaller pictures (a trip's, beside its name) get a smaller badge.
  const badge = Math.min(26, Math.round(size * 0.4));
  const ref = useRef<View>(null);
  return (
    <PressBtn ref={ref} collapsable={false} style={s.wrap} onPress={() => measureAnchor(ref, onPress)} activeOpacity={0.8}>
      {children ?? <ProfileAvatar photoUri={photoUri} size={size} />}
      <View style={[s.badge, { width: badge, height: badge, borderRadius: badge / 2 }]}>
        <PencilIcon size={Math.round(badge / 2)} color={C.text} />
      </View>
    </PressBtn>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'relative' },
  badge: {
    position: 'absolute', bottom: 0, right: 0,
    backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: C.bg,
  },
});
