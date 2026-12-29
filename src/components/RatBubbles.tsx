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
  names: { id: string; name: string; /** Their colour; their place in the list when left out. */ index?: number; /** A household: everyone in it, as one bubble. */ household?: { name: string; index: number }[] }[]; scope: string; onPick: (id: string) => void; myName?: string | null;
}) {
  const pick = (id: string) => { selectionHaptic(); onPick(id); };
  return (
    <RatBubbleRow>
      <View style={st.allWrap}>
        <RatBubble kind="all" label="All" reserveCaption ring={!scope} emphasis={!scope ? 'on' : 'off'} onPress={() => pick('')} />
        <View style={st.rule} />
      </View>
      {meFirst(names.map((n, i) => ({ ...n, i })), (n) => n.name, myName).map((n) => {
        const i = n.index ?? n.i;
        const on = scope === n.id;
        return (
          <RatBubble key={n.id} name={n.name} index={i} household={n.household} ring={on} emphasis={on ? 'on' : 'off'} onPress={() => pick(n.id)}
            reserveCaption caption={myName && sameName(n.name, myName) ? 'you' : undefined} />
        );
      })}
    </RatBubbleRow>
  );
}

/**
 * The one row rat bubbles sit in, side by side and swiped sideways: a bill's and a group's rats (`RatBubbles`) and
 * the Rats tab's Pinned. Out to the screen's edges (its parent keeps the page margin), the bubbles 4pt apart, with
 * room above for the ring.
 */
export function RatBubbleRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={st.scroll} contentContainerStyle={st.row}>
      {children}
    </ScrollView>
  );
}

/**
 * A heading over a row of rat bubbles — a tab's and a group's BALANCES, the Rats tab's Squeaky rats. The one place the
 * gap between the heading and the bubbles is set, so it's the same everywhere. `right` sits at the heading's right
 * (the group's share button); `children` is the row (`RatBubbles`, or a `RatBubbleRow` of bubbles).
 */
export function RatBubbleSection({ heading, right, children }: { heading: React.ReactNode; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View>
      <View style={st.head}>{heading}{right}</View>
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm },
  scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -Spacing.screen },
  // Room above for the ring, which sits outside the circle and would be cut off at the scroll's edge.
  row: { paddingHorizontal: Spacing.screen, paddingTop: BUBBLE_ROW_TOP, gap: 4 },
  allWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  // Shorter than the bubbles, centred on their circles.
  rule: { width: 1, height: RULE, marginTop: (RAT_BUBBLE - RULE) / 2, backgroundColor: C.border },
});
