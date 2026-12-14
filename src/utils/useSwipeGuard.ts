import { useRef, type RefObject } from 'react';
import type { Swipeable } from 'react-native-gesture-handler';

/**
 * For a swipeable row whose card also opens something when tapped. Lifting the finger at the end
 * of a swipe counts as a tap on the card too, so without this every swipe opened the edit pop-up.
 * `swipeProps` go on the Swipeable; `guard(fn)` wraps the card's onPress: it does nothing for a tap
 * that ends a swipe, and a tap on a card that's swiped open just closes it again.
 */
export function useSwipeGuard(ref: RefObject<Swipeable | null>, onOpened?: () => void) {
  const open = useRef(false);
  const last = useRef(0);
  const stamp = () => { last.current = Date.now(); };
  const swipeProps = {
    onSwipeableOpenStartDrag: stamp,
    onSwipeableCloseStartDrag: stamp,
    onSwipeableWillOpen: stamp,
    onSwipeableWillClose: stamp,
    onSwipeableOpen: () => { open.current = true; stamp(); onOpened?.(); },
    onSwipeableClose: () => { open.current = false; stamp(); },
  };
  const guard = <A extends unknown[]>(fn?: (...args: A) => void) => (...args: A) => {
    if (open.current) { ref.current?.close(); return; }
    if (Date.now() - last.current < 500) return;
    fn?.(...args);
  };
  return { swipeProps, guard };
}
