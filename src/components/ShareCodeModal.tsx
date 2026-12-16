import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { AppInput, Button, CenteredModal, FieldLabel, useShowCopied } from '@/components/design';
import { CopiedIcon, CopyIcon, SendIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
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

/** The QR code in its white rounded card — the one size and look on a tab's invite and on My code. */
export const QR_SIZE = 200;
export const QR_CARD_WIDTH = QR_SIZE + 2 * Spacing.xl;
export function QrCard({ value, outlined }: { value: string; outlined?: boolean }) {
  return (
    <View style={[s.qrCard, outlined && s.qrOutlined]}>
      <QRCode value={value} size={QR_SIZE} color={C.text} backgroundColor={C.white} />
    </View>
  );
}

/** A read-only field with its label above and a copy icon inside; tapping it copies `value`. The one look for a code to copy (tab code, username). */
export function CopyField({ label, value, copyValue = value, accessibilityLabel }: { label: string; value: string; copyValue?: string; accessibilityLabel?: string }) {
  const [copied, setCopied] = useState(false);
  const showCopied = useShowCopied();
  const copy = async () => {
    mediumHaptic();
    await Clipboard.setStringAsync(copyValue);
    setCopied(true);
    showCopied();
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <View>
      <FieldLabel>{label}</FieldLabel>
      <PressBtn onPress={copy} activeOpacity={0.6} accessibilityLabel={accessibilityLabel ?? `Copy ${label.toLowerCase()}`}>
        <View pointerEvents="none">
          <AppInput value={value} editable={false} style={s.largeText}
            trailing={copied ? <CopiedIcon color={C.text} size={20} /> : <CopyIcon color={C.text} size={20} />} />
        </View>
      </PressBtn>
    </View>
  );
}

/** The tab code to join by, with a button that copies it — on every share pop-up. */
export function TabCodeRow({ code, large }: { code: string; /** Under a QR code: a card with the words over a big code, the copy icon at the right. */ large?: boolean }) {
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
  if (large) return <CopyField label="TAB CODE" value={formatJoinCode(code)} copyValue={code} accessibilityLabel="Copy tab code" />;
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
  qrCard: { backgroundColor: C.white, borderRadius: Radius.xl, padding: Spacing.xl },
  // Black stroke, kept inside the card's width so it still lines up with the code field under it.
  qrOutlined: { width: QR_CARD_WIDTH, borderWidth: 2, borderColor: C.text },
  title: { ...Type.h3, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  largeText: { color: C.text, fontFamily: 'Poppins_700Bold', letterSpacing: 3, textAlign: 'left' },
  codeLabel: { ...Type.fieldLabel, color: C.textDim },
  codeText: { flex: 1, ...Type.cardTitle, color: C.text, letterSpacing: 1, textAlign: 'right' },
});
