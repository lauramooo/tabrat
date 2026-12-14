import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, HELPER_GAP, ChevronSize, NextChevron, CircleIconButton, CurrencyField, DROPDOWN_REVEAL, FieldLabel, Input, KeyboardAwareScrollView } from '@/components/design';
import { CheckCircleIcon, CloseCircleIcon, HangingTailArt, HANGING_TAIL, PEEKING_RAT, PeekingRatArt } from '@/components/FigmaIcons';
import { PayPreferencesFields, usePayPreferences } from '@/components/PayPreferences';
import { PhotoSourceModal } from '@/components/PhotoSourceModal';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { PROFILE_HANDLE_KEY, PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, setStorageItem } from '@/app/settings';
import { uploadProfilePhoto } from '@/lib/accountPhotos';
import { supabase } from '@/lib/supabase';
import { useSplitStore } from '@/store/useSplitStore';
import { errorMessage } from '@/utils/errors';
import { HANDLE_PATTERN } from '@/utils/ratLinks';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// The rat hanging over the name field. The image is 623×467; the field's top edge goes at y=405,
// so everything below that (the paws) hangs over the field.
const RAT_W = 190;
const RAT_H = RAT_W * PEEKING_RAT.h / PEEKING_RAT.w;
const RAT_ABOVE = RAT_H * 405 / 467;
// The rat's tail hanging from under the currency field, on the right under the rat: drawn at the
// rat's scale (the image is 158×476). A striped version, assets/images/onboarding-tail-striped.png,
// is kept for later; it sat 1pt lower than this one to line up. The top is tucked TAIL_TUCK up
// behind the field.
const TAIL_W = RAT_W * HANGING_TAIL.w / PEEKING_RAT.w;
const TAIL_H = TAIL_W * HANGING_TAIL.h / HANGING_TAIL.w;
const TAIL_TUCK = 6;
// The space between one field and the next label — and between the photo and the name's label,
// so the photo sits like one more field in the column.
const FIELD_GAP = Spacing.lg;
// From the subtitle to the first thing under it (the photo, or page two's first question).
const BELOW_SUBTITLE = 56;

