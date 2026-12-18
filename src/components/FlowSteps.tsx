import { MaterialCommunityIcons } from '@expo/vector-icons';
import { PressBtn } from '@/components/PressBtn';
import { useEffect, useRef, useState } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
import { Animated as RNAnimated, Image, Modal, Platform, Pressable, StyleProp, StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ChevronSize, CloseButton, ConfirmModal, DateRangeCalendarModal, DateRangeField, EditSheet, FieldLabel, Input, IconMenu, ModalBackdrop, sheetCardStyle } from '@/components/design';
import { dropSheet, riseSheet } from '@/components/design/FullModal';
import { BillInviteSheet, BillShareModal } from '@/components/BillShareModal';
import { CalendarIcon, CameraIcon, ItemsIcon, MoreIcon, PencilIcon, ScanIcon, ScissorIcon, SendIcon, TagIcon, TrashIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { billSwipeDrag, billSwipePos, resetBillSwipe, setBillSwipeArriving, takeBillSwipeArriving } from '@/utils/billSwipe';
import { fmtDate, fmtDateRange } from '@/utils/date';
import { COVER_HEADER_HEIGHT } from '@/constants/cover';
import { resolveReceiptUri } from '@/utils/receiptImage';
import { receiptPhotoUri } from '@/lib/receiptPhotos';
import { receiptHint, receiptIconRef, useReceiptFlight, useReceiptViewing } from '@/utils/receiptFlight';
import { selectionHaptic, lightHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// The title bar's sides: the ⋮ (20), a gap and the close X (22).
const BH_SIDE = 64;
// The receipt photo, a portrait slip the height of the name and date, left of them.
export const RECEIPT_W = 36;
export const RECEIPT_H = 46;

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
  return <RNAnimated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sheetDim, { opacity: billSheetEnter }]} />;
}

export function BillSheet({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  // Checked while rendering, before the tab being replaced unmounts: none open means the bill's just been opened.
  const [opening] = useState(() => {
    const first = openBillSheets === 0;
    if (first) { billSheetEnter.setValue(0); receiptHint.reset(); }
    return first;
  });
  useEffect(() => {
    openBillSheets++;
    if (opening) riseSheet(billSheetEnter);
    return () => { openBillSheets--; };
  }, [opening]);
  const rise = billSheetEnter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });
  return (
    <View style={[styles.sheetBackdrop, { paddingTop: insets.top + Spacing.md }]}>
      <RNAnimated.View style={[sheetCardStyle, styles.sheetCard, { paddingBottom: insets.bottom, transform: [{ translateY: rise }] }]}>
        {children}
      </RNAnimated.View>
    </View>
  );
}

/** Leaves the bill: the card drops, then back to where it was opened from. */
function useLeaveBill() {
  const router = useRouter();
  return () => closeBillSheet(() => (router.canGoBack() ? router.back() : router.replace('/')));
}

// -- The top bar of a bill: the title with its date under it, and on the right one button then the
// close X, as on every pop-up. The date's line is held open while there's no date.

