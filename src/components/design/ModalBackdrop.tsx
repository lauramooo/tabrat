import { useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, LayoutAnimation, Animated, Platform, Pressable, StyleSheet, TextInput, type StyleProp, type ViewStyle } from 'react-native';
import { FIELD_HELPER_ROOM, KEYBOARD_CLEARANCE } from '@/utils/keyboard';
import { CopiedToastHost } from './CopiedToast';
import { Dim } from './Dim';

// The dimmed, tap-to-dismiss layer behind every pop-up card. The card is centered; while the keyboard
// is open it is lifted only as far as it takes to keep the focused field (and a helper line under it)
// KEYBOARD_CLEARANCE above the keyboard — a field already farther than that doesn't move the card.
// The lift is never more than clears the keyboard, so cards should cap their height (maxHeight:
// '100%') and let their inner KeyboardAwareScrollView shrink so a tall card still fits. Every modal —
// CenteredModal and the few hand-built ones — goes through this so pop-ups all behave the same.
export function ModalBackdrop({ style, onPress, children, lift = true, dim }: {
  style?: StyleProp<ViewStyle>; onPress: () => void; children: React.ReactNode;
  /** Darkens the page behind (`Dim`): true for a dim that comes with the Modal, or an Animated value to fade it with a sheet's rise. */
  dim?: boolean | Animated.Value | Animated.AnimatedInterpolation<number>;
  /** False for a sheet: it reaches down behind the keyboard itself (see `sheetBottomPad`), not lifted above it. */
  lift?: boolean;
}) {
  const [pad, setPad] = useState(0);
  const padRef = useRef(0);
  const flat = StyleSheet.flatten(style);
  const basePad = flat?.paddingBottom ?? flat?.padding ?? 0;

  // iOS only: Android resizes the window for the keyboard on its own.
  useEffect(() => {
    if (Platform.OS !== 'ios' || !lift) return;
    let kbTop: number | null = null;
    let duration = 250;
    let lastFocused: unknown = null;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const apply = (next: number) => {
      if (Math.abs(next - padRef.current) < 1) return;
      padRef.current = next;
      LayoutAnimation.configureNext({ duration, update: { type: LayoutAnimation.Types.keyboard } });
      setPad(next);
    };
    const update = () => {
      const input = TextInput.State.currentlyFocusedInput?.() as any;
      lastFocused = input;
      if (kbTop == null) { apply(0); return; }
      const top = kbTop;
      const overlap = Math.max(0, Dimensions.get('window').height - top);
      if (!input?.measureInWindow) { apply(overlap); return; }
      input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        // The card is centered, so it moves half as far as the padding grows. y already includes
        // the lift in place now; add it back to ask what the field needs from where it started.
        const lifted = padRef.current / 2;
        const need = y + h + FIELD_HELPER_ROOM + KEYBOARD_CLEARANCE - top + lifted;
        apply(Math.min(Math.max(0, need) * 2, overlap));
      });
    };
    const show = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      clearTimeout(hideTimer);
      kbTop = e.endCoordinates.screenY < Dimensions.get('window').height ? e.endCoordinates.screenY : null;
      duration = e.duration || 250;
      update();
    });
    // Held back a moment: moving between fields can hide the keyboard and show it again at once.
    const hide = Keyboard.addListener('keyboardWillHide', (e) => {
      duration = e.duration || 250;
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { kbTop = null; update(); }, 120);
    });
    // Moving from one field to another doesn't always fire a keyboard event.
    const poll = setInterval(() => {
      if (kbTop != null && TextInput.State.currentlyFocusedInput?.() !== lastFocused) update();
    }, 200);
    return () => { show.remove(); hide.remove(); clearInterval(poll); clearTimeout(hideTimer); };
  }, [lift]);

  return (
    <Pressable style={[style, lift && pad > 0 && { paddingBottom: (typeof basePad === 'number' ? basePad : 0) + pad }]} onPress={onPress}>
      {dim != null && dim !== false && <Dim opacity={dim === true ? undefined : dim} />}
      <CopiedToastHost>{children}</CopiedToastHost>
    </Pressable>
  );
}
