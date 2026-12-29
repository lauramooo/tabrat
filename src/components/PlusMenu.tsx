import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Modal, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BillTypeIcon, CheeseIcon, EmptyStateIcon, PlusIcon, ScanIcon } from '@/components/FigmaIcons';
import { FoundTabCard, JoinPreviewCard } from '@/components/FoundTabCard';
import { JOIN_CODE_LENGTH, useJoinCode } from '@/components/JoinCodeModal';
import { PressBtn } from '@/components/PressBtn';
import {
  Button, Card, CenteredModal, ConfirmModal, Input, ModalBackdrop, ModalHeaderRow, SwipeToClose, modalTitleStyle, sheetBottomPad, sheetCardStyle, useSheetRise,
} from '@/components/design';
import { FanDim, FanRise, fanHideMs, useFanMotion } from '@/components/design/fanMotion';
import { MENU_PILL_ICON as PILL_ICON, MenuPill as Pill, menuPillStyles } from '@/components/design/MenuPill';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Radius, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { errorHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { scanCodeFromPhoto } from '@/utils/scanFromPhoto';
import { parseJoinCode } from '@/utils/joinCode';
import { useKeyboardOverlap } from '@/utils/keyboard';

export type Point = { x: number; y: number };

/** The tab bar's black + button, and the menu's scan button it rolls into: one circle, so the swap can't show. */
export const FAB_SIZE = 52;
const R = FAB_SIZE / 2;
export const fabCircleStyle = {
  width: FAB_SIZE, height: FAB_SIZE, borderRadius: R, backgroundColor: C.text,
  justifyContent: 'center', alignItems: 'center',
  boxShadow: '0px 4px 10px rgba(0,0,0,0.25)',
  elevation: 8,
} as const;
// The + on the tab bar's button, shared with the menu's own copy of it (the X that closes it).
export const FAB_ICON_SIZE = 18;

// The pills' widest, and how far they sit above the + button.
const PILL_WIDTH = 300;
const PILL_GAP = Spacing.md;
// The height of each digit's box in the join card.
const CODE_BOX = 52;
// The logo's outline is 14/150 of the cheese's height (AppTitle); the card's cheese is SMALL_HEIGHT wide, 14/16 of that tall.
const JOIN_CHEESE_STROKE = SMALL_HEIGHT * (14 / 16) * (14 / 150);

/**
 * The black code circle: scan (the join pill's here, Rats' search and your card on Rats) or, given `Icon`, your QR
 * code (the card's My code).
 */
export function ScanCodeButton({ onPress, accessibilityLabel, Icon = ScanIcon }: {
  onPress: () => void; accessibilityLabel: string; Icon?: (p: { color?: string; size?: number }) => React.ReactNode;
}) {
  return (
    <PressBtn style={s.scanBtn} activeOpacity={0.85} accessibilityLabel={accessibilityLabel} onPress={onPress}>
      <Icon color={C.white} size={PILL_ICON} />
    </PressBtn>
  );
}

type Mode = 'menu' | 'scan';

/**
 * The + button's menu: the page dims and three pills float up above the button — Split a bill, Create a
 * group and Join a tab (purple, with the cheese icon and the code field in it). The + turns into an X where it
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

  // The shared fan motion (fanMotion.tsx): the page dims and the three pills spring up, Join a tab (nearest the +)
  // first. The dim stays up while the scanner's sheet is over it.
  const PILLS = 3;
  const fan = useFanMotion(PILLS);
  const { fade, pop } = fan;

  // 0 → 1: the + turns a quarter turn into an X as the menu opens, and back as it closes.
  const [turn] = useState(() => new Animated.Value(0));
  const turnTo = (toValue: number, duration: number) =>
    Animated.timing(turn, { toValue, duration, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  useEffect(() => { turnTo(1, 260); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The pills come up whenever the menu is showing: on opening (with the dim), and again on coming back from the scanner.
  const shown = useRef(false);
  useEffect(() => {
    if (mode !== 'menu') return;
    if (shown.current) return fan.rise();
    shown.current = true;
    return fan.show();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const closing = useRef(false);
  const codeRef = useRef<TextInput>(null);
  // The menu fades as the X turns back into the +; a sheet drops.
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    if (mode === 'menu') {
      turnTo(0, fanHideMs(PILLS));
      fan.hide(PILLS, onClose);
    } else { fan.hide(0); drop(onClose); }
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
  const backToMenu = () => { selectionHaptic(); enter.setValue(0); setMode('menu'); };
  // Off to the scanner: the pills leave the way they do on closing, then its sheet rises.
  const openScanner = () => { selectionHaptic(); Keyboard.dismiss(); fan.drop(PILLS, () => setMode('scan')); };

  // What a code opens, as a sentence: "Maple St is a home from Sam."
  const joinBody = join.found
    ? `${join.found.name || 'It'} is a ${join.found.kind === 'bill' ? 'tab' : join.found.kind}${join.found.ownerName ? ` from ${join.found.ownerName}` : ''}.`
    : '';
  // Typing a code: the join pill grows into a full-width card and the other two pills fade away. Leaving the
  // field any way at all (a tap outside it, the keyboard going) wipes the code, so the card goes back to its pill.
  const [codeFocused, setCodeFocused] = useState(false);
  // Bumped each time the card closes, so the pill comes back as freshly built views, the way it opens: reusing the
  // card's views left the pill laid out wrong (no name, no scan button). Opening keeps them, so the keyboard stays.
  const [pillKey, setPillKey] = useState(0);
  const typing = codeFocused || join.code.length > 0;
  const [others] = useState(() => new Animated.Value(1));
  useEffect(() => {
    Animated.timing(others, { toValue: typing ? 0 : 1, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [typing]); // eslint-disable-line react-hooks/exhaustive-deps
  const pillWidth = typing ? win.width - Spacing.screen * 2 : Math.min(PILL_WIDTH, win.width - Spacing.screen * 2);
  const pillBottom = win.height - from.y + R + PILL_GAP;
  // A tap outside the join card while a code's being typed: the card goes back to its pill and the menu stays.
  const closeCode = () => { codeRef.current?.blur(); Keyboard.dismiss(); join.onChangeText(''); };
  // Always the scan button: a typed code joins by itself once the last digit's in.
  const joinButton = (
    <ScanCodeButton accessibilityLabel="Scan a tab's code" onPress={openScanner} />
  );


  return (
    <Modal visible transparent animationType="none" onRequestClose={mode === 'scan' ? backToMenu : close}>
      <View style={s.fill}>
        <ModalBackdrop style={s.backdrop} onPress={typing ? closeCode : () => {}} lift={false}>
          {/* Closing is the dim layer's job, a sibling behind the pills and the sheet, so a tap on them doesn't close it.
              While a code's being typed, a tap on it only closes the join card. */}
          <FanDim fade={fade} onPress={typing ? closeCode : close} />
          {mode === 'menu' ? (
            <Animated.View style={[s.pills, { left: (win.width - pillWidth) / 2, width: pillWidth, bottom: pillBottom, transform: [{ translateY: lift }] }]}>
              <Animated.View style={[s.others, { opacity: others }]} pointerEvents={typing ? 'none' : 'auto'}>
              <FanRise v={pop[2]} from="below" style={s.riseEnd}><Pill label="Split a tab" pressBorderColor={C.billBg}
                icon={<BillTypeIcon color={C.text} size={PILL_ICON} />}
                onPress={() => leave(() => { mediumHaptic(); reset(); router.push('/review'); })} /></FanRise>
              <FanRise v={pop[1]} from="below" style={s.riseEnd}><Pill label="Create a group" pressBorderColor={C.tripBg}
                icon={<EmptyStateIcon color={C.text} size={PILL_ICON} />}
                onPress={() => leave(() => { selectionHaptic(); router.push('/group/new' as any); })} /></FanRise>
              </Animated.View>
              {/* The code field is in the pill, with the scan button at its end. Typing a code turns the pill into a
                  card: the name and "Enter a code" over a row of six filled boxes, one per digit. The field stays
                  in the same place in the tree either way, so the keyboard stays up through the change. */}
              <FanRise v={pop[0]} from="below" style={s.riseFull}><Animated.View style={{ transform: [{ translateX: shake }] }}><Card key={pillKey} padding={Spacing.xs} radius={Radius.pill} style={[s.pill, s.joinPill, typing && s.joinCard]}>
                {/* In the card, the cheese is as wide as the scan button across from it, its outline as heavy as the logo's. */}
                <CheeseIcon color={C.text} size={typing ? SMALL_HEIGHT : PILL_ICON} weight={typing ? JOIN_CHEESE_STROKE : undefined} filled fillColor={C.yellow} />
                {typing ? (
                  <View style={s.joinHeading}>
                    <Text style={s.joinTitle} numberOfLines={1}>Join a tab</Text>
                    <Text style={[s.joinSub, !!join.error && { color: C.errorText }]} numberOfLines={1}>{join.loading ? 'Joining…' : join.error ?? 'Enter a code'}</Text>
                  </View>
                ) : <Text style={s.pillTitle} numberOfLines={1}>Join a tab</Text>}
                {typing && joinButton}
                {/* A wrong code is wiped and says so here (in the pill) or under the name (in the card). */}
                <View style={[s.codeField, typing && s.codeFieldCard]}>
                {/* One filled box per digit while typing; the field itself is invisible over them and takes the taps. */}
                {typing && (
                  <View style={s.slots} pointerEvents="none">
                    {Array.from({ length: JOIN_CODE_LENGTH }, (_, i) => (
                      <View key={i} style={[s.slot, i === Math.min(join.code.length, JOIN_CODE_LENGTH - 1) && codeFocused && s.slotActive]}>
                        <Text style={s.slotDigit}>{join.code[i] ?? ''}</Text>
                      </View>
                    ))}
                  </View>
                )}
                <Input ref={codeRef} value={join.code} keyboardType="number-pad"
                  autoCorrect={false} maxLength={JOIN_CODE_LENGTH} editable={!join.loading}
                  style={s.codeInput} caretHidden
                  // Not while a code is being checked: the field stops being editable then, which can blur it.
                  onBlur={() => { setCodeFocused(false); if (!join.loading) { join.onChangeText(''); setPillKey((k) => k + 1); } }}
                  // Back into the field after a wrong code: the "Invalid code" goes.
                  onFocus={() => { setCodeFocused(true); if (join.error) join.onChangeText(''); }}
                  onChangeText={(t) => {
                    join.onChangeText(t);
                    // Joins as soon as the whole code is in: there's no Join button, the scan button sits there.
                    const digits = t.replace(/\D/g, '');
                    if (digits.length === JOIN_CODE_LENGTH) join.join(digits);
                  }}
                  onSubmitEditing={() => join.join()} />
                  {/* The hint is drawn here, centred the way the pill's own label is, rather than as the field's placeholder (which sat low). */}
                  {!typing && !join.code && (
                    <View style={s.codeHint} pointerEvents="none">
                      <Text style={[s.codeHintText, !!join.error && { color: C.errorText }]} numberOfLines={1}>{join.loading ? 'Joining…' : join.error ?? 'enter code'}</Text>
                    </View>
                  )}
                </View>
                {!typing && joinButton}
              </Card></Animated.View></FanRise>
            </Animated.View>
          ) : (
            <SwipeToClose>
              <Animated.View style={[sheetCardStyle, { paddingBottom: sheetBottomPad(overlap, insets.bottom), transform: [{ translateY: rise }] }]}>
                {/* A QR code pop-up, like Profile's Scan: the bar to swipe it down by, no title. */}
                <ModalHeaderRow onClose={close} />
                <JoinScanner join={join} onTypeCode={backToMenu} />
              </Animated.View>
            </SwipeToClose>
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
                <PlusIcon color={C.white} size={FAB_ICON_SIZE} />
              </Animated.View>
            </PressBtn>
          </Animated.View>
        )}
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
  const [noCodeInPhoto, setNoCodeInPhoto] = useState(false);
  // One scan at a time: the camera reports the same code many times a second.
  const handled = useRef(false);

  const onScanned = async (data: string) => {
    if (handled.current || join.loading) return;
    setNoCodeInPhoto(false);
    const code = parseJoinCode(data);
    if (!code) { setNotTabCode(true); return; }
    handled.current = true;
    setNotTabCode(false);
    mediumHaptic();
    await join.join(code);
    // Still here means it didn't join (the error shows below): let the next scan try again.
    handled.current = false;
  };

  // From a photo in your library: works without the camera too.
  const fromPhoto = async () => {
    selectionHaptic();
    const data = await scanCodeFromPhoto();
    if (data === null) return;
    if (!data) { setNotTabCode(false); setNoCodeInPhoto(true); return; }
    void onScanned(data);
  };

  const caption = join.loading ? 'Joining…'
    : join.error ? join.error
    : noCodeInPhoto ? 'No code found in that photo — try another.'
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
        {permission && !permission.granted && !noCodeInPhoto && !notTabCode && !join.error && !join.loading ? (
          <Button variant="primary" size="small" label="Allow camera" onPress={requestPermission} />
        ) : (
          <Text style={[s.scanCaption, (!!join.error || notTabCode || noCodeInPhoto) && s.scanError]}>{caption}</Text>
        )}
      </View>
      <Button variant="tertiary" size="small" label="Upload a photo" onPress={fromPhoto} style={s.typeCode} />
      <Button variant="tertiary" size="small" label="Type a code instead" onPress={onTypeCode} style={s.typeCode} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  // The pills stacked above the + button, centred on it, each as wide as it needs to be.
  pills: { position: 'absolute', gap: Spacing.sm, alignItems: 'center' },
  riseEnd: { alignSelf: 'center' },
  riseFull: { alignSelf: 'stretch' },
  pill: { borderRadius: Radius.pill },
  joinPill: { alignSelf: 'stretch', paddingLeft: Spacing.lg, backgroundColor: C.purpleSoft },
  scanBtn: { ...fabCircleStyle, width: SMALL_HEIGHT, height: SMALL_HEIGHT, borderRadius: SMALL_HEIGHT / 2, boxShadow: 'none', elevation: 0 },
  foundBody: { ...Type.body, color: C.textSub },
  foundBtn: { alignSelf: 'flex-end' },
  codeField: { flex: 1, height: SMALL_HEIGHT, justifyContent: 'center' },
  // The field is invisible: what's typed shows in the underlines (`slots`) drawn under it.
  codeInput: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, color: 'transparent', height: '100%', backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0 },
  codeHint: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center' },
  others: { alignItems: 'center', gap: Spacing.sm },
  // The join pill as a card while a code is typed: the name row on top, the six boxes across the full width under it.
  joinCard: { flexWrap: 'wrap', borderRadius: Radius.xl, padding: Spacing.lg },
  joinHeading: { flex: 1 },
  // The card title's bold at the next size up (labelMedium's 16): no bold token is bigger than 14.
  joinTitle: { ...Type.cardTitle, fontSize: Type.labelMedium.fontSize, color: C.text },
  joinSub: { ...Type.cardDesc, color: C.textSub },
  codeFieldCard: { flex: 0, width: '100%', height: CODE_BOX },
  slots: { flexDirection: 'row', gap: Spacing.sm, height: CODE_BOX },
  slot: {
    flex: 1, borderRadius: Radius.xl, backgroundColor: C.purpleMid, justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: 'transparent',
  },
  slotActive: { borderColor: C.purpleFg },
  slotDigit: { ...Type.h3, color: C.text },
  codeHintText: { ...Type.cardDesc, color: C.textSub },
  pillTitle: menuPillStyles.title,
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
  scanError: { color: C.errorText },
  typeCode: { alignSelf: 'center' },
});
