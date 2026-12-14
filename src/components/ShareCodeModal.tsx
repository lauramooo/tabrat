import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, CenteredModal, useShowCopied } from '@/components/design';
import { CopiedIcon, CopyIcon, SendIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { mediumHaptic } from '@/utils/haptics';
import { formatJoinCode } from '@/utils/joinCode';
import { hasShareSheet, shareText } from '@/utils/share';
import { Text } from '@/components/design/Text';

// Where an invite can go when the device has no share sheet of its own (some desktop browsers).
const SEND_WITH = [
  { label: 'Messages', url: (m: string) => `sms:?&body=${m}` },
  { label: 'WhatsApp', url: (m: string) => `https://wa.me/?text=${m}` },
  { label: 'Email', url: (m: string) => `mailto:?body=${m}` },
];

/** Sends text through the share sheet; without one, `ways` holds buttons for where to send it. */
export function useSendText() {
  const [pending, setPending] = useState<string | null>(null);
  const send = (message: string) => {
    mediumHaptic();
    if (Platform.OS === 'web' && !hasShareSheet()) { setPending(message); return; }
    shareText(message);
  };
  const ways = pending === null ? null : SEND_WITH.map((way) => (
    <Button key={way.label} variant="secondary" filled size="small" label={way.label}
      onPress={() => { mediumHaptic(); Linking.openURL(way.url(encodeURIComponent(pending))); }} />
  ));
  return { send, ways, reset: () => setPending(null) };
}

/** The tab code to join by, with a button that copies it — on every share pop-up. */
export function TabCodeRow({ code, large }: { code: string; /** Under a QR code: the words beside a big blue code, centred, the copy icon beside it. */ large?: boolean }) {
  const [copied, setCopied] = useState(false);
  const showCopied = useShowCopied();
  const copy = async () => {
    mediumHaptic();
    await Clipboard.setStringAsync(code);
    setCopied(true);
    showCopied();
    setTimeout(() => setCopied(false), 2000);
  };
  const icon = (size: number) => (copied ? <CopiedIcon color={C.text} size={size} /> : <CopyIcon color={C.text} size={size} />);
  if (large) {
    return (
      <PressBtn style={s.largeCode} onPress={copy} activeOpacity={0.6} hitSlop={12} accessibilityLabel="Copy tab code">
        <Text style={s.codeLabel}>TAB CODE</Text>
        <Text style={s.largeText}>{formatJoinCode(code)}</Text>
        {icon(20)}
      </PressBtn>
    );
  }
  return (
    <View style={s.codeRow}>
      <Text style={s.codeLabel}>TAB CODE</Text>
      <Text style={s.codeText}>{formatJoinCode(code)}</Text>
      <PressBtn onPress={copy} activeOpacity={0.6} hitSlop={12} accessibilityLabel="Copy tab code">
        {icon(16)}
      </PressBtn>
    </View>
  );
}

// The "share this invite" modal for trips and homes: the tab code, and a button that sends the
// tap-to-join link. Bills have these beside their receipt (BillShareModal).
export function ShareCodeModal({ visible, onClose, title, code, message }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  code: string | undefined;
  message: string;
}) {
  const { send, ways, reset } = useSendText();
  if (!code) return null;

  return (
    <CenteredModal visible={visible} onClose={() => { reset(); onClose(); }} title={<Text style={s.title}>{title}</Text>}>
      <View style={{ gap: 16 }}>
        <TabCodeRow code={code} />
        <View style={s.buttons}>
          {ways ?? <Button variant="primary" size="small" label="Share link" icon={<SendIcon color={C.text} size={13} />} onPress={() => send(message)} />}
        </View>
      </View>
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  largeCode: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  largeText: { ...Type.display, color: C.text, letterSpacing: 3 },
  codeLabel: { ...Type.fieldLabel, color: C.textDim },
  codeText: { flex: 1, ...Type.cardTitle, color: C.text, letterSpacing: 1, textAlign: 'right' },
});
