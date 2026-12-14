import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Keyboard, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { BillTypeIcon, EmptyStateIcon, PlusIcon, ScanIcon } from '@/components/FigmaIcons';
import { JOIN_CODE_LENGTH, useJoinCode } from '@/components/JoinCodeModal';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, IconBadge, Input, ItemCaption, ItemCard, ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { parseJoinCode } from '@/utils/joinCode';
import { useKeyboardOverlap } from '@/utils/keyboard';

export type Point = { x: number; y: number };

/** The tab bar's black + button, and the menu's scan button it rolls into: one circle, so the swap can't show. */
export const FAB_SIZE = 44;
const R = FAB_SIZE / 2;
export const fabCircleStyle = {
  width: FAB_SIZE, height: FAB_SIZE, borderRadius: R, backgroundColor: C.text,
  justifyContent: 'center', alignItems: 'center',
  boxShadow: '0px 4px 10px rgba(0,0,0,0.25)',
  elevation: 8,
} as const;
const ICON_SIZE = 18;

const ROLL_MS = 420;
// How far along (eased) the rolling button swaps its icon: just before it lands, while it's still turning.
const SWAP_AT = 0.95;

type Roll = { from: Point; to: Point; opening: boolean };

/**
 * The + button's menu: the page dims and a sheet rises from the bottom (like a group's Add expense) with
 * Split a bill, Start a group and Join a tab. As it rises, the black + rolls from the tab bar into the
 * join card's scan button, turning into the scan icon just before it lands; closing rolls it back.
 * `from` is the + button's centre on screen.
 */
