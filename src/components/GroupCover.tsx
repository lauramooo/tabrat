import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarStrip } from '@/components/AvatarStrip';
import { CameraIcon } from '@/components/FigmaIcons';
import { measureAnchor, PhotoSourceModal, type PhotoAnchor, type PickedPhoto } from '@/components/PhotoSourceModal';
import { PressBtn } from '@/components/PressBtn';
import { Chevron, ChevronSize, MoreActions, type FanItem } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { COVER_BODY_HEIGHT, COVER_HEADER_HEIGHT as HEADER_HEIGHT } from '@/constants/cover';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { selectionHaptic } from '@/utils/haptics';

const ROUND_BUTTON = 32;
const BACK_SIZE = ChevronSize.big;

// The top of a trip or home's page: its cover photo (or the type's color) running up behind the
// status bar, with the back button top left, the camera (photo) button and ⋮ menu top right and, bottom left, a
// type chip, the name and its dates, with the people's bubbles on the right.
export function GroupCover({ kind, name, dateText, subtitle, people, photoUri, bg, fg, art, fallback, onBack, moreItems, onChangePhoto }: {
  /** Trip or home, in the chip. */
  kind: string;
  name: string;
  dateText?: string;
  /** Custom line in place of the dates (a home's month picker), drawn in `ink` — the cover's text color — like the dates. */
  subtitle?: (ink: string) => React.ReactNode;
  people: string[];
  photoUri?: string | null;
  /** The type's light and dark colors — the cover's fill and the text on it while there's no photo. */
  bg: string; fg: string;
  /** Drawn on the colored cover while there's no photo, edge to edge and sitting on its bottom. */
  art?: React.ReactNode;
  /** What View photo shows while there's no photo. */
  fallback?: React.ComponentProps<typeof PhotoSourceModal>['fallback'];
  onBack: () => void;
  /** What the ⋮ fans out. */
  moreItems: FanItem[];
  /** null = remove the photo. */
  onChangePhoto: (photo: PickedPhoto | null) => void;
}) {
  const insets = useSafeAreaInsets();
  const [sheetVisible, setSheetVisible] = useState(false);
  const [anchor, setAnchor] = useState<PhotoAnchor | null>(null);
  const cameraRef = useRef<View>(null);
  // Remembers a photo that failed to load (a stale web blob: URI after reload) — falls back to the color.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const showPhoto = !!photoUri && photoUri !== failedPhoto;
  const ink = showPhoto ? C.bg : fg;
  const top = insets.top + HEADER_HEIGHT;

  return (
    <View style={[s.cover, { height: top + COVER_BODY_HEIGHT, backgroundColor: bg }]}>
      {!showPhoto && art && <View style={s.art} pointerEvents="none">{art}</View>}
      {showPhoto && (
        <>
          <Image source={{ uri: photoUri! }} style={StyleSheet.absoluteFill} onError={() => setFailedPhoto(photoUri!)} />
          <LinearGradient colors={['transparent', C.coverShade]} style={StyleSheet.absoluteFill} />
        </>
      )}

      <View style={[s.back, { top: insets.top + (HEADER_HEIGHT - BACK_SIZE) / 2 }]}>
        <Chevron direction="left" size="big" color={C.primary} restFill={C.bg} accessibilityLabel="Back" onPress={onBack} />
      </View>

      <View style={[s.actions, { top: insets.top + (HEADER_HEIGHT - ROUND_BUTTON) / 2 }]}>
        <PressBtn ref={cameraRef} collapsable={false} style={s.round} onPress={() => { selectionHaptic(); measureAnchor(cameraRef, (a) => { setAnchor(a); setSheetVisible(true); }); }} hitSlop={4} activeOpacity={0.7} noShadow
          accessibilityLabel={photoUri ? 'Change photo' : 'Add photo'}>
          <CameraIcon color={C.text} size={18} />
        </PressBtn>
        <MoreActions round items={moreItems} />
      </View>

      <View style={s.bottom}>
        <View style={s.text}>
          <View style={s.chip}><Text style={[s.chipText, { color: fg }]}>{kind}</Text></View>
          <Text style={[s.name, { color: ink }]} numberOfLines={2}>{name}</Text>
          {subtitle ? <View style={s.subtitle}>{subtitle(ink)}</View> : (dateText ? <Text style={[s.date, { color: ink }]} numberOfLines={1}>{dateText}</Text> : null)}
        </View>
        <AvatarStrip names={people} size={26} align="left" max={5} ringColor="transparent" style={s.bubbles} />
      </View>

      <PhotoSourceModal shape="cover" visible={sheetVisible} anchor={anchor} title={`${kind} photo`} photoUri={photoUri} fallback={fallback} onClose={() => setSheetVisible(false)}
        onPicked={onChangePhoto} onRemove={photoUri ? () => onChangePhoto(null) : undefined} />
    </View>
  );
}

const s = StyleSheet.create({
  cover: { justifyContent: 'flex-end', overflow: 'hidden' },
  // Faint, so it stays a backdrop under the name rather than competing with it.
  art: { position: 'absolute', left: 0, right: 0, bottom: 0, opacity: 0.3 },
  back: { position: 'absolute', left: Spacing.screen },
  actions: { position: 'absolute', right: Spacing.md, flexDirection: 'row', gap: Spacing.sm },
  round: { width: ROUND_BUTTON, height: ROUND_BUTTON, borderRadius: ROUND_BUTTON / 2, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.md, paddingHorizontal: Spacing.screen, paddingBottom: Spacing.lg },
  text: { flex: 1, alignItems: 'flex-start', gap: 2 },
  chip: { backgroundColor: C.bg, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2, marginBottom: 4 },
  chipText: { ...Type.caption },
  name: { ...Type.h2, lineHeight: 32 },
  date: { ...Type.caption },
  subtitle: { marginTop: 2 },
  // The strip's own top margin would lift it off the text's baseline.
  bubbles: { marginTop: 0 },
});
