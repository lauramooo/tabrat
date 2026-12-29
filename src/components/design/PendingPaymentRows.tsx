import { useState } from 'react';
import { useNickname } from '@/utils/nicknames';
import { StyleSheet, View } from 'react-native';
import { ProgressIcon } from '@/components/FigmaIcons';
import { CheckMark } from '@/components/design/CircleButtons';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import type { SettlePayment } from '@/types';
import { fmt } from '@/utils/calculator';
import { sameName } from '@/utils/sortPeople';
import { Button } from './Button';
import { Card } from './Card';
import { CenteredModal } from './CenteredModal';
import { DebtBubbles } from './DebtBubbles';
import { Text } from './Text';

/**
 * Payments the payer marked that are waiting for the person being paid to confirm, listed at the
 * top of WHO OWES WHO. The person being paid taps to confirm it was received (or say it wasn't);
 * the payer can take theirs back; everyone else just sees it's waiting. Shared by trip/[id].tsx and
 * home/[id].tsx.
 */
export function PendingPaymentRows({ payments, people, myName, currency, onConfirm, onReject }: {
  payments: SettlePayment[];
  /** Everyone in the trip/home, in avatar-color order. */
  people: string[];
  myName: string;
  currency?: string;
  onConfirm: (id: string) => void;
  /** "Not received" from the person being paid, or the payer taking it back. */
  onReject: (id: string) => void;
}) {
  const [open, setOpen] = useState<SettlePayment | null>(null);
  const isMe = (name: string) => !!myName && sameName(name, myName);
  const nick = useNickname();
  const label = (name: string) => (isMe(name) ? 'you' : nick(name));

  return (
    <>
      {payments.map((p) => {
        const avatarIdx = Math.max(people.indexOf(p.from), 0);
        const canAct = isMe(p.to) || isMe(p.from);
        return (
          <Card key={p.id}
            onPress={canAct ? () => setOpen(p) : undefined}
            pressBorderColor={AVATAR_PALETTE[avatarIdx % AVATAR_PALETTE.length].bg}>
            <DebtBubbles from={p.from} to={p.to} people={people} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.title} numberOfLines={1}>{isMe(p.from) ? 'You' : nick(p.from)} settled with {label(p.to)}</Text>
              <Text style={[s.desc, isMe(p.to) && s.action]} numberOfLines={1}>
                {isMe(p.to) ? 'Confirm it’s settled' : `Waiting for ${label(p.to)} to confirm`}
              </Text>
            </View>
            <View style={s.amountRow}>
              <ProgressIcon color={C.textSub} size={12} />
              <Text style={s.amount}>{fmt(p.amount, currency)}</Text>
            </View>
          </Card>
        );
      })}

      {open && (
        <CenteredModal visible onClose={() => setOpen(null)}
          title={<Text style={s.modalTitle}>{isMe(open.to) ? 'Settled?' : 'Take it back?'}</Text>}>
          <Text style={s.body}>
            {isMe(open.to)
              ? `${open.from} marked ${fmt(open.amount, currency)} as settled with you. Confirm if you got it.`
              : `${open.to} hasn't confirmed your ${fmt(open.amount, currency)} yet. Taking it back puts it back in who owes who.`}
          </Text>
          <View style={s.buttons}>
            <Button variant="secondary" size="small" label={isMe(open.to) ? 'Not settled' : 'Take back'}
              onPress={() => { onReject(open.id); setOpen(null); }} />
            {isMe(open.to) && (
              <Button variant="primary" size="small" label="Confirm settled" icon={<CheckMark selected={false} color={C.text} />}
                onPress={() => { onConfirm(open.id); setOpen(null); }} />
            )}
          </View>
        </CenteredModal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  title: { ...Type.pillLabel, color: C.text },
  amount: { ...Type.cardTitle, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub },
  action: { color: C.successText },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalTitle: { ...Type.h3, color: C.text },
  body: { ...Type.cardDesc, color: C.textSub },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4, justifyContent: 'flex-end' },
});
