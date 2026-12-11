import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, Easing, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useExpenseForm } from '@/components/ExpenseForm';
import { CameraIcon, LinkIcon, PlusCircleIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, Chevron, FULL_MODAL_MAX_WIDTH, fullModalFrame, IconBadge, ItemCaption, ItemCard, KeyboardAwareScrollView,
  ModalBackdrop, ModalHeaderRow, modalTitleStyle,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { useKeyboardOverlap } from '@/utils/keyboard';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';

/**
 * A trip or home's footer — its Add expense button — and what that opens: the page dims, and an Add expense card
 * (amount, name, category) saves it split equally between everyone, paid by the user, dated today;
 * under it, the other ways to add — itemize a bill from a receipt, or link a bill already split.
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
      <Button variant="primary" size="big" label="Add expense" icon={<PlusCircleIcon color={C.text} size={18} />}
        style={open && s.hidden} onPress={() => { mediumHaptic(); setSession((n) => n + 1); setOpen(true); }} />
      <AddExpenseCard key={session} visible={open} onClose={() => setOpen(false)} tripId={tripId} homeId={homeId} />
    </View>
  );
}

type Frame = { x: number; y: number; w: number; h: number };
// small: the card in its place, the other ways to add under it. big: as tall as the screen allows, with
// the rest of the form (FullModal's size and place). Growing and shrinking move between the two.
type Stage = 'small' | 'growing' | 'big' | 'shrinking';

/**
 * Show more grows this same card, nothing remounted, so the amount, name and category stay put (and
 * keep the keyboard) while the card stretches to the full pop-up's frame and the rest fades in under
 * them; a trip's currency slides in beside the amount. Show less runs it backwards.
 */
function AddExpenseCard({ visible, onClose, tripId, homeId }: {
  visible: boolean; onClose: () => void; tripId?: string; homeId?: string;
}) {
  const router = useRouter();
  const { startTripEntry, startHomeEntry } = useSplitStore();
  const overlap = useKeyboardOverlap();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const form = useExpenseForm({ tripId, homeId, onDone: onClose });

  const [stage, setStage] = useState<Stage>('small');
  const [anim] = useState(() => new Animated.Value(0));
  // The card's height when small, and where its column sits (window coordinates: the backdrop fills the window).
  const [smallH, setSmallH] = useState(0);
  const [col, setCol] = useState({ x: 0, y: 0, w: 0 });
  // While it moves: the big frame it's going to or from (the small one is always the column's top).
  const [path, setPath] = useState<Frame | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  // The card's frames, relative to its column: small at the column's top, big at FullModal's frame.
  const smallFrame = (): Frame => ({ x: 0, y: 0, w: col.w, h: smallH });
  const bigFrame = (): Frame => {
    const f = fullModalFrame(win, insets, overlap);
    return { x: f.x - col.x, y: f.y - col.y, w: f.w, h: f.h };
  };
  // anim runs 0 → 1 growing and 1 → 0 shrinking: 0 is small, 1 is big.
  const run = (toValue: 0 | 1, next: Stage) => {
    setPath(bigFrame());
    Animated.timing(anim, { toValue, duration: 260, easing: Easing.inOut(Easing.cubic), useNativeDriver: false })
      .start(() => { setStage(next); setPath(null); });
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
    router.push('/upload');
  };
  const linkBill = () => {
    selectionHaptic();
    onClose();
    router.push({ pathname: '/group-expense' as any, params: { ...(homeId ? { homeId } : { tripId: tripId! }), mode: 'link' } });
  };

  const small = stage === 'small';
  const between = (a: number, b: number) => anim.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  // Once it's left its place the card is drawn over it (a spacer keeps the column as it was, so the
  // way back lands exactly): moving between the two frames, or held at the big one.
  const sm = smallFrame();
  const moving = path && {
    position: 'absolute' as const,
    left: between(sm.x, path.x), top: between(sm.y, path.y), width: between(sm.w, path.w), height: between(sm.h, path.h),
  };
  const big = bigFrame();
  const held = stage === 'big' && { position: 'absolute' as const, left: big.x, top: big.y, width: big.w, height: big.h };
  // The rest of the form comes in over the second half, and goes over the first half of the way back.
  const detailsOpacity = anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] });
  const othersOpacity = anim.interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={small ? onClose : showLess}>
      <ModalBackdrop style={s.backdrop} onPress={small ? onClose : () => {}}>
        <View style={s.column} onLayout={(e) => { const l = e.nativeEvent.layout; setCol({ x: l.x, y: l.y, w: l.width }); }}>
          {!small && <View style={{ height: smallH }} />}
          {/* Claims its own taps, so a tap inside it doesn't reach the backdrop and close it. */}
          <Animated.View style={[s.card, moving || held]} onStartShouldSetResponder={() => true}
            onLayout={small ? (e) => setSmallH(e.nativeEvent.layout.height) : undefined}>
            <ModalHeaderRow title={<Text style={modalTitleStyle}>Add expense</Text>} onClose={onClose} />
            <KeyboardAwareScrollView ref={scrollRef} style={!small && s.fill} scrollEnabled={stage === 'big'}
              keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {form.basics({ currencyReveal: anim, onSubmitName: small ? form.save : undefined })}
              {!small && <Animated.View style={{ opacity: detailsOpacity }}>{form.details}</Animated.View>}
            </KeyboardAwareScrollView>
            {stage === 'big' && form.errorText}
            {/* The Edit item pop-up's button row: a small Add on the right, and Show more / less across from it. */}
            <View style={s.actions}>
              {/* The gift picker's muted toggle, with its small chevron. */}
              <PressBtn style={s.toggle} onPress={small ? showMore : stage === 'big' ? showLess : undefined}
                activeOpacity={0.7} noShadow hitSlop={8}>
                {({ pressed }: { pressed: boolean }) => (
                  <>
                    <Text style={s.toggleText}>{small || stage === 'growing' ? 'SHOW MORE' : 'SHOW LESS'}</Text>
                    <Chevron open={!(small || stage === 'growing')} pressed={pressed} color={C.textSub} size="small" />
                  </>
                )}
              </PressBtn>
              <Button variant="primary" size="small" label="Add" disabled={!form.canSave} onPress={form.save} />
            </View>
          </Animated.View>
          {/* The other ways to add, out of the way of the keyboard while typing: Home's bill cards. */}
          {overlap === 0 && (
            <Animated.View style={[s.others, { opacity: othersOpacity }]} pointerEvents={small ? 'auto' : 'none'}>
              <Text style={s.or}>or</Text>
              <ItemCard title="Itemize a bill" sub={<ItemCaption>Snap it · each pays for what they had</ItemCaption>}
                badge={<IconBadge bg={C.billBg}><CameraIcon color={C.billFg} size={16} /></IconBadge>}
                pressBorderColor={C.billBg} onPress={itemize} />
              <ItemCard title="Link a bill" sub={<ItemCaption>Add one from My bills</ItemCaption>}
                badge={<IconBadge bg={C.homeBg}><LinkIcon color={C.homeFg} size={16} /></IconBadge>}
                pressBorderColor={C.homeBg} onPress={linkBill} />
            </Animated.View>
          )}
        </View>
        {form.categoryList}
      </ModalBackdrop>
    </Modal>
  );
}

const s = StyleSheet.create({
  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 12 },
  hidden: { opacity: 0 },
  // CenteredModal's backdrop, column and card, at FullModal's width.
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center', padding: Spacing.xxl },
  column: { flexShrink: 1, width: '100%', maxWidth: FULL_MODAL_MAX_WIDTH },
  card: { flexShrink: 1, backgroundColor: C.bg, width: '100%', borderRadius: Radius.xl, padding: Spacing.xl, gap: 12, overflow: 'hidden' },
  fill: { flex: 1 },
  // The Edit item pop-up's button row.
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  toggleText: { ...Type.fieldLabel, color: C.textSub },
  // Home's bills list.
  others: { gap: Spacing.sm, marginTop: Spacing.xl },
  or: { ...Type.cardTitle, color: C.bg, textAlign: 'center', marginBottom: Spacing.xs },
});
