import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ComponentType } from 'react';
import { Keyboard, Platform, ScrollView, StyleSheet, TextInput, View, type ScrollViewProps } from 'react-native';
import { useSwipeBlock } from './ModalGrabber';
import { FIELD_HELPER_ROOM, KEYBOARD_CLEARANCE, keyboardOverlap } from '@/utils/keyboard';

const MARGIN = 16;
// Room to keep clear under a search field whose suggestions list opens below it.
export const DROPDOWN_REVEAL = 240;

// Fields with no list opening under them (Input's default). The room `revealBelow` asks for is for a
// search with suggestions; a plain field only keeps a helper line's room under it (FIELD_HELPER_ROOM),
// so tapping into one never scrolls the page unless it is within KEYBOARD_CLEARANCE of the keyboard.
export const plainFields = new WeakSet<object>();

type Props = ScrollViewProps & {
  /** Extra space to keep visible under the focused field (e.g. DROPDOWN_REVEAL for a search with suggestions). */
  revealBelow?: number;
  /** A ScrollView-compatible container to render instead (e.g. the draggable list's NestableScrollContainer). */
  component?: ComponentType<any>;
  /**
   * A view (the form's buttons, say) sitting below the fields that is kept in view with them: when a field
   * is focused the page rises until this view's bottom clears the keyboard by the usual distance, as far
   * as the field itself can stay on screen. Give it `collapsable={false}`.
   */
  keepInView?: React.RefObject<View | null>;
};