// Shown once, right after a session first exists, whenever the signed-in account has no username
// yet (see the `needsOnboarding` check in _layout.tsx) — covers both a brand-new signup and an
// existing account that never finished this step. Two pages: the profile (name and a unique
// username are required), then pay preferences (optional). Nothing is saved until the second page's
// Continue, so backing out part-way leaves the account as it was.
//
// `preview` (TEMPORARY, from the Home screen's onboarding button): nothing is saved and back from
// the first page closes instead of signing out; `previewPage` / `onPreviewPage` let the preview's
// back/forward buttons drive the page.
export function OnboardingScreen({ onComplete, preview, previewPage, onPreviewPage }: {
  onComplete: () => void; preview?: boolean; previewPage?: 0 | 1; onPreviewPage?: (page: 0 | 1) => void;
}) {
  const setDefaultCurrency = useSplitStore((s) => s.setDefaultCurrency);

  const [ownPage, setOwnPage] = useState<0 | 1>(0);
  // In the preview the page is driven from outside, so the temporary back/forward buttons stay in step.
  const page = preview && previewPage !== undefined ? previewPage : ownPage;
  const setPage = preview && onPreviewPage ? onPreviewPage : setOwnPage;
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);
  const pay = usePayPreferences();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Whether the username is free, checked as it's typed (once it's long enough). `null` until then.
  const handleStatus = useUsernameStatus(handle.trim());
  const handleBad = handleStatus === 'taken' || handleStatus === 'invalid';
  const [handleFocused, setHandleFocused] = useState(false);
  // Set by Next with a required field left empty: those fields go red until they're filled in.
  const [triedNext, setTriedNext] = useState(false);
  const nameMissing = triedNext && !name.trim();
  const handleShort = triedNext && handle.trim().length < 3;

  // Not a pushed screen, so the first page has nowhere in navigation history to go "back" to —
  // it signs out and drops back to AuthGate instead, the only sensible exit from a blocking step.
  const handleBack = () => {
    selectionHaptic();
    setError(null);
    if (page === 1) { setPage(0); return; }
    if (preview) { onComplete(); return; }
    supabase.auth.signOut();
  };

  // Page one only checks the username is free; it's claimed when the whole thing is saved.
  const handleNext = async () => {
    const trimmedHandle = handle.trim();
    setTriedNext(true);
    // Each problem is shown on its own field.
    if (!name.trim() || !HANDLE_PATTERN.test(trimmedHandle) || handleStatus === 'taken') return;
    setError(null);
    if (preview) { lightHaptic(); setPage(1); return; }
    setLoading(true);
    try {
      const { data: available, error: checkError } = await supabase.rpc('is_username_available', { check_username: trimmedHandle });
      if (checkError) throw checkError;
      if (!available) return; // the field's own check shows it
      lightHaptic();
      setPage(1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // `skip` (Skip for now): saves the profile but none of page two.
  const handleFinish = async (skip = false) => {
    setError(null);
    if (preview) { mediumHaptic(); onComplete(); return; }
    const trimmedName = name.trim();
    const trimmedHandle = handle.trim();
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Not signed in.');

      // Uploaded so the rats you split with see it too; if that fails it stays on this device.
      const photoUrl = photoUri && photoBase64 ? (await uploadProfilePhoto(photoBase64)) ?? photoUri : photoUri;

      const { error: updateError } = await supabase.from('profiles').update({
        display_name: trimmedName,
        username: trimmedHandle,
        photo_url: photoUrl,
        default_currency: currency,
      }).eq('id', user.id);

      if (updateError) {
        // Someone claimed the same username between page one's check and now — the unique index
        // is the real guarantee. Back to the page the field is on.
        if (updateError.code === '23505') { setPage(0); setError('That username was just taken — try another.'); return; }
        throw updateError;
      }

      await setStorageItem(PROFILE_USERNAME_KEY, trimmedName);
      await setStorageItem(PROFILE_HANDLE_KEY, trimmedHandle);
      if (photoUri) await setStorageItem(PROFILE_PHOTO_KEY, photoUri);
      if (!skip) await pay.save();
      setDefaultCurrency(currency);

      mediumHaptic();
      onComplete();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.flex}>
        {/* Stays put while the page scrolls under it: back on the left, the progress bar centered
            across the top. The two sides share the width equally so the bar stays centered. */}
        <View style={s.topRow}>
          <View style={s.topSide}>
            <CircleIconButton variant="back" size={ChevronSize.large} color={C.primary} onPress={handleBack} />
          </View>
          <ProgressBar count={2} current={page} />
          <View style={s.topSide} />
        </View>

        <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          {/* The title and subtitle run the full width between the margins, like the button below. */}
          <Text style={s.title}>{page === 0 ? 'Set up your profile' : 'Add your pay preferences'}</Text>
          <Text style={s.subtitle}>
            {page === 0 ? 'You can change any of this later in Settings.' : 'So your rats can pay you back faster.'}
          </Text>

          {/* The photo and the fields run the full width between the margins. */}
          <View style={s.fields}>
            {page === 0 ? (
              <>
                <View style={s.photoWrap}>
                  <ProfilePhotoButton photoUri={photoUri} size={84} onPress={() => { selectionHaptic(); setPhotoSheetVisible(true); }} />
                </View>

                {/* The photo is on the left, so the rat (on the right) sits beside it, not under it. */}
                <View style={{ gap: 6, marginTop: FIELD_GAP }}>
                  <FieldLabel style={{ marginBottom: 0 }}>NAME</FieldLabel>
                  <View>
                    <Input value={name} onChangeText={(t) => { setName(t); setError(null); }} placeholder="Your name" autoCorrect={false}
                      style={nameMissing && { borderColor: C.error }} />
                    <View style={s.rat} pointerEvents="none">
                      <PeekingRatArt width={RAT_W} color={C.text} fillColor={C.bg} />
                    </View>
                  </View>
                  {nameMissing && <FieldProblem text="Required" />}
                </View>

                <View style={{ gap: 6, marginTop: FIELD_GAP }}>
                  <FieldLabel style={{ marginBottom: 0 }}>USERNAME</FieldLabel>
                  <Input
                    value={handle}
                    onChangeText={(t) => { setHandle(t.replace(/\s/g, '')); setError(null); }}
                    placeholder="username"
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={20}
                    onFocus={() => setHandleFocused(true)}
                    onBlur={() => setHandleFocused(false)}
                    style={(handleBad || handleShort) && { borderColor: C.error }}
                  />
                  {handleShort
                    ? <FieldProblem text={handle.trim() ? '3-20 characters' : 'Required'} />
                    : <UsernameHelper status={handleStatus} focused={handleFocused} />}
                </View>

                <View style={{ gap: 6, marginTop: FIELD_GAP }}>
                  <FieldLabel style={{ marginBottom: 0 }}>PRIMARY CURRENCY</FieldLabel>
                  {/* One currency here: picking another swaps it rather than adding a second. The tail
                      comes first so the field draws over its top. */}
                  <View style={{ marginBottom: TAIL_H - TAIL_TUCK }}>
                    <View style={[s.tail, { right: Spacing.xl }]} pointerEvents="none">
                      <HangingTailArt width={TAIL_W} color={C.text} />
                    </View>
                    <CurrencyField single selected={[currency]} onToggle={(code) => { lightHaptic(); setCurrency(code); }} />
                  </View>
                </View>
              </>
            ) : (
              <PayPreferencesFields prefs={pay} marginTop={BELOW_SUBTITLE} />
            )}

          </View>

          {error && <Text style={s.errorText}>{error}</Text>}
        </KeyboardAwareScrollView>

        <View style={s.footer}>
          <Button variant="black" size="big" iconRight
            label={loading ? 'Please wait...' : page === 0 ? 'Next' : 'Done'}
            onPress={loading ? undefined : page === 0 ? handleNext : () => handleFinish()}
            icon={loading ? undefined : (pressed: boolean) => <NextChevron pressed={pressed} />} />
          {/* Page two: saves the profile and none of the pay preferences. */}
          {/* On page one it's there but unseen, so Next sits exactly where Done does. */}
          <View style={page === 0 && s.skipHidden} pointerEvents={page === 0 ? 'none' : 'auto'}>
            <Button variant="tertiary" size="small" label="Skip"
              onPress={loading ? undefined : () => { selectionHaptic(); handleFinish(true); }} />
          </View>
        </View>
      </View>

      <PhotoSourceModal visible={photoSheetVisible} title="Profile photo" onClose={() => setPhotoSheetVisible(false)}
        onPicked={(p) => { setPhotoUri(p.uri); setPhotoBase64(p.base64); }}
        onRemove={photoUri ? () => { setPhotoUri(null); setPhotoBase64(null); } : undefined} />
    </SafeAreaView>
  );
}

type UsernameStatus = null | 'checking' | 'available' | 'taken' | 'invalid' | 'unknown';

/**
 * Checks the username against everyone else's as it's typed, a moment after typing stops (the
 * `is_username_available` RPC — the unique index on profiles is still the final word at save).
 * `null` while it's shorter than the minimum.
 */
function useUsernameStatus(handle: string): UsernameStatus {
  // The last answer, kept with the username it was for, so an answer for an older one never shows.
  const [result, setResult] = useState<{ handle: string; status: 'available' | 'taken' | 'unknown' } | null>(null);
  const valid = handle.length >= 3 && HANDLE_PATTERN.test(handle);
  useEffect(() => {
    if (!valid) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('is_username_available', { check_username: handle });
      if (!stale) setResult({ handle, status: error ? 'unknown' : data ? 'available' : 'taken' });
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [handle, valid]);
  if (handle.length < 3) return null;
  if (!valid) return 'invalid';
  return result?.handle === handle ? result.status : 'checking';
}

/** A red line under a field that needs fixing, with the red X. */
function FieldProblem({ text }: { text: string }) {
  return (
    <View style={s.helper}>
      <CloseCircleIcon size={ChevronSize.small} color={C.text} filled fillColor={C.error} />
      <Text style={[s.helperText, { color: C.error }]}>{text}</Text>
    </View>
  );
}

/** The line under the username field: the length rule while it's being typed in, then whether it's free. */
function UsernameHelper({ status, focused }: { status: UsernameStatus; focused: boolean }) {
  if (status === 'available') {
    return (
      <View style={s.helper}>
        <CheckCircleIcon size={ChevronSize.small} color={C.text} filled fillColor={C.successBg} />
        <Text style={[s.helperText, { color: C.success }]}>Username available</Text>
      </View>
    );
  }
  if (status === 'taken' || status === 'invalid') {
    return <FieldProblem text={status === 'taken' ? 'Username not available' : 'Letters, numbers and underscores only'} />;
  }
  if (status !== 'checking' && !focused) return null;
  return (
    <View style={s.helper}>
      <Text style={s.helperText}>{status === 'checking' ? 'Checking availability…' : '3-20 characters'}</Text>
    </View>
  );
}

/** How far through sign-up this is: one segment per page, black up to the current one. */
function ProgressBar({ count, current }: { count: number; current: number }) {
  return (
    <View style={s.progress}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[s.progressSeg, i <= current && s.progressSegOn]} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  // The app-wide screen margin; the fields run the full width between it.
  content: { paddingHorizontal: Spacing.screen, paddingTop: 0, paddingBottom: 24 },
  fields: { width: '100%' },

  topRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.screen, paddingTop: 24, paddingBottom: Spacing.sm, backgroundColor: C.bg },
  topSide: { flex: 1, alignItems: 'flex-start' },
  progress: { flexDirection: 'row', gap: Spacing.sm },
  progressSeg: { width: 56, height: 6, borderRadius: 3, backgroundColor: C.border },
  progressSegOn: { backgroundColor: C.text },

  title: { ...Type.display, fontSize: 48, lineHeight: 54, color: C.text, marginTop: Spacing.xxl },
  subtitle: { ...Type.body, color: C.textSub, marginTop: Spacing.md },

  // The field's wrapper already puts 6 between its children; this tops it up to the app's one helper distance.
  helper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginTop: HELPER_GAP - 6 },
  helperText: { ...Type.cardDesc, color: C.textSub },

  // In front of the name field, so its paws hang over the field's top edge rather than under its fill
  // (a text field can draw above a sibling that comes after it unless told otherwise).
  rat: { position: 'absolute', right: Spacing.sm, top: -RAT_ABOVE, zIndex: 1, elevation: 1 },
  tail: { position: 'absolute', top: InputMetrics.height - TAIL_TUCK },

  photoWrap: { alignSelf: 'flex-start', marginTop: BELOW_SUBTITLE },

  errorText: { color: C.error, fontSize: 13, fontFamily: 'Poppins_400Regular', marginTop: 12 },

  skipHidden: { opacity: 0 },
  footer: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.sm, paddingBottom: Spacing.xxl, gap: Spacing.xs },
});
