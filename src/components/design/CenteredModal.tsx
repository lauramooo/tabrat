import { cloneElement, isValidElement } from 'react';
import { Modal, Pressable, StyleSheet, TextStyle, View } from 'react-native';
import { ModalHeaderRow } from './FullModal';
import { SwipeToClose } from './ModalGrabber';
import { ModalBackdrop } from './ModalBackdrop';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';

// Bold display webfonts (Poppins_900Black etc.) reserve extra descender leading below the
// baseline that the browser/OS includes in the line box. Flexbox centers that whole box against
// the row's exact height, so the glyphs end up optically higher than they should sit.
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
  visible, onClose, maxWidth = 420, padding = Spacing.xl, radius = Radius.xl, grabber = true,
  title, onDismiss, below, cardRef, animationType = 'fade', children,
}: {
  visible: boolean; onClose: () => void; maxWidth?: number; padding?: number; radius?: number;
  /** The bar across the top it's swiped down by (`ModalGrabber`). False only when the content already has an
   * equivalent dismiss control (e.g. DateRangeCalendarModal's Cancel/Done header). */
  grabber?: boolean;
  /** Pass the modal's title element here (instead of as the first child) so it sits under the bar with
   * anything beside it, as every pop-up's title does. */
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
      {grabber
        ? <ModalHeaderRow title={title ? tightenTitleLineHeight(title) : undefined} onClose={onClose} />
        : !!title && <View>{tightenTitleLineHeight(title)}</View>}
      {children}
    </Pressable>
  );
  // The card swiped down by its bar; with `below`, only the card moves.
  const moving = <SwipeToClose open={visible} style={below ? s.moving : [s.moving, { maxWidth }]}>{card}</SwipeToClose>;
  return (
    <Modal visible={visible} transparent animationType={animationType} onRequestClose={onClose} onDismiss={onDismiss}>
      <ModalBackdrop dim style={s.backdrop} onPress={onClose}>
        {below ? (
          <View style={[s.column, { maxWidth }]}>
            {moving}
            {below}
          </View>
        ) : moving}
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  // flexShrink so the card (and the KeyboardAwareScrollView inside it) fits the space above the keyboard.
  card: { flexShrink: 1, backgroundColor: C.bg, width: '100%', gap: 12 },
  column: { flexShrink: 1, width: '100%' },
  moving: { flexShrink: 1, width: '100%' },
});
