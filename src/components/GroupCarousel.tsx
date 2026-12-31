import { useState } from 'react';
import { Image, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { BorderlessButton } from 'react-native-gesture-handler';
import { interpolate, Extrapolation } from 'react-native-reanimated';
import { PinIcon } from '@/components/FigmaIcons';
import { GroupArt } from '@/components/GroupArt';
import type { GroupKind, GroupRatId } from '@/types';
import { groupLook } from '@/utils/groupKinds';
import { Card, SnapCarousel } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { balanceText, type ItemBalance } from '@/utils/useMyBalances';

// Home's groups carousel — the cover cards and the snapping row they sit in — shared with a rat's page, so a group
// looks the same wherever it's shown as a card.

// Round the photo inside the card, like a polaroid's border.
const POLAROID_PAD = Spacing.md;
// The photo's height for its width.
const PHOTO_RATIO = 0.72;
// Negative: a card shrinks toward its centre when it isn't in focus, which leaves a gap on each side of it,
// so the cards are pulled together by that much to sit a few pixels apart.
const CAROUSEL_GAP = -12;
// The cards out of focus shrink to this fraction of the one in focus.
const CAROUSEL_SIDE_SCALE = 0.8;

// A gesture-handler button, so tapping the pin doesn't also open the card it sits on.
function PinButton({ color, pinned, onToggle, style }: {
  color: string; pinned: boolean; onToggle: () => void; style?: React.ComponentProps<typeof BorderlessButton>['style'];
}) {
  return (
    <BorderlessButton style={style} hitSlop={10} onPress={() => { selectionHaptic(); onToggle(); }}>
      <PinIcon color={color} size={15} filled={pinned} />
    </BorderlessButton>
  );
}

// A group carousel card as a polaroid: its photo inset in the card, or its kind's colour and picture when it has none
// (`GroupArt`); the pin in the photo's corner; then
// the name, and where the user stands beside their amount.
export function CoverCard({ title, kind, rat, photoUri, balance, width, pinned, onTogglePin, onPress }: {
  title: string;
  kind: GroupKind;
  /** A couple's picture. */
  rat?: GroupRatId;
  photoUri?: string | null;
  balance: ItemBalance; width: number;
  pinned: boolean; onTogglePin: () => void; onPress: () => void;
}) {
  // Remembers a photo that failed to load (a stale web blob: URI after reload) — falls back to the color.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const showPhoto = !!photoUri && photoUri !== failedPhoto;
  const { bg, fg } = groupLook(kind);
  const { label, amount } = balanceText(balance);
  const photoW = width - POLAROID_PAD * 2;
  const photoH = Math.round(photoW * PHOTO_RATIO);

  return (
    // The pin is a sibling of the card, not a child: on web both render as <button>, and buttons can't nest.
    <View style={{ width }}>
    <Card row={false} padding={POLAROID_PAD} radius={Radius.lg} strokeOver onPress={onPress} pressBorderColor={bg}>
      <View style={[s.photo, { height: photoH, backgroundColor: bg }]}>
        {showPhoto
          ? <Image source={{ uri: photoUri! }} style={StyleSheet.absoluteFill} onError={() => setFailedPhoto(photoUri!)} />
          : <View style={s.coverArt} pointerEvents="none"><GroupArt kind={kind} rat={rat} width={photoW} height={photoH} /></View>}
      </View>
      <View style={s.body}>
        <Text style={s.name} numberOfLines={1}>{title}</Text>
        <View style={s.balanceRow}>
          <Text style={s.label} numberOfLines={1}>{label}</Text>
          {amount != null && <Text style={s.amount} numberOfLines={1}>{fmt(amount, balance.currency)}</Text>}
        </View>
      </View>
    </Card>
    <PinButton color={showPhoto ? C.bg : fg} pinned={pinned} onToggle={onTogglePin} style={s.pin} />
    </View>
  );
}

// The cards keep a fixed width and snap one at a time (the shared `SnapCarousel`): the one in focus is the biggest and sits
// a little in from the left edge, with the next peeking in on the right and the last one swiped past on the left, each
// shrinking as it's swiped away from focus. A tick of haptics each time focus moves to another card.
const shrinkAway = (distance: number) => {
  'worklet';
  return { transform: [{ scale: interpolate(distance, [-1, 0, 1], [CAROUSEL_SIDE_SCALE, 1, CAROUSEL_SIDE_SCALE], Extrapolation.CLAMP) }] };
};

export function GroupCarousel({ heading, style, count, frontKey, end, children }: {
  /** The section's heading over the cards. */
  heading: React.ReactNode;
  /** After the last card, never in focus (Home's + Create). */
  end?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  count: number;
  /** The first card's id — when pinning brings a different card to the front, scroll back to show it. */
  frontKey?: string;
  children: (card: { width: number; item: (index: number, node: React.ReactNode) => React.ReactNode }) => React.ReactNode[];
}) {
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.round(screenWidth * 0.5);
  return (
    <View style={style}>
      {heading}
      <SnapCarousel gap={CAROUSEL_GAP} itemStyle={shrinkAway} resetKey={frontKey} scrollEnabled={count > 1 || !!end} end={end && <View style={s.end}>{end}</View>}>
        {children({ width: cardWidth, item: (_index, node) => node })}
      </SnapCarousel>
    </View>
  );
}


const s = StyleSheet.create({
  // Clear of the last card: undoes the cards' negative gap, then the usual space.
  end: { marginLeft: -CAROUSEL_GAP + Spacing.md },
  photo: { borderRadius: Radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  // The placeholder drawing (an event's rat, close up), filling the photo.
  coverArt: { position: 'absolute', left: 0, right: 0, bottom: 0, opacity: 0.3 },
  pin: { position: 'absolute', top: POLAROID_PAD + Spacing.sm, right: POLAROID_PAD + Spacing.sm, zIndex: 1 },
  body: { paddingTop: Spacing.sm, gap: 2 },
  name: { ...Type.cardTitle, color: C.text },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  label: { ...Type.cardDesc, color: C.textSub, flexShrink: 1 },
  // Tight lineHeight: Poppins' default line box leaves a big gap above and below it.
  amount: { ...Type.h3, color: C.text, lineHeight: 24 },
});
