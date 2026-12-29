import { createContext, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { StyleSheet } from 'react-native';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';

/** How far in from the left edge the item in focus sits. */
export const SNAP_LEAD = Spacing.screen * 2;

/** `quiet`: moved by the app rather than by a tap (an expense loading its category): no haptics on the way. */
export type SnapCarouselHandle = { scrollToIndex: (index: number, quiet?: boolean) => void };

const DistanceContext = createContext<SharedValue<number> | null>(null);
/**
 * For something drawn inside a carousel's item: how far that item is from focus as the row moves (0 in focus, ±1 one
 * item away), to draw itself from as it's swiped (`CarouselChip` growing into focus). Null outside an item.
 */
export const useSnapDistance = () => useContext(DistanceContext);

/**
 * A row that snaps one item at a time, the item in focus sitting `lead` in from the left edge (so the one just
 * swiped past still peeks out behind it) — Home's groups, a trip's or home's categories. A tick of haptics each time
 * focus moves to another item. Items can differ in width.
 *
 * `itemStyle` draws each item from how far it is from focus (a worklet: 0 in focus, ±1 one item away), e.g. Home's
 * cards shrinking as they leave it (what's inside an item can read the same with `useSnapDistance`); `onFocus` says which item is in focus, for a row whose focus picks something.
 * `end` closes the row without ever being in focus (the category row's Add new): it sits after the last item.
 */
export function SnapCarousel({ children, end, lead = SNAP_LEAD, gap = 0, initialIndex = 0, resetKey, scrollEnabled = true, itemStyle, onFocus, ref }: {
  children: React.ReactNode[];
  end?: React.ReactNode;
  lead?: number;
  /** Between items; negative pulls together items that shrink away from focus. */
  gap?: number;
  /** The item in focus to start with, and after `resetKey` changes. */
  initialIndex?: number;
  resetKey?: string;
  scrollEnabled?: boolean;
  itemStyle?: (distance: number) => ViewStyle;
  onFocus?: (index: number) => void;
  ref?: React.Ref<SnapCarouselHandle>;
}) {
  const scrollRef = useRef<Animated.ScrollView>(null);
  const scrollX = useSharedValue(0);
  const [rowW, setRowW] = useState(0);
  // The room `end` takes after the last item.
  const [endW, setEndW] = useState(0);
  const [widths, setWidths] = useState<number[]>([]);
  const measured = widths.length === children.length && widths.every((w) => w > 0);
  // Where the row is scrolled to when each item is in focus.
  const offsets = measured ? widths.map((_, i) => widths.slice(0, i).reduce((sum, w) => sum + w + gap, 0)) : [];
  const offsetsSV = useSharedValue<number[]>([]);
  const widthsSV = useSharedValue<number[]>([]);
  useEffect(() => { offsetsSV.set(offsets); widthsSV.set(widths); }, [offsets.join(','), widths.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ticks every time focus moves, except on the way to an item the app moved it to itself (the first one in focus on
  // arrival, an expense loading its category): until that item is reached, `silentTo` holds its index.
  const silentTo = useSharedValue(-1);
  const clamp = (i: number) => Math.max(0, Math.min(i, children.length - 1));
  const nearest = () => {
    const x = scrollX.get();
    return offsets.reduce((best, off, i) => (Math.abs(off - x) < Math.abs(offsets[best] - x) ? i : best), 0);
  };
  const quietTo = (i: number) => silentTo.set(measured && clamp(i) === nearest() ? -1 : clamp(i));

  const scrollTo = (i: number, animated: boolean) => {
    if (!measured) return;
    scrollRef.current?.scrollTo({ x: offsets[clamp(i)], animated });
  };
  // Asked for before every item's width is known (one just added): done as soon as it is.
  const pending = useRef<number | null>(null);
  useImperativeHandle(ref, () => ({
    scrollToIndex: (i, quiet) => {
      if (quiet) quietTo(i); else silentTo.set(-1);
      if (measured) scrollTo(i, true); else pending.current = i;
    },
  }));
  useEffect(() => {
    if (!measured || pending.current == null) return;
    scrollTo(pending.current, true);
    pending.current = null;
  }, [measured, offsets.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  // Starts with `initialIndex` in focus, once every item's width is known — and the row's own, which sets the room
  // after the last item: without it the row can't yet scroll as far as a later item.
  const placed = useRef(false);
  useEffect(() => {
    if (!measured || !rowW || placed.current) return;
    placed.current = true;
    quietTo(initialIndex);
    scrollTo(initialIndex, false);
  }, [measured, rowW]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (placed.current) scrollTo(initialIndex, true); }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => { scrollX.set(e.contentOffset.x); },
    // A finger on it takes over from wherever the app was moving it.
    onBeginDrag: () => { silentTo.set(-1); },
  });
  useAnimatedReaction(
    () => {
      const offs = offsetsSV.get();
      let best = 0;
      for (let i = 1; i < offs.length; i++) if (Math.abs(offs[i] - scrollX.get()) < Math.abs(offs[best] - scrollX.get())) best = i;
      return best;
    },
    (now, before) => {
      if (before == null || now === before) return;
      const silent = silentTo.get();
      if (silent === now) silentTo.set(-1);
      else if (silent < 0) runOnJS(selectionHaptic)();
      if (onFocus) runOnJS(onFocus)(now);
    },
  );

  const last = widths[widths.length - 1] ?? 0;
  return (
    <Animated.ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={scrollEnabled}
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => setRowW(e.nativeEvent.layout.width)}
      // Room after the last item, so it too can be swiped into focus.
      contentContainerStyle={[st.row, { paddingLeft: lead, paddingRight: Math.max(Spacing.screen, rowW - lead - last - gap - endW) }]}
      snapToOffsets={measured ? offsets : undefined}
      decelerationRate="fast"
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      {children.map((node, i) => (
        <SnapItem key={i} index={i} gap={gap} scrollX={scrollX} offsets={offsetsSV} widths={widthsSV} itemStyle={itemStyle}
          onWidth={(w) => setWidths((prev) => { const next = [...prev]; next[i] = w; next.length = children.length; return next; })}>
          {node}
        </SnapItem>
      ))}
      {!!end && <Animated.View onLayout={(e) => setEndW(Math.round(e.nativeEvent.layout.width))}>{end}</Animated.View>}
    </Animated.ScrollView>
  );
}

function SnapItem({ index, gap, scrollX, offsets, widths, itemStyle, onWidth, children }: {
  index: number; gap: number; scrollX: SharedValue<number>; offsets: SharedValue<number[]>; widths: SharedValue<number[]>;
  itemStyle?: (distance: number) => ViewStyle; onWidth: (w: number) => void; children: React.ReactNode;
}) {
  const distance = useDerivedValue(() => {
    const off = offsets.get()[index];
    const w = widths.get()[index];
    return off == null || !w ? 0 : (scrollX.get() - off) / (w + gap);
  });
  const style = useAnimatedStyle(() => (itemStyle ? itemStyle(distance.get()) : {}));
  return (
    <Animated.View style={[style, { marginRight: gap }]} onLayout={(e) => onWidth(Math.round(e.nativeEvent.layout.width))}>
      <DistanceContext.Provider value={distance}>{children}</DistanceContext.Provider>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  row: { alignItems: 'center' },
});

