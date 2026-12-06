import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { findAccountByHandle, useAddAccountAsking, type AccountMatch } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { mediumHaptic } from '@/utils/haptics';
import { useMyHandle } from '@/utils/sortPeople';

// Opened by a rat's QR code or add-me link (tabrat://add/<username>, or the https link via
// +native-intent, or the My code screen's scanner): adds them as a real rat straight away — first
// asking whether they're one of your guest rats, if you have any — and shows who you just added.
export default function AddRatScreen() {
  const { handle = '' } = useLocalSearchParams<{ handle: string }>();
  const router = useRouter();
  const asking = useAddAccountAsking();
  const myHandle = useMyHandle();

  const isMe = !!myHandle && myHandle.toLowerCase() === handle.toLowerCase();
  const goToRats = () => router.replace('/rats' as any);

  // Looks them up and adds them once, on arrival — remembering whether they were already a rat.
  // `addedAs` is the rat's name once added (a guest's own name, if they were linked to one).
  const [found, setFound] = useState<{ handle: string; account: AccountMatch | null; wasAlreadyAdded: boolean } | null>(null);
  const [addedAs, setAddedAs] = useState<string | null>(null);
  const add = (a: AccountMatch) => asking.add(a, (name) => { mediumHaptic(); setAddedAs(name); });
  useEffect(() => {
    if (isMe) return;
    let cancelled = false;
    findAccountByHandle(handle).then((account) => {
      if (cancelled) return;
      const wasAlreadyAdded = !!account && useSplitStore.getState().friends.some((f) => f.userId === account.id);
      setAddedAs(null);
      if (account && !wasAlreadyAdded) add(account);
      setFound({ handle, account, wasAlreadyAdded });
    });
    return () => { cancelled = true; };
  }, [handle, isMe]);
  const account = found?.handle === handle ? found.account : undefined;
  const wasAlreadyAdded = !!found?.wasAlreadyAdded;
  const status = wasAlreadyAdded ? 'Already one of your rats.'
    : !addedAs ? null
    : addedAs.toLowerCase() === account?.displayName.toLowerCase() ? 'Added to your rats!'
    : `Linked to your rat ${addedAs}.`;

  let body: React.ReactNode;
  if (isMe) {
    body = (
      <>
        <Text style={s.title}>That&apos;s you!</Text>
        <Text style={s.body}>Share this code with friends so they can add you.</Text>
        <Button variant="primary" size="big" label="Done" onPress={() => router.back()} style={s.button} />
      </>
    );
  } else if (account === undefined) {
    body = <Text style={s.body}>Looking up @{handle}…</Text>;
  } else if (account === null) {
    body = (
      <>
        <Text style={s.title}>Rat not found</Text>
        <Text style={s.body}>{`No one has the username @${handle}. Check the spelling, or ask them to share their code again.`}</Text>
        <Button variant="primary" size="big" label="Go to rats" onPress={goToRats} style={s.button} />
      </>
    );
  } else {
    body = (
      <>
        <Avatar name={account.displayName} index={0} size={96} fontSize={36} photoUri={account.photoUrl} />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text style={s.title}>{account.displayName}</Text>
          <Text style={s.handle}>@{account.username}</Text>
        </View>
        {status
          ? <Text style={s.body}>{status}</Text>
          : <Button variant="primary" size="big" label="Add to my rats" onPress={() => add(account)} style={s.button} />}
        <Button variant="primary" size="big" label="See my rats" onPress={goToRats} style={s.button} />
        <Button variant="secondary" size="big" label="Done" onPress={() => router.replace('/')} style={s.button} />
      </>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={['bottom']}>
      <Stack.Screen options={{ title: '' }} />
      <View style={s.center}>{body}</View>
      {asking.modal}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  title: { ...Type.h3, color: C.text, textAlign: 'center' },
  handle: { ...Type.cardDesc, color: C.textSub },
  body: { ...Type.bodySmall, color: C.textSub, textAlign: 'center' },
  button: { alignSelf: 'stretch' },
});
