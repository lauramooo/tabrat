import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Button, CenteredModal, Input } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';

const MAX_LENGTH = 5000;
const MESSAGE_HEIGHT = 140;

/**
 * "Contact us", from the Account tab: ideas, bugs and questions all typed in here, without leaving
 * the app. The `contact` Edge Function keeps each one and emails it to us, with the sender's email
 * to reply to.
 */
export function ContactModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    onClose();
    // What was typed stays if the box is closed unsent; once sent it starts fresh next time.
    if (sent) { setSent(false); setMessage(''); }
    setError(null);
  };

  const send = async () => {
    if (!message.trim()) return;
    setSending(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('contact', { body: { message: message.trim() } });
      if (fnError) throw fnError;
      if (data?.error) throw new Error(data.error);
      mediumHaptic();
      setSent(true);
    } catch (e) {
      setError(errorMessage(e, 'Couldn’t send that. Check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <CenteredModal visible={visible} onClose={close} title={<Text style={s.title}>{sent ? 'Thanks!' : 'Contact us'}</Text>}>
      {sent ? (
        <>
          <Text style={s.body}>{"We got your message, and we'll reply to your email if it needs an answer."}</Text>
          <Button variant="primary" size="small" label="Done" onPress={close} />
        </>
      ) : (
        <>
          <Text style={s.body}>Got an idea, found a bug, or have a question? Tell us here.</Text>
          <Input value={message} onChangeText={(t) => { setMessage(t); setError(null); }}
            placeholder="Write your message" multiline maxLength={MAX_LENGTH} returnKeyType="default"
            style={s.message} />
          {error && <Text style={s.error}>{error}</Text>}
          <Button variant="primary" size="small" label={sending ? 'Sending...' : 'Send'}
            disabled={!message.trim()} onPress={sending ? undefined : send} style={s.send} />
        </>
      )}
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  body: { ...Type.bodySmall, color: C.textSub },
  message: { height: MESSAGE_HEIGHT, paddingTop: Spacing.md, paddingBottom: Spacing.md, textAlignVertical: 'top' },
  error: { ...Type.cardDesc, color: C.error },
  send: { alignSelf: 'flex-end' },
});
