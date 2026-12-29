import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FieldLabel, Input } from '@/components/design';
import { GroupBadge, groupPhotoFallback } from '@/components/GroupArt';
import { PhotoSourceModal, type PhotoAnchor, type PickedPhoto } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import type { GroupKind } from '@/types';
import { groupLook } from '@/utils/groupKinds';
import { selectionHaptic } from '@/utils/haptics';

/** A group's picture beside its name: the size of a profile photo on Profile. */
export const GROUP_PHOTO_SIZE = 84;

// A group's picture — its kind's rat on its colour (`GroupBadge`) until a photo's picked. Tapped, the menu a profile
// photo has: View photo (the rat too, when there's no photo), Change, Delete.
export function GroupPhotoButton({ kind, photoUri, size = GROUP_PHOTO_SIZE, onChange }: {
  kind: GroupKind;
  photoUri?: string | null;
  size?: number;
  onChange: (photo: PickedPhoto | null) => void;
}) {
  const [sheetVisible, setSheetVisible] = useState(false);
  const [anchor, setAnchor] = useState<PhotoAnchor | null>(null);
  return (
    <>
      <ProfilePhotoButton size={size} onPress={(a) => { selectionHaptic(); setAnchor(a); setSheetVisible(true); }}>
        <GroupBadge kind={kind} photoUri={photoUri} size={size} />
      </ProfilePhotoButton>
      <PhotoSourceModal shape="cover" single fallback={groupPhotoFallback(kind)} visible={sheetVisible} anchor={anchor} title={`${groupLook(kind).label} photo`} photoUri={photoUri} onClose={() => setSheetVisible(false)}
        onPicked={onChange} onRemove={photoUri ? () => onChange(null) : undefined} />
    </>
  );
}

/** A group's name field with its picture before it, the NAME label over the field (not the picture) — Create a group and both Edit group sheets. */
export function GroupNameField({ kind, photoUri, onPhoto, name, onChangeName, placeholder = 'Name', autoFocus, style }: {
  kind: GroupKind;
  photoUri?: string | null;
  onPhoto: (photo: PickedPhoto | null) => void;
  name: string;
  onChangeName: (name: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.row, style]}>
      <GroupPhotoButton kind={kind} photoUri={photoUri} onChange={onPhoto} />
      <View style={s.flex}>
        <FieldLabel>NAME</FieldLabel>
        <Input value={name} onChangeText={onChangeName} placeholder={placeholder} placeholderTextColor={C.textDim} autoFocus={autoFocus} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // The field's bottom edge lines up with the picture's.
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.md, marginBottom: 16 },
  flex: { flex: 1 },
});
