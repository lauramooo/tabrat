import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Keyboard, Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHEESE, CHEESE_RATIO } from '@/components/AppTitle';
import { BillTypeIcon, EmptyStateIcon, PlusIcon, ScanIcon } from '@/components/FigmaIcons';
import { FoundTabCard, JoinPreviewCard } from '@/components/FoundTabCard';
import { JOIN_CODE_LENGTH, useJoinCode } from '@/components/JoinCodeModal';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, Card, CenteredModal, CheckMark, ConfirmModal, Input, ModalBackdrop, ModalHeaderRow, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
} from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { errorHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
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

// The pills' widest, and how far they sit above the + button.
const PILL_WIDTH = 300;
const PILL_GAP = Spacing.md;
// Every pill's height: the scan button (the tallest thing in one, the height of the app's small buttons) and a little room round it.
const PILL_HEIGHT = SMALL_HEIGHT + Spacing.xs * 2;
const PILL_ICON = 16;
// How long the pills take to go: the last one's start (2 × 60) and its own 90 + 200.
const DROP_MS = 120 + 290;

type Mode = 'menu' | 'scan';

/**
 * The + button's menu: the page dims and three pills float up above the button — Split a bill, Create a
 * group and Join a tab (purple, with the cheese and the code field in it). The + turns into an X where it
 * is, which closes the menu. The scan button in the join pill turns a sheet into a QR scanner. `from` is
 * the + button's centre on screen.
 */
export function PlusMenu({ from, onClose }: { from: Point; onClose: () => void }) {
  const router = useRouter();
  const { reset } = useSplitStore();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const overlap = useKeyboardOverlap();
  const [mode, setMode] = useState<Mode>('menu');
  const { enter, close: drop } = useSheetRise(mode !== 'menu');
  const rise = enter.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] });

  // 0 → 1: the page dims and the pills appear; it stays up while a sheet is over it.
  const [fade] = useState(() => new Animated.Value(0));
  const fadeTo = (toValue: number, duration: number) =>
    Animated.timing(fade, { toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();

  // 0 → 1: the + turns a quarter turn into an X as the menu opens, and back as it closes.
  const [turn] = useState(() => new Animated.Value(0));
  const turnTo = (toValue: number, duration: number) =>
    Animated.timing(turn, { toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  // The pills rise one after another, the Join a tab pill (nearest the +) first, each springing a little past
  // its place and settling back.
  const [pop] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => { fadeTo(1, 200); turnTo(1, 260); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // They come up whenever the menu is showing: on opening, and again on coming back from the scanner.
  useEffect(() => {
    if (mode !== 'menu') return;
    const rise = Animated.stagger(60, pop.map((v) => Animated.spring(v, { toValue: 1, speed: 14, bounciness: 14, useNativeDriver: true })));
    rise.start();
    return () => rise.stop();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // The way they came up, backwards: the top pill first, each pulled up a touch (where the spring overshot) and then
  // dropping away to below the screen.
  const dropPills = (then: () => void) =>
    Animated.stagger(60, [...pop].reverse().map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1.1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]))).start(then);

  const closing = useRef(false);
  const codeRef = useRef<TextInput>(null);
  // The menu fades as the X turns back into the +; a sheet drops.
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    fadeTo(0, DROP_MS);
    if (mode === 'menu') {
      // Top pill first: the way they came up, backwards.
      turnTo(0, DROP_MS);
      dropPills(onClose);
    } else drop(onClose);
  };
  // Off to another screen, which covers the tab bar: no need to animate out.
  const leave = (go: () => void) => { closing.current = true; onClose(); go(); };

  // With the code field's keyboard up, the pills ride above it. Taken straight from the keyboard's own frame and
  // moved with a plain transform (no layout change), so they sit exactly PILL_GAP above it however it arrives.
  const [lift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const to = (y: number, duration: number) =>
      Animated.timing(lift, { toValue: y, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    const show = Keyboard.addListener('keyboardWillChangeFrame', (e) => {
      if (closing.current) return;
      const kb = Math.max(0, win.height - e.endCoordinates.screenY);
      to(-Math.max(0, kb + PILL_GAP - (win.height - from.y + R + PILL_GAP)), e.duration || 250);
    });
    const hide = Keyboard.addListener('keyboardWillHide', (e) => { if (!closing.current) to(0, e.duration || 250); });
    return () => { show.remove(); hide.remove(); };
  }, [win.height, from.y]); // eslint-disable-line react-hooks/exhaustive-deps
  const join = useJoinCode(() => leave(() => {}), { clearOnError: true, confirm: true });
  // A wrong code shakes the pill side to side, the way a wrong passcode does.
  const [shake] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!join.error) return;
    errorHaptic();
    Animated.sequence([10, -10, 8, -8, 4, -4, 0].map((x) =>
      Animated.timing(shake, { toValue: x, duration: 55, easing: Easing.linear, useNativeDriver: true }))).start();
  }, [join.error]); // eslint-disable-line react-hooks/exhaustive-deps
  // Back from the scanner: the pills again, and the sheet rises from the bottom next time.
  const backToMenu = () => { selectionHaptic(); enter.setValue(0); pop.forEach((v) => v.setValue(0)); setMode('menu'); };
  // Off to the scanner: the pills leave the way they do on closing, then its sheet rises.
  const openScanner = () => { selectionHaptic(); Keyboard.dismiss(); dropPills(() => setMode('scan')); };

  // What a code opens, as a sentence: "Maple St is a home from Sam."
  const joinBody = join.found
    ? `${join.found.name || 'It'} is a ${join.found.kind}${join.found.ownerName ? ` from ${join.found.ownerName}` : ''}.`
    : '';
  const pillWidth = Math.min(PILL_WIDTH, win.width - Spacing.screen * 2);
  const pillBottom = win.height - from.y + R + PILL_GAP;

  return (
    <Modal visible transparent animationType="none" onRequestClose={mode === 'scan' ? backToMenu : close}>
      <View style={s.fill}>
        <ModalBackdrop style={s.backdrop} onPress={() => {}} lift={false}>
          {/* Closing is the dim layer's job, a sibling behind the pills and the sheet, so a tap on them doesn't close it. */}
          <Pressable style={StyleSheet.absoluteFill} onPress={close}>
            <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: fade }]} />
          </Pressable>
          {mode === 'menu' ? (
            <Animated.View style={[s.pills, { right: Spacing.screen, width: pillWidth, bottom: pillBottom, transform: [{ translateY: lift }] }]}>
              <Rise v={pop[2]} style={s.riseEnd}><Pill label="Split a bill" pressBorderColor={C.billBg}
                icon={<BillTypeIcon color={C.text} fill={C.billBg} size={PILL_ICON} />}
                onPress={() => leave(() => { mediumHaptic(); reset(); router.push('/review'); })} /></Rise>
              <Rise v={pop[1]} style={s.riseEnd}><Pill label="Create a group" pressBorderColor={C.tripBg}
                icon={<EmptyStateIcon color={C.text} fill={C.tripBg} size={PILL_ICON} />}
                onPress={() => leave(() => { selectionHaptic(); router.push('/trip/new' as any); })} /></Rise>
              {/* The code field is in the pill, with the scan button at its end. */}
              <Rise v={pop[0]} style={s.riseFull}><Animated.View style={{ transform: [{ translateX: shake }] }}><Card padding={Spacing.xs} radius={Radius.pill} style={[s.pill, s.joinPill]}>
                <Image source={CHEESE} resizeMode="contain" style={s.cheese} />
                <Text style={s.pillTitle} numberOfLines={1}>Join a tab</Text>
                {/* A wrong code is wiped and says so here, in the field's own place. */}
                <View style={s.codeField}>
                <Input ref={codeRef} value={join.code} keyboardType="number-pad"
                  autoCorrect={false} maxLength={JOIN_CODE_LENGTH} editable={!join.loading}
                  style={s.codeInput}
                  // Back into the field after a wrong code: the "Invalid code" goes.
                  onFocus={() => { if (join.error) join.onChangeText(''); }}
                  onChangeText={(t) => {
                    join.onChangeText(t);
                    // Joins as soon as the whole code is in: there's no Join button, the scan button sits there.
                    const digits = t.replace(/\D/g, '');
                    if (digits.length === JOIN_CODE_LENGTH) join.join(digits);
                  }}
                  onSubmitEditing={() => join.join()} />
                  {/* The hint is drawn here, centred the way the pill's own label is, rather than as the field's placeholder (which sat low). */}
                  {!join.code && (
                    <View style={s.codeHint} pointerEvents="none">
                      <Text style={[s.codeHintText, !!join.error && { color: C.error }]} numberOfLines={1}>{join.loading ? 'Joining…' : join.error ?? 'enter code'}</Text>
                    </View>
                  )}
                </View>
                {/* Scan until there's something typed, then the yellow check that joins with it. */}
                {join.code.length > 0 ? (
                  <PressBtn style={s.checkBtn} noShadow activeOpacity={0.85} accessibilityLabel="Join" onPress={() => join.join()}>
                    <CheckMark />
                  </PressBtn>
                ) : (
                  <PressBtn style={s.scanBtn} activeOpacity={0.85} accessibilityLabel="Scan a tab's code" onPress={openScanner}>
                    <ScanIcon color={C.white} size={PILL_ICON} />
                  </PressBtn>
                )}
              </Card></Animated.View></Rise>
            </Animated.View>
          ) : (
            <Animated.View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), transform: [{ translateY: rise }] }]}>
              <ModalHeaderRow title={<Text style={modalTitleStyle}>Join a tab</Text>} onClose={close} />
              <JoinScanner join={join} onTypeCode={backToMenu} />
            </Animated.View>
          )}
        </ModalBackdrop>
        {/* A code that works asks first: what it opens, and who made it. A tab you're already on just says so. */}
        <ConfirmModal visible={!!join.found && !join.found.alreadyMember} onClose={join.cancel} onConfirm={join.accept}
          title="Join this tab?" confirmLabel="Join" icon={join.found && <JoinPreviewCard preview={join.found} />}
          body={join.found?.ownerName ? `Shared by ${join.found.ownerName}.` : 'Join it to add it to your tabs.'} />
        <CenteredModal visible={!!join.found?.alreadyMember} onClose={join.cancel}
          title={<Text style={modalTitleStyle}>{"You're already on this tab"}</Text>}>
          {/* The tab itself, as the Tabs page shows it; in words when this phone hasn't got it yet. */}
          {join.found && <FoundTabCard code={join.found.code} onOpen={(open) => { join.cancel(); leave(open); }} fallback={<Text style={s.foundBody}>{joinBody}</Text>} />}
          <Button variant="primary" size="small" label="Close" onPress={join.cancel} style={s.foundBtn} />
        </CenteredModal>
        {/* The tab bar's + (hidden while this is open), in its place, turned into the X that closes the menu. */}
        {mode === 'menu' && (
          <Animated.View style={[s.fab, { left: from.x - R, top: from.y - R }]}>
            <PressBtn style={fabCircleStyle} activeOpacity={0.85} accessibilityLabel="Close menu" onPress={close}>
              <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}>
                <PlusIcon color={C.white} size={ICON_SIZE} />
              </Animated.View>
            </PressBtn>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

/** A pill coming up from below as `v` goes 0 → 1; a spring's overshoot past 1 is the bounce at the top. */
function Rise({ v, style, children }: { v: Animated.Value; style: any; children: React.ReactNode }) {
  return (
    <Animated.View style={[style, {
      opacity: v.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}

/** One of the menu's pills: an icon and a plain label, as wide as its text. */
function Pill({ label, icon, pressBorderColor, onPress }: {
  label: string; icon: React.ReactNode; pressBorderColor: string; onPress: () => void;
}) {
  return (
    <Card padding={Spacing.xs} radius={Radius.pill} style={[s.pill, s.pillFit]} onPress={onPress} pressBorderColor={pressBorderColor}>
      {icon}
      <Text style={s.pillTitle} numberOfLines={1}>{label}</Text>
    </Card>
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
  // The pills stacked above the + button, each as wide as it needs to be.
  pills: { position: 'absolute', gap: Spacing.sm, alignItems: 'flex-end' },
  riseEnd: { alignSelf: 'flex-end' },
  riseFull: { alignSelf: 'stretch' },
  pill: { borderRadius: Radius.pill },
  pillFit: { alignSelf: 'flex-end', minHeight: PILL_HEIGHT, paddingHorizontal: Spacing.lg },
  joinPill: { alignSelf: 'stretch', paddingLeft: Spacing.lg, backgroundColor: C.purpleSoft },
  scanBtn: { ...fabCircleStyle, width: SMALL_HEIGHT, height: SMALL_HEIGHT, borderRadius: SMALL_HEIGHT / 2, boxShadow: 'none', elevation: 0 },
  foundBody: { ...Type.body, color: C.textSub },
  foundBtn: { alignSelf: 'flex-end' },
  checkBtn: { width: SMALL_HEIGHT, height: SMALL_HEIGHT, justifyContent: 'center', alignItems: 'center' },
  codeField: { flex: 1, height: SMALL_HEIGHT, justifyContent: 'center' },
  codeInput: { ...Type.cardDesc, flex: 1, height: SMALL_HEIGHT, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0 },
  codeHint: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center' },
  codeHintText: { ...Type.cardDesc, color: C.textSub },
  pillTitle: { ...Type.cardDesc, color: C.text, flexShrink: 1 },
  cheese: { height: PILL_ICON, width: PILL_ICON * CHEESE_RATIO },
  hidden: { opacity: 0 },
  fab: { position: 'absolute' },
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
});
