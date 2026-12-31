import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';

// Every pop-up closes the same way: swiped down — from the bar across its top (Profile's) or anywhere on the card
// (`SwipeToClose`); the card follows the finger and, past the line or flung, closes — else it springs back. Change the bar or the gesture here and every
// pop-up changes with it.

// Dragged this far down (or flung), it closes; any less and it springs back.
const DISMISS_DRAG = 80;
const DISMISS_VELOCITY = 600;
// A list in a pop-up pulled down past its top by this much (its bounce, so about twice that under the finger) closes
// the card when let go. A scroll view on iOS keeps a drag for itself, so the card can't follow it there: this is the
// card's swipe for the part of it a list covers.
const OVERSCROLL_DISMISS = 40;

type SwipeCtx = {
  /** The pop-up's close, given by the ModalGrabber inside it (null when it goes). */
  setDismiss: (fn: (() => void) | null) => void;
  /** Called by what's under the finger when a swipe down there means something else (a list scrolled down, a dropdown, a drag). */
  block: () => void;
  /** Closes the card straight away (a list pulled down past its top). */
  dismissNow: () => void;
};
const SwipeContext = createContext<SwipeCtx | null>(null);

// A drag starts closing the card once it's gone this far down, and more down than sideways.
const START_DRAG = 8;
const AnimatedRoot = Reanimated.createAnimatedComponent(GestureHandlerRootView);
// Let go short of the line: back into place, with the same small bounce as before.
const SPRING_BACK = { damping: 18, stiffness: 220 };

/**
 * The card that moves with a `ModalGrabber` inside it: wrap a pop-up's card in this (its `style` is the
 * wrapper's layout — flexShrink, width — so the card sits as it did). The card is swiped down from anywhere on it,
 * not only the bar, except where something under the finger takes a swipe down for itself (`useSwipeBlock`): a list
 * scrolled down from its top, a dropdown, a drag to reorder. Sideways drags (a slider, a carousel) are left alone.
 * `open` puts it back in place each time a pop-up that stays mounted (a CenteredModal) shows again.
 */
export function SwipeToClose({ style, open, children }: {
  style?: StyleProp<ViewStyle>; open?: boolean; children: React.ReactNode;
}) {
  // On the UI thread: a gesture's activate / fail only take effect from a worklet (from JS, Reanimated drops them
  // with "You can not use setGestureState in non-worklet function", and the card never moved).
  const drag = useSharedValue(0);
  const blocked = useSharedValue(false);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const dismiss = useRef<(() => void) | null>(null);
  const ctx = useMemo<SwipeCtx>(() => ({
    setDismiss: (fn) => { dismiss.current = fn; },
    block: () => { blocked.set(true); },
    dismissNow: () => { dismiss.current?.(); },
  }), [blocked]);
  useEffect(() => { if (open) drag.set(0); }, [open, drag]);
  const close = useCallback(() => {
    if (dismiss.current) dismiss.current();
    else drag.set(withSpring(0, SPRING_BACK));
  }, [drag]);
  // Made once: `close` reads the ref when the finger lifts, not while drawing (the rule can't tell).
  /* eslint-disable react-hooks/refs */
  const pan = useMemo(() => Gesture.Pan()
    .manualActivation(true)
    .onTouchesDown((e) => {
      const t = e.allTouches[0];
      if (t) { startX.set(t.absoluteX); startY.set(t.absoluteY); }
    })
    .onTouchesMove((e, state) => {
      const t = e.allTouches[0];
      if (!t || e.numberOfTouches > 1 || blocked.get()) { state.fail(); return; }
      const dx = t.absoluteX - startX.get();
      const dy = t.absoluteY - startY.get();
      // Down more than sideways is a close; a swipe that drifts a little sideways still counts.
      if (dy > START_DRAG && dy > Math.abs(dx)) state.activate();
      else if ((Math.abs(dx) > 16 && Math.abs(dx) > dy) || dy < -START_DRAG) state.fail();
    })
    .onUpdate((e) => { drag.set(Math.max(0, e.translationY)); })
    .onEnd((e) => {
      if (e.translationY > DISMISS_DRAG || e.velocityY > DISMISS_VELOCITY) runOnJS(close)();
      else drag.set(withSpring(0, SPRING_BACK));
    })
    .onFinalize(() => { blocked.set(false); }), [drag, blocked, startX, startY, close]);
  /* eslint-enable react-hooks/refs */
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: drag.get() }] }));
  return (
    <SwipeContext.Provider value={ctx}>
      {/* Its own gesture root: inside a React Native Modal, gestures need one below the Modal. */}
      <AnimatedRoot style={[s.swipeRoot, style, moved]}>
        <GestureDetector gesture={pan}>
          <View style={s.swipeBody}>{children}</View>
        </GestureDetector>
      </AnimatedRoot>
    </SwipeContext.Provider>
  );
}

/**
 * For anything inside a pop-up where a swipe down means something else: spread on a vertical ScrollView, it keeps the
 * swipe while the list is scrolled down from its top (at the top, pulling down closes the card, as iOS's sheets do);
 * `always` keeps it whatever (a dropdown's list). `blockNow` is for a gesture of its own (a drag to reorder) to call as
 * it starts. Outside a pop-up it does nothing.
 */
