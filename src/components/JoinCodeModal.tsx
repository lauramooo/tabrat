import { useState } from 'react';
import { View } from 'react-native';
import { StyleSheet } from 'react-native';
import { Button, CenteredModal, FieldLabel, Input } from '@/components/design';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { errorMessage } from '@/utils/errors';
import { mediumHaptic } from '@/utils/haptics';
import { useRedeemJoinCode } from '@/utils/useRedeemJoinCode';
import { Text } from '@/components/design/Text';

// Redeems a trip/home/bill share code and jumps straight to what was joined. The "+" FAB sheet shows
// the form inline (compact); the modal below wraps it for the Tabs page's empty state, so there's one
// join flow, not two.
export function JoinCodeForm({ onDone, compact }: { onDone: () => void; compact?: boolean }) {
  const redeem = useRedeemJoinCode();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleJoin = async () => {
    if (!code.trim() || loading) return;
    setError(null);
    setLoading(true);
    try {
      await redeem(code);
      mediumHaptic();
      setCode('');
      onDone();
    } catch (e) {
      setError(errorMessage(e, 'Invalid tab code'));
    } finally {
      setLoading(false);
    }
  };

  const input = (
    <Input
      value={code}
      onChangeText={(t) => { setCode(t.replace(/\D/g, '')); setError(null); }}
      placeholder="123456"
      keyboardType="number-pad"
      autoCorrect={false}
      maxLength={6}
      onSubmitEditing={handleJoin}
      returnKeyType="done"
    />
  );
  const button = (
    <Button
      variant="primary" size="small"
      label={loading ? 'Joining…' : 'Join'}
      onPress={handleJoin}
      disabled={loading || !code.trim()}
      style={!compact && { alignSelf: 'flex-end' }}
    />
  );

  return (
    <View style={{ gap: compact ? 8 : 14 }}>
      <View style={{ gap: 6 }}>
        <FieldLabel style={{ marginBottom: 0 }}>{compact ? 'JOIN WITH A TAB CODE' : 'TAB CODE'}</FieldLabel>
        {compact ? (
          <View style={s.inlineRow}>
            <View style={{ flex: 1 }}>{input}</View>
            {button}
          </View>
        ) : input}
      </View>
      {!!error && <Text style={s.errorText}>{error}</Text>}
      {!compact && button}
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
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  errorText: { ...Type.cardDesc, color: C.error },
});
