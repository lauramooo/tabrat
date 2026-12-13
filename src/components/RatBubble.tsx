import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CheckCircleIcon, PlusIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';

/** The one size of a rat's bubble, wherever rats sit side by side (Assign's Splitting with, the Split tab's Balances, the share sheet). */
export const RAT_BUBBLE = 52;

/**
 * A rat as a bubble: the circle with their photo or initials, their name under it.
 * - `kind="rat"` (default): the avatar. `ring` draws the black ring (the one picked); `checked` the yellow tick (on the bill).
 * - `kind="all"`: the grey "All" circle that leads a row of rats.
 * - `kind="invite"`: the dashed + circle, the way to add one more.
 * `emphasis` sets the name: `on` bold, `off` quiet, `plain` the normal weight. `faded` is for a suggestion who isn't on yet.
 * `caption` is a small line under the name ("you", "guest").
 */
export function RatBubble({ name, index = 0, kind = 'rat', label, caption, ring, checked, faded, emphasis = 'plain', onPress, accessibilityLabel }: {
  name?: string;
  index?: number;
  kind?: 'rat' | 'all' | 'invite';
  /** Under the circle, when it isn't the name (All, Invite). */
  label?: string;
  caption?: string;
  ring?: boolean;
  checked?: boolean;
  faded?: boolean;
  emphasis?: 'on' | 'off' | 'plain';
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const text = label ?? name ?? '';
  return (
    <PressBtn style={[st.bubble, faded && st.faded]} onPress={onPress} activeOpacity={0.6} noShadow accessibilityLabel={accessibilityLabel}>
      <View>
        {kind === 'all' && <View style={st.allCircle}><Text style={st.allText}>All</Text></View>}
        {kind === 'invite' && <View style={st.invite}><PlusIcon color={C.text} size={20} /></View>}
        {kind === 'rat' && <Avatar name={name ?? ''} index={index} size={RAT_BUBBLE} />}
        {ring && <View pointerEvents="none" style={st.ring} />}
        {checked && <View pointerEvents="none" style={st.tick}><CheckCircleIcon size={22} color={C.text} filled fillColor={C.yellow} /></View>}
      </View>
      <Text style={[st.name, emphasis === 'on' && st.nameOn, emphasis === 'off' && st.nameOff]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{text}</Text>
      {!!caption && <Text style={st.caption}>{caption}</Text>}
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
  ring: { position: 'absolute', top: 0, left: 0, width: RAT_BUBBLE, height: RAT_BUBBLE, borderRadius: RAT_BUBBLE / 2, borderWidth: 1.5, borderColor: C.text },
  tick: { position: 'absolute', right: -6, bottom: -4, borderRadius: 13, borderWidth: 2, borderColor: C.bg, backgroundColor: C.bg },
  name: { ...Type.caption, textAlign: 'center', color: C.text, fontFamily: 'Poppins_600SemiBold' },
  nameOn: { fontFamily: 'Poppins_900Black', color: C.text },
  nameOff: { color: C.textSub },
  caption: { ...Type.caption, color: C.textSub, marginTop: -9 },
});
