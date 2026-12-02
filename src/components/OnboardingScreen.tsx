import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, CenteredModal, CircleIconButton, Divider, FieldLabel, Input, KeyboardAwareScrollView } from '@/components/design';
import { CheckCircleIcon, MoneyIcon } from '@/components/FigmaIcons';
import { PhotoSourceModal } from '@/components/PhotoSourceModal';
import { PressBtn } from '@/components/PressBtn';
import { ProfilePhotoButton } from '@/components/ProfilePhotoButton';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { CURRENCIES, PROFILE_HANDLE_KEY, PROFILE_PHOTO_KEY, PROFILE_USERNAME_KEY, setStorageItem } from '@/app/settings';
import { uploadProfilePhoto } from '@/lib/accountPhotos';
import { supabase } from '@/lib/supabase';
import { useSplitStore } from '@/store/useSplitStore';
import { errorMessage } from '@/utils/errors';
import { HANDLE_PATTERN } from '@/utils/ratLinks';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';


// Shown once, right after a session first exists, whenever the signed-in account has no username
// yet (see the `needsOnboarding` check in _layout.tsx) — covers both a brand-new signup and an
// existing account that never finished this step. There's no way to skip past it: name, a unique
// username, and a currency are all required before `onComplete` unblocks the rest of the app.
export function OnboardingScreen({ onComplete }: { onComplete: () => void }) {
  const setDefaultCurrency = useSplitStore((s) => s.setDefaultCurrency);

  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [currency, setCurrency] = useState('USD');
  const [currencyPickerVisible, setCurrencyPickerVisible] = useState(false);
  const [photoSheetVisible, setPhotoSheetVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Not a pushed screen, so there's nowhere in navigation history to go "back" to — this signs
  // out and drops back to AuthGate instead, which is the only sensible exit from a blocking step.
  const handleBack = () => {
    selectionHaptic();
    supabase.auth.signOut();
  };

  const canContinue = name.trim().length > 0 && HANDLE_PATTERN.test(handle.trim());

  const handleContinue = async () => {
    const trimmedName = name.trim();
    const trimmedHandle = handle.trim();
    if (!trimmedName) { setError('Enter your name.'); return; }
    if (!HANDLE_PATTERN.test(trimmedHandle)) {
      setError('Username must be 3-20 characters — letters, numbers, and underscores only.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { data: available, error: checkError } = await supabase.rpc('is_username_available', { check_username: trimmedHandle });
      if (checkError) throw checkError;
      if (!available) { setError('That username is already taken.'); setLoading(false); return; }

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
        // Defense-in-depth against a race with someone else claiming the same username between
        // the availability check above and this write — the unique index is the real guarantee.
        if (updateError.code === '23505') { setError('That username is already taken.'); setLoading(false); return; }
        throw updateError;
      }

      await setStorageItem(PROFILE_USERNAME_KEY, trimmedName);
      await setStorageItem(PROFILE_HANDLE_KEY, trimmedHandle);
      if (photoUri) await setStorageItem(PROFILE_PHOTO_KEY, photoUri);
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
        <KeyboardAwareScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <View style={s.headerRow}>
            <CircleIconButton variant="back" size={28} color={C.primary} onPress={handleBack} />
            <Text style={s.title}>Set up your profile</Text>
          </View>
          <Text style={s.subtitle}>You can change any of this later in Settings.</Text>

          <View style={s.photoWrap}>
            <ProfilePhotoButton photoUri={photoUri} size={84} onPress={() => { selectionHaptic(); setPhotoSheetVisible(true); }} />
          </View>

          <View style={{ gap: 6, marginTop: 24 }}>
            <FieldLabel style={{ marginBottom: 0 }}>NAME</FieldLabel>
            <Input value={name} onChangeText={(t) => { setName(t); setError(null); }} placeholder="Your name" autoCorrect={false} />
            <Text style={s.hint}>This is how your name shows on tabs, trips, and homes.</Text>
          </View>

          <View style={{ gap: 6, marginTop: 16 }}>
            <FieldLabel style={{ marginBottom: 0 }}>USERNAME</FieldLabel>
            <Input
              value={handle}
              onChangeText={(t) => { setHandle(t.replace(/\s/g, '')); setError(null); }}
              placeholder="username"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={s.hint}>3-20 characters — letters, numbers, and underscores. Used later for adding rats.</Text>
          </View>

          <View style={{ gap: 6, marginTop: 16 }}>
            <FieldLabel style={{ marginBottom: 0 }}>CURRENCY</FieldLabel>
            <PressBtn style={s.currencyRow} onPress={() => { selectionHaptic(); setCurrencyPickerVisible(true); }} activeOpacity={0.7}>
              <MoneyIcon size={14} color={C.textSub} />
              <Text style={s.currencyRowText}>{CURRENCIES.find((c) => c.code === currency)?.name ?? currency} ({currency})</Text>
            </PressBtn>
          </View>

          {error && <Text style={s.errorText}>{error}</Text>}

          <Button
            variant="primary"
            size="big"
            label={loading ? 'Please wait...' : 'Continue'}
            onPress={handleContinue}
            disabled={loading || !canContinue}
            style={{ marginTop: 24 }}
          />
        </KeyboardAwareScrollView>
      </View>

      <PhotoSourceModal visible={photoSheetVisible} title="Profile photo" onClose={() => setPhotoSheetVisible(false)}
        onPicked={(p) => { setPhotoUri(p.uri); setPhotoBase64(p.base64); }}
        onRemove={photoUri ? () => { setPhotoUri(null); setPhotoBase64(null); } : undefined} />

      {/* Currency picker — same list/pattern as the Account screen's currency picker */}
      <CenteredModal visible={currencyPickerVisible} onClose={() => setCurrencyPickerVisible(false)} padding={0} showClose={false}>
        <View>
          <View style={s.currencyHeader}>
            <Text style={s.currencyHeaderTitle}>Currency</Text>
            <CircleIconButton variant="close" size={20} color={C.text} onPress={() => setCurrencyPickerVisible(false)} />
          </View>
          <ScrollView style={{ maxHeight: 400 }} showsVerticalScrollIndicator={false}>
            {CURRENCIES.map((c, i) => (
              <View key={c.code}>
                {i > 0 && <Divider />}
                <PressBtn
                  style={[s.currencyPickerRow, currency === c.code && s.currencyPickerRowActive]}
                  onPress={() => { lightHaptic(); setCurrency(c.code); setCurrencyPickerVisible(false); }}
                  activeOpacity={0.7}
                >
                  <Text style={s.currencySymbol}>{c.symbol}</Text>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                    <Text style={s.currencyCode}>{c.code}</Text>
                    <Text style={s.currencyName} numberOfLines={1}>{c.name}</Text>
                  </View>
                  {currency === c.code && <CheckCircleIcon size={15} color={C.text} filled fillColor={C.yellow} />}
                </PressBtn>
              </View>
            ))}
          </ScrollView>
        </View>
      </CenteredModal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  // paddingHorizontal matches trip/expenses.tsx's own body content padding (its `section` style)
  // exactly, so the back button — which has no separate native header to sit in here — lines up
  // with the same left edge as everything else on the screen, not an approximated inset.
  content: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24 },

  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: 'Poppins_900Black', fontSize: 20, color: C.text },
  subtitle: { ...Type.cardDesc, color: C.textSub, marginTop: 4, marginLeft: 36 },

  photoWrap: { alignSelf: 'center', marginTop: 24 },

  hint: { ...Type.cardDesc, color: C.textDim, marginTop: 2 },

  currencyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card,
    borderRadius: 14, height: 48, paddingHorizontal: 14,
  },
  currencyRowText: { ...Type.labelMedium, color: C.text },

  errorText: { color: C.error, fontSize: 13, fontFamily: 'Poppins_400Regular', marginTop: 12 },


  currencyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  currencyHeaderTitle: { fontFamily: 'Poppins_900Black', fontSize: 20, color: C.text, lineHeight: 24 },
  currencyPickerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 13 },
  currencyPickerRowActive: { backgroundColor: C.primaryDim },
  currencySymbol: { width: 36, ...Type.pillLabel, color: C.primary, textAlign: 'center' },
  currencyCode: { ...Type.pillLabel, color: C.text },
  currencyName: { flex: 1, ...Type.cardDesc, color: C.textSub },
});
