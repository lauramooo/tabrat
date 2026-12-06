import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Button, CenteredModal } from '@/components/design';
import { PhotoIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { useCoverSize } from '@/constants/cover';
import { Type } from '@/constants/typography';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

export type CropSource = { uri: string; width: number; height: number };
export type CropShape = 'circle' | 'cover';
const MAX_ZOOM = 4;
const CIRCLE_OUTPUT_WIDTH = 600;
// Covers span the screen, so they keep more detail.
const COVER_OUTPUT_WIDTH = 1200;

// Keeps the photo covering the whole frame, so it never shows an empty edge.
function clampOffset(offset: number, shownSize: number, viewport: number) {
  'worklet';
  const max = Math.max(0, (shownSize - viewport) / 2);
  return Math.min(max, Math.max(-max, offset));
}

// "Move and scale": the picked photo in the shape it'll be shown in — drag to move it, pinch to
// zoom — then crops exactly what's inside into a JPEG (base64 included, for uploading).
export function PhotoCropModal({ source, shape, changeLabel, onChange, onCancel, onDone }: {
  source: CropSource | null;
  shape: CropShape;
  changeLabel: string;
  /** Picks a different photo in place of this one. */
  onChange: () => void;
  onCancel: () => void;
  onDone: (photo: { uri: string; base64: string | null }) => void;
}) {
  return (
    <CenteredModal visible={!!source} onClose={onCancel} padding={24} title={<Text style={s.title}>Move and scale</Text>}>
      {/* Keyed by photo, so each new one starts centered at zoom 1 while the pop-up stays put. */}
      {source && <Cropper key={source.uri} source={source} shape={shape} changeLabel={changeLabel}
        onChange={onChange} onCancel={onCancel} onDone={onDone} />}
    </CenteredModal>
  );
}

function Cropper({ source, shape, changeLabel, onChange, onCancel, onDone }: Omit<ComponentProps<typeof PhotoCropModal>, 'source'> & { source: CropSource }) {
  const { width: screenW } = useWindowDimensions();
  const cover = useCoverSize();
  const circle = shape === 'circle';
  const viewW = Math.min(screenW - 96, circle ? 300 : 360);
  const viewH = circle ? viewW : Math.round(viewW * (cover.height / cover.width));
  const [saving, setSaving] = useState(false);

  // At zoom 1 the photo just covers the frame (like resizeMode="cover").
  const baseScale = Math.max(viewW / source.width, viewH / source.height);
  const baseW = source.width * baseScale;
  const baseH = source.height * baseScale;
  const zoom = useSharedValue(1);
  const savedZoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const pan = Gesture.Pan()
    .onStart(() => { savedTx.set(tx.get()); savedTy.set(ty.get()); })
    .onUpdate((e) => {
      tx.set(clampOffset(savedTx.get() + e.translationX, baseW * zoom.get(), viewW));
      ty.set(clampOffset(savedTy.get() + e.translationY, baseH * zoom.get(), viewH));
    });
  const pinch = Gesture.Pinch()
    .onStart(() => { savedZoom.set(zoom.get()); })
    .onUpdate((e) => {
      zoom.set(Math.min(MAX_ZOOM, Math.max(1, savedZoom.get() * e.scale)));
      // Zooming out can leave an edge showing — pull the photo back over the frame.
      tx.set(clampOffset(tx.get(), baseW * zoom.get(), viewW));
      ty.set(clampOffset(ty.get(), baseH * zoom.get(), viewH));
    });
  const gesture = Gesture.Simultaneous(pan, pinch);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: zoom.get() }],
  }));

  const handleDone = async () => {
    if (saving) return;
    mediumHaptic();
    setSaving(true);
    try {
      // The frame's position as fractions of the photo, then measured against the manipulator's own
      // view of the file — <Image> sizes can be a downscaled decode (see upload.tsx's crop).
      const shownW = baseW * zoom.get();
      const shownH = baseH * zoom.get();
      const fx = (shownW / 2 - tx.get() - viewW / 2) / shownW;
      const fy = (shownH / 2 - ty.get() - viewH / 2) / shownH;
      const fw = viewW / shownW;
      const fh = viewH / shownH;
      const probe = await ImageManipulator.manipulate(source.uri).renderAsync();
      const iw = probe.width;
      const ih = probe.height;
      const originX = Math.max(0, Math.round(fx * iw));
      const originY = Math.max(0, Math.round(fy * ih));
      const width = Math.max(1, Math.min(Math.round(fw * iw), iw - originX));
      const height = Math.max(1, Math.min(Math.round(fh * ih), ih - originY, circle ? width : Infinity));
      let context = ImageManipulator.manipulate(source.uri).crop({ originX, originY, width: circle ? height : width, height });
      const maxWidth = circle ? CIRCLE_OUTPUT_WIDTH : COVER_OUTPUT_WIDTH;
      if (width > maxWidth) context = context.resize({ width: maxWidth });
      const result = await (await context.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
      onDone({ uri: result.uri, base64: result.base64 ?? null });
    } catch (e) {
      console.warn('[photoCrop]', errorMessage(e, String(e)));
      setSaving(false);
    }
  };

  return (
    <GestureHandlerRootView style={{ alignItems: 'center', gap: 16 }}>
      <GestureDetector gesture={gesture}>
        <View style={[s.viewport, { width: viewW, height: viewH }]}>
          <Animated.Image source={{ uri: source.uri }}
            style={[{ width: baseW, height: baseH, left: (viewW - baseW) / 2, top: (viewH - baseH) / 2 }, s.image, imageStyle]} />
          {/* A ring as thick as the circle is wide dims everything outside it, out to the corners. */}
          {circle && (
            <View pointerEvents="none" style={[s.ring, { width: viewW * 3, height: viewW * 3, borderRadius: viewW * 1.5, borderWidth: viewW, left: -viewW, top: -viewW }]} />
          )}
        </View>
      </GestureDetector>
      <Text style={s.hint}>Drag to move, pinch to zoom.</Text>
      <Button variant="secondary" size="small" label={changeLabel} icon={<PhotoIcon size={13} color={C.text} />}
        onPress={onChange} disabled={saving} />
      <View style={s.buttons}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onCancel} />
        <Button variant="primary" size="small" label={saving ? 'Saving...' : 'Use photo'} onPress={handleDone} disabled={saving} />
      </View>
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text, lineHeight: 26 },
  viewport: { overflow: 'hidden', borderRadius: 12, backgroundColor: C.card },
  image: { position: 'absolute' },
  ring: { position: 'absolute', borderColor: C.scrim },
  hint: { ...Type.cardDesc, color: C.textDim },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, alignSelf: 'stretch' },
});
