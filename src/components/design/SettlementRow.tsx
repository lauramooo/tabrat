import { StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { useRef } from 'react';
import { ActionPill } from '@/components/ActionPill';
import { Avatar } from '@/components/Avatar';
import { CheckCircleIcon } from '@/components/FigmaIcons';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt } from '@/utils/calculator';
import { Card } from './Card';
import { Text } from './Text';

type Line = { name: string; amount: number };

/**
 * One person's "who owes who" card, in the Feed-card shape: their name, one plain line saying who
 * it's with, and the amount labeled "owes" or "gets back". Everything else lives in the pay modal — tap to
 * open it; when they owe, swipe to mark all of it fully paid.
 * One canonical version (trip/[id].tsx is the reference) so every screen with a settlement
 * list looks and behaves the same.
 */
export function SettlementRow({ person, outgoing, incoming, avatarIdx, myName, currency, onPress, onMarkPaid, onSwipeOpen }: {
  person: string;
  /** Who they still pay. */
  outgoing: Line[];
  /** Who still pays them. */
  incoming: Line[];
  avatarIdx: number;
  myName: string;
  currency?: string;
  onPress: () => void;
  onMarkPaid: () => void;
  onSwipeOpen: (ref: Swipeable) => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const names = (lines: Line[]) => lines.map((l) => (l.name === myName ? 'me' : l.name)).join(', ');
  const owes = outgoing.reduce((sum, p) => sum + p.amount, 0);
  const getsBack = incoming.reduce((sum, p) => sum + p.amount, 0);
  const [verb, status, amount] = owes > 0.005
    ? ['owes', `to ${names(outgoing)}`, owes]
    : getsBack > 0.005
      ? ['gets back', `from ${names(incoming)}`, getsBack]
      : ['', 'All square', 0];

  const card = (
    <Card onPress={onPress} pressBorderColor={AVATAR_PALETTE[avatarIdx % AVATAR_PALETTE.length].bg}>
      <Avatar name={person} index={avatarIdx} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.title} numberOfLines={1}>{person}{person === myName ? ' (me)' : ''}</Text>
        <Text style={s.desc} numberOfLines={1}>{status}</Text>
      </View>
      {amount > 0 && (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.verb}>{verb}</Text>
          <Text style={s.title}>{fmt(amount, currency)}</Text>
        </View>
      )}
    </Card>
  );

  if (outgoing.length === 0) return card;
  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={(progress) => (
        <ActionPill progress={progress} iconNode={(c) => <CheckCircleIcon color={c} size={15} />} label="Paid" color={C.billBg}
          onPress={() => { swipeRef.current?.close(); onMarkPaid(); }} />
      )}
      overshootRight={false} friction={2} rightThreshold={40}
      onSwipeableOpen={() => { if (swipeRef.current) onSwipeOpen(swipeRef.current); }}
    >
      {card}
    </Swipeable>
  );
}

const s = StyleSheet.create({
  title: { ...Type.cardTitle, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub },
  verb: { ...Type.caption, color: C.textSub },
});