export function PlusMenu({ from, onClose }: { from: Point; onClose: () => void }) {
  const router = useRouter();
  const { reset } = useSplitStore();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const overlap = useKeyboardOverlap();
  const { enter, close: drop } = useSheetRise();
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });

  // Where the scan button sits once the sheet is up: the last thing in the last card, at its right end,
  // inside the sheet's and the card's padding. This is the estimate the roll heads for if the real spot
  // can't be measured; once the button is laid out (with the sheet still below the screen) its true
  // spot — its place in the sheet plus where the sheet will come to rest — replaces it, so the ball
  // lands exactly on the button, with nothing to jump.
  const slot: Point = {
    x: win.width - Spacing.xl - Spacing.md - R,
    y: win.height - insets.bottom - Spacing.xl - Spacing.md - InputMetrics.height / 2,
  };
  const [roll] = useState(() => new Animated.Value(0));
  // Set while the button is rolling; the scan button itself is hidden till it lands.
  const [rolling, setRolling] = useState<Roll | null>(() => ({ from, to: slot, opening: true }));
  const runRoll = (then: () => void) => {
    roll.setValue(0);
    Animated.timing(roll, { toValue: 1, duration: ROLL_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true })
      .start(then);
  };
  const startRoll = (r: Roll, then: () => void) => { fixX.setValue(0); fixY.setValue(0); setRolling(r); runRoll(then); };
  // Rolling in from the start (`rolling` begins set), so the scan button never shows before it lands.
  // It sets off at once, toward the estimate, so nothing waits on a measurement; the real spot, once
  // measured, quietly replaces the estimate while it's under way.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => runRoll(() => setRolling(null)), []);
  const sheetRef = useRef<View>(null);
  const [fixX] = useState(() => new Animated.Value(0));
  const [fixY] = useState(() => new Animated.Value(0));
  const measureSlot = () => {
    const sheet = sheetRef.current, scan = scanRef.current;
    if (!sheet || !scan) return;
    // Measured against the sheet, not the screen, so the sheet's rise (still under way) doesn't matter.
    scan.measureLayout(sheet as any, (x, y, w, h) => {
      sheet.measure((_x, _y, _w, sheetH) => {
        // How far the real spot is from the estimate; the ball takes it up in step with its progress.
        // Set on a native-driven value, so nothing re-renders (or re-wires the animation) mid-roll.
        if (closing.current) return;
        fixX.setValue(x + w / 2 - slot.x);
        fixY.setValue(win.height - sheetH + y + h / 2 - slot.y);
      });
    }, () => {});
  };

  const scanRef = useRef<View>(null);
  const closing = useRef(false);
  // The sheet drops and the button rolls back from wherever it is now (lifted by the keyboard or not).
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    const back = (at: Point) => { drop(() => {}); startRoll({ from: at, to: from, opening: false }, onClose); };
    if (scanRef.current) scanRef.current.measureInWindow((x, y, w, h) => back({ x: x + w / 2, y: y + h / 2 }));
    else back(slot);
  };
  // Off to another screen, which covers the tab bar: no need to roll back.
  const leave = (go: () => void) => { closing.current = true; onClose(); go(); };

  const join = useJoinCode(() => leave(() => {}));
  // The scan button turns the sheet into a QR scanner in place; Type a code instead turns it back.
  const [scanning, setScanning] = useState(false);

  const ball = rolling && (() => {
    const dx = rolling.to.x - rolling.from.x, dy = rolling.to.y - rolling.from.y;
    // Rolling without slipping: it turns its travel over its radius, rounded to a quarter turn so the +
    // (the same every quarter turn) is level at the tab bar end and the scan icon upright at the other.
    const quarters = Math.max(1, Math.round(Math.hypot(dx, dy) / R / (Math.PI / 2)));
    const turn = quarters * (Math.PI / 2) * (dx >= 0 ? 1 : -1);
    const [r0, r1] = rolling.opening ? [-turn, 0] : [0, turn];
    const first = roll.interpolate({ inputRange: [SWAP_AT - 0.001, SWAP_AT], outputRange: [1, 0], extrapolate: 'clamp' });
    const second = roll.interpolate({ inputRange: [SWAP_AT - 0.001, SWAP_AT], outputRange: [0, 1], extrapolate: 'clamp' });
    const plus = <PlusIcon color={C.white} size={ICON_SIZE} />;
    const scan = <ScanIcon color={C.white} size={ICON_SIZE} />;
    return (
      <Animated.View pointerEvents="none" style={[fabCircleStyle, s.ball, {
        left: rolling.from.x - R, top: rolling.from.y - R,
        transform: [
          { translateX: Animated.add(roll.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }), Animated.multiply(roll, fixX)) },
          { translateY: Animated.add(roll.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }), Animated.multiply(roll, fixY)) },
          { rotate: roll.interpolate({ inputRange: [0, 1], outputRange: [`${r0}rad`, `${r1}rad`] }) },
        ],
      }]}>
        <Animated.View style={[s.icon, { opacity: first }]}>{rolling.opening ? plus : scan}</Animated.View>
        <Animated.View style={[s.icon, { opacity: second }]}>{rolling.opening ? scan : plus}</Animated.View>
      </Animated.View>
    );
  })();

  return (
    <Modal visible transparent animationType="none" onRequestClose={scanning ? () => setScanning(false) : close}>
      <View style={s.fill}>
        <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
          {/* Closing is the dim layer's job, a sibling behind the sheet, so a tap inside the sheet doesn't close it. */}
          <Pressable style={StyleSheet.absoluteFill} onPress={close}>
            <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: enter }]} />
          </Pressable>
          <Animated.View ref={sheetRef as any} collapsable={false} style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), transform: [{ translateY: rise }] }]}>
            <ModalHeaderRow title={<Text style={modalTitleStyle}>{scanning ? 'Join a tab' : 'What do you want to do?'}</Text>} onClose={close} />
            {scanning ? (
              <JoinScanner join={join} onTypeCode={() => { selectionHaptic(); setScanning(false); }} />
            ) : (
            <View style={s.cards}>
              <ItemCard title="Split a bill" sub={<ItemCaption>Scan or type a receipt</ItemCaption>}
                badge={<IconBadge bg={C.billBg}><BillTypeIcon color={C.billFg} size={16} /></IconBadge>}
                pressBorderColor={C.billBg}
                onPress={() => leave(() => { mediumHaptic(); reset(); router.push('/review'); })} />
              <ItemCard title="Start a group" sub={<ItemCaption>Trips, homes, anything shared</ItemCaption>}
                badge={<IconBadge bg={C.tripBg}><EmptyStateIcon color={C.tripFg} size={16} /></IconBadge>}
                pressBorderColor={C.tripBg}
                onPress={() => leave(() => { selectionHaptic(); router.push('/trip/new' as any); })} />
              <ItemCard title="Join a tab" style={s.joinCard} pressBorderColor={C.purpleBg}
                sub={<ItemCaption lines={2}>{join.loading ? 'Joining…' : 'Got invited? Enter the code or scan it'}</ItemCaption>}
                badge={<IconBadge bg={C.purpleBg}><Image source={CHEESE} resizeMode="contain" style={s.cheese} /></IconBadge>}
                below={<>
                  {!!join.error && <Text style={s.error}>{join.error}</Text>}
                  <View style={s.codeRow}>
                    <View style={s.fill}>
                      <Input outlined value={join.code} placeholder="6-digit code" keyboardType="number-pad"
                        autoCorrect={false} maxLength={JOIN_CODE_LENGTH} editable={!join.loading}
                        onChangeText={(t) => {
                          join.onChangeText(t);
                          // Joins as soon as the whole code is in: there's no Join button, the scan button sits there.
                          const digits = t.replace(/\D/g, '');
                          if (digits.length === JOIN_CODE_LENGTH) join.join(digits);
                        }}
                        onSubmitEditing={() => join.join()} />
                    </View>
                    {/* Hidden while the + is rolling in or out: the rolling one stands in for it. */}
                    <View ref={scanRef} collapsable={false} style={rolling && s.hidden} onLayout={measureSlot}>
                      <PressBtn style={fabCircleStyle} activeOpacity={0.85} accessibilityLabel="Scan a tab's code"
                        onPress={() => { selectionHaptic(); Keyboard.dismiss(); setScanning(true); }}>
                        <ScanIcon color={C.white} size={ICON_SIZE} />
                      </PressBtn>
                    </View>
                  </View>
                </>} />
            </View>
            )}
          </Animated.View>
        </ModalBackdrop>
        {ball}
      </View>
    </Modal>
  );
}

