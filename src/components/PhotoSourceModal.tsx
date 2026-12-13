import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Button, Card, CenteredModal, IconBadge } from '@/components/design';
import { CameraIcon, PhotoIcon, TrashIcon } from '@/components/FigmaIcons';
import { PhotoCropModal, type CropShape, type CropSource } from '@/components/PhotoCropModal';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { Text } from '@/components/design/Text';

export type PickedPhoto = { uri: string; base64: string | null };
type Source = 'library' | 'camera';

// The "Take photo / Upload photo" pop-up (with a Remove button when there's a photo) behind every photo picker (profile, trip),
// so they all look and behave the same. The photo then goes through "Move and scale" to pick exactly
// what shows in its circle or cover, and comes back cropped to that with base64 for uploading.
export function PhotoSourceModal({ visible, title, shape = 'circle', onClose, onPicked, onRemove }: {
  visible: boolean;
  title: string;
  /** What the photo is framed in: a circle (profile pictures) or a trip or home's cover. */
  shape?: CropShape;
  onClose: () => void;
  onPicked: (photo: PickedPhoto) => void;
  /** Shows a Remove button at the bottom right — pass only when there's a photo to remove. */
  onRemove?: () => void;
}) {
  // iOS drops the picker if it's presented while this pop-up is still fading out, so the
  // choice waits for onDismiss there; Android/web can open it straight away.
  const pendingPick = useRef<Source | null>(null);
  const [cropSource, setCropSource] = useState<CropSource | null>(null);
  // Where the photo being framed came from, so "Change photo" goes back there.
  const [from, setFrom] = useState<Source>('library');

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

  const choose = (source: Source) => {
    onClose();
    if (Platform.OS === 'ios') pendingPick.current = source;
    else pick(source);
  };
  const runPendingPick = () => {
    const source = pendingPick.current;
    pendingPick.current = null;
    if (source) pick(source);
  };

  return (
    <>
    <CenteredModal visible={visible} onClose={onClose} onDismiss={runPendingPick} padding={24} title={<Text style={s.title}>{title}</Text>}>
      <View style={{ gap: 10 }}>
        <Card onPress={() => choose('camera')} pressBorderColor={AVATAR_PALETTE[0].bg}>
          <IconBadge bg={AVATAR_PALETTE[0].bg}>
            <CameraIcon size={16} color={AVATAR_PALETTE[0].text} />
          </IconBadge>
          <Text style={s.rowTitle}>Take photo</Text>
        </Card>
        <Card onPress={() => choose('library')} pressBorderColor={AVATAR_PALETTE[1].bg}>
          <IconBadge bg={AVATAR_PALETTE[1].bg}>
            <PhotoIcon size={16} color={AVATAR_PALETTE[1].text} />
          </IconBadge>
          <Text style={s.rowTitle}>Upload photo</Text>
        </Card>
        {/* The edit expense sheet's Delete: small, red, at the bottom right. */}
        {onRemove && (
          <View style={s.footer}>
            <Button variant="destructive" size="small" label="Remove" icon={<TrashIcon color={C.text} size={13} />}
              onPress={() => { onRemove(); onClose(); }} />
          </View>
        )}
      </View>
    </CenteredModal>
    {/* "Change photo" picks over the top of this, so backing out of the picker keeps the current one. */}
    <PhotoCropModal source={cropSource} shape={shape} changeLabel={from === 'camera' ? 'Retake photo' : 'Change photo'}
      onChange={() => pick(from)} onCancel={() => setCropSource(null)}
      onDone={(photo) => { setCropSource(null); onPicked(photo); }} />
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text, lineHeight: 26 },
  rowTitle: { ...Type.cardTitle, color: C.text },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
});
