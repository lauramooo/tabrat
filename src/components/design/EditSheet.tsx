import { Animated, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/spacing';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { ModalBackdrop } from './ModalBackdrop';
import { ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise } from './FullModal';
import { Text } from './Text';

/**
 * Every edit form's pop-up: a sheet rising from the bottom over a dimmed page, set like the line item's.
 * Mounts when `visible`; the page dims and it rises, and the close button or a tap outside drops it away
 * before calling `onClose`. Buttons inside call `onClose` straight.
 */
export function EditSheet({ visible, onClose, title, children }: {
  visible: boolean; onClose: () => void; title: string | React.ReactNode; children: React.ReactNode;
}) {
  if (!visible) return null;
  return <Sheet onClose={onClose} title={title}>{children}</Sheet>;
}

function Sheet({ onClose, title, children }: { onClose: () => void; title: string | React.ReactNode; children: React.ReactNode }) {
  const { enter, close } = useSheetRise();
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const overlap = useKeyboardOverlap();
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  const dismiss = () => close(onClose);
  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss}>
      <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss}>
          <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
            <ModalHeaderRow
              title={typeof title === 'string' ? <Text style={modalTitleStyle} numberOfLines={1}>{title}</Text> : title}
              onClose={dismiss} />
            {children}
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
