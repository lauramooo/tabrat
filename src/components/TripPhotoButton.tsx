import { useState } from 'react';
import { IconBadge } from '@/components/design';
import { TripTypeIcon } from '@/components/FigmaIcons';
import { PhotoSourceModal, type PickedPhoto } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { C } from '@/constants/colors';
import { selectionHaptic } from '@/utils/haptics';

// The trip's picture beside its name on the new-trip screen and the edit-trip pop-up — the plane
// until a photo's picked. Tapped to take, upload or remove one; it's what the trip's card shows.
export function TripPhotoButton({ photoUri, size = 46, onChange }: {
  photoUri?: string | null;
  size?: number;
  onChange: (photo: PickedPhoto | null) => void;
}) {
  const [sheetVisible, setSheetVisible] = useState(false);
  return (
    <>
      <ProfilePhotoButton size={size} onPress={() => { selectionHaptic(); setSheetVisible(true); }}>
        <IconBadge size={size} bg={C.tripBg} photoUri={photoUri}>
          <TripTypeIcon color={C.tripFg} size={Math.round(size * 0.42)} />
        </IconBadge>
      </ProfilePhotoButton>
      <PhotoSourceModal shape="cover" visible={sheetVisible} title="Trip photo" onClose={() => setSheetVisible(false)}
        onPicked={onChange} onRemove={photoUri ? () => onChange(null) : undefined} />
    </>
  );
}
