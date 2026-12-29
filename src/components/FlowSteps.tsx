import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PressBtn } from '@/components/PressBtn';
import { useEffect, useRef, useState } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
import { Animated as RNAnimated, Image, Modal, Platform, Pressable, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChevronSize, CloseButton, ConfirmModal, DateRangeCalendarModal, DateRangeField, EditSheet, FieldLabel, FooterBar, HEADER_TITLE_GAP, HeaderSubtitle, HeaderTitle, Input, IconMenu, ModalBackdrop, ModalGrabber, MoreActions, sheetCardStyle, SwipeToClose } from '@/components/design';
import { dropSheet, riseSheet } from '@/components/design/FullModal';
import { BillInviteSheet, BillShareModal } from '@/components/BillShareModal';
import { CalendarIcon, CameraIcon, CheckCircleIcon, ItemsIcon, LinkIcon, PencilIcon, SaveIcon, ScanIcon, ScissorIcon, SendIcon, TagIcon, TrashIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { ShareLinkModal } from '@/components/ShareLinkModal';
import { csvFileName, ledgerCsv, shareCsv } from '@/utils/exportCsv';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { markBillOpened } from '@/utils/billChanged';
import { billSwipeDrag, billSwipePos, resetBillSwipe, setBillSwipeArriving, takeBillSwipeArriving } from '@/utils/billSwipe';
import { fmtDate, fmtDateRange } from '@/utils/date';
import { COVER_HEADER_HEIGHT } from '@/constants/cover';
import { resolveReceiptUri } from '@/utils/receiptImage';
import { receiptPhotoUri } from '@/lib/receiptPhotos';
import { receiptHint, receiptIconRef, useReceiptFlight, useReceiptViewing } from '@/utils/receiptFlight';
import { selectionHaptic, lightHaptic } from '@/utils/haptics';
import { usePinchZoom } from '@/utils/usePinchZoom';
import { Text } from '@/components/design/Text';
import { Dim } from '@/components/design/Dim';

// The title bar's sides: the ⋮ (20), a gap and the close X (22).
const BH_SIDE = 64;
// The receipt photo, a portrait slip the height of the name and date, left of them.
export const RECEIPT_W = 36;
export const RECEIPT_H = 46;

// -- The card a bill sits in: the bill's four tabs are each their own screen, presented over the page
// the bill was opened from (transparentModal, in the root layout) and drawn in this one card, as tall
// as the screen, like a group's expense pop-up (FullModal). It rises when the bill opens and drops as
// it's left; moving between tabs keeps it where it is.

// Shared by the four tabs, so the one arriving picks up the card where the one leaving had it.
const billSheetEnter = new RNAnimated.Value(0);
let openBillSheets = 0;

/** Drops the bill's card, then `then` (leaving the bill). */
export function closeBillSheet(then: () => void) {
  dropSheet(billSheetEnter, then);
}

/**
 * The dimmed layer behind a bill's card. It lives once, under the bill's inner stack (see
 * app/(bill)/_layout.tsx), not inside each tab: with one per tab, moving between tabs briefly had
 * two of them stacked — a darker flash behind the card.
 */
export function BillDim() {
  return <Dim opacity={billSheetEnter} />;
}

export function BillSheet({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // Checked while rendering, before the tab being replaced unmounts: none open means the bill's just been opened.
  const [opening] = useState(() => {
    const first = openBillSheets === 0;
    if (first) { billSheetEnter.setValue(0); receiptHint.reset(); markBillOpened(); }
    return first;
  });
  useEffect(() => {
    openBillSheets++;
    if (opening) riseSheet(billSheetEnter);
    return () => { openBillSheets--; };
  }, [opening]);
  const leave = useLeaveBill();
  const rise = billSheetEnter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  return (
    <View style={[styles.sheetBackdrop, { paddingTop: insets.top + Spacing.md }]}>
      {/* A tap above the card leaves the bill, as a swipe down does. Behind the card, so taps on it stay its own. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => leave()} accessibilityLabel="Close tab" />
      {/* Swiped down by the bar on its title bar (TitleBar), as every pop-up is. */}
      <SwipeToClose style={styles.sheetMove}>
        <RNAnimated.View style={[sheetCardStyle, styles.sheetCard, { paddingBottom: insets.bottom, transform: [{ translateY: rise }] }]}>
          {children}
        </RNAnimated.View>
      </SwipeToClose>
    </View>
  );
}

/** Leaves the bill: the card drops, then back to where it was opened from. */
export function useLeaveBill() {
  const router = useRouter();
  return (after?: () => void) => closeBillSheet(() => {
    if (router.canGoBack()) router.back(); else router.replace('/');
    after?.();
  });
}

// -- The top bar of a bill: the bar it's swiped down by, as on every pop-up (ModalGrabber), then the title with
// its date under it and the ⋮ on the right. The date's line is held open while there's no date.

export function TitleBar({ title, date, left, right }: {
  title: string; date?: string; left?: React.ReactNode; right?: React.ReactNode;
}) {
  const leave = useLeaveBill();
  const viewing = useReceiptViewing((v) => v.viewing);
  const side = styles.bhSide;
  // The bar is the same height and the name sits level with the ⋮ whatever is added to it:
  // anything in `left` (the receipt) is laid over the bar's left edge, and the name and date step in to clear it.
  const inset = left ? RECEIPT_W + HEADER_TITLE_GAP : 0;
  return (
    <ModalGrabber flush onDismiss={() => leave()}>
    <View style={styles.bhBar}>
      <View style={styles.bhBarRow}>
        <View style={[styles.bhCenter, { paddingLeft: inset }]}>
          <HeaderTitle>{title}</HeaderTitle>
        </View>
        <View style={[side, styles.bhRight, viewing && { opacity: 0 }]} pointerEvents={viewing ? 'none' : 'auto'}>
          {right}
        </View>
      </View>
      {/* The date under the name, the name itself level with the buttons either side. */}
      <View style={[styles.bhDateRow, { paddingHorizontal: Spacing.screen, paddingLeft: Spacing.screen + inset }]}>
        <HeaderSubtitle>{date ? (fmtDate(date) || date) : ''}</HeaderSubtitle>
      </View>
      {!!left && <View style={styles.bhLeft}>{left}</View>}
    </View>
    </ModalGrabber>
  );
}

// -- Shared bill header (top bar + modals) ------------------------------------
// The same on every tab of a bill, Receipt included: back button, the name with its date under it,
// and the ⋮ menu, all in one row at the top. The date's line is held open while there's no date.

export function BillHeader() {
  const { items, restaurantName, receiptDate, imageUri, imageUrl, setRestaurantName, setReceiptDate, savedSplitId, deleteHistory, closeTab, reset } = useSplitStore();
  // This device's copy of the receipt photo if it has one, else the uploaded copy.
  const receiptUri = receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl);
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [titleKey, setTitleKey] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const leave = useLeaveBill();
  const [shareVisible, setShareVisible] = useState(false);
  const [inviteVisible, setInviteVisible] = useState(false);
  const [linkVisible, setLinkVisible] = useState(false);
  // A saved bill on its own (not a trip's or home's — those share and export as the group).
  const savedBill = useSplitStore((st) => (savedSplitId ? st.history.find((r) => r.id === savedSplitId && !r.tripId && !r.homeId) : undefined));

  // The ⋮ menu only once there's a bill to act on (not on a blank Receipt tab); its space stays.
  const hasBill = !!(savedSplitId || restaurantName || receiptUri || items.length);

  const openEdit = () => { setEditName(restaurantName || ''); setEditDate(receiptDate || ''); setTitleKey((k) => k + 1); setEditModal(true); };
  const commitName = (v: string) => { setEditName(v); setRestaurantName(v); };
  const commitDate = (v: string) => { setEditDate(v); setReceiptDate(v); };

  const handleDelete = () => {
    if (savedSplitId) deleteHistory(savedSplitId);
    setConfirmDelete(false);
    // The card drops and the bill is left the way it came (as a swipe down does), then emptied —
    // emptying it first showed a blank "New bill" card on the way down.
    leave(reset);
  };

  const handleClose = () => {
    if (savedSplitId) closeTab(savedSplitId);
    setConfirmClose(false);
    leave(reset);
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <TitleBar title={restaurantName || 'New tab'} date={receiptDate}
        left={receiptUri ? <ReceiptButton /> : undefined}
        right={hasBill && (
          <MoreActions items={[
            { key: 'edit', label: 'Edit', Icon: PencilIcon, pressBorderColor: C.yellowSoft, onPress: () => { lightHaptic(); openEdit(); } },
            { key: 'share', label: 'Share', Icon: SendIcon, pressBorderColor: C.yellowSoft, onPress: () => { lightHaptic(); setShareVisible(true); } },
            { key: 'invite', label: 'Invite to tab', Icon: SendIcon, pressBorderColor: C.yellowSoft, onPress: () => { lightHaptic(); setInviteVisible(true); } },
            ...(savedBill ? [
              { key: 'link', label: 'View-only link', Icon: LinkIcon, pressBorderColor: C.yellowSoft, onPress: () => { lightHaptic(); setLinkVisible(true); } },
              { key: 'export', label: 'Export CSV', Icon: SaveIcon, pressBorderColor: C.yellowSoft,
                onPress: () => { lightHaptic(); void shareCsv(csvFileName(savedBill.restaurantName || 'tab'), ledgerCsv([savedBill], [], savedBill.currency ?? 'USD')); } },
            ] : []),
            ...(savedSplitId ? [{ key: 'close', label: 'Close tab', Icon: CheckCircleIcon, pressBorderColor: C.yellowSoft,
              onPress: () => { lightHaptic(); setConfirmClose(true); } }] : []),
            { key: 'delete', label: 'Delete', Icon: TrashIcon, color: C.errorText, pressBorderColor: C.errorSoft, onPress: () => setConfirmDelete(true) },
          ]} />
        )} />

      {shareVisible && <BillShareModal onClose={() => setShareVisible(false)} />}
      {inviteVisible && <BillInviteSheet onClose={() => setInviteVisible(false)} />}
      {linkVisible && savedBill && <ShareLinkModal kind="bill" id={savedBill.id} name={savedBill.restaurantName || 'Tab'} token={savedBill.shareToken} onClose={() => setLinkVisible(false)} />}

      {/* Edit bill sheet */}
      <EditSheet visible={editModal} onClose={() => setEditModal(false)} title="Edit tab">
        <Input placeholder="Tab name" placeholderTextColor={C.textDim} value={editName} onChangeText={setEditName} />
        <View>
          <FieldLabel>DATE</FieldLabel>
          <DateRangeField single clearable={false} startDate={editDate || receiptDate} onChange={(d) => setEditDate(d)} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="secondary" size="small" label="Cancel" onPress={() => setEditModal(false)} />
          <Button variant="primary" size="small" label="Save"
            disabled={editName === (restaurantName || '') && (editDate || receiptDate) === receiptDate}
            onPress={() => { setRestaurantName(editName); if (editDate) setReceiptDate(editDate); setEditModal(false); }} />
        </View>
      </EditSheet>

      {/* Close confirmation */}
      <ConfirmModal
        visible={confirmClose}
        onClose={() => setConfirmClose(false)}
        title="Close tab?"
        body="It's marked as settled. You can reopen it from Home: see all, under Settled."
        confirmLabel="Close tab"
        onConfirm={handleClose}
      />

      {/* Delete confirmation */}
      <ConfirmModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Remove tab?"
        body="This will remove the tab from your history."
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={handleDelete}
      />

    </>
  );
}

// Two yellow pulses behind the receipt button, once, when a bill that already has a receipt opens — the
// scan's own flight does this for a new one — so it's seen that the receipt is there and can be tapped.
function ReceiptHint() {
  const pulse = useRef(new RNAnimated.Value(0)).current;
  const [show] = useState(() => !useReceiptFlight.getState().flying && receiptHint.take());
  useEffect(() => {
    if (!show) return;
    RNAnimated.sequence([
      RNAnimated.delay(450),
      RNAnimated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();
  }, [show, pulse]);
  if (!show) return null;
  return (
    <RNAnimated.View pointerEvents="none" style={[styles.receiptPulse, {
      opacity: pulse.interpolate({ inputRange: [0, 0.1, 0.45, 0.55, 1], outputRange: [0, 0.9, 0.1, 0.8, 0] }),
      transform: [{ scale: pulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1.3, 1.7] }) }],
    }]} />
  );
}

