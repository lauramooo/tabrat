import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions, type View as RNView } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckMark, ChevronSize, CloseButton, fanSide, MENU_PILL_ICON, MenuPill, SnapCarousel, type SnapCarouselHandle } from '@/components/design';
import { FanDim, FanRise, useFanMotion } from '@/components/design/fanMotion';
import { ModalBackdrop } from '@/components/design/ModalBackdrop';
import { CameraIcon, PhotoIcon, RatIcon, TrashIcon } from '@/components/FigmaIcons';
import { PhotoCropModal, type CropShape, type CropSource } from '@/components/PhotoCropModal';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { COVER_HEADER_HEIGHT } from '@/constants/cover';
import { Radius, Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { usePinchZoom } from '@/utils/usePinchZoom';

/** Ready-made pictures to pick from in place of a photo (a group's rats): adds a pill that opens them in a carousel on the dimmed page. */
export type PictureChoices = {
  /** The pill that opens them: "Choose a rat". */
  label: string;
  /** The pill under the carousel: "Use this rat". */
  pickLabel: string;
  options: { key: string; label: string; bg: string; art: (width: number, height: number) => React.ReactNode }[];
  /** The one in place now; null while there's a photo instead. */
  selected: string | null;
  onPick: (key: string) => void;
};
export type PickedPhoto = { uri: string; base64: string | null };
/** Where the button that opened the menu sits on screen, so the pills come out of it. */
export type PhotoAnchor = { x: number; y: number; width: number; height: number };
type Source = 'library' | 'camera';

/** Measures the tapped button, for `anchor`. */
export function measureAnchor(ref: React.RefObject<RNView | null>, then: (anchor: PhotoAnchor | null) => void) {
  if (!ref.current) { then(null); return; }
  ref.current.measureInWindow((x, y, width, height) => then({ x, y, width, height }));
}

// How far the pills sit from the button, and from each other.
const GAP = Spacing.sm;
// The photo's bubble inside the View photo pill, in place of an icon.
const BUBBLE = 28;
// The stand-in picture's height for its width when viewed: a group card's photo.
const FALLBACK_RATIO = 0.72;
// A ready-made picture's width in the carousel, at its biggest.
const CHOICE_MAX = 260;

// The photo menu behind every photo picker (profile, trip, home), so they all look and behave the same:
// like the + button's menu, the page dims and pills spring out of the button that was tapped — View photo
// (with the photo in a bubble; opens it full size, to pinch and zoom), Take photo, Upload photo and, with a photo, Remove.
// A profile photo's (`single`) is shorter: View photo, Change photo (from the library) and Delete.
// The photo then goes through "Move and scale" to pick exactly what shows in its circle or cover,
// and comes back cropped to that with base64 for uploading.
export function PhotoSourceModal({ visible, anchor, title, shape = 'circle', photoUri, fallback, choices, single = false, onClose, onPicked, onRemove }: {
  visible: boolean;
  /** The button that opened it (see `measureAnchor`). Without one the pills come out of the screen's centre. */
  anchor?: PhotoAnchor | null;
  /** Names the photo for screen readers ("Profile photo"). */
  title: string;
  /** What the photo is framed in: a circle (profile pictures) or a trip or home's cover. */
  shape?: CropShape;
  /** The photo in place now: adds the View photo pill, nearest the button. */
  photoUri?: string | null;
  /** The picture shown while there's no photo (a group's rat on its colour): View photo shows it, as it would a photo. */
  fallback?: { bg: string; art: (width: number, height: number) => React.ReactNode };
  choices?: PictureChoices;
  /** One Change photo pill (Add photo with none) in place of Take photo and Upload photo, and Remove reads Delete. */
  single?: boolean;
  onClose: () => void;
  onPicked: (photo: PickedPhoto) => void;
  /** Adds a Remove pill — pass only when there's a photo to remove. */
  onRemove?: () => void;
}) {
  // iOS drops the picker if it's presented while this menu's Modal is still going, so the choice
  // waits for onDismiss there; Android/web can open it straight away.
  const pendingPick = useRef<Source | null>(null);
  const [cropSource, setCropSource] = useState<CropSource | null>(null);
  // Where the photo being framed came from, so "Change photo" goes back there.
  const [from, setFrom] = useState<Source>('library');
  const [viewing, setViewing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  // A stale web blob: URI fails after reload — then there's nothing to show.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const showPhoto = !!photoUri && photoUri !== failedPhoto;
  // Something to view: the photo, or the picture standing in for one.
  const canView = showPhoto || !!fallback;
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Full size: the photo at its own shape, as big as fits under the close button.
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    if (!photoUri) return;
    let live = true;
    Image.getSize(photoUri, (w, h) => { if (live && w && h) setRatio(w / h); }, () => {});
    return () => { live = false; };
  }, [photoUri]);
  const top = insets.top + COVER_HEADER_HEIGHT;
  const maxW = win.width - Spacing.screen * 2, maxH = win.height - top - insets.bottom - Spacing.xl;
  // The stand-in picture is the shape of a group's card photo.
  const shownRatio = showPhoto ? ratio : 1 / FALLBACK_RATIO;
  const fullW = Math.min(maxW, maxH * shownRatio), fullH = fullW / shownRatio;
  const zoom = usePinchZoom(fullW, fullH);

  // The pills, nearest the button first.
  type Item = { key: string; node: React.ReactNode };
  const items: Item[] = [];
  const pick = async (source: Source) => {
    let result;
    if (source === 'library') {
      result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    } else {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
      result = await ImagePicker.launchCameraAsync({ quality: 0.9 });
    }
    if (!result.canceled && result.assets[0]) {
      const { uri, width, height } = result.assets[0];
      setFrom(source);
      if (width && height) { setCropSource({ uri, width, height }); return; }
      Image.getSize(uri, (w, h) => setCropSource({ uri, width: w, height: h }));
    }
  };

  // ── The menu's motion: the shared fan motion (fanMotion.tsx), the same as every fan menu's. ──
  const { fade, pop, show, hide } = useFanMotion(5);
  // How many pills there are: View photo only with a photo, Remove only when there's one to remove.
  const count = (single ? 1 : 2) + (canView ? 1 : 0) + (choices ? 1 : 0) + (onRemove ? 1 : 0);
  const closing = useRef(false);
  useEffect(() => {
    if (!visible) return;
    closing.current = false;
    return show(count);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const close = (then?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    hide(count, () => { onClose(); then?.(); });
  };

  const choose = (source: Source) => {
    close(() => {
      if (Platform.OS === 'ios') pendingPick.current = source;
      else pick(source);
    });
  };
  const runPendingPick = () => {
    const source = pendingPick.current;
    pendingPick.current = null;
    if (source) pick(source);
  };

  if (canView) items.push({
    key: 'view',
    node: <MenuPill label="View photo" pressBorderColor={AVATAR_PALETTE[2].bg} onPress={() => { zoom.reset(); setViewing(true); }}
      icon={showPhoto
        ? <Image source={{ uri: photoUri! }} onError={() => setFailedPhoto(photoUri!)} style={s.bubble} />
        : <View style={[s.bubble, { backgroundColor: fallback!.bg }]}>{fallback!.art(BUBBLE, BUBBLE)}</View>} />,
  });
  if (choices) items.push({
    key: 'choose',
    node: <MenuPill label={choices.label} pressBorderColor={AVATAR_PALETTE[3].bg} onPress={() => setChoosing(true)}
      icon={<RatIcon size={MENU_PILL_ICON} color={C.text} />} />,
  });
  if (single) items.push({
    key: 'library',
    node: <MenuPill label={showPhoto ? 'Change photo' : 'Add photo'} pressBorderColor={AVATAR_PALETTE[1].bg} onPress={() => choose('library')}
      icon={<PhotoIcon size={MENU_PILL_ICON} color={C.text} />} />,
  });
  else items.push({
    key: 'camera',
    node: <MenuPill label="Take photo" pressBorderColor={AVATAR_PALETTE[0].bg} onPress={() => choose('camera')}
      icon={<CameraIcon size={MENU_PILL_ICON} color={C.text} />} />,
  });
  if (!single) items.push({
    key: 'library',
    node: <MenuPill label="Upload photo" pressBorderColor={AVATAR_PALETTE[1].bg} onPress={() => choose('library')}
      icon={<PhotoIcon size={MENU_PILL_ICON} color={C.text} />} />,
  });
  if (onRemove) items.push({
    key: 'remove',
    node: <MenuPill label={single ? 'Delete' : 'Remove'} color={C.errorText} pressBorderColor={C.errorSoft} onPress={() => close(onRemove)}
      icon={<TrashIcon size={MENU_PILL_ICON} color={C.errorText} />} />,
  });

  // ── Where the pills go: under the button when it's in the top half of the screen, over it otherwise;
  // on the button's side of the screen, lined up with that page margin (`fanSide`, the rule for every fan menu). ──
  const a = anchor ?? { x: win.width / 2, y: win.height / 2, width: 0, height: 0 };
  const below = a.y + a.height / 2 < win.height * 0.55;
  const { style: sideStyle } = fanSide(a, win.width);
  const place = {
    ...(below ? { top: a.y + a.height + GAP } : { bottom: win.height - a.y + GAP }),
    ...sideStyle,
  };
  // The listed order is nearest the button first; over the button that means drawn bottom-up.
  const shown = below ? items : [...items].reverse();

  return (
    <>
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()} onDismiss={runPendingPick}>
      <ModalBackdrop style={s.fill} onPress={() => {}} lift={false}>
        {/* Closing is the dim layer's job, a sibling behind the pills, so a tap on them doesn't close it. */}
        <FanDim fade={fade} onPress={() => close()} />
        <View style={[s.stack, place, choosing && s.hidden]} pointerEvents={choosing ? 'none' : 'box-none'}>
          {shown.map((it) => (
            <FanRise key={it.key} v={pop[items.indexOf(it)]} from={below ? 'above' : 'below'}>{it.node}</FanRise>
          ))}
        </View>
      </ModalBackdrop>
      {/* Full size over the menu: pinch or double-tap to zoom, drag about while zoomed. Closing comes back to the menu. */}
      <Modal visible={viewing && canView} transparent animationType="fade" onRequestClose={() => setViewing(false)}>
        <ModalBackdrop dim style={s.viewBackdrop} onPress={() => setViewing(false)} lift={false}>
          <GestureHandlerRootView style={[s.viewStage, { paddingTop: top }]}>
            {canView && (
              <GestureDetector gesture={zoom.gesture}>
                <View style={[s.viewFrame, { width: fullW, height: fullH }]}>
                  <Reanimated.View style={[s.viewFill, zoom.style]}>
                    {showPhoto
                      ? <Image source={{ uri: photoUri! }} accessibilityLabel={title} style={s.viewFill} resizeMode="cover" />
                      : <View style={[s.viewFill, { backgroundColor: fallback!.bg }]} accessibilityLabel={title}>{fallback!.art(fullW, fullH)}</View>}
                  </Reanimated.View>
                </View>
              </GestureDetector>
            )}
          </GestureHandlerRootView>
          <CloseButton restFill={C.white} onPress={() => setViewing(false)}
            style={[s.viewClose, { top: insets.top + (COVER_HEADER_HEIGHT - ChevronSize.big) / 2 }]} />
        </ModalBackdrop>
      </Modal>
      {/* The ready-made pictures, straight on the dimmed page in place of the pills. A tap beside them comes back to the menu. */}
      {choices && (
        <Modal visible={choosing} transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
          <ModalBackdrop style={s.chooser} onPress={() => setChoosing(false)} lift={false}>
            <ChoiceCarousel choices={choices} onPick={(key) => { selectionHaptic(); choices.onPick(key); setChoosing(false); close(); }} />
          </ModalBackdrop>
        </Modal>
      )}
    </Modal>
    {/* "Change photo" picks over the top of this, so backing out of the picker keeps the current one. */}
    <PhotoCropModal source={cropSource} shape={shape} changeLabel={from === 'camera' ? 'Retake photo' : 'Change photo'}
      onChange={() => pick(from)} onCancel={() => setCropSource(null)}
      onDone={(photo) => { setCropSource(null); onPicked(photo); }} />
    </>
  );
}

/**
 * The ready-made pictures, whole, in a row that snaps one at a time: the one in place now in the middle to start with
 * (and ticked), its neighbours a little smaller either side. The pill under the row, or a tap on the one in the middle, picks it.
 */
function ChoiceCarousel({ choices, onPick }: { choices: PictureChoices; onPick: (key: string) => void }) {
  const win = useWindowDimensions();
  const ref = useRef<SnapCarouselHandle>(null);
  const { selected } = choices;
  // As they were when it opened: picking one puts it first next time, not under your finger as this fades.
  const [options] = useState(choices.options);
  const startAt = Math.max(0, options.findIndex((o) => o.key === selected));
  const [focus, setFocus] = useState(startAt);
  const width = Math.min(CHOICE_MAX, Math.round(win.width * 0.62)), height = Math.round(width * FALLBACK_RATIO);
  return (
    <GestureHandlerRootView style={s.chooserStage}>
      <View style={{ width: win.width, height }}>
        <SnapCarousel ref={ref} lead={Math.round((win.width - width) / 2)} gap={-Spacing.xs} initialIndex={startAt} onFocus={setFocus} itemStyle={asideSmaller}>
          {options.map((o, i) => (
            <Pressable key={o.key} accessibilityRole="button" accessibilityLabel={o.label} accessibilityState={{ selected: o.key === selected }}
              onPress={() => (i === focus ? onPick(o.key) : ref.current?.scrollToIndex(i))}>
              <View style={[s.choice, { width, height, backgroundColor: o.bg }]} pointerEvents="none">
                {o.art(width, height)}
                {o.key === selected && <View style={s.choiceTick}><CheckMark /></View>}
              </View>
            </Pressable>
          ))}
        </SnapCarousel>
      </View>
      <MenuPill fill={C.overlayPill} pressBorderColor={C.stampOwe} label={choices.pickLabel} onPress={() => onPick(options[focus].key)} />
    </GestureHandlerRootView>
  );
}

// A picture shrinking as it leaves the middle.
const asideSmaller = (distance: number) => {
  'worklet';
  return { transform: [{ scale: 1 - 0.14 * Math.min(Math.abs(distance), 1) }] };
};

const s = StyleSheet.create({
  fill: { flex: 1 },
  stack: { position: 'absolute', gap: GAP },
  // The pills step aside while the pictures are up.
  hidden: { opacity: 0 },
  bubble: { width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2, backgroundColor: C.border, overflow: 'hidden' },
  // The same stage, frame and close button as the receipt viewer (FlowSteps).
  viewBackdrop: { flex: 1 },
  viewStage: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.screen },
  viewFrame: { borderRadius: Radius.sm, overflow: 'hidden' },
  viewFill: { width: '100%', height: '100%' },
  chooser: { flex: 1 },
  // Lets a tap beside the pictures through to the backdrop, which closes it.
  chooserStage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.lg, pointerEvents: 'box-none' },
  choice: { borderRadius: Radius.md, overflow: 'hidden' },
  choiceTick: { position: 'absolute', top: Spacing.sm, right: Spacing.sm },
  viewClose: { position: 'absolute', right: Spacing.screen, zIndex: 10 },
});
