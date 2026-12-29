import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AccountRows, findAccountByHandle, useAccountSearch, useAddAccountAsking } from '@/components/AccountMatches';
import { Button, Dropdown, FooterBar, IconBadge, Input, KeyboardAwareScrollView, DROPDOWN_REVEAL, OrDivider } from '@/components/design';
import { OPTICAL_OFFSET_EM } from '@/components/design/AppInput';
import { Text } from '@/components/design/Text';
import { ScanIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { scanCodeFromPhoto } from '@/utils/scanFromPhoto';
import { parseJoinCode } from '@/utils/joinCode';
import { parseRatHandle } from '@/utils/ratLinks';

// Profile's "Scan code": scans another rat's code (or a tab's join link, which joins it), or adds them by
// typing their username.

// Add someone by typing their username (with or without the @) — under the scanner, for when they're
// not in the room. Matches show as you type; Enter adds the exact username straight away.
function AddByUsername() {
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{ added: string } | { notFound: string } | null>(null);
  // The @ is part of the field (as a payment app's handle), so only the name is typed: `search` is without it,
  // and the search asks for usernames only.
  const accounts = useAccountSearch(search ? `@${search}` : '', []);
  const asking = useAddAccountAsking();

  const added = (name: string) => { mediumHaptic(); setSearch(''); setResult({ added: name }); };
  const submit = async () => {
    const handle = search.trim();
    if (!handle) return;
    const account = await findAccountByHandle(handle);
    if (!account) { setResult({ notFound: handle }); return; }
    asking.add(account, added);
  };

  return (
    <View style={{ alignSelf: 'stretch' }}>
      <Input
        suggests
        outlined
        value={search}
        onChangeText={(v) => { setSearch(v.replace(/\s/g, '').replace(/^@+/, '')); setResult(null); }}
        onSubmitEditing={submit}
        returnKeyType="search"
        placeholder="username to find new rats"
        leading={<Text style={[s.prefix, !search && { color: C.textDim }]}>@</Text>}
        style={{ gap: 1 }}
        placeholderTextColor={C.textDim}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Dropdown mode="inline" visible={accounts.length > 0} position={{ top: 4 }} onClose={() => setSearch('')}>
        <AccountRows accounts={accounts} add={(a) => asking.add(a, added)} onPick={() => setSearch('')} />
      </Dropdown>
      {result && 'added' in result && <Text style={s.added}>{`Added ${result.added} to your rats.`}</Text>}
      {result && 'notFound' in result && <Text style={s.notFound}>{`No one has the username @${result.notFound}.`}</Text>}
      {asking.modal}
    </View>
  );
}

export function ScanCode() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [notRatCode, setNotRatCode] = useState(false);
  // The camera's square: as big as the room left for it, so the page fills Profile's height without empty space.
  const [slot, setSlot] = useState(0);
  const [noCodeInPhoto, setNoCodeInPhoto] = useState(false);
  // One scan per visit: the camera reports the same code many times a second.
  const handled = useRef(false);
  useFocusEffect(useCallback(() => { handled.current = false; }, []));

  const onScanned = (data: string) => {
    if (handled.current) return;
    setNoCodeInPhoto(false);
    // A tab's join link joins it (in place of this screen, so back doesn't scan it again).
    const code = parseJoinCode(data);
    if (code) {
      handled.current = true;
      mediumHaptic();
      router.replace({ pathname: '/join/[code]', params: { code } });
      return;
    }
    const handle = parseRatHandle(data);
    if (!handle) { setNotRatCode(true); return; }
    handled.current = true;
    mediumHaptic();
    router.push({ pathname: '/add/[handle]', params: { handle } });
  };
  // What went wrong with the last code, if anything.
  const problem = noCodeInPhoto ? 'No code found in that photo — try another.'
    : notRatCode ? "That isn't a Tab Rat code — try another." : null;
  // The same, from a photo in your library: works without the camera too.
  const fromPhoto = async () => {
    selectionHaptic();
    const data = await scanCodeFromPhoto();
    if (data === null) return;
    if (!data) { setNotRatCode(false); setNoCodeInPhoto(true); return; }
    onScanned(data);
  };

  return (
    <View style={{ flex: 1 }}>
    <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} contentContainerStyle={s.scanContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {/* My code's yellow card: the camera where the code is, the username search where the app's name is. */}
      <View style={s.scanCard}>
        {permission?.granted ? (
          <View style={s.cameraSlot} onLayout={(e) => { const { width, height } = e.nativeEvent.layout; setSlot(Math.min(width, height)); }}>
            {slot > 0 && (
              <View style={[s.cameraFrame, { width: slot, height: slot }]}>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={({ data }) => onScanned(data)}
                />
              </View>
            )}
          </View>
        ) : permission ? (
          <View style={s.permission}>
            <IconBadge size={72} bg={C.white}><ScanIcon size={32} color={C.text} /></IconBadge>
            <Text style={[s.body, { color: C.text }]}>Allow camera access to scan a rat&apos;s code.</Text>
            <Button variant="black" size="big" label="Allow camera" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : null}
        <OrDivider label="OR SEARCH USERNAME" dark />
        <AddByUsername />
      </View>
      {!!problem && <Text style={s.body}>{problem}</Text>}
    </KeyboardAwareScrollView>
    {/* Where My code's Share is: the same footer, so switching tabs keeps the button in place. */}
    {!!permission && (
      <FooterBar>
        <Button variant="secondary" size="big" label="Upload a photo" onPress={fromPhoto} />
      </FooterBar>
    )}
    </View>
  );
}

const s = StyleSheet.create({
  added: { ...Type.cardDesc, color: C.successText, marginTop: 8 },
  notFound: { ...Type.cardDesc, color: C.textSub, marginTop: 8 },
  // The field's fixed @, as a payment app's handle field draws it (PayPreferences' HandleInput).
  prefix: { ...Type.bodySmall, color: C.text, transform: [{ translateY: Math.round(Type.bodySmall.fontSize * OPTICAL_OFFSET_EM) }] },
  permission: { alignItems: 'center', gap: 16, paddingVertical: 24, alignSelf: 'stretch' },
  body: { ...Type.bodySmall, color: C.textSub, textAlign: 'center' },
  // Grows to the height it's given (Profile sets it to My code's), the camera taking what the rest leaves.
  scanContent: { flexGrow: 1, alignItems: 'center', paddingHorizontal: Spacing.screen, paddingVertical: Spacing.lg, gap: Spacing.lg },
  // My code's card (my-code.tsx codeCard): yellow, Radius.xl, Spacing.xl inside.
  scanCard: { flexGrow: 1, alignSelf: 'stretch', backgroundColor: C.yellow, borderRadius: Radius.xl, padding: Spacing.xl, gap: Spacing.lg },
  cameraSlot: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', minHeight: 200 },
  cameraFrame: { borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: C.card },
});