// The one scroll container for anything with text fields — full screens and pop-up cards alike.
// Whenever a field inside it is focused while the keyboard is up (including tapping from one field
// to the next), it scrolls just enough that the field, plus what hangs under it, sits at least
// KEYBOARD_CLEARANCE above the keyboard (and not at all when it already does), and pads its content by however much the keyboard overlaps it so even the
// last field can scroll that far. Replaces the per-screen mix of KeyboardAvoidingView and
// automaticallyAdjustKeyboardInsets, which each covered some layouts and not others.
export const KeyboardAwareScrollView = forwardRef<ScrollView, Props>(
  function KeyboardAwareScrollView({ revealBelow = 0, keepInView, component: Container = ScrollView as ComponentType<any>, children, style, contentContainerStyle, ...props }, ref) {
    const scrollRef = useRef<ScrollView>(null);
    // In a pop-up: scrolled down from the top, a swipe down scrolls rather than closing the card.
    const swipe = useSwipeBlock();
    useImperativeHandle(ref, () => scrollRef.current as ScrollView);
    const contentRef = useRef<View>(null);
    const keyboardTop = useRef<number | null>(null);
    const [bottomPad, setBottomPad] = useState(0);
    const [viewH, setViewH] = useState(0);

    useEffect(() => {
      let lastFocused: unknown = null;
      let revealTimer: ReturnType<typeof setTimeout> | undefined;
      let pending = false;
      let hideTimer: ReturnType<typeof setTimeout> | undefined;

      const reveal = () => {
        const input = TextInput.State.currentlyFocusedInput?.() as any;
        const scroll = scrollRef.current as any;
        const content = contentRef.current as any;
        // Going from one field to another with the keyboard already up: the keyboard is changing under
        // the finger (email → password swaps its keys), so the page jumps rather than scrolling as well.
        const switched = lastFocused != null && input !== lastFocused;
        lastFocused = input;
        if (!input || !scroll?.measureInWindow || !content || keyboardTop.current == null) return;
        scroll.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
          const kbTopNow = keyboardTop.current;
          if (kbTopNow == null) return;
          const kbTop: number = kbTopNow;
          setViewH(sh);
          // A scroll view that reaches behind the keyboard needs room to scroll its last field clear of it.
          // One that already ends above it (a pop-up sheet, which sits KEYBOARD_CLEARANCE over the keys) needs
          // none: padding there only opens an empty gap between its buttons and the keyboard.
          const behind = sy + sh - kbTop;
          setBottomPad(behind > 0 ? behind + KEYBOARD_CLEARANCE + FIELD_HELPER_ROOM : Math.max(0, behind + KEYBOARD_CLEARANCE));
          // measureLayout fails when the focused field isn't inside this scroll view (e.g. it's in
          // a pop-up over this screen) — then there's nothing for this one to do.
          input.measureLayout(content, (_x: number, y: number, _w: number, h: number) => {
            const keep = keepInView?.current as any;
            if (!keep?.measureLayout) { place(y, h, 0); return; }
            keep.measureLayout(content, (_kx: number, ky: number, _kw: number, kh: number) => place(y, h, ky + kh - (y + h)), () => place(y, h, 0));
          }, () => {});

          function place(y: number, h: number, keepBelow: number) {
            // The content view starts at the top of the scrolled content, so how far it sits above
            // the scroll view's top edge is the current scroll offset.
            content.measureInWindow((_cx: number, cy: number) => {
              const offset = sy - cy;
              const visibleH = Math.min(sh, kbTop - sy) - KEYBOARD_CLEARANCE;
              if (visibleH <= 0) return;
              let target = offset;
              const below = Math.max(plainFields.has(input) ? FIELD_HELPER_ROOM : revealBelow, keepBelow);
              if (y + h + below > offset + visibleH) target = Math.min(y + h + below - visibleH, y - MARGIN);
              else if (y < offset + MARGIN) target = y - MARGIN;
              if (Math.abs(target - offset) < 1) return;
              // Let the bottom padding render first so a target past the old content end is reachable.
              setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, target), animated: !switched }), 30);
            });
          }
        });
      };

      const showEvt = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
      const show = Keyboard.addListener(showEvt, (e) => {
        // Moving between fields can hide the keyboard and bring it straight back; that isn't a close.
        clearTimeout(hideTimer);
        const overlap = keyboardOverlap(e);
        keyboardTop.current = overlap > 0 ? e.endCoordinates.screenY : null;
        if (overlap === 0) { setBottomPad(0); return; }
        // Wait out the keyboard (and any pop-up lifting with it) before measuring. Moving between
        // fields with different keyboards (email → password) fires this twice in a row; only the
        // last one should scroll, or the content is dragged one way and then the other.
        clearTimeout(revealTimer);
        pending = true;
        revealTimer = setTimeout(() => { pending = false; reveal(); }, (e.duration || 250) + 20);
      });
      const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
        clearTimeout(revealTimer);
        pending = false;
        // Held back a moment: switching fields often hides the keyboard and shows it again straight
        // away, and the padding collapsing and re-growing between the two made the page jump.
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => { keyboardTop.current = null; setBottomPad(0); }, 150);
      });
      // Moving focus between fields doesn't always re-fire a keyboard event, so also notice it here.
      const poll = setInterval(() => {
        if (keyboardTop.current == null || pending) return;
        const current = TextInput.State.currentlyFocusedInput?.();
        if (current && current !== lastFocused) reveal();
      }, 200);
      return () => { show.remove(); hide.remove(); clearInterval(poll); clearTimeout(revealTimer); clearTimeout(hideTimer); };
    }, [revealBelow, keepInView]);

    return (
      <Container
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        style={[{ flexShrink: 1 }, style]}
        {...props}
        scrollEnabled={(props.scrollEnabled ?? true) && swipe.scrollEnabled}
        onLayout={(e: any) => { swipe.onLayout(e); props.onLayout?.(e); }}
        onContentSizeChange={(w: number, h: number) => { swipe.onContentSizeChange(w, h); props.onContentSizeChange?.(w, h); }}
        onTouchStart={(e: any) => { swipe.onTouchStart(); props.onTouchStart?.(e); }}
        onScroll={(e: any) => { swipe.onScroll(e); props.onScroll?.(e); }}
        onScrollBeginDrag={(e: any) => { swipe.onScrollBeginDrag(e); props.onScrollBeginDrag?.(e); }}
        onScrollEndDrag={(e: any) => { swipe.onScrollEndDrag(e); props.onScrollEndDrag?.(e); }}
        onMomentumScrollEnd={(e: any) => { swipe.onScrollEnd(e); props.onMomentumScrollEnd?.(e); }}
        scrollEventThrottle={props.scrollEventThrottle ?? swipe.scrollEventThrottle}
        // The caller's content style (padding, gap, flexGrow…) goes on the measured inner View so
        // it lays out exactly as before; only flexGrow is mirrored so "fill the screen" layouts still fill.
        // The room the keyboard needs is the content container's own bottom padding, not a spacer
        // inside the content: a spacer in a centered layout (sign in) pushed the whole form up.
        contentContainerStyle={{ flexGrow: StyleSheet.flatten(contentContainerStyle)?.flexGrow ?? 0, paddingBottom: bottomPad }}
      >
        <View ref={contentRef} collapsable={false}
          // While padded, a "fill the screen" layout keeps filling just the screen, so what's centered stays put.
          style={[contentContainerStyle, bottomPad > 0 && viewH > 0 && StyleSheet.flatten(contentContainerStyle)?.flexGrow ? { minHeight: viewH } : null]}>
          {children}
        </View>
      </Container>
    );
  },
);
