import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountRows, findAccountByHandle, useAccountSearch, useAddAccountAsking } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import { Button, Card, Dropdown, FieldLabel, IconBadge, Input, KeyboardAwareScrollView, DROPDOWN_REVEAL, CopiedToastHost, useShowCopied } from '@/components/design';
import { CopiedIcon, CopyIcon, ScanIcon, SendIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { parseJoinCode } from '@/utils/joinCode';
import { addRatLink, parseRatHandle } from '@/utils/ratLinks';
import { useMyName } from '@/utils/sortPeople';
import { useInviteRats } from '@/utils/useInviteRats';
import { Text } from '@/components/design/Text';

type View_ = 'code' | 'scan';
const QR_SIZE = 200;

// "My code", from the top right of the Account page (like WhatsApp's): your QR code, which adds you
// as a rat when scanned (by this screen's scanner or the iPhone Camera), with your username above it
// (tap to copy) and your invite link below (tap to share). "Scan or add" scans another rat's code (or a tab's join
// link, which joins it), or adds them by typing their username.
export default function MyCodeScreen() {
  const [view, setView] = useState<View_>('code');
  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <CopiedToastHost>
        <Stack.Screen options={{ title: 'My code', headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />
        <View style={s.chips}>
          <Button variant="filter" size="small" active={view === 'code'} label="My code"
            onPress={() => { selectionHaptic(); setView('code'); }} />
          <Button variant="filter" size="small" active={view === 'scan'} label="Scan or add"
            onPress={() => { selectionHaptic(); setView('scan'); }} />
        </View>
        {view === 'code' ? <MyCode /> : <ScanCode />}
      </CopiedToastHost>
    </SafeAreaView>
  );
}

// Text with a copy icon beside it; the icon turns into a check for a moment once copied.
function CopyableText({ text, copyValue, numberOfLines }: { text: string; copyValue: string; numberOfLines?: number }) {
  const [copied, setCopied] = useState(false);
  const showCopied = useShowCopied();
  const copy = async () => {
    selectionHaptic();
    await Clipboard.setStringAsync(copyValue);
    setCopied(true);
    showCopied();
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <PressBtn style={s.copyRow} onPress={copy} activeOpacity={0.7} hitSlop={8}>
      <Text style={s.copyText} numberOfLines={numberOfLines}>{text}</Text>
      {copied ? <CopiedIcon size={15} color={C.success} /> : <CopyIcon size={15} color={C.textSub} />}
    </PressBtn>
  );
}

function MyCode() {
  const myName = useMyName();
  const { handle, invite } = useInviteRats();
  const link = handle ? addRatLink(handle) : '';

  return (
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <Card row={false} padding={24} radius={Radius.lg} style={s.codeCard}>
        <Avatar name={myName} index={0} size={56} fontSize={22} />
        <View style={{ alignItems: 'center' }}>
          <Text style={s.name}>{myName || 'You'}</Text>
          {!!handle && <CopyableText text={`@${handle}`} copyValue={`@${handle}`} />}
        </View>
        {handle ? (
          <>
            <View style={s.qrWrap}>
              <QRCode value={link} size={QR_SIZE} color={C.text} backgroundColor={C.bg} />
            </View>
            {/* The invite link — tapped to send it from the share sheet. */}
            <PressBtn style={s.linkRow} onPress={() => { selectionHaptic(); invite(); }} activeOpacity={0.7} hitSlop={8}>
              <Text style={s.copyText} numberOfLines={1}>{link.replace(/^https:\/\//, '')}</Text>
              <SendIcon size={15} color={C.textSub} />
            </PressBtn>
          </>
        ) : (
          <Text style={s.hint}>Set a username to get your code.</Text>
        )}
      </Card>
    </ScrollView>
  );
}

// Add someone by typing their username (with or without the @) — under the scanner, for when they're
// not in the room. Matches show as you type; Enter adds the exact username straight away.
function AddByUsername() {
  const [search, setSearch] = useState('');
  const [result, setResult] = useState<{ added: string } | { notFound: string } | null>(null);
  const accounts = useAccountSearch(search, []);
  const asking = useAddAccountAsking();

  const added = (name: string) => { mediumHaptic(); setSearch(''); setResult({ added: name }); };
  const submit = async () => {
    const handle = search.trim().replace(/^@/, '');
    if (!handle) return;
    const account = await findAccountByHandle(handle);
    if (!account) { setResult({ notFound: handle }); return; }
    asking.add(account, added);
  };

  return (
    <View style={{ alignSelf: 'stretch' }}>
      <FieldLabel>OR ADD BY USERNAME</FieldLabel>
      <Input
        suggests
        value={search}
        onChangeText={(v) => { setSearch(v); setResult(null); }}
        onSubmitEditing={submit}
        returnKeyType="search"
        placeholder="@username to find new rats"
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

function ScanCode() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [notRatCode, setNotRatCode] = useState(false);
  // One scan per visit: the camera reports the same code many times a second.
  const handled = useRef(false);
  useFocusEffect(useCallback(() => { handled.current = false; }, []));

  return (
    <KeyboardAwareScrollView revealBelow={DROPDOWN_REVEAL} contentContainerStyle={s.scanContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      {permission?.granted ? (
        <>
          <View style={s.cameraFrame}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (handled.current) return;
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
              }}
            />
          </View>
          <Text style={s.body}>{notRatCode ? "That isn't a Tab Rat code — try another." : "Point at a rat's code to add them, or a tab's to join it."}</Text>
        </>
      ) : permission ? (
        <View style={s.permission}>
          <IconBadge size={72} bg={C.card}><ScanIcon size={32} color={C.textSub} /></IconBadge>
          <Text style={s.body}>Allow camera access to scan a rat&apos;s code.</Text>
          <Button variant="primary" size="big" label="Allow camera" onPress={requestPermission} style={{ alignSelf: 'stretch' }} />
        </View>
      ) : null}
      <AddByUsername />
    </KeyboardAwareScrollView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  chips: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingHorizontal: Spacing.screen, paddingTop: 4, paddingBottom: 8 },
  content: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingBottom: 40 },
  codeCard: { alignItems: 'center', gap: 12 },
  name: { ...Type.h2, color: C.text },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  copyText: { ...Type.cardDesc, color: C.textSub, flexShrink: 1 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  qrWrap: { padding: 12, backgroundColor: C.bg, borderRadius: Radius.sm },
  hint: { ...Type.cardDesc, color: C.textDim, textAlign: 'center' },
  added: { ...Type.cardDesc, color: C.success, marginTop: 8 },
  notFound: { ...Type.cardDesc, color: C.textSub, marginTop: 8 },
  permission: { alignItems: 'center', gap: 16, paddingVertical: 24, alignSelf: 'stretch' },
  body: { ...Type.bodySmall, color: C.textSub, textAlign: 'center' },
  scanContent: { alignItems: 'center', paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingBottom: 40, gap: 16 },
  cameraFrame: { width: '100%', maxWidth: 320, aspectRatio: 1, borderRadius: Radius.lg, overflow: 'hidden', backgroundColor: C.card },
});