/** On Assign, on a bill with no receipt: the way to scan one, where the receipt button will be once it has. */
export function ScanReceiptButton() {
  const router = useRouter();
  const { imageUri, imageUrl } = useSplitStore();
  if (receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl)) return null;
  return (
    <Button variant="secondary" size="big" label="Scan receipt" icon={<CameraIcon color={C.text} size={ChevronSize.medium} />}
      onPress={() => { lightHaptic(); router.replace({ pathname: '/review', params: { scan: String(Date.now()) } }); }} style={{ flex: 1 }} />
  );
}

/**
 * The scanned receipt, kept a tap away on every step: its photo in a square at the left of the bill's
 * name, there only once the bill has a receipt. A fresh scan's photo flies to it (it's hidden
 * until it lands); a bill opened with one already pulses it once.
 */
export function ReceiptButton() {
  const { imageUri, imageUrl } = useSplitStore();
  const receiptUri = receiptPhotoUri(resolveReceiptUri(imageUri), imageUrl);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    useReceiptViewing.getState().setViewing(open);
    return () => useReceiptViewing.getState().setViewing(false);
  }, [open]);
  const flying = useReceiptFlight((f) => f.flying);
  const router = useRouter();
  const pathname = usePathname();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [photo, setPhoto] = useState<{ w: number; h: number } | null>(null);
  // Measured and fetched as soon as the bill has a receipt, not when it's tapped, so it opens at once.
  useEffect(() => {
    if (!receiptUri) { setPhoto(null); return; }
    let live = true;
    Image.prefetch(receiptUri).catch(() => {});
    Image.getSize(receiptUri, (w, h) => { if (live) setPhoto({ w, h }); }, () => { if (live) setPhoto({ w: 7, h: 10 }); });
    return () => { live = false; };
  }, [receiptUri]);
  // As big as fits the room the stage has above the buttons, in the photo's own proportions.
  const [stage, setStage] = useState<{ w: number; h: number } | null>(null);
  const fit = (() => {
    const maxW = Math.min((stage?.w ?? win.width) - 32, 480), maxH = (stage?.h ?? win.height * 0.64) - 16;
    const ratio = photo ? photo.w / photo.h : 0.7;
    const w = Math.min(maxW, maxH * ratio);
    return { w, h: w / ratio };
  })();
  // Pinch to zoom, drag about, double-tap in and out (usePinchZoom); the frame keeps the photo's shape.
  const { gesture: zoom, style: zoomStyle, reset: resetZoom } = usePinchZoom(fit.w, fit.h);
  // Rescanning closes the viewer first and only then goes to the Items tab: navigating while the
  // pop-up is still dismissing leaves iOS holding a dead overlay over the page, which then ignores every touch.
  const wantsScan = useRef<'again' | 'change' | null>(null);
  const goScan = () => {
    const mode = wantsScan.current;
    if (!mode) return;
    wantsScan.current = null;
    const scan = String(Date.now());
    // `again` scans the photo the bill already has; without it the scanner asks for a new one.
    const again = mode === 'again' ? '1' : undefined;
    if (pathname === '/review') router.setParams({ scan, again });
    else router.replace({ pathname: '/review', params: again ? { scan, again } : { scan } });
  };
  const rescan = (mode: 'again' | 'change') => {
    wantsScan.current = mode;
    setOpen(false);
    // Only iOS reports the dismissal; elsewhere there's no overlay to wait out.
    if (Platform.OS !== 'ios') setTimeout(goScan, 50);
  };
  if (!receiptUri) return null;
  return (
    <>
      <View ref={receiptIconRef} collapsable={false} style={[styles.receiptWrap, flying && styles.hiddenButton]}>
        <ReceiptHint />
        <PressBtn onPress={() => { lightHaptic(); setOpen(true); }} activeOpacity={0.7} noShadow style={styles.receiptBtn}
          hitSlop={8} accessibilityLabel="Show the receipt">
          <Image source={{ uri: receiptUri }} style={styles.receiptThumb} resizeMode="cover" />
        </PressBtn>
      </View>
      <Modal visible={open} transparent animationType="fade" onShow={resetZoom} onRequestClose={() => setOpen(false)} onDismiss={goScan}>
        <ModalBackdrop dim style={styles.receiptOverlay} onPress={() => setOpen(false)}>
          {/* Held invisible until the photo's shape is known, so it doesn't jump from a guess to its size. */}
          <GestureHandlerRootView style={[styles.receiptStage, { paddingTop: insets.top + COVER_HEADER_HEIGHT }]} onLayout={(e) => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
            <View style={[fit && { width: fit.w, height: fit.h }, { opacity: photo ? 1 : 0 }]}>
              {/* The photo at its own shape, edge to edge, in a frame that stays put; the picture zooms inside it. */}
              <GestureDetector gesture={zoom}>
                <View style={styles.receiptFrame}>
                  <Animated.View style={[styles.receiptZoom, zoomStyle]}>
                    <Image source={{ uri: receiptUri }} style={styles.receiptImage} resizeMode="cover" />
                  </Animated.View>
                </View>
              </GestureDetector>
            </View>
          </GestureHandlerRootView>
          {/* In the header band, level with every page's back button, so the photo starts where a page's content does. */}
          <CloseButton restFill={C.white} onPress={() => setOpen(false)}
            style={[styles.receiptClose, { top: insets.top + (COVER_HEADER_HEIGHT - ChevronSize.big) / 2 }]} />
          {/* Scanning it again starts from here, on the Items tab. The pop-up's buttons take the place of the page's own
              footer (Pay, the receipt button), which this solid strip covers, so the two sets never show together. */}
          <FooterBar row edge background={RESCAN_STRIP}>
            {/* The main button on the right, as in every footer. */}
            <Button variant="secondary" size="big" label="Change receipt"
              onPress={() => { lightHaptic(); rescan('change'); }} style={{ flex: 1, backgroundColor: C.bg }} />
            <Button variant="black" size="big" label="Rescan receipt" icon={<ScanIcon color={C.text} size={ChevronSize.medium} />}
              onPress={() => { lightHaptic(); rescan('again'); }} style={{ flex: 1 }} />
          </FooterBar>
        </ModalBackdrop>
      </Modal>
    </>
  );
}

