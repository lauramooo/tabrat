import { useState } from 'react';
import { View } from 'react-native';
import { StyleSheet } from 'react-native';
import { Button, CenteredModal, FieldLabel, Input } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { previewByCode, type JoinPreview } from '@/lib/sync';
import { useRedeemJoinCode } from '@/utils/useRedeemJoinCode';
import { Text } from '@/components/design/Text';

export const JOIN_CODE_LENGTH = 6;

/**
 * A tab code being typed and redeemed: it jumps straight to what was joined, then calls `onDone`.
 * The + menu's Join a tab pill and the Tabs page's pop-up below both use it, so there's one join flow.
 * `clearOnError`: a code that doesn't work is wiped from the field, ready for another.
 * `confirm`: a code that works doesn't join at once — `found` says what it opens, and `accept` joins or
 * `cancel` backs out (the caller shows the question).
 */
export function useJoinCode(onDone: () => void, { clearOnError = false, confirm = false } = {}) {
  const redeem = useRedeemJoinCode();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<(JoinPreview & { code: string }) | null>(null);

  // Only a code the server says is wrong is "Invalid code"; a request that never got an answer (offline, the
  // lookup missing on the server) says so instead of blaming a code that may be fine.
  const fail = (e: unknown) => {
    setError(/invalid/i.test(errorMessage(e, '')) ? 'Invalid code' : "Couldn't check the code");
    if (clearOnError) setCode('');
  };
  const redeemNow = async (value: string) => {
    await redeem(value);
    mediumHaptic();
    setCode('');
    setFound(null);
    onDone();
  };

  const join = async (value = code) => {
    if (!value.trim() || loading) return;
    setError(null);
    setLoading(true);
    try {
      if (confirm) setFound({ ...(await previewByCode(value.trim())), code: value.trim() });
      else await redeemNow(value);
    } catch (e) {
      fail(e);
    } finally {
      setLoading(false);
    }
  };
  const accept = async () => {
    if (!found || loading) return;
    setLoading(true);
    try {
      await redeemNow(found.code);
    } catch (e) {
      setFound(null);
      fail(e);
    } finally {
      setLoading(false);
    }
  };
  const cancel = () => { setFound(null); setCode(''); };
  // Digits only; a mistyped code's error clears as soon as it's changed.
  const onChangeText = (t: string) => { setCode(t.replace(/\D/g, '')); setError(null); };

  return { code, onChangeText, error, loading, join, found, accept, cancel };
}

export function JoinCodeForm({ onDone }: { onDone: () => void }) {
  const { code, onChangeText, error, loading, join } = useJoinCode(onDone);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <FieldLabel style={{ marginBottom: 0 }}>TAB CODE</FieldLabel>
        <Input
          value={code}
          onChangeText={onChangeText}
          placeholder="123456"
          keyboardType="number-pad"
          autoCorrect={false}
          maxLength={JOIN_CODE_LENGTH}
          onSubmitEditing={() => join()}
          returnKeyType="done"
        />
      </View>
      {!!error && <Text style={s.errorText}>{error}</Text>}
      <Button
        variant="primary" size="small"
        label={loading ? 'Joining…' : 'Join'}
        onPress={() => join()}
        disabled={loading || !code.trim()}
        style={{ alignSelf: 'flex-end' }}
      />
    </View>
  );
}

export function JoinCodeModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <CenteredModal visible={visible} onClose={onClose} title={<Text style={s.title}>Join with tab code</Text>}>
      <JoinCodeForm onDone={onClose} />
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  errorText: { ...Type.cardDesc, color: C.errorText },
});
