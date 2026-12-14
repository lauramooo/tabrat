import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, LayoutAnimation, Platform, type KeyboardEvent } from 'react-native';

// The one rule for how far text fields keep from the keyboard, so every screen and pop-up behaves
// alike: a field (plus whatever hangs under it — a helper line like "Checking availability…") stays
// at least KEYBOARD_CLEARANCE above the keyboard. Farther than that, nothing moves; closer, the page
// (or pop-up) shifts up just enough to restore exactly that distance — never more.
export const KEYBOARD_CLEARANCE = 24;
// What is counted as hanging under a plain field: one helper line and its gap.
export const FIELD_HELPER_ROOM = 28;

// How much of the app window the on-screen keyboard currently covers, in points (0 when hidden).
// Measured from the keyboard's top edge rather than its reported height so it stays right when the
// app runs in a window smaller than the screen (an iPhone-only app on iPad).
export function keyboardOverlap(e: KeyboardEvent): number {
  return Math.max(0, Dimensions.get('window').height - e.endCoordinates.screenY);
}

// iOS only: Android resizes the window for the keyboard on its own, so lifting content there too
// would double the gap.
export function useKeyboardOverlap(): number {
  const [overlap, setOverlap] = useState(0);
  const current = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const update = (e: KeyboardEvent, next: number) => {
      // Moving between two fields that share a keyboard fires this with nothing changed; an animation
      // queued for a re-render that never comes would instead play on whatever lays out next (a typed digit).
      if (next === current.current) return;
      current.current = next;
      // Only things that already exist move: a create/delete animation fades whatever mounts in the
      // same moment (a tab's fields, a switched screen) from transparent, which read as a gray flash.
      LayoutAnimation.configureNext({ duration: e.duration || 250, update: { type: LayoutAnimation.Types.keyboard } });
      setOverlap(next);
      // Every component using this hook queues the animation, but only those whose layout actually
      // moves play it; on the rest it would wait and then animate whatever lays out next — a sheet
      // opening a moment later stretching up the screen and settling back. Once this change has laid
      // out, whatever is still queued is swapped for an instant one.
      clearTimeout(settle.current);
      settle.current = setTimeout(() => LayoutAnimation.configureNext({ duration: 1, update: { type: 'linear' } }), (e.duration || 250) + 100);
    };
    const show = Keyboard.addListener('keyboardWillChangeFrame', (e) => update(e, keyboardOverlap(e)));
    const hide = Keyboard.addListener('keyboardWillHide', (e) => update(e, 0));
    return () => { show.remove(); hide.remove(); clearTimeout(settle.current); };
  }, []);
  return overlap;
}
