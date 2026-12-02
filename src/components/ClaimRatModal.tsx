import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Button, Card, CenteredModal } from '@/components/design';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { mediumHaptic } from '@/utils/haptics';
import { Text } from '@/components/design/Text';

// "Which rat is you?" — shown once on a trip/home right after joining it with a code (the join flow
// opens it with `claim=1`), when the person who added you did so as a guest rather than picking your
// account. Picking a name links it to your account; skipped entirely if you're already linked.
export function ClaimRatModal({ kind, id, names, links }: {
  kind: 'trip' | 'home';
  id: string;
  names: string[];
  links?: Record<string, string>;
}) {
  const { claim } = useLocalSearchParams<{ claim?: string }>();
  const claimPerson = useSplitStore((s) => s.claimPerson);
  const [dismissed, setDismissed] = useState(false);

  const me = syncUserId;
  const alreadyLinked = !!me && Object.values(links ?? {}).includes(me);
  const guests = names.filter((n) => !links?.[n]);
  const visible = claim === '1' && !dismissed && !!me && !alreadyLinked && guests.length > 0;

  const pick = (name: string) => {
    if (!me) return;
    mediumHaptic();
    claimPerson(kind, id, name, me);
    setDismissed(true);
  };

  return (
    <CenteredModal visible={visible} onClose={() => setDismissed(true)} title={<Text style={s.title}>Which rat is you?</Text>}>
      <Text style={s.desc}>Pick your name so what you owe and paid matches up with your account.</Text>
      <View style={{ gap: 8, marginTop: 14 }}>
        {guests.map((name, i) => (
          <Card key={name} onPress={() => pick(name)} pressBorderColor={AVATAR_PALETTE[i % AVATAR_PALETTE.length].bg}>
            <Avatar name={name} index={i} size={36} />
            <Text style={s.name} numberOfLines={1}>{name}</Text>
          </Card>
        ))}
      </View>
      <Button variant="secondary" size="small" label="I'm not on the list" onPress={() => setDismissed(true)} style={{ marginTop: 16, alignSelf: 'flex-end' }} />
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h2, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub },
  name: { ...Type.cardTitle, color: C.text, flex: 1 },
});
