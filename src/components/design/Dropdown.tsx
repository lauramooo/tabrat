import { Modal, Platform, Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { C } from '@/constants/colors';
import { useSwipeBlock } from './ModalGrabber';

export type DropdownPosition = { top?: number; bottom?: number; left?: number; right?: number; width?: number; minWidth?: number };

export function Dropdown({
  visible, position, onClose, children, maxHeight = 320, style, scroll = true, mode = 'modal',
}: {
  visible: boolean;
  position: DropdownPosition | null;
  onClose: () => void;
  children: React.ReactNode;
  maxHeight?: number;
  style?: ViewStyle;
  /** Set false when content manages its own scroll region (e.g. a pinned search row above a scrollable list). */
  scroll?: boolean;
  /**
   * 'modal' (default): detached floating card rendered in a native Modal, positioned from
   * window coordinates (measureInWindow). Best for tap-to-pick pickers (currency, category…).
   * 'inline': part of the normal layout, right under its anchor — no Modal, no backdrop.
   * Required whenever the anchor is a live TextInput that must stay focused while the dropdown is
   * open (e.g. type-ahead search): a Modal steals native focus from the input the instant it
   * mounts, and its full-screen backdrop blocks touches on everything else on screen while it's up.
   * Render it directly after the anchor; `position.top` is the gap between them. It takes up real
   * space (pushing what's below down) rather than floating over it, because native only delivers
   * taps to views inside their parent's bounds — a card hanging off the bottom of its parent
   * showed its rows but swallowed every tap on them.
   */
  mode?: 'modal' | 'inline';
}) {
  // Inside a pop-up, a swipe down on the list moves the list, never the card.
  const swipe = useSwipeBlock(true);
  if (!visible || !position) return null;

  // keyboardShouldPersistTaps has to be set on every nested ScrollView, not just the screen's: without
  // it, the first tap on a row in a type-ahead dropdown only dismissed the keyboard — blurring the
  // search input, which closed the dropdown — so the row's press never landed.
  const content = scroll
    ? <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" nestedScrollEnabled>{children}</ScrollView>
    : children;

  if (mode === 'inline') {
    return (
      // On web, a mousedown on a row blurs the anchor input, and callers close the dropdown on
      // blur — so a normal-length click unmounted the row before its click landed. Keeping focus
      // on the input (as keyboardShouldPersistTaps does on native) lets the row's press go through.
      <View
        style={[styles.card, styles.inlineCard, { marginTop: position.top ?? 0, maxHeight }, style]}
        onTouchStart={swipe.onTouchStart}
        {...(Platform.OS === 'web' ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : {})}
      >
        {content}
      </View>
    );
  }

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={[styles.card, position, { maxHeight }, style]} onPress={() => {}}>
          {content}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1 },
  card: {
    position: 'absolute',
    backgroundColor: C.bg,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    overflow: 'hidden',
    // Rows sit inset, so a chosen one's fill reads as its own rounded pill.
    padding: 6,
    boxShadow: '0px 4px 12px rgba(0,0,0,0.12)',
    elevation: 6,
  },
  inlineCard: { position: 'relative' },
});