const WINDOW = 160;
const CORNER = 28;

/**
 * The + menu's sheet as a scanner: a tab's join QR (the link a tab's invite shares) is joined straight
 * away, through the same `useJoinCode` as typing it, so it lands in the same place.
 */
function JoinScanner({ join, onTypeCode }: { join: ReturnType<typeof useJoinCode>; onTypeCode: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [notTabCode, setNotTabCode] = useState(false);
  // One scan at a time: the camera reports the same code many times a second.
  const handled = useRef(false);

  const onScanned = async (data: string) => {
    if (handled.current || join.loading) return;
    const code = parseJoinCode(data);
    if (!code) { setNotTabCode(true); return; }
    handled.current = true;
    setNotTabCode(false);
    mediumHaptic();
    await join.join(code);
    // Still here means it didn't join (the error shows below): let the next scan try again.
    handled.current = false;
  };

  const caption = join.loading ? 'Joining…'
    : join.error ? join.error
    : notTabCode ? "That isn't a tab code — try another."
    : 'Point at a friend’s tab QR';

  return (
    <View style={s.scanWrap}>
      <View style={s.scanBox}>
        <View style={s.window}>
          {permission?.granted && (
            <CameraView style={StyleSheet.absoluteFill} facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => { onScanned(data); }} />
          )}
          <View style={[s.corner, s.cornerTL]} />
          <View style={[s.corner, s.cornerTR]} />
          <View style={[s.corner, s.cornerBL]} />
          <View style={[s.corner, s.cornerBR]} />
        </View>
        {permission && !permission.granted ? (
          <Button variant="primary" size="small" label="Allow camera" onPress={requestPermission} />
        ) : (
          <Text style={[s.scanCaption, (!!join.error || notTabCode) && s.scanError]}>{caption}</Text>
        )}
      </View>
      <Button variant="tertiary" size="small" label="Type a code instead" onPress={onTypeCode} style={s.typeCode} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: C.scrim },
  // A group's Itemize / Link a bill cards.
  cards: { gap: Spacing.sm },
  joinCard: { backgroundColor: C.purpleSoft },
  cheese: { height: 16, width: 16 * CHEESE_RATIO },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  error: { ...Type.cardDesc, color: C.error },
  hidden: { opacity: 0 },
  ball: { position: 'absolute' },
  scanWrap: { gap: Spacing.md },
  scanBox: {
    backgroundColor: C.text, borderRadius: Radius.xl, alignItems: 'center',
    paddingTop: Spacing.xxxl * 2, paddingBottom: Spacing.xxl, gap: Spacing.xxxl,
  },
  window: { width: WINDOW, height: WINDOW, backgroundColor: C.scanWindow, borderRadius: Radius.lg, overflow: 'hidden' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: C.billBg },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: Radius.lg },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: Radius.lg },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: Radius.lg },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: Radius.lg },
  scanCaption: { ...Type.cardDesc, color: C.white, textAlign: 'center', paddingHorizontal: Spacing.lg },
  scanError: { color: C.error },
  typeCode: { alignSelf: 'center' },
  icon: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
});
