import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { CircleIconButton } from './CircleIconButton';
import { ModalBackdrop } from './ModalBackdrop';
import { Text } from './Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';

// A whole page drawn as a pop-up: CenteredModal's card, header and close button, but as tall as the
// screen allows. For a route presented as a transparentModal (editing an expense), so the group's
// page shows dimmed behind it. The Add expense card grows to exactly this (fullModalFrame).

/** CenteredModal's own width at most, so a full pop-up is as wide as every other. */
export const FULL_MODAL_MAX_WIDTH = 420;

/** Where the card sits on screen, its bottom clear of the keyboard (`keyboard`: how far it reaches up). */
export function fullModalFrame(win: { width: number; height: number }, insets: EdgeInsets, keyboard = 0) {
  const top = insets.top + Spacing.md;
  const bottom = Math.max(insets.bottom, keyboard) + Spacing.md;
  const w = Math.min(win.width - Spacing.xxl * 2, FULL_MODAL_MAX_WIDTH);
  return { x: (win.width - w) / 2, y: top, w, h: win.height - top - bottom };
}

/** A pop-up card's title row: the title, anything beside it, and the close button — as CenteredModal draws it. */
export function ModalHeaderRow({ title, right, onClose }: { title: React.ReactNode; right?: React.ReactNode; onClose: () => void }) {
  return (
    <View style={s.headerRow}>
      <View style={{ flex: 1 }}>{title}</View>
      {right}
      <CircleIconButton variant="close" size={22} color={C.text} onPress={onClose} />
    </View>
  );
}

/** The title as CenteredModal's pop-ups have it, its line tightened to sit level with the close button. */
export const modalTitleStyle = { ...Type.h3, color: C.text, lineHeight: Math.round(Type.h3.fontSize * 1.2) };

export function FullModal({ title, onClose, right, children }: {
  title: string;
  onClose: () => void;
  /** Beside the close button (a delete). */
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    // Not dismissed by a tap outside: there's a whole form in it to lose.
    <ModalBackdrop style={[s.backdrop, { paddingTop: insets.top + Spacing.md, paddingBottom: insets.bottom + Spacing.md }]} onPress={() => {}}>
      <View style={s.card}>
        <ModalHeaderRow title={<Text style={modalTitleStyle} numberOfLines={1}>{title}</Text>} right={right} onClose={onClose} />
        {children}
      </View>
    </ModalBackdrop>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: Spacing.xxl, alignItems: 'center' },
  // CenteredModal's card (its padding, radius and gap), as tall as the screen allows.
  card: { flex: 1, width: '100%', maxWidth: FULL_MODAL_MAX_WIDTH, backgroundColor: C.bg, borderRadius: Radius.xl, padding: Spacing.xl, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