// The receipt and the rats aren't steps of their own: the receipt is scanned from the Items tab and
// kept beside the bill's name, and the rats are added on Assign.
// The solid strip the receipt pop-up's buttons sit on, over the page's own footer.
const RESCAN_STRIP = '#8C8A83';

const STEPS = [
  { key: '/review',  label: 'Items',   Icon: ItemsIcon,   size: 20 },
  { key: '/assign',  label: 'Assign',  Icon: TagIcon,     size: 21 },
  { key: '/pay',     label: 'Who paid',     Icon: WalletPaidIcon, size: 23 },
  { key: '/summary', label: 'Split',   Icon: ScissorIcon, size: 20 },
] as const;

/** A bill's steps. `active` counts from Items = 0. */
export function FlowSteps({ active }: { active: number }) {
  const router = useRouter();
  const current = active;
  return (
    <IconMenu
      items={STEPS.map((step, i) => ({ ...step, dim: i > current }))}
      active={STEPS[current].key}
      // So the mark under the icons travels with a swipe as it happens, not only once it lands.
      position={billSwipePos}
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
 * above goes. Dragging right moves left along the bar (towards Items), dragging left moves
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
 * crop handles while a receipt is being scanned).
 */
export function BillSwipe({ active, enabled = true, style, children }: {
  active: number; enabled?: boolean; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}) {
  const router = useRouter();
  const leaveBill = useLeaveBill();
  const { width } = useWindowDimensions();
  const current = active;
  // Dragging right off the first tab leaves the bill, so that counts as somewhere to go too.
  const leavesBill = current === 0;
  const hasPrev = !leavesBill || router.canGoBack();
  const hasNext = current < STEPS.length - 1;

  // The values are module-level (the bar above reads them too). Arriving mid-swipe they are
  // already parked off-screen and only have to finish the journey; opened any other way the tab
  // starts from rest rather than inheriting whatever got left behind.
  useEffect(() => {
    if (takeBillSwipeArriving()) {
      billSwipePos.set(-1);
      billSwipeDrag.set(withTiming(0, { duration: ENTER_MS, easing: ENTER_EASING }));
    } else {
      resetBillSwipe();
    }
    // Deliberately nothing on unmount: the tab being swiped away from leaves the drag parked at
    // the edge on purpose, for the arriving one to come in from.
  }, []);

  const go = (step: -1 | 1) => {
    const next = current + step;
    // Off the left-hand end of the bar: out of the bill entirely, its card dropping.
    if (next < 0) { if (router.canGoBack()) leaveBill(); return; }
    if (next >= STEPS.length) return;
    // Park the page at the edge the swipe was heading away from before the arriving tab mounts, so
    // its very first frame is already off-screen and it has somewhere to come in from.
    // The mark stays where the swipe left it, under the tab being arrived at, until that tab takes over.
    billSwipeDrag.set(step === 1 ? width : -width);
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
        billSwipePos.set(-1);
        return;
      }
      const moved = Math.max(-width, Math.min(width, e.translationX));
      billSwipeDrag.set(moved);
      billSwipePos.set(current - moved / width);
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
          billSwipePos.set(-1);
          runOnJS(go)(step);
          return;
        }
        // Carry on off-screen at roughly the speed the finger left at, then hand over.
        const left = Math.max(1, width - Math.abs(billSwipeDrag.get()));
        const speed = Math.abs(e.velocityX);
        const duration = Math.max(110, Math.min(EXIT_MS, speed > 1 ? (left / speed) * 1000 : EXIT_MS));
        const exit = { duration, easing: EXIT_EASING };
        billSwipePos.set(withTiming(current + step, exit));
        billSwipeDrag.set(withTiming(step === -1 ? width : -width, exit, (finished) => {
          if (finished) runOnJS(go)(step);
        }));
        return;
      }
      // Not far enough (or the gesture was cancelled): back where it started.
      billSwipeDrag.set(withSpring(0, SETTLE));
      // A pull against a dead end never moved the mark (it's at rest, -1): nothing to bring back.
      if (billSwipePos.get() >= 0) billSwipePos.set(withSpring(current, SETTLE, (finished) => { if (finished) billSwipePos.set(-1); }));
    });

  const pageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: billSwipeDrag.get() }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ flex: 1 }, style, pageStyle]}>{children}</Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  // BillSheet: FullModal's backdrop and card, the tab drawing its own padding.
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetMove: { flex: 1 },
  sheetCard: { flex: 1, paddingHorizontal: 0, paddingVertical: 0, gap: 0, backgroundColor: C.bg },
  // BillHeader
  bhBar: { backgroundColor: C.bg, paddingBottom: 4 },
  // The buttons stay where they've always been (centred 28 down); the name is centred on them.
  // Over the bar's left edge, centred on the name and date together.
  bhLeft: { position: 'absolute', left: Spacing.screen, top: 15 },
  bhBarRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.screen, paddingTop: 4, minHeight: 52 },
  // Wide enough for the ⋮ and the close X.
  bhSide: { width: BH_SIDE },
  bhRight: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.lg },
  bhCenter: { flex: 1, alignItems: 'flex-start', paddingRight: 8 },
  // Tucked up under the name (which ends 12 above the row's bottom), so the bar is no taller than before.
  bhDateRow: { alignItems: 'flex-start', marginTop: -10 },
  bhTitleInput: { alignSelf: 'stretch', textAlign: 'left', padding: 0 },
  bhBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
  bhFieldLabel: { ...Type.fieldLabel, color: C.textSub },


  headerRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 6,
  },
  hiddenButton: { opacity: 0 },
  // The receipt button: the icon in a green circle bubble (dark green stroke) beside the big buttons, the same height as they are.
  receiptWrap: { width: RECEIPT_W, height: RECEIPT_H },
  receiptBtn: { width: RECEIPT_W, height: RECEIPT_H, borderRadius: 6, backgroundColor: C.white, borderWidth: 2, borderColor: C.text, overflow: 'hidden' },
  receiptThumb: { width: '100%', height: '100%' },
  receiptPulse: { position: 'absolute', width: RECEIPT_W * 1.4, height: RECEIPT_H * 1.4, borderRadius: Radius.md, left: -RECEIPT_W * 0.2, top: -RECEIPT_H * 0.2, backgroundColor: C.yellow },
  receiptOverlay: { flex: 1 },
  receiptStage: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  receiptFrame: { width: '100%', height: '100%', borderRadius: 8, overflow: 'hidden' },
  receiptZoom: { width: '100%', height: '100%' },
  // The page's footer is padded 16 round and 8 on top; the strip is the page's cream under the same dim as the rest.
  receiptClose: { position: 'absolute', right: Spacing.screen, zIndex: 10 },
  receiptImage: { width: '100%', height: '100%' },
  receiptEmpty: { height: 200, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { flex: 1, color: C.text, ...Type.h3, letterSpacing: 0.5 },
  headerTitleInput: { color: C.text, ...Type.h3, letterSpacing: 0.5, padding: 0, borderBottomWidth: 2, borderBottomColor: C.primary, paddingBottom: 2 },
  headerDatePill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, backgroundColor: C.primaryDim,
  },
  headerDateText: { color: C.text, fontSize: 12, fontFamily: 'Poppins_500Medium' },
});
