import { Animated, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/spacing';
import { ModalBackdrop } from './ModalBackdrop';
import { ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise } from './FullModal';
import { Text } from './Text';

/**
 * A sheet that rises from the bottom over the dimmed page, as tall as what's in it: the Add expense
 * sheet's card (`sheetCardStyle`) with the title and close button on top. Tapping outside, the close
 * button and anything in `children` that calls `close` all drop it first, then call `onClose`.
 * `children` as a function receives that `close`, so a button can leave with the same animation.
 */
export function BottomSheet({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode | ((close: (then?: () => void) => void) => React.ReactNode);
}) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const { enter, close: drop } = useSheetRise(true);
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  const close = (then?: () => void) => drop(() => { onClose(); then?.(); });
  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()}>
      <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()}>
          <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(0, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
            <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{title}</Text>} onClose={() => close()} />
            {typeof children === 'function' ? children(close) : children}
          </View>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
});
