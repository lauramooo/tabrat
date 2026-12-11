import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PressBtn } from '@/components/PressBtn';
import { useEffect, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { Image, Modal, Platform, Pressable, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChevronSize, CircleIconButton, ConfirmModal, DateRangeCalendarModal, DateRangeField, EditableTitle, IconMenu, ModalBackdrop } from '@/components/design';
import { BillShareModal } from '@/components/BillShareModal';
import {
  CalendarIcon, CheckCircleIcon, ItemsIcon, MoreIcon, PencilIcon, RatIcon, ReceiptIcon, ScissorIcon, SendIcon, TagIcon, TrashIcon,
} from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { billSwipeDrag, billSwipeStep, resetBillSwipe, setBillSwipeArriving, takeBillSwipeArriving } from '@/utils/billSwipe';
import { fmtDate, fmtDateRange } from '@/utils/date';
import { resolveReceiptUri } from '@/utils/receiptImage';
import { receiptPhotoUri } from '@/lib/receiptPhotos';
import { selectionHaptic, lightHaptic } from '@/utils/haptics';
import { Text, TextInput } from '@/components/design/Text';

// -- Large header title: name + date underneath, as its own full-width row so a long name never
// runs behind header buttons. Used by trip/new; bills have their own bar in BillHeader below. -----

export function ScreenHeaderTitle({ name, date, endDate, reserveDateSlot = true, children }: {
  name: string; date?: string; endDate?: string; reserveDateSlot?: boolean; children?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const maxTitleWidth = Math.max(140, width - 40);
  const dateText = date ? fmtDateRange(date, endDate) || date : '00/00/0000';
  return (
    <View style={{ alignItems: 'center', maxWidth: maxTitleWidth }}>
      <Text style={styles.screenTitle} numberOfLines={1} ellipsizeMode="tail">{name}</Text>
      {(date || reserveDateSlot) && (
        <View style={[styles.titleDate, !date && { opacity: 0 }]}>
          <Text style={styles.screenDate}>{dateText}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

// -- The top bar of a bill, and of adding an expense: back button, the title with its date under it,
// and one button on the right. The date's line is held open while there's no date.

/** `close` swaps the back chevron on the left for the close X on the right (after `right`), as on
 *  every card and pop-up, for a page that slides up from the bottom. */
export function TitleBar({ title, date, right }: {
  title: string; date?: string; right?: React.ReactNode;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  // Both sides the same width, so the title stays centred.
  const side = styles.bhSide;
  return (
    <View style={[styles.bhBar, { paddingTop: insets.top }]}>
      <View style={styles.bhBarRow}>
        <View style={side}>
          <CircleIconButton variant="back" size={ChevronSize.large} color={C.text} onPress={leave} />
        </View>
        <View style={styles.bhCenter}>
          <Text style={[styles.bhTitle, styles.bhShrink]} numberOfLines={1}>{title}</Text>
        </View>
        <View style={[side, styles.bhRight]}>
          {right}
        </View>
      </View>
      {/* The date under the name, the name itself level with the buttons either side. */}
      <View style={[styles.bhDateRow, { paddingHorizontal: Spacing.screen + 36 }]}>
        <Text style={styles.bhDate} numberOfLines={1}>{date ? (fmtDate(date) || date) : ' '}</Text>
      </View>
    </View>
  );
}

// -- Shared bill header (top bar + modals) ------------------------------------
// The same on every tab of a bill, Receipt included: back button, the name with its date under it,
// and the ⋮ menu, all in one row at the top. The date's line is held open while there's no date.

export function BillHeader() {
  const { items, restaurantName, receiptDate, imageUri, imageUrl, setRestaurantName, setReceiptDate, savedSplitId, deleteHistory, closeTab, reset } = useSplitStore();
  // This device's copy of the receipt photo if it has one, else the uploaded copy.
  const receiptUri = receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // The actions menu renders in a full-screen Modal, which ignores the header's own layout
  // entirely — position it using the safe-area inset plus the standard native header content
  // height so it lands just under the header button regardless of notch/status-bar size, instead
  // of a fixed pixel guess that only worked on the one device it was eyeballed against.
  const headerContentHeight = Platform.OS === 'ios' ? 44 : 56;
  const actionsTop = insets.top + headerContentHeight + 6;
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [titleKey, setTitleKey] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [actionsModal, setActionsModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);

  // The ⋮ menu only once there's a bill to act on (not on a blank Receipt tab); its space stays.
  const hasBill = !!(savedSplitId || restaurantName || receiptUri || items.length);

  const openEdit = () => { setEditName(restaurantName || ''); setEditDate(receiptDate || ''); setTitleKey((k) => k + 1); setEditModal(true); };
  const commitName = (v: string) => { setEditName(v); setRestaurantName(v); };
  const commitDate = (v: string) => { setEditDate(v); setReceiptDate(v); };

  const handleDelete = () => {
    if (savedSplitId) deleteHistory(savedSplitId);
    reset();
    setConfirmDelete(false);
    router.replace('/');
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <TitleBar title={restaurantName || 'New bill'} date={receiptDate}
        right={hasBill && (
          <PressBtn onPress={() => setActionsModal(true)} activeOpacity={0.5} hitSlop={12}>
            <MoreIcon color={C.text} size={20} />
          </PressBtn>
        )} />

      {/* Actions menu — Apple-style dropdown from header button */}
      <Modal visible={actionsModal} transparent animationType="fade" onRequestClose={() => setActionsModal(false)}>
        <ModalBackdrop style={styles.actionsBackdrop} onPress={() => setActionsModal(false)}>
          <View style={[styles.actionsCard, { top: actionsTop }]}>
            <PressBtn style={styles.actionsRow} onPress={() => { setActionsModal(false); openEdit(); }} activeOpacity={0.6}>
              <PencilIcon color={C.textSub} size={17} />
              <Text style={styles.actionsRowText}>Edit</Text>
            </PressBtn>
            <PressBtn style={[styles.actionsRow, styles.actionsRowDivider]} onPress={() => { setActionsModal(false); setShareVisible(true); }} activeOpacity={0.6}>
              <SendIcon color={C.textSub} size={17} />
              <Text style={styles.actionsRowText}>Share</Text>
            </PressBtn>
            {!!savedSplitId && (
              <PressBtn style={[styles.actionsRow, styles.actionsRowDivider]} onPress={() => { setActionsModal(false); closeTab(savedSplitId); reset(); router.replace('/'); }} activeOpacity={0.6}>
                <CheckCircleIcon color={C.textSub} size={17} />
                <Text style={styles.actionsRowText}>Close bill</Text>
              </PressBtn>
            )}
            <PressBtn style={[styles.actionsRow, styles.actionsRowDivider]} onPress={() => { setActionsModal(false); setConfirmDelete(true); }} activeOpacity={0.6}>
              <TrashIcon color={C.error} size={17} />
              <Text style={[styles.actionsRowText, { color: C.error }]}>Delete</Text>
            </PressBtn>
          </View>
        </ModalBackdrop>
      </Modal>

      {shareVisible && <BillShareModal onClose={() => setShareVisible(false)} />}

      {/* Edit bill modal */}
      <Modal visible={editModal} transparent animationType="fade" onRequestClose={() => setEditModal(false)}>
        <ModalBackdrop style={styles.bhBackdrop} onPress={() => setEditModal(false)}>
          <Pressable style={styles.bhCard} onPress={() => {}}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <EditableTitle key={titleKey} value={editName} onChangeText={setEditName} placeholder="Bill title" fallback="Bill" />
              <CircleIconButton variant="close" size={20} color={C.text} onPress={() => setEditModal(false)} />
            </View>
            <View style={{ gap: 6 }}>
              <Text style={styles.bhFieldLabel}>DATE</Text>
              <DateRangeField single clearable={false} startDate={editDate || receiptDate} onChange={(d) => setEditDate(d)} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <Button variant="secondary" size="small" label="Cancel" onPress={() => setEditModal(false)} />
              <Button variant="primary" size="small" label="Save" onPress={() => { setRestaurantName(editName); if (editDate) setReceiptDate(editDate); setEditModal(false); }} />
            </View>
          </Pressable>
        </ModalBackdrop>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remove bill?"
        body="This will remove the tab from your history."
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={handleDelete}
      />

      {/* Receipt preview */}
      <Modal visible={showReceiptModal} transparent animationType="fade" onRequestClose={() => setShowReceiptModal(false)}>
        <ModalBackdrop style={styles.receiptOverlay} onPress={() => setShowReceiptModal(false)}>
          <Pressable style={styles.receiptSheet} onPress={() => {}}>
            <CircleIconButton variant="close" size={22} color="#fff" onPress={() => setShowReceiptModal(false)} style={styles.receiptClose} />
            {receiptUri ? (
              <Image source={{ uri: receiptUri }} style={styles.receiptImage} resizeMode="contain" />
            ) : (
              <View style={styles.receiptEmpty}>
                <MaterialCommunityIcons name="image-off-outline" size={48} color={C.textDim} />
                <Text style={{ color: C.textSub, marginTop: 8 }}>No receipt image</Text>
              </View>
            )}
          </Pressable>
        </ModalBackdrop>
      </Modal>
    </>
  );
}

export function ReceiptHeader({ editableName }: { editableName?: boolean } = {}) {
  const { restaurantName, receiptDate, setReceiptDate, setRestaurantName, imageUri, imageUrl } = useSplitStore();
  const receiptUri = receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl);
  const [showPicker, setShowPicker] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);

  if (!editableName && !restaurantName && !receiptDate) return null;

  return (
    <View style={styles.headerRow}>
      {editableName ? (
        <PressBtn onLongPress={() => setEditingTitle(true)} delayLongPress={350} activeOpacity={0.85} style={{ flex: 1, minWidth: 0 }}>
          {editingTitle ? (
            <TextInput
              autoFocus
              style={styles.headerTitleInput}
              value={restaurantName}
              onChangeText={setRestaurantName}
              onBlur={() => setEditingTitle(false)}
              onSubmitEditing={() => setEditingTitle(false)}
              placeholder="Bill title"
              placeholderTextColor={C.textDim}
            />
          ) : (
            <Text style={styles.headerTitle} numberOfLines={1}>{restaurantName || 'Bill title'}</Text>
          )}
        </PressBtn>
      ) : (
        <Text style={styles.headerTitle} numberOfLines={1}>{restaurantName || 'Receipt'}</Text>
      )}

      {/* Receipt preview button */}
      <PressBtn onPress={() => setShowReceipt(true)} activeOpacity={0.7} noShadow style={styles.receiptBtn}>
        <ReceiptIcon size={20} color={C.text} />
      </PressBtn>

      {/* Receipt image modal */}
      <Modal visible={showReceipt} transparent animationType="fade" onRequestClose={() => setShowReceipt(false)}>
        <ModalBackdrop style={styles.receiptOverlay} onPress={() => setShowReceipt(false)}>
          <Pressable style={styles.receiptSheet} onPress={() => {}}>
            <CircleIconButton variant="close" size={22} color="#fff" onPress={() => setShowReceipt(false)} style={styles.receiptClose} />
            {receiptUri ? (
              <Image source={{ uri: receiptUri }} style={styles.receiptImage} resizeMode="contain" />
            ) : (
              <View style={styles.receiptEmpty}>
                <MaterialCommunityIcons name="image-off-outline" size={48} color={C.textDim} />
                <Text style={{ color: C.textSub, marginTop: 8 }}>No receipt image</Text>
              </View>
            )}
          </Pressable>
        </ModalBackdrop>
      </Modal>

      <PressBtn style={styles.headerDatePill} onPress={() => setShowPicker(true)} activeOpacity={0.7}>
        <CalendarIcon size={15} color={C.text} />
        <Text style={[styles.headerDateText, !receiptDate && { color: C.textDim }]}>{(receiptDate && (fmtDate(receiptDate) || receiptDate)) || 'Set date'}</Text>
      </PressBtn>
      <DateRangeCalendarModal single visible={showPicker} startDate={receiptDate}
        onConfirm={(d) => { setReceiptDate(d); setShowPicker(false); }} onClose={() => setShowPicker(false)} />
    </View>
  );
}

const STEPS = [
  { key: '/upload',  label: 'Receipt', Icon: ReceiptIcon, size: 21 },
  { key: '/review',  label: 'Items',   Icon: ItemsIcon,   size: 20 },
  { key: '/people',  label: 'Rats',    Icon: RatIcon,     size: 25 },
  { key: '/assign',  label: 'Assign',  Icon: TagIcon,     size: 21 },
  { key: '/summary', label: 'Split',   Icon: ScissorIcon, size: 20 },
] as const;

/** A bill's steps. `active` counts from Items = 0; the Receipt step is -1. */
export function FlowSteps({ active }: { active: number }) {
  const router = useRouter();
  const current = active + 1;
  return (
    <IconMenu
      items={STEPS.map((step, i) => ({ ...step, dim: i > current && i > 0 }))}
      active={STEPS[current].key}
      // So the mark under the icons travels with a swipe as it happens, not only once it lands.
      progress={billSwipeStep}
      onSelect={(key) => { selectionHaptic(); router.replace(key as (typeof STEPS)[number]['key']); }}
    />
  );
}

// How far across the screen a drag has to be taken (or how fast it has to be flicked) before
// letting go counts as a swipe rather than a nudge. A share of the width rather than a fixed
// distance, since the page tracks the finger exactly — what you see is what you get.
const COMMIT_FRACTION = 0.22;
const COMMIT_VELOCITY = 450;
// A drag towards nothing (off either end of the bar) pulls up short, the way a dead end should:
// resistance that grows with the pull, so it eases to a stop well inside this instead of running
// into a wall part-way through the drag.
const DEAD_END_LIMIT = 56;
// Letting go short of a swipe: back where it started.
const SETTLE = { damping: 22, stiffness: 260 } as const;
// Handing over to the next tab: the page carries on off-screen, then the arriving one comes in
// from the far edge. Quick enough that the two halves still read as one movement.
const EXIT_MS = 170;
const ENTER_MS = 180;
// Built once here rather than inside the gesture: the easing is read on the UI thread, and these
// factories are meant to be called on the JS thread.
const EXIT_EASING = Easing.out(Easing.quad);
const ENTER_EASING = Easing.out(Easing.cubic);

/**
 * Wraps a bill tab's content so swiping across it moves between tabs, the same places the bar
 * above goes. Dragging right moves left along the bar (towards Receipt), dragging left moves
 * right along it (towards Split). On the first tab there is nothing further left, so dragging
 * right leaves the bill — what the back button does.
 *
 * The page goes exactly where the finger does, the whole way across the screen, and the mark in
 * the bar above travels the same share of its own hop, so the two move as one. Letting go short of
 * the threshold springs the page back, which is what makes a half-swipe readable as "not far
 * enough"; letting go past it carries the page off-screen and the arriving tab comes in from the
 * far edge behind it (see `billSwipe.ts`), so the route swap under it never shows as a stop.
 *
 * `active` matches FlowSteps'. `enabled` turns it off where another gesture owns the screen (the
 * crop handles on the Receipt tab).
 */
export function BillSwipe({ active, enabled = true, style, children }: {
  active: number; enabled?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const current = active + 1;
  // Dragging right off the first tab leaves the bill, so that counts as somewhere to go too.
  const leavesBill = current === 0;
  const hasPrev = !leavesBill || router.canGoBack();
  const hasNext = current < STEPS.length - 1;

  // The values are module-level (the bar above reads them too). Arriving mid-swipe they are
  // already parked off-screen and only have to finish the journey; opened any other way the tab
  // starts from rest rather than inheriting whatever got left behind.
  useEffect(() => {
    if (takeBillSwipeArriving()) {
      billSwipeStep.set(0);
      billSwipeDrag.set(withTiming(0, { duration: ENTER_MS, easing: ENTER_EASING }));
    } else {
      resetBillSwipe();
    }
    // Deliberately nothing on unmount: the tab being swiped away from leaves the drag parked at
    // the edge on purpose, for the arriving one to come in from.
  }, []);

  const go = (step: -1 | 1) => {
    const next = current + step;
    // Off the left-hand end of the bar: out of the bill entirely, which the stack animates itself.
    if (next < 0) { if (router.canGoBack()) router.back(); return; }
    if (next >= STEPS.length) return;
    // Park the page at the edge the swipe was heading away from before the arriving tab mounts, so
    // its very first frame is already off-screen and it has somewhere to come in from.
    billSwipeDrag.set(step === 1 ? width : -width);
    billSwipeStep.set(0);
    setBillSwipeArriving();
    router.replace(STEPS[next].key);
  };

  const pan = Gesture.Pan()
    .enabled(enabled)
    // Only a decidedly sideways drag counts. These thresholds are what keep a list scrolling
    // normally and let a row's own swipe-to-delete win on the row the drag starts on — that
    // gesture activates sooner, so it takes the touch before this one can.
    .activeOffsetX([-24, 24])
    .failOffsetY([-18, 18])
    .onUpdate((e) => {
      const deadEnd = e.translationX > 0 ? !hasPrev : !hasNext;
      if (deadEnd) {
        // Resistance that grows with the pull, easing towards the limit and never reaching it.
        const pulled = Math.abs(e.translationX);
        const held = (pulled * DEAD_END_LIMIT) / (pulled + DEAD_END_LIMIT);
        billSwipeDrag.set(e.translationX > 0 ? held : -held);
        billSwipeStep.set(0);
        return;
      }
      const moved = Math.max(-width, Math.min(width, e.translationX));
      billSwipeDrag.set(moved);
      billSwipeStep.set(moved / width);
    })
    .onEnd((e, success) => {
      const step = e.translationX > 0 ? -1 : 1;
      const far = Math.abs(e.translationX) >= width * COMMIT_FRACTION || Math.abs(e.velocityX) >= COMMIT_VELOCITY;
      if (success && far && (step === -1 ? hasPrev : hasNext)) {
        // Navigating is JS-thread work; everything around it runs as a worklet on the UI thread.
        runOnJS(selectionHaptic)();
        if (step === -1 && leavesBill) {
          // Nothing of the bill's to hand over to — the stack's own back animation takes it from
          // here, so the page itself goes home rather than off the side.
          billSwipeDrag.set(withSpring(0, SETTLE));
          billSwipeStep.set(withSpring(0, SETTLE));
          runOnJS(go)(step);
          return;
        }
        // Carry on off-screen at roughly the speed the finger left at, then hand over.
        const left = Math.max(1, width - Math.abs(billSwipeDrag.get()));
        const speed = Math.abs(e.velocityX);
        const duration = Math.max(110, Math.min(EXIT_MS, speed > 1 ? (left / speed) * 1000 : EXIT_MS));
        const exit = { duration, easing: EXIT_EASING };
        billSwipeStep.set(withTiming(step === -1 ? 1 : -1, exit));
        billSwipeDrag.set(withTiming(step === -1 ? width : -width, exit, (finished) => {
          if (finished) runOnJS(go)(step);
        }));
        return;
      }
      // Not far enough (or the gesture was cancelled): back where it started.
      billSwipeDrag.set(withSpring(0, SETTLE));
      billSwipeStep.set(withSpring(0, SETTLE));
    });

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: billSwipeDrag.get() }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ flex: 1 }, style, pageStyle]}>{children}</Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  // Full-width row rendered below the native header bar (which shows only the back/more buttons)
  // so the title never has to share horizontal space with them — see ScreenHeaderTitle above.
  subHeaderRow: { backgroundColor: C.bg, alignItems: 'center', paddingBottom: 8 },
  // ScreenHeaderTitle
  screenTitle: { ...Type.h3, color: C.text, letterSpacing: 0.3 },
  titleDate: { marginTop: -4 },
  screenDate: { ...Type.cardDesc, color: C.textSub },
  // BillHeader
  bhBar: { backgroundColor: C.bg, paddingBottom: 4 },
  // The buttons stay where they've always been (centred 28 down); the name is centred on them.
  bhBarRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.screen, paddingTop: 4, minHeight: 52 },
  bhSide: { width: 36 },
  bhRight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.lg },
  bhCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  // Tucked up under the name (which ends 12 above the row's bottom), so the bar is no taller than before.
  bhDateRow: { alignItems: 'center', marginTop: -10 },
  // Tightened as CenteredModal's titles are, so the name sits level with the buttons rather than high.
  bhTitle: { ...Type.h3, lineHeight: 24, color: C.text },
  bhTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  bhShrink: { flexShrink: 1 },
  bhTitleInput: { alignSelf: 'stretch', textAlign: 'center', padding: 0 },
  bhDate: { ...Type.caption, color: C.textSub },
  bhBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
  bhBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  bhCard: { flexShrink: 1, backgroundColor: C.bg, borderRadius: 20, padding: 20, width: '100%', gap: 12 },
  bhFieldLabel: { ...Type.fieldLabel, color: C.textSub },
  actionsBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.08)' },
  actionsCard: {
    position: 'absolute', right: 10,
    backgroundColor: C.bg, borderRadius: 14, width: 210,
    overflow: 'hidden',
  },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  actionsRowText: { ...Type.bodySmall, color: C.text },
  actionsRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },


  headerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 6,
  },
  receiptBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
  receiptOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  receiptSheet: { backgroundColor: '#111', borderRadius: 16, padding: 12, width: '100%', maxWidth: 480 },
  receiptClose: { position: 'absolute', top: 8, right: 8, zIndex: 10 },
  receiptImage: { width: '100%', height: 480, borderRadius: 8 },
  receiptEmpty: { height: 200, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, color: C.text, ...Type.h3, letterSpacing: 0.5 },
  headerTitleInput: { color: C.text, ...Type.h3, letterSpacing: 0.5, padding: 0, borderBottomWidth: 2, borderBottomColor: C.primary, paddingBottom: 2 },
  headerDatePill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: C.primaryDim,
  },
  headerDateText: { color: C.text, fontSize: 12, fontFamily: 'Poppins_500Medium' },
});