export function TitleBar({ title, date, left, right }: {
  title: string; date?: string; left?: React.ReactNode; right?: React.ReactNode;
}) {
  const leave = useLeaveBill();
  const viewing = useReceiptViewing((v) => v.viewing);
  const side = styles.bhSide;
  // The bar is the same height and the name sits level with the ⋮ and the close X whatever is added to it:
  // anything in `left` (the receipt) is laid over the bar's left edge, and the name and date step in to clear it.
  const inset = left ? RECEIPT_W + 10 : 0;
  return (
    <View style={styles.bhBar}>
      <View style={styles.bhBarRow}>
        <View style={[styles.bhCenter, { paddingLeft: inset }]}>
          <Text style={[styles.bhTitle, styles.bhShrink]} numberOfLines={1}>{title}</Text>
        </View>
        <View style={[side, styles.bhRight, viewing && { opacity: 0 }]} pointerEvents={viewing ? 'none' : 'auto'}>
          {right}
          <CloseButton onPress={leave} />
        </View>
      </View>
      {/* The date under the name, the name itself level with the buttons either side. */}
      <View style={[styles.bhDateRow, { paddingHorizontal: Spacing.screen, paddingLeft: Spacing.screen + inset }]}>
        <Text style={styles.bhDate} numberOfLines={1}>{date ? (fmtDate(date) || date) : ' '}</Text>
      </View>
      {!!left && <View style={styles.bhLeft}>{left}</View>}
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
  const actionsTop = insets.top + Spacing.md + headerContentHeight + 6;
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [titleKey, setTitleKey] = useState(0);
  const [editDate, setEditDate] = useState('');
  const [actionsModal, setActionsModal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);
  const [inviteVisible, setInviteVisible] = useState(false);

  // The ⋮ menu only once there's a bill to act on (not on a blank Receipt tab); its space stays.
  const hasBill = !!(savedSplitId || restaurantName || receiptUri || items.length);

  const openEdit = () => { setEditName(restaurantName || ''); setEditDate(receiptDate || ''); setTitleKey((k) => k + 1); setEditModal(true); };
  const commitName = (v: string) => { setEditName(v); setRestaurantName(v); };
  const commitDate = (v: string) => { setEditDate(v); setReceiptDate(v); };

  const handleDelete = () => {
    if (savedSplitId) deleteHistory(savedSplitId);
    reset();
    setConfirmDelete(false);
    closeBillSheet(() => router.replace('/'));
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <TitleBar title={restaurantName || 'New bill'} date={receiptDate}
        left={receiptUri ? <ReceiptButton /> : undefined}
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
            <PressBtn style={[styles.actionsRow, styles.actionsRowDivider]} onPress={() => { setActionsModal(false); setInviteVisible(true); }} activeOpacity={0.6}>
              <SendIcon color={C.textSub} size={17} />
              <Text style={styles.actionsRowText}>Invite to tab</Text>
            </PressBtn>
            {!!savedSplitId && (
              <PressBtn style={[styles.actionsRow, styles.actionsRowDivider]} onPress={() => { setActionsModal(false); closeTab(savedSplitId); reset(); closeBillSheet(() => router.replace('/')); }} activeOpacity={0.6}>
                <CheckMark selected={false} color={C.textSub} />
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
      {inviteVisible && <BillInviteSheet onClose={() => setInviteVisible(false)} />}

      {/* Edit bill sheet */}
      <EditSheet visible={editModal} onClose={() => setEditModal(false)} title="Edit bill">
        <Input placeholder="Bill name" placeholderTextColor={C.textDim} value={editName} onChangeText={setEditName} />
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
  // Pinch to zoom, drag to move about while zoomed, double-tap to jump in and out: the way a photo behaves on an
  // iPhone. The frame (the photo's shape) never moves or resizes; only the picture inside it does, zooming about
  // the fingers and never panned past its own edges, so the frame is always full and nothing slides out of it.
  const scale = useSharedValue(1), baseScale = useSharedValue(1);
  const tx = useSharedValue(0), ty = useSharedValue(0), baseX = useSharedValue(0), baseY = useSharedValue(0);
  const pinchX = useSharedValue(0), pinchY = useSharedValue(0);
  const frameW = useSharedValue(1), frameH = useSharedValue(1);
  frameW.value = fit.w; frameH.value = fit.h;
  const resetZoom = () => { scale.value = 1; baseScale.value = 1; tx.value = 0; ty.value = 0; baseX.value = 0; baseY.value = 0; };
  const zoom = Gesture.Simultaneous(
    Gesture.Pinch()
      .onStart((e) => { pinchX.value = e.focalX; pinchY.value = e.focalY; baseX.value = tx.value; baseY.value = ty.value; })
      .onUpdate((e) => {
        'worklet';
        const next = Math.min(5, Math.max(1, baseScale.value * e.scale));
        const k = next / baseScale.value;
        const cx = frameW.value / 2, cy = frameH.value / 2;
        // The point under the fingers when they landed stays under them, wherever they've moved to.
        const x = (e.focalX - cx) - k * (pinchX.value - cx - baseX.value);
        const y = (e.focalY - cy) - k * (pinchY.value - cy - baseY.value);
        const mx = ((next - 1) * frameW.value) / 2, my = ((next - 1) * frameH.value) / 2;
        scale.value = next;
        tx.value = Math.min(mx, Math.max(-mx, x));
        ty.value = Math.min(my, Math.max(-my, y));
      })
      .onEnd(() => {
        baseScale.value = scale.value; baseX.value = tx.value; baseY.value = ty.value;
        if (scale.value <= 1.01) { scale.value = withTiming(1); tx.value = withTiming(0); ty.value = withTiming(0); baseScale.value = 1; baseX.value = 0; baseY.value = 0; }
      }),
    Gesture.Pan()
      .minPointers(1).maxPointers(1)
      .onUpdate((e) => {
        'worklet';
        if (baseScale.value <= 1) return;
        const mx = ((scale.value - 1) * frameW.value) / 2, my = ((scale.value - 1) * frameH.value) / 2;
        tx.value = Math.min(mx, Math.max(-mx, baseX.value + e.translationX));
        ty.value = Math.min(my, Math.max(-my, baseY.value + e.translationY));
      })
      .onEnd(() => { baseX.value = tx.value; baseY.value = ty.value; }),
    Gesture.Tap().numberOfTaps(2).onEnd((e) => {
      'worklet';
      const next = scale.value > 1 ? 1 : 2.5;
      if (next === 1) { tx.value = withTiming(0); ty.value = withTiming(0); baseX.value = 0; baseY.value = 0; }
      else {
        const cx = frameW.value / 2, cy = frameH.value / 2;
        const mx = ((next - 1) * frameW.value) / 2, my = ((next - 1) * frameH.value) / 2;
        const x = Math.min(mx, Math.max(-mx, (cx - e.x) * (next - 1))), y = Math.min(my, Math.max(-my, (cy - e.y) * (next - 1)));
        tx.value = withTiming(x); ty.value = withTiming(y); baseX.value = x; baseY.value = y;
      }
      scale.value = withTiming(next); baseScale.value = next;
    }),
  );
  const zoomStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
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
        <ModalBackdrop style={styles.receiptOverlay} onPress={() => setOpen(false)}>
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
          <View style={[styles.rescanFooter, { paddingBottom: insets.bottom + 16 }]}>
            <Button variant="primary" size="big" label="Rescan receipt" icon={<ScanIcon color={C.text} size={ChevronSize.medium} />}
              onPress={() => { lightHaptic(); rescan('again'); }} style={{ flex: 1 }} />
            <Button variant="secondary" size="big" label="Change receipt"
              onPress={() => { lightHaptic(); rescan('change'); }} style={{ flex: 1, backgroundColor: C.bg }} />
          </View>
        </ModalBackdrop>
      </Modal>
    </>
  );
}

// The receipt and the rats aren't steps of their own: the receipt is scanned from the Items tab and
// kept beside the bill's name, and the rats are added on Assign.
const STEPS = [
  { key: '/review',  label: 'Items',   Icon: ItemsIcon,   size: 20 },
  { key: '/assign',  label: 'Assign',  Icon: TagIcon,     size: 21 },
  { key: '/pay',     label: 'Pay',     Icon: WalletPaidIcon, size: 23 },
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
  // Full-width row rendered below the native header bar (which shows only the back/more buttons)
  // so the title never has to share horizontal space with them — see ScreenHeaderTitle above.
  subHeaderRow: { backgroundColor: C.bg, alignItems: 'center', paddingBottom: 8 },
  // ScreenHeaderTitle
  screenTitle: { ...Type.h3, color: C.text, letterSpacing: 0.3 },
  titleDate: { marginTop: -4 },
  screenDate: { ...Type.cardDesc, color: C.textSub },
  // BillSheet: FullModal's backdrop and card, the tab drawing its own padding.
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end' },
  sheetDim: { backgroundColor: C.scrim },
  sheetCard: { flex: 1, padding: 0, gap: 0, backgroundColor: C.bg },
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
  // Tightened as CenteredModal's titles are, so the name sits level with the buttons rather than high.
  bhTitle: { ...Type.h3, lineHeight: 24, color: C.text },
  bhShrink: { flexShrink: 1 },
  bhTitleInput: { alignSelf: 'stretch', textAlign: 'left', padding: 0 },
  bhDate: { ...Type.caption, color: C.textSub },
  bhBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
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
  hiddenButton: { opacity: 0 },
  // The receipt button: the icon in a green circle bubble (dark green stroke) beside the big buttons, the same height as they are.
  receiptWrap: { width: RECEIPT_W, height: RECEIPT_H },
  receiptBtn: { width: RECEIPT_W, height: RECEIPT_H, borderRadius: 6, backgroundColor: C.white, borderWidth: 2, borderColor: C.text, overflow: 'hidden' },
  receiptThumb: { width: '100%', height: '100%' },
  receiptPulse: { position: 'absolute', width: RECEIPT_W * 1.4, height: RECEIPT_H * 1.4, borderRadius: Radius.md, left: -RECEIPT_W * 0.2, top: -RECEIPT_H * 0.2, backgroundColor: C.yellow },
  receiptOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  receiptStage: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  receiptFrame: { width: '100%', height: '100%', borderRadius: 8, overflow: 'hidden' },
  receiptZoom: { width: '100%', height: '100%' },
  // The page's footer is padded 16 round and 8 on top; the strip is the page's cream under the same dim as the rest.
  rescanFooter: { flexDirection: 'row', gap: Spacing.md, paddingHorizontal: Spacing.screen, paddingTop: 8, backgroundColor: '#8C8A83' },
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
