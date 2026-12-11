import { cloneElement, isValidElement } from 'react';
import { Modal, Pressable, StyleSheet, TextStyle, View } from 'react-native';
import { CircleIconButton } from './CircleIconButton';
import { ModalBackdrop } from './ModalBackdrop';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';

// Bold display webfonts (Poppins_900Black etc.) reserve extra descender leading below the
// baseline that the browser/OS includes in the line box. Flexbox centers that whole box against
// the close icon's exact pixel height, so the glyphs end up optically higher than the icon.
// Tightening the title's line-height to just above its cap-height removes that slack so the two
// align — done once here so every modal built on CenteredModal gets it, not per-screen.
function tightenTitleLineHeight(node: React.ReactNode): React.ReactNode {
  if (!isValidElement(node)) return node;
  const props = node.props as { style?: TextStyle | TextStyle[] };
  const fontSize = StyleSheet.flatten(props.style)?.fontSize;
  if (!fontSize) return node;
  return cloneElement(node, { style: [props.style, { lineHeight: Math.round(fontSize * 1.2) }] } as any);
}

export function CenteredModal({
  visible, onClose, maxWidth = 420, padding = Spacing.xl, radius = Radius.xl, showClose = true,
  title, onDismiss, below, cardRef, animationType = 'fade', children,
}: {
  visible: boolean; onClose: () => void; maxWidth?: number; padding?: number; radius?: number;
  /** Set false only when the content already has an equivalent dismiss control (e.g. DateRangeCalendarModal's Cancel/Done header). */
  showClose?: boolean;
  /** Pass the modal's title element here (instead of as the first child) so it sits in a row with the
   * close button — flexbox guarantees they're vertically centered together no matter the title's font size. */
  title?: React.ReactNode;
  /** iOS: fires once the fade-out finishes. Anything that presents a native screen (image picker,
   * camera) must wait for this — iOS silently refuses to present over a modal that's still dismissing. */
  onDismiss?: () => void;
  /** Anything under the card, outside it and as wide as it (a group's other ways to add an expense). */
  below?: React.ReactNode;
  /** The card itself, to measure where it sits (e.g. to grow a page out of it). */
  cardRef?: React.Ref<View>;
  /** 'none' to vanish at once, e.g. under something that's grown over it. */
  animationType?: 'fade' | 'none';
  children: React.ReactNode;
}) {
  const card = (
    <Pressable ref={cardRef} collapsable={false} style={[s.card, { maxWidth, padding, borderRadius: radius }]} onPress={() => {}}>
      {(title || showClose) && (
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>{tightenTitleLineHeight(title)}</View>
          {showClose && (
            <CircleIconButton variant="close" size={22} color={C.text} onPress={onClose} />
          )}
        </View>
      )}
      {children}
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType={animationType} onRequestClose={onClose} onDismiss={onDismiss}>
      <ModalBackdrop style={s.backdrop} onPress={onClose}>
        {below ? (
          <View style={[s.column, { maxWidth }]}>
            {card}
            {below}
          </View>
        ) : card}
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  // flexShrink so the card (and the KeyboardAwareScrollView inside it) fits the space above the keyboard.
  card: { flexShrink: 1, backgroundColor: C.bg, width: '100%', gap: 12 },
  column: { flexShrink: 1, width: '100%' },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