export function useSwipeBlock(always = false) {
  const ctx = useContext(SwipeContext);
  const atTop = useRef(true);
  const dragFromTop = useRef(false);
  // A scroll view on iOS takes every vertical drag on it, even with nothing to scroll (it bounces), and the card's
  // swipe can't share one with it. So in a pop-up, a list whose content fits doesn't scroll at all, and the card
  // is swiped down from anywhere on it, as everywhere else on the card.
  const [viewH, setViewH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const fits = !!ctx && !always && viewH > 0 && contentH > 0 && contentH <= viewH + 1;
  return useMemo(() => ({
    onTouchStart: () => { if (ctx && (always || !atTop.current)) ctx.block(); },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { atTop.current = e.nativeEvent.contentOffset.y <= 0; },
    onScrollBeginDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => { dragFromTop.current = e.nativeEvent.contentOffset.y <= 0; },
    // Also where a drag or a fling comes to rest: a container with its own onScroll (the draggable list's) never
    // hands the scroll on, but these still reach it.
    onScrollEnd: (e: NativeSyntheticEvent<NativeScrollEvent>) => { atTop.current = e.nativeEvent.contentOffset.y <= 0; },
    // Let go of a drag: one that began at the top and pulled the list well down past it closes the card.
    onScrollEndDrag: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = e.nativeEvent.contentOffset.y;
      atTop.current = y <= 0;
      if (ctx && !always && dragFromTop.current && y < -OVERSCROLL_DISMISS) ctx.dismissNow();
      dragFromTop.current = false;
    },
    onLayout: (e: LayoutChangeEvent) => setViewH(e.nativeEvent.layout.height),
    onContentSizeChange: (_w: number, h: number) => setContentH(h),
    /** False while the content fits (in a pop-up): AND it with any scrollEnabled of the caller's. */
    scrollEnabled: !fits,
    scrollEventThrottle: 16,
    blockNow: () => { ctx?.block(); },
  }), [ctx, always, fits]);
}

/**
 * A vertical ScrollView for inside a pop-up, with `useSwipeBlock` built in: scrolled down, a swipe down scrolls it;
 * at its top, it closes the card. `blockSwipe`: a swipe down on it never closes the card (a list of suggestions).
 */
export function PopupScrollView({ blockSwipe, onScroll, onTouchStart, onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd, onLayout, onContentSizeChange, scrollEnabled = true, ...props }: ScrollViewProps & { blockSwipe?: boolean }) {
  const swipe = useSwipeBlock(blockSwipe);
  return (
    <ScrollView scrollEventThrottle={swipe.scrollEventThrottle} {...props}
      scrollEnabled={scrollEnabled && swipe.scrollEnabled}
      onLayout={(e) => { swipe.onLayout(e); onLayout?.(e); }}
      onContentSizeChange={(w, h) => { swipe.onContentSizeChange(w, h); onContentSizeChange?.(w, h); }}
      onTouchStart={(e) => { swipe.onTouchStart(); onTouchStart?.(e); }}
      onScroll={(e) => { swipe.onScroll(e); onScroll?.(e); }}
      onScrollBeginDrag={(e) => { swipe.onScrollBeginDrag(e); onScrollBeginDrag?.(e); }}
      onScrollEndDrag={(e) => { swipe.onScrollEndDrag(e); onScrollEndDrag?.(e); }}
      onMomentumScrollEnd={(e) => { swipe.onScrollEnd(e); onMomentumScrollEnd?.(e); }} />
  );
}

/**
 * The bar across a pop-up's top that it's swiped down by, over `children` (its title row, Profile's
 * toggle). Inside a `SwipeToClose` the whole card drags and `onDismiss` closes it; on its own, the strip drags.
 */
export function ModalGrabber({ onDismiss, flush, children }: {
  onDismiss: () => void;
  /** On a card with no padding of its own (a bill's): the bar sits inside the card's top edge rather than up in its padding. */
  flush?: boolean;
  children?: React.ReactNode;
}) {
  const shared = useContext(SwipeContext);
  const [own] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!shared) return;
    shared.setDismiss(onDismiss);
    return () => shared.setDismiss(null);
  }, [shared, onDismiss]);
  const zone = (
    <View style={flush ? s.flushZone : s.zone}>
      <View style={s.bar} accessible accessibilityRole="button" accessibilityLabel="Close" onAccessibilityTap={onDismiss} />
      {children}
    </View>
  );
  // In a SwipeToClose, the card's own swipe covers the bar too.
  if (shared) return zone;
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetY(8)
    .failOffsetX([-16, 16])
    .onUpdate((e) => own.setValue(Math.max(0, e.translationY)))
    .onEnd((e) => {
      if (e.translationY > DISMISS_DRAG || e.velocityY > DISMISS_VELOCITY) onDismiss();
      else Animated.spring(own, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    });
  return (
    // Its own gesture root: inside a React Native Modal, gestures need one below the Modal. Given a style of its
    // own, since its default (flex: 1) squeezes the header to nothing in a card sized to what's in it.
    <GestureHandlerRootView style={s.root}>
      <GestureDetector gesture={pan}>{zone}</GestureDetector>
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  // `flex` itself, not just grow and shrink: under the default `flex: 1` the base height stays 0, so the strip still
  // collapses (and the body draws over the bar and toggle). `flex: 0` sizes it to what's in it.
  root: { flex: 0 },
  // The swipe's root and the view it watches pass the card's sizing straight through: no flex of their own beyond
  // shrinking, so a card sized to what's in it stays so, and one given a height keeps it.
  // The basis is spelled out for web, where `flex: 0` makes it 0 and the card collapses behind what's in it.
  swipeRoot: { flex: 0, flexShrink: 1, flexBasis: 'auto' },
  swipeBody: { flexGrow: 1, flexShrink: 1 },
  // Up into the card's top padding, so the bar sits near its edge and the strip it drags by is generous.
  zone: { marginTop: -Spacing.md, paddingTop: Spacing.xs, gap: Spacing.lg },
  flushZone: { paddingTop: Spacing.sm },
  bar: { alignSelf: 'center', width: 54, height: 6, borderRadius: 3, backgroundColor: C.text },
});
