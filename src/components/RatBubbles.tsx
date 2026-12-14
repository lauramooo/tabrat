import { ScrollView, StyleSheet, View } from 'react-native';
import { RAT_BUBBLE, RatBubble } from '@/components/RatBubble';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { meFirst, sameName } from '@/utils/sortPeople';

const RULE = 28;

/**
 * The held header over a bill's rats — Assign's Splitting with, the Split tab's Balances. One set of insets, so the label, the
 * bubbles and the gap under them sit in the same place on both, and the same amount of the page scrolls under it.
 */
export const RATS_HEAD = { paddingHorizontal: Spacing.screen, paddingTop: Spacing.xl, paddingBottom: Spacing.sm } as const;
/** The gap from the held header to what scrolls under it. */
export const RATS_HEAD_GAP = Spacing.lg;
/** Room above a row of bubbles for the ring, which sits outside the circle. */
export const BUBBLE_ROW_TOP = 6;

/**
 * The bill's rats side by side, All first, a line between: the one picked has the yellow ring and a bold
 * name. `scope` is a rat's id, or '' for all rats. The Split tab's Balances and the share sheet both use it.
 */
export function RatBubbles({ names, scope, onPick, myName }: {
  names: { id: string; name: string; /** Their colour; their place in the list when left out. */ index?: number }[]; scope: string; onPick: (id: string) => void; myName?: string | null;
}) {
  const pick = (id: string) => { selectionHaptic(); onPick(id); };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.scroll} contentContainerStyle={st.row}>
      <View style={st.allWrap}>
        <RatBubble kind="all" label="All" reserveCaption ring={!scope} emphasis={!scope ? 'on' : 'off'} onPress={() => pick('')} />
        <View style={st.rule} />
      </View>
      {meFirst(names.map((n, i) => ({ ...n, i })), (n) => n.name, myName).map((n) => {
        const i = n.index ?? n.i;
        const on = scope === n.id;
        return (
          <RatBubble key={n.id} name={n.name} index={i} ring={on} emphasis={on ? 'on' : 'off'} onPress={() => pick(n.id)}
            reserveCaption caption={myName && sameName(n.name, myName) ? 'you' : undefined} />
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -Spacing.screen },
  // Room above for the ring, which sits outside the circle and would be cut off at the scroll's edge.
  row: { paddingHorizontal: Spacing.screen, paddingTop: BUBBLE_ROW_TOP, gap: 4 },
  allWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  // Shorter than the bubbles, centred on their circles.
  rule: { width: 1, height: RULE, marginTop: (RAT_BUBBLE - RULE) / 2, backgroundColor: C.border },
});
