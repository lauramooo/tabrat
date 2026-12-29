import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MoreIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { selectionHaptic } from '@/utils/haptics';
import { FanMenu, measureFanAnchor, type FanAnchor, type FanItem } from './FanMenu';

// The round white ⋮ on a group's cover, the camera's size beside it.
const ROUND = 32;

/** The ⋮ itself: plain on a page or bill header, `round` (white circle) on a cover photo. */
export function MoreButton({ onPress, round }: { onPress: () => void; round?: boolean }) {
  return (
    <PressBtn onPress={onPress} activeOpacity={round ? 0.7 : 0.5} hitSlop={round ? 6 : 12} noShadow={round}
      style={round ? s.round : undefined} accessibilityLabel="More actions">
      <MoreIcon color={C.text} size={20} />
    </PressBtn>
  );
}

/**
 * Every ⋮ "more actions" button: tapping it fans its options out of it (`FanMenu`) — on its side of the screen,
 * under it when it's near the top. The ⋮ is drawn again over the dim in its place, and tapping it closes the menu.
 */
export function MoreActions({ items, round }: { items: FanItem[]; round?: boolean }) {
  const ref = useRef<View>(null);
  const [anchor, setAnchor] = useState<FanAnchor | null>(null);
  const open = () => { selectionHaptic(); measureFanAnchor(ref, setAnchor); };
  return (
    <>
      <View ref={ref} collapsable={false}><MoreButton round={round} onPress={open} /></View>
      {anchor && (
        <FanMenu anchor={anchor} items={items} onClose={() => setAnchor(null)}
          button={round ? RoundCopy : PlainCopy} />
      )}
    </>
  );
}

// The ⋮ over the fan's dim (FanMenu's `button`); it has no + to turn.
function PlainCopy({ onPress }: { onPress: () => void }) { return <MoreButton onPress={onPress} />; }
function RoundCopy({ onPress }: { onPress: () => void }) { return <MoreButton round onPress={onPress} />; }

const s = StyleSheet.create({
  round: { width: ROUND, height: ROUND, borderRadius: ROUND / 2, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' },
});
