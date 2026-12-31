import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FieldLabel, Input } from '@/components/design';
import { GroupArt, GroupBadge, groupPhotoFallback } from '@/components/GroupArt';
import { PhotoSourceModal, type PhotoAnchor, type PickedPhoto } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import type { GroupKind, GroupRatId } from '@/types';
import { groupLook, groupRatChoices, KIND_RAT } from '@/utils/groupKinds';
import { selectionHaptic } from '@/utils/haptics';

/** A group's picture beside its name: the size of a profile photo on Profile. */
export const GROUP_PHOTO_SIZE = 84;

// A group's picture — its kind's rat on its colour (`GroupBadge`) until a photo's picked. Tapped, the menu a profile
// photo has: View photo (the rat too, when there's no photo), Change, Delete — and Choose a rat, every rat
// picture there is, on any kind of group (picking one takes the place of a photo).
export function GroupPhotoButton({ kind, rat, onRat, photoUri, size = GROUP_PHOTO_SIZE, onChange }: {
  kind: GroupKind;
  /** The rat it shows, and picking another. */
  rat?: GroupRatId;
  onRat?: (rat: GroupRatId) => void;
  photoUri?: string | null;
  size?: number;
  onChange: (photo: PickedPhoto | null) => void;
}) {
  const [sheetVisible, setSheetVisible] = useState(false);
  const [anchor, setAnchor] = useState<PhotoAnchor | null>(null);
  const { bg, label } = groupLook(kind);
  const choices = onRat ? {
    label: 'Choose a rat', pickLabel: 'Use this rat',
    options: groupRatChoices(kind, rat ?? KIND_RAT[kind]).map(({ id, label: name }) => ({
      key: String(id), label: name, bg,
      art: (width: number, height: number) => <GroupArt kind={kind} rat={id} width={width} height={height} />,
    })),
    selected: photoUri ? null : String(rat ?? KIND_RAT[kind]),
    onPick: (key: string) => { onRat(Number(key) as GroupRatId); if (photoUri) onChange(null); },
  } : undefined;
  return (
    <>
      <ProfilePhotoButton size={size} onPress={(a) => { selectionHaptic(); setAnchor(a); setSheetVisible(true); }}>
        <GroupBadge kind={kind} rat={rat} photoUri={photoUri} size={size} />
      </ProfilePhotoButton>
      <PhotoSourceModal shape="cover" single fallback={groupPhotoFallback(kind, rat)} choices={choices} visible={sheetVisible} anchor={anchor} title={`${label} photo`} photoUri={photoUri} onClose={() => setSheetVisible(false)}
        onPicked={onChange} onRemove={photoUri ? () => onChange(null) : undefined} />
    </>
  );
}

/** A group's name field with its picture before it, the NAME label over the field (not the picture) — Create a group and both Edit group sheets. */
export function GroupNameField({ kind, rat, onRat, photoUri, onPhoto, name, onChangeName, placeholder = 'Name', autoFocus, style }: {
  kind: GroupKind;
  rat?: GroupRatId;
  onRat?: (rat: GroupRatId) => void;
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
      <GroupPhotoButton kind={kind} rat={rat} onRat={onRat} photoUri={photoUri} onChange={onPhoto} />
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
