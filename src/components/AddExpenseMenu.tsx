import { PlusButton } from '@/components/design/CircleButtons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useExpenseForm } from '@/components/ExpenseForm';
import { CameraIcon, LinkIcon } from '@/components/FigmaIcons';
import {
  Button, DetailsToggle, KeyboardAwareScrollView,
  ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';

/**
 * A trip or home's footer — its Add expense button — and what that opens: the page dims, and an Add expense
 * sheet rises from the bottom (amount, name, category) to save it split equally between everyone, paid by the
 * user, dated today; under it, the other ways to add — scan a receipt, or pick a bill from My bills.
 * Tapping outside closes it.
 */
export function AddExpenseMenu({ tripId, homeId }: { tripId?: string; homeId?: string }) {
  const [open, setOpen] = useState(false);
  // A fresh card (and form) each time it opens.
  const [session, setSession] = useState(0);
  return (
    // The page's footer, the same on a trip and a home (the button centred in it).
    <View style={s.footer}>
      {/* Hidden while the menu's open, so it doesn't show through the dimmed page. */}
      <Button variant="primary" size="big" label="Add expense" icon={<PlusButton color={C.text} />}
        style={open && s.hidden} onPress={() => { mediumHaptic(); setSession((n) => n + 1); setOpen(true); }} />
      <AddExpenseCard key={session} visible={open} onClose={() => setOpen(false)} tripId={tripId} homeId={homeId} />
    </View>
  );
}

// small: the sheet at its own height, the other ways to add above it. big: as tall as the screen allows,
// with the rest of the form. Growing and shrinking move between the two.
type Stage = 'small' | 'growing' | 'big' | 'shrinking';

/**
 * A sheet that rises from the bottom, with the other ways to add — scan a receipt, a bill from My bills — at
 * the bottom of it, under an 'or'. Show more grows this same sheet upward, nothing remounted, so the amount, name and category
 * stay put (and keep the keyboard) while the rest fades in under them and the other ways to add are
 * pushed up off the screen; a trip's currency slides in beside the amount. Show less runs it backwards.
 */
function AddExpenseCard({ visible, onClose, tripId, homeId }: {
  visible: boolean; onClose: () => void; tripId?: string; homeId?: string;
}) {
  const router = useRouter();
  const { startTripEntry, startHomeEntry } = useSplitStore();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // 0 → 1 as it opens: the page dims and the sheet rises; back to 0 to close.
  const { enter, close: drop } = useSheetRise(visible);
  const close = () => drop(onClose);
  const form = useExpenseForm({ tripId, homeId, onDone: close });

  const [stage, setStage] = useState<Stage>('small');
  const [anim] = useState(() => new Animated.Value(0));
  // The sheet's height when small (measured), and when big: up to just under the status bar.
  const [smallH, setSmallH] = useState(0);
  // The 'or' row and the two ways to add under it, when small.
  const [othersH, setOthersH] = useState(0);
  const bigH = win.height - insets.top - Spacing.md;
  const scrollRef = useRef<ScrollView>(null);

  // anim runs 0 → 1 growing and 1 → 0 shrinking: 0 is small, 1 is big.
  const run = (toValue: 0 | 1, next: Stage) => {
    Animated.timing(anim, { toValue, duration: 260, easing: Easing.inOut(Easing.cubic), useNativeDriver: false })
      .start(() => setStage(next));
  };
  const showMore = () => {
    selectionHaptic();
    form.closeCategories();
    setStage('growing');
    run(1, 'big');
  };
  const showLess = () => {
    selectionHaptic();
    form.closeCategories();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
    setStage('shrinking');
    run(0, 'small');
  };

  const itemize = () => {
    selectionHaptic();
    onClose();
    if (homeId) startHomeEntry(homeId); else startTripEntry(tripId!);
    router.push('/review');
  };
  const linkBill = () => {
    selectionHaptic();
    onClose();
    router.push({ pathname: '/group-expense' as any, params: { ...(homeId ? { homeId } : { tripId: tripId! }), mode: 'link' } });
  };

  const small = stage === 'small';
  // Where it's heading: the toggle's label flips the moment it's tapped, not once the sheet's done moving.
  const toSmall = small || stage === 'shrinking';
  // Small, the sheet takes its own height; moving, it runs between that and the big one; big, it holds there.
  const height = small ? undefined
    : stage === 'big' ? bigH
    : anim.interpolate({ inputRange: [0, 1], outputRange: [smallH, bigH] });
  // The rest of the form comes in over the second half, and goes over the first half of the way back.
  const detailsOpacity = anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] });
  const othersOpacity = anim.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' });
  // The other ways to add fold away as the sheet grows: their height goes with it, so the form above
  // them keeps its room instead of jumping when they leave.
  const othersHeight = small || !othersH ? undefined : anim.interpolate({ inputRange: [0, 1], outputRange: [othersH, 0] });
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={small ? close : showLess}>
      {/* The backdrop itself does nothing on a tap: a tap inside the sheet (a field, the amount) would
          bubble up to it and close the sheet. Closing is this dim layer's job, a sibling behind the sheet. */}
      <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
        <Pressable style={StyleSheet.absoluteFill} onPress={small ? close : undefined}>
          <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
        </Pressable>
        {/* Pinned to the bottom: as the sheet grows, it pushes the other ways to add up and off the top. */}
        <Animated.View style={[s.column, { transform: [{ translateY: rise }] }]} pointerEvents="box-none">
          <Animated.View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom) }, height !== undefined && { height }]}
            onLayout={small ? (e) => setSmallH(e.nativeEvent.layout.height) : undefined}>
            <ModalHeaderRow title={<Text style={modalTitleStyle}>Add expense</Text>} onClose={close} />
            <KeyboardAwareScrollView ref={scrollRef} style={!small && s.fill} scrollEnabled={stage === 'big'}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {form.basics({ currencyReveal: anim, onSubmitName: small ? form.save : undefined })}
              {!small && <Animated.View style={{ opacity: detailsOpacity }}>{form.details}</Animated.View>}
            </KeyboardAwareScrollView>
            {stage === 'big' && form.errorText}
            {/* The Edit item pop-up's button row: a small Add on the right, and Show more / less across from it. */}
            <View style={s.actions}>
              <DetailsToggle open={!toSmall} onPress={small ? showMore : stage === 'big' ? showLess : undefined} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button variant="secondary" size="small" label="Cancel" onPress={close} />
                <Button variant="primary" size="small" label="Add" disabled={!form.canSave} onPress={form.save} />
              </View>
            </View>
            {/* The other ways to add, out of the keyboard's way while typing: an 'or', then the two side by side. */}
            {overlap === 0 && (
              <Animated.View style={[s.others, { opacity: othersOpacity }, othersHeight !== undefined && { height: othersHeight }]}
                pointerEvents={small ? 'auto' : 'none'}
                onLayout={small ? (e) => setOthersH(e.nativeEvent.layout.height) : undefined}>
                <View style={s.orRow}>
                  <View style={s.orLine} />
                  <Text style={s.orText}>OR</Text>
                  <View style={s.orLine} />
                </View>
                <View style={s.ways}>
                  <View style={s.way}>
                    <Button variant="secondary" size="small" label="Scan receipt" onPress={itemize}
                      icon={<CameraIcon color={C.text} size={16} />} />
                  </View>
                  <View style={s.way}>
                    <Button variant="secondary" size="small" label="From my bills" onPress={linkBill}
                      icon={<LinkIcon color={C.text} size={16} />} />
                  </View>
                </View>
              </Animated.View>
            )}
          </Animated.View>
        </Animated.View>
        {form.categoryList}
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 12 },
  hidden: { opacity: 0 },
  // CenteredModal's dim, faded in on its own; the sheet sits on the bottom edge, full width.
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  column: { width: '100%' },
  fill: { flex: 1 },
  // The Edit item pop-up's button row.
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  // The other ways to add, under the button row.
  others: { overflow: 'hidden', gap: Spacing.md, paddingTop: Spacing.md },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  orText: { ...Type.fieldLabel, color: C.textSub },
  ways: { flexDirection: 'row', gap: Spacing.sm },
  way: { flex: 1, alignItems: 'center' },
});
