import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { PARTY_BADGE_BOX, PARTY_COVER_BOX, PartyRatArt } from '@/components/FigmaIcons';
import { IconBadge } from '@/components/design/IconBadge';
import { COUPLE_RATS } from '@/components/coupleRats';
import { EVENT_RATS } from '@/components/eventRats';
import { GROUP_RATS, type GroupRat } from '@/components/groupRats';
import { HOME_RATS } from '@/components/homeRats';
import { CHEESE_RAT } from '@/components/otherRats';
import { TRIP_RATS } from '@/components/tripRats';
import { C } from '@/constants/colors';
import type { GroupKind, GroupRatId } from '@/types';
import { groupLook, KIND_RAT } from '@/utils/groupKinds';

// Every rat but the party one, which is its own drawing in FigmaIcons.
const PARTY_RAT = 7;
const ART: Record<Exclude<GroupRatId, typeof PARTY_RAT>, GroupRat> = {
  1: GROUP_RATS.couple, 2: COUPLE_RATS[2], 3: COUPLE_RATS[3], 4: GROUP_RATS.trip,
  8: GROUP_RATS.other, 9: GROUP_RATS.home, 10: HOME_RATS[2], 11: HOME_RATS[3],
  12: TRIP_RATS[2], 13: TRIP_RATS[3], 14: EVENT_RATS[2], 15: EVENT_RATS[3], 16: CHEESE_RAT,
};

// A cover's shape changes with the screen (its status bar, how wide it is), so its whole frame always fits, standing on the
// bottom edge, with a little more of the drawing at the sides where there's room. Filling it would zoom in and lose the frame's margins.
const COVER_FIT = 'xMidYMax meet';

/**
 * A group's picture while it has no photo: the rat picked for it (`rat`, from `groupRat` in utils/groupKinds.ts), else its
 * kind's own, in `C.groupInk`, see-through black, over the kind's light colour (`groupLook`). Never a plane or a house.
 * `cover` frames it for a group's cover, clear of the buttons; a square one is a badge, framed close in; otherwise it's framed for a card.
 */
export function GroupArt({ kind, rat: id = KIND_RAT[kind], width, height, cover }: { kind: GroupKind; rat?: GroupRatId; width: number; height: number; cover?: boolean }) {
  if (id === PARTY_RAT) return <PartyRatArt width={width} height={height} color={C.groupInk} box={cover ? PARTY_COVER_BOX : width === height ? PARTY_BADGE_BOX : undefined} fit={cover ? COVER_FIT : undefined} />;
  const rat = ART[id];
  return (
    <Svg width={width} height={height} viewBox={cover ? rat.cover : width === height ? rat.badge : rat.card} preserveAspectRatio={cover ? COVER_FIT : 'xMidYMid slice'}>
      <Path d={rat.ink} fill={C.groupInk} fillRule="evenodd" />
    </Svg>
  );
}

/** What the photo menu's View photo shows while a group has no photo: its picture, on its colour. */
export const groupPhotoFallback = (kind: GroupKind, rat?: GroupRatId) => ({
  bg: groupLook(kind).bg,
  art: (width: number, height: number) => <GroupArt kind={kind} rat={rat} width={width} height={height} />,
});

/** A group's round badge: its photo, or its colour with its picture (a group's receipt, the photo button). */
export function GroupBadge({ kind, rat, photoUri, size }: { kind: GroupKind; rat?: GroupRatId; photoUri?: string | null; size: number }) {
  return (
    <IconBadge size={size} bg={groupLook(kind).bg} photoUri={photoUri}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }}>
        <GroupArt kind={kind} rat={rat} width={size} height={size} />
      </View>
    </IconBadge>
  );
}
