import { Animated, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spacing } from '@/constants/spacing';
import { FooterBar } from './FooterBar';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { ModalBackdrop } from './ModalBackdrop';
import { SwipeToClose } from './ModalGrabber';
import { ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise } from './FullModal';
import { Text } from './Text';
import { Dim } from './Dim';

/**
 * Every edit form's pop-up: a sheet rising from the bottom over a dimmed page, set like the line item's.
 * Mounts when `visible`; the page dims and it rises, and the close button or a tap outside drops it away
 * before calling `onClose`. Buttons inside call `onClose` straight.
 *
 * `footer` is a page's big button(s) at the bottom of the sheet: drawn by `FooterBar` (laid on the screen's
 * edge), so they sit where every page's footer does, and with the keyboard up they stay that same distance
 * above it.
 */
export function EditSheet({ visible, onClose, title, footer, children }: {
  visible: boolean; onClose: () => void; title: string | React.ReactNode; footer?: React.ReactNode; children: React.ReactNode;
}) {
  if (!visible) return null;
  return <Sheet onClose={onClose} title={title} footer={footer}>{children}</Sheet>;
}

function Sheet({ onClose, title, footer, children }: { onClose: () => void; title: string | React.ReactNode; footer?: React.ReactNode; children: React.ReactNode }) {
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
          <Dim opacity={enter} />
        </Pressable>
        <Animated.View style={{ width: '100%', transform: [{ translateY: rise }] }} pointerEvents="box-none">
          <SwipeToClose>
            {footer ? (
              // The footer takes the bottom edge itself: the card's side padding goes on what's above it, and
              // its bottom room is only the keyboard's (FooterBar keeps clear of the safe area on its own).
              <View style={[sheetCardStyle, s.withFooter, { paddingBottom: overlap > 100 ? overlap : 0, maxHeight: win.height - insets.top - Spacing.md }]}>
                <View style={s.aboveFooter}>
                  <ModalHeaderRow
                    title={typeof title === 'string' ? <Text style={modalTitleStyle} numberOfLines={1}>{title}</Text> : title}
                    onClose={dismiss} />
                  {children}
                </View>
                <FooterBar edge>{footer}</FooterBar>
              </View>
            ) : (
              <View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), maxHeight: win.height - insets.top - Spacing.md }]}>
                <ModalHeaderRow
                  title={typeof title === 'string' ? <Text style={modalTitleStyle} numberOfLines={1}>{title}</Text> : title}
                  onClose={dismiss} />
                {children}
              </View>
            )}
          </SwipeToClose>
        </Animated.View>
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  withFooter: { paddingHorizontal: 0 },
  aboveFooter: { paddingHorizontal: sheetCardStyle.paddingHorizontal, gap: sheetCardStyle.gap, flexShrink: 1 },
});
