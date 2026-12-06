import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';

// How far down each trip or home page is scrolled, shared by its three tabs.
const offsets: Record<string, number> = {};
// Long enough for a tab that has just appeared to lay out and be scrolled into place.
const SETTLE_MS = 300;

/** Back to the top — called when the user leaves the trip or home. */
export const resetGroupScroll = (groupId: string) => { delete offsets[groupId]; };

/**
 * Keeps the user's place when switching between a trip or home's Dashboard, Expenses and Rats tabs,
 * which are separate screens. Spread `scrollProps` on the tab's ScrollView and put `contentStyle`
 * last in its content style: it makes a short tab tall enough to be scrolled to the same place.
 */
export function useGroupScroll(groupId: string) {
  const ref = useRef<ScrollView>(null);
  const focused = useRef(false);
  const restoring = useRef(false);
  const windowHeight = useWindowDimensions().height;
  const [height, setHeight] = useState(windowHeight);
  const [target, setTarget] = useState(() => offsets[groupId] ?? 0);

  const restore = useCallback(() => ref.current?.scrollTo({ y: offsets[groupId] ?? 0, animated: false }), [groupId]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    restoring.current = true;
    setTarget(offsets[groupId] ?? 0);
    const frame = requestAnimationFrame(restore);
    const timer = setTimeout(() => { restoring.current = false; }, SETTLE_MS);
    return () => { focused.current = false; cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [groupId, restore]));

  return {
    scrollProps: {
      ref,
      scrollEventThrottle: 16,
      onLayout: (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height),
      onContentSizeChange: () => { if (restoring.current) restore(); },
      onScrollBeginDrag: () => { restoring.current = false; },
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (focused.current && !restoring.current) offsets[groupId] = e.nativeEvent.contentOffset.y;
      },
    },
    contentStyle: target > 0 ? { minHeight: height + target } : null,
  };
}
