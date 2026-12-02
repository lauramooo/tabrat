import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Button, CenteredModal } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

export type CropSource = { uri: string; width: number; height: number };
const MAX_ZOOM = 4;
const OUTPUT_SIZE = 600;

// Keeps the photo covering the whole crop square, so the circle never shows an empty edge.
function clampOffset(offset: number, shownSize: number, viewport: number) {
  'worklet';
  const max = Math.max(0, (shownSize - viewport) / 2);
  return Math.min(max, Math.max(-max, offset));
}

// "Move and scale": the picked photo under a circle — drag to move it, pinch to zoom — then crops
// exactly what's inside the circle into a square JPEG (base64 included, for uploading).
// Mounted with key={source.uri}, so each new photo starts centered at zoom 1.
export function PhotoCropModal({ source, onCancel, onDone }: {
  source: CropSource | null;
  onCancel: () => void;
  onDone: (photo: { uri: string; base64: string | null }) => void;
}) {
  const { width: screenW } = useWindowDimensions();
  const viewport = Math.min(screenW - 96, 300);
  const [saving, setSaving] = useState(false);

  // At zoom 1 the photo just covers the square (like resizeMode="cover").
  const baseScale = source ? Math.max(viewport / source.width, viewport / source.height) : 1;
  const baseW = source ? source.width * baseScale : viewport;
  const baseH = source ? source.height * baseScale : viewport;

  const zoom = useSharedValue(1);
  const savedZoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  const pan = Gesture.Pan()
    .onStart(() => { savedTx.set(tx.get()); savedTy.set(ty.get()); })
    .onUpdate((e) => {
      tx.set(clampOffset(savedTx.get() + e.translationX, baseW * zoom.get(), viewport));
      ty.set(clampOffset(savedTy.get() + e.translationY, baseH * zoom.get(), viewport));
    });
  const pinch = Gesture.Pinch()
    .onStart(() => { savedZoom.set(zoom.get()); })
    .onUpdate((e) => {
      zoom.set(Math.min(MAX_ZOOM, Math.max(1, savedZoom.get() * e.scale)));
      // Zooming out can leave an edge showing — pull the photo back over the square.
      tx.set(clampOffset(tx.get(), baseW * zoom.get(), viewport));
      ty.set(clampOffset(ty.get(), baseH * zoom.get(), viewport));
    });
  const gesture = Gesture.Simultaneous(pan, pinch);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: zoom.get() }],
  }));

  const handleDone = async () => {
    if (!source || saving) return;
    mediumHaptic();
    setSaving(true);
    try {
      // The square's position as fractions of the photo, then measured against the manipulator's own
      // view of the file — <Image> sizes can be a downscaled decode (see upload.tsx's crop).
      const shownW = baseW * zoom.get();
      const shownH = baseH * zoom.get();
      const fx = (shownW / 2 - tx.get() - viewport / 2) / shownW;
      const fy = (shownH / 2 - ty.get() - viewport / 2) / shownH;
      const fw = viewport / shownW;
      const fh = viewport / shownH;
      const probe = await ImageManipulator.manipulate(source.uri).renderAsync();
      const iw = probe.width;
      const ih = probe.height;
      const originX = Math.max(0, Math.round(fx * iw));
      const originY = Math.max(0, Math.round(fy * ih));
      const side = Math.max(1, Math.min(Math.round(fw * iw), Math.round(fh * ih), iw - originX, ih - originY));
      let context = ImageManipulator.manipulate(source.uri).crop({ originX, originY, width: side, height: side });
      if (side > OUTPUT_SIZE) context = context.resize({ width: OUTPUT_SIZE, height: OUTPUT_SIZE });
      const result = await (await context.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG, base64: true });
      onDone({ uri: result.uri, base64: result.base64 ?? null });
    } catch (e) {
      console.warn('[photoCrop]', errorMessage(e, String(e)));
      setSaving(false);
    }
  };

  // A ring this thick around the circle dims everything outside it, out to the square's corners.
  const ring = viewport;
  return (
    <CenteredModal visible={!!source} onClose={onCancel} padding={24} title={<Text style={s.title}>Move and scale</Text>}>
      <GestureHandlerRootView style={{ alignItems: 'center', gap: 16 }}>
        <GestureDetector gesture={gesture}>
          <View style={[s.viewport, { width: viewport, height: viewport }]}>
            {source && (
              <Animated.Image source={{ uri: source.uri }}
                style={[{ width: baseW, height: baseH, left: (viewport - baseW) / 2, top: (viewport - baseH) / 2 }, s.image, imageStyle]} />
            )}
            <View pointerEvents="none" style={[s.ring, {
              width: viewport + ring * 2, height: viewport + ring * 2, borderRadius: viewport / 2 + ring,
              borderWidth: ring, left: -ring, top: -ring,
            }]} />
          </View>
        </GestureDetector>
        <Text style={s.hint}>Drag to move, pinch to zoom.</Text>
        <View style={s.buttons}>
          <Button variant="secondary" label="Cancel" onPress={onCancel} style={{ flex: 1 }} />
          <Button variant="primary" label={saving ? 'Saving...' : 'Use photo'} onPress={handleDone} disabled={saving} style={{ flex: 1 }} />
        </View>
      </GestureHandlerRootView>
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h2, color: C.text, lineHeight: 26 },
  viewport: { overflow: 'hidden', borderRadius: 12, backgroundColor: C.card },
  image: { position: 'absolute' },
  ring: { position: 'absolute', borderColor: C.scrim },
  hint: { ...Type.cardDesc, color: C.textDim },
  buttons: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
});
