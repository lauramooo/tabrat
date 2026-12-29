import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PhotoSourceModal, type PhotoAnchor, type PickedPhoto } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { FieldProblem, UsernameHelper, useUsernameStatus } from '@/components/OnboardingScreen';
import { Button, EditSheet, FieldLabel, Input, ModalButtons } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { uploadProfilePhoto } from '@/lib/accountPhotos';
import { supabase } from '@/lib/supabase';
import { syncProfileIdentity } from '@/lib/sync';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { PROFILE_HANDLE_KEY, PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, setStorageItem } from '@/utils/profileStorage';
import { HANDLE_PATTERN } from '@/utils/ratLinks';

/** Saved as one name (onboarding joins first and last); split back at the first space. */
export const splitName = (name: string) => { const [f, ...rest] = name.split(/\s+/); return { first: f ?? '', last: rest.join(' ') }; };

// Profile's Edit button opens this. Mount it only while it's open, so it starts from what's saved each time.
/** Edit profile, rising from the bottom: your photo (tap it for View / Change / Delete), first and last name side by
 *  side, then the username. A new or deleted photo is kept only on Save, like the rest. */
export function EditProfileSheet({ name, handle: savedHandle, photo: savedPhoto, onClose, onSaved }: {
  name: string; handle: string; photo: string | null; onClose: () => void; onSaved: (name: string, handle: string) => void;
}) {
  // undefined: the saved photo, untouched; null: deleted; otherwise the one just picked.
  const [photo, setPhoto] = useState<PickedPhoto | null | undefined>(undefined);
  const photoUri = photo === undefined ? savedPhoto : photo?.uri ?? null;
  const [photoAnchor, setPhotoAnchor] = useState<PhotoAnchor | null>(null);
  const [pickingPhoto, setPickingPhoto] = useState(false);
  const [first, setFirst] = useState(() => splitName(name).first);
  const [last, setLast] = useState(() => splitName(name).last);
  const [handle, setHandle] = useState(savedHandle);
  const [handleFocused, setHandleFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedHandle = handle.trim();
  const ownHandle = trimmedHandle.toLowerCase() === savedHandle.toLowerCase();
  const checked = useUsernameStatus(ownHandle ? '' : trimmedHandle);
  const handleStatus = ownHandle ? null : checked;
  const handleShort = trimmedHandle.length > 0 && trimmedHandle.length < 3;
  const handleBad = handleStatus === 'taken' || handleStatus === 'invalid' || handleShort;
  const fullName = [first.trim(), last.trim()].filter(Boolean).join(' ');
  const changed = fullName !== name || trimmedHandle !== savedHandle || photo !== undefined;
  const canSave = changed && !!first.trim() && HANDLE_PATTERN.test(trimmedHandle) && !handleBad && handleStatus !== 'checking';

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      if (trimmedHandle !== savedHandle) {
        // Written straight away rather than queued: the unique index is the final word on a username.
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not signed in.');
        const { error: updateError } = await supabase.from('profiles').update({ username: trimmedHandle }).eq('id', user.id);
        if (updateError) {
          if (updateError.code === '23505') { setError('That username was just taken — try another.'); return; }
          throw updateError;
        }
        await setStorageItem(PROFILE_HANDLE_KEY, trimmedHandle);
      }
      if (fullName !== name) {
        await setStorageItem(PROFILE_USERNAME_KEY, fullName);
        syncProfileIdentity({ displayName: fullName });
      }
      // Kept on the phone at once (every avatar of you follows it), and uploaded so the rats you split with see it
      // too; without a connection it stays on this device.
      if (photo === null) {
        await setStorageItem(PROFILE_PHOTO_KEY, '');
        syncProfileIdentity({ photoUrl: null });
      } else if (photo) {
        await setStorageItem(PROFILE_PHOTO_KEY, photo.uri);
        const url = photo.base64 ? await uploadProfilePhoto(photo.base64) : null;
        syncProfileIdentity({ photoUrl: url ?? photo.uri });
      }
      mediumHaptic();
      onSaved(fullName, trimmedHandle);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <EditSheet visible onClose={onClose} title="Edit profile">
      <View style={s.photoWrap}>
        <ProfilePhotoButton photoUri={photoUri} size={84} onPress={(a) => { selectionHaptic(); setPhotoAnchor(a); setPickingPhoto(true); }} />
      </View>
      <View style={s.nameFields}>
        <View style={s.half}>
          <FieldLabel>FIRST NAME</FieldLabel>
          <Input value={first} onChangeText={(t) => { setFirst(t); setError(null); }} placeholder="First name" autoCorrect={false}
            style={!first.trim() && { borderColor: C.error }} />
          {!first.trim() && <FieldProblem text="Required" />}
        </View>
        <View style={s.half}>
          <FieldLabel>LAST NAME</FieldLabel>
          <Input value={last} onChangeText={(t) => { setLast(t); setError(null); }} placeholder="Last name" autoCorrect={false} />
        </View>
      </View>
      <View>
        <FieldLabel>USERNAME</FieldLabel>
        <Input value={handle} onChangeText={(t) => { setHandle(t.replace(/^@+/, '').replace(/\s/g, '')); setError(null); }}
          placeholder="username" autoCapitalize="none" autoCorrect={false} maxLength={20}
          onFocus={() => setHandleFocused(true)} onBlur={() => setHandleFocused(false)}
          style={handleBad && { borderColor: C.error }} />
        {handleShort ? <FieldProblem text="3-20 characters" /> : <UsernameHelper status={handleStatus} focused={handleFocused} />}
        {!ownHandle && !!savedHandle && <Text style={s.note}>Your code and link change with it.</Text>}
      </View>
      {error && <Text style={s.errorText}>{error}</Text>}
      <ModalButtons>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label={saving ? 'Saving...' : 'Save'}
          disabled={!canSave && !saving} onPress={saving || !canSave ? undefined : handleSave} />
      </ModalButtons>
      <PhotoSourceModal visible={pickingPhoto} anchor={photoAnchor} title="Profile photo" photoUri={photoUri} single
        onClose={() => setPickingPhoto(false)} onPicked={(p) => setPhoto(p)} onRemove={photoUri ? () => setPhoto(null) : undefined} />
    </EditSheet>
  );
}

const s = StyleSheet.create({
  photoWrap: { alignItems: 'center' },
  nameFields: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  half: { flex: 1 },
  note: { ...Type.cardDesc, color: C.textSub, marginTop: 6 },
  errorText: { color: C.errorText, ...Type.cardDesc },
});
