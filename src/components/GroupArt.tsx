import { View } from 'react-native';
import { PARTY_COVER_BOX, PartyRatArt } from '@/components/FigmaIcons';
import { IconBadge } from '@/components/design/IconBadge';
import type { GroupKind } from '@/types';
import { groupLook } from '@/utils/groupKinds';

/**
 * A group's picture while it has no photo: the party rat in its kind's dark colour, over its light one (`groupLook`) —
 * the same drawing for every kind, each in its own colours. Never a plane or a house. `cover` frames the rat for a
 * group's cover (its neck in, its hat clear of the buttons); otherwise it's close on its head.
 */
export function GroupArt({ kind, width, height, cover }: { kind: GroupKind; width: number; height: number; cover?: boolean }) {
  return <PartyRatArt width={width} height={height} color={groupLook(kind).fg} box={cover ? PARTY_COVER_BOX : undefined} />;
}

/** What the photo menu's View photo shows while a group has no photo: its picture, on its colour. */
export const groupPhotoFallback = (kind: GroupKind) => ({
  bg: groupLook(kind).bg,
  art: (width: number, height: number) => <GroupArt kind={kind} width={width} height={height} />,
});

/** A group's round badge: its photo, or its colour with its picture (a group's receipt, the photo button). */
export function GroupBadge({ kind, photoUri, size }: { kind: GroupKind; photoUri?: string | null; size: number }) {
  return (
    <IconBadge size={size} bg={groupLook(kind).bg} photoUri={photoUri}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <GroupArt kind={kind} width={size} height={size} />
      </View>
    </IconBadge>
  );
}
