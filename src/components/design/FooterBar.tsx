import { createContext, useContext } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '@/constants/colors';
import { Footer, footerEdgeGap, Spacing } from '@/constants/spacing';

/** True inside a page's footer: the one place a big primary button is black. */
export const InFooter = createContext(false);
export const useInFooter = () => useContext(InFooter);

/**
 * The strip along the bottom of the screen that holds a page's buttons — and the tab bar's tabs. One component for
 * all of them, so they sit at the same height: where it sits is `Footer` (spacing.ts) and nothing else, and no
 * caller can restyle it.
 *
 * A lone button fills the width; `row` sets several side by side (give the main one `flex: 1`), the main (primary /
 * black) button always last, on the right. `note` is a line
 * above the buttons (a warning), starting at the same margin.
 *
 * Inside a page that already keeps clear of the bottom safe area (a `SafeAreaView`, a bill's sheet) it's placed as
 * it is. `edge` is for one laid straight on the screen's bottom edge (the tab bar, a full-screen pop-up): it keeps
 * clear of the safe area itself, so its buttons still end up in the same place. `background` fills it right down to
 * the edge; `raised` adds the tab bar's top line and shadow.
 */
export function FooterBar({ children, note, row, edge, background, raised }: {
  children: React.ReactNode; note?: React.ReactNode; row?: boolean; edge?: boolean; background?: string; raised?: boolean;
}) {
  const { bottom } = useSafeAreaInsets();
  // How far into the safe area (the home indicator's strip) the buttons drop, so they sit nearer the screen's edge.
  const drop = Math.min(bottom, Footer.dropIntoSafeArea);
  const place: StyleProp<ViewStyle> = edge ? { paddingBottom: footerEdgeGap(bottom) } : { marginBottom: -drop };
  return (
    <InFooter.Provider value>
      <View style={[s.bar, place, !!background && { backgroundColor: background }, raised && s.raised]}>
        {note}
        {row ? <View style={s.row}>{children}</View> : children}
      </View>
    </InFooter.Provider>
  );
}

/** A pop-up's buttons: small ones, along the bottom right, the same distance under what they close. */
export function ModalButtons({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.modal, style]}>{children}</View>;
}

const s = StyleSheet.create({
  bar: { paddingHorizontal: Footer.paddingHorizontal, paddingTop: Footer.paddingTop, paddingBottom: Footer.paddingBottom, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Footer.gap },
  // Kept apart from the page above it by a line and a soft upward shadow (the tab bar).
  raised: { borderTopWidth: 1, borderTopColor: C.border, boxShadow: '0px -4px 12px rgba(0,0,0,0.06)', elevation: 10 },
  modal: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.md },
});
