import { StyleSheet, View } from 'react-native';
import { useNickname } from '@/utils/nicknames';
import { HouseholdAvatar } from '@/components/HouseholdAvatar';
import { togetherName } from '@/utils/households';
import { PlusIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { CheckMark } from '@/components/design/CircleButtons';
import { ROW_BADGE } from '@/components/design/RowBadge';
import { Type } from '@/constants/typography';

/** The one size of a rat's bubble, wherever rats sit side by side (Assign's Splitting with, the Split tab's Balances, the share sheet). */
export const RAT_BUBBLE = ROW_BADGE;
/** The picked rat's ring: how thick, and how far out from the circle (a 2pt gap, then the stroke). */
export const RING_W = 3;
const RING_OUT = RING_W + 2;

/**
 * A rat as a bubble: the circle with their photo or initials, their name under it.
 * - `kind="rat"` (default): the avatar. `ring` draws the yellow ring (the one picked); `checked` the yellow tick (on the bill).
 * - `kind="all"`: the grey "All" circle that leads a row of rats.
 * - `kind="invite"`: the dashed + circle, the way to add one more.
 * `emphasis` sets the name: `on` bold, `off` quiet, `plain` the normal weight. `faded` is for a suggestion who isn't on yet.
 * `caption` is a small line under the name ("you", "guest").
 */
export function RatBubble({ name, index = 0, kind = 'rat', household, label, caption, reserveCaption, ring, checked, faded, emphasis = 'plain', onPress, onLongPress, accessibilityLabel }: {
  name?: string;
  index?: number;
  kind?: 'rat' | 'all' | 'invite';
  /** Rats who settle up as one: both in the bubble, both names under it. */
  household?: { name: string; index: number }[];
  /** Under the circle, when it isn't the name (All, Invite). */
  label?: string;
  /** A word ("you") or, for a rat's standing, a chip (the Rats tab's Pinned). */
  caption?: string | React.ReactNode;
  /** Keeps the caption's room when there's none, so a row of bubbles doesn't change height as captions come and go. */
  reserveCaption?: boolean;
  ring?: boolean;
  checked?: boolean;
  faded?: boolean;
  emphasis?: 'on' | 'off' | 'plain';
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
}) {
  const nick = useNickname();
  const text = label ?? togetherName(household?.map((h) => h.name) ?? [name ?? ''], nick);
  return (
    <PressBtn style={[st.bubble, faded && st.faded]} onPress={onPress} onLongPress={onLongPress} activeOpacity={0.6} noShadow accessibilityLabel={accessibilityLabel}>
      <View>
        {kind === 'all' && <View style={st.allCircle}><Text style={st.allText}>All</Text></View>}
        {kind === 'invite' && <View style={st.invite}><PlusIcon color={C.text} size={20} /></View>}
        {kind === 'rat' && <HouseholdAvatar names={household?.map((h) => h.name) ?? [name ?? '']} indexOf={(n) => household?.find((h) => h.name === n)?.index ?? index} size={RAT_BUBBLE} />}
        {ring && <View pointerEvents="none" style={st.ring} />}
        {checked && <View pointerEvents="none" style={st.tick}><CheckMark /></View>}
      </View>
      <Text style={[st.name, emphasis === 'on' && st.nameOn, emphasis === 'off' && st.nameOff]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{text}</Text>
      {typeof caption === 'string' && !!caption ? <Text style={st.caption}>{caption}</Text>
        : caption && typeof caption !== 'string' ? <View style={st.captionChip}>{caption}</View>
        : reserveCaption ? <Text style={[st.caption, { opacity: 0 }]}> </Text> : null}
    </PressBtn>
  );
}

const st = StyleSheet.create({
  bubble: { alignItems: 'center', gap: 6, width: RAT_BUBBLE + 24 },
  faded: { opacity: 0.45 },
  allCircle: { width: RAT_BUBBLE, height: RAT_BUBBLE, borderRadius: RAT_BUBBLE / 2, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  allText: { ...Type.cardTitle, color: C.text },
  // Dashed: there's no rat there yet.
  invite: { width: RAT_BUBBLE, height: RAT_BUBBLE, borderRadius: RAT_BUBBLE / 2, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  // Round the avatar with a hair of space between: the app's yellow, drawn outside the circle.
  ring: { position: 'absolute', top: -RING_OUT, left: -RING_OUT, width: RAT_BUBBLE + RING_OUT * 2, height: RAT_BUBBLE + RING_OUT * 2, borderRadius: RAT_BUBBLE / 2 + RING_OUT, borderWidth: RING_W, borderColor: C.yellow },
  tick: { position: 'absolute', right: -6, bottom: -4, borderRadius: 13, borderWidth: 2, borderColor: C.bg, backgroundColor: C.bg },
  name: { ...Type.caption, textAlign: 'center', color: C.text, fontFamily: 'Poppins_600SemiBold' },
  nameOn: { fontFamily: 'Poppins_900Black', color: C.text },
  nameOff: { color: C.textSub },
  caption: { ...Type.caption, color: C.textSub, marginTop: -9 },
  // A chip in the caption's place: as wide as the bubble at most, its text shrinking to fit.
  captionChip: { marginTop: -2, maxWidth: RAT_BUBBLE + 24 },
});
