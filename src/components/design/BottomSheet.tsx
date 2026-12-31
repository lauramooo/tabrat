import { useState } from 'react';
import { Animated, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/spacing';
import { ModalBackdrop } from './ModalBackdrop';
import { SwipeToClose } from './ModalGrabber';
import { ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise } from './FullModal';
import { Chevron } from './CircleButtons';
import { HEADER_TITLE_GAP } from './HeaderTitle';
import { Text } from './Text';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { Dim } from './Dim';

/**
 * A sheet that rises from the bottom over the dimmed page, as tall as what's in it: the Add expense
 * sheet's card (`sheetCardStyle`) with the title and close button on top. Tapping outside, the close
 * button and anything in `children` that calls `close` all drop it first, then call `onClose`.
 * `children` as a function receives that `close`, so a button can leave with the same animation.
 */
export function BottomSheet({ title, onClose, onBack, background, children }: {
  /** A step inside the sheet: the big back chevron before the title, back to where it came from. */
  onBack?: () => void;
  /** Left off, the bar alone (a confirmation that says it all in its own big words). */
  title?: string;
  /** A fill in place of the page colour (Home's nudge confirmation is yellow). */
  background?: string;
  onClose: () => void;
  children: React.ReactNode | ((close: (then?: () => void) => void) => React.ReactNode);
}) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // A field in the sheet (a partial payment's amount): the sheet reaches down behind the keyboard, its contents above it.
  const overlap = useKeyboardOverlap();
  const { enter, close: drop } = useSheetRise(true);
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  // On iOS what comes next waits until the sheet's gone (it won't present a pop-up over one still leaving), so a
  // sheet can hand over to another pop-up — Home's balance to a bill's receipt or the settle sheet.
  const [leaving, setLeaving] = useState<{ done: () => void } | null>(null);
  const close = (then?: () => void) => drop(() => {
    const done = () => { onClose(); then?.(); };
    if (Platform.OS === 'ios') setLeaving({ done }); else done();
  });
  return (
    <Modal visible={!leaving} transparent animationType="none" onRequestClose={() => close()} onDismiss={() => leaving?.done()}>
      <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()}>
          <Dim opacity={enter} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <SwipeToClose>
            <View style={[sheetCardStyle, !!background && { backgroundColor: background }, { paddingBottom: sheetBottomPad(overlap, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
              <ModalHeaderRow onClose={() => close()} title={onBack ? (
                <View style={s.backRow}>
                  <Chevron direction="left" size="big" accessibilityLabel="Back" onPress={onBack} />
                  {!!title && <Text style={[modalTitleStyle, s.backTitle]} numberOfLines={1}>{title}</Text>}
                </View>
              ) : title ? <Text style={modalTitleStyle} numberOfLines={1}>{title}</Text> : undefined} />
              {typeof children === 'function' ? children(close) : children}
            </View>
          </SwipeToClose>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  backRow: { flexDirection: 'row', alignItems: 'center' },
  // A page margin from the button, as a page header's title (HEADER_TITLE_GAP).
  backTitle: { flex: 1, marginLeft: HEADER_TITLE_GAP },
});
