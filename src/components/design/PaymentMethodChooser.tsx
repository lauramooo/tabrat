import { useState } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { CheckCircleIcon, MoneyIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import type { ExtraCharge } from '@/types';
import { cardCharge, fmt, paymentMethodOf } from '@/utils/calculator';
import { lightHaptic } from '@/utils/haptics';
import { Card } from './Card';
import { CenteredModal } from './CenteredModal';
import { IconBadge } from './IconBadge';
import { FieldLabel } from './SectionLabel';
import { Text } from './Text';

/**
 * Cash or card, on a bill whose receipt printed a separate total for each. Picking card counts
 * the surcharge between the two printed totals, so the bill — and everyone's share of it — adds
 * up to the figure they'll actually be charged. Nothing shows on a bill without one.
 *
 * It's asked outright, in a pop-up, as soon as the bill turns out to print two totals — the
 * choice changes every figure on every tab, so it isn't something to be noticed in passing. After
 * that the row below shows which way it's set and opens the pop-up again to change it. Shown on
 * both the Review step and the Split step, since the choice often isn't made until the card is
 * already out.
 */

// Cash and card keep one color each wherever they appear, so the row and the pop-up match.
const CASH = AVATAR_PALETTE[1];
const CARD = AVATAR_PALETTE[0];

function MethodRow({ method, amount, note, chosen, currency, onPress }: {
  method: 'cash' | 'card'; amount: number; note: string; chosen: boolean;
  currency?: string; onPress: () => void;
}) {
  const palette = method === 'cash' ? CASH : CARD;
  const Icon = method === 'cash' ? MoneyIcon : WalletPaidIcon;
  return (
    <Card onPress={onPress} pressBorderColor={palette.bg}>
      <IconBadge bg={palette.bg}>
        <Icon size={16} color={palette.text} />
      </IconBadge>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{method === 'cash' ? 'Cash' : 'Card'}</Text>
        <Text style={s.rowNote}>{note}</Text>
      </View>
      <Text style={s.rowAmount}>{fmt(amount, currency)}</Text>
      {chosen && <CheckCircleIcon size={16} color={C.text} filled fillColor={C.yellow} />}
    </Card>
  );
}

/** The question itself: each way to pay, what the bill comes to that way, and the gap between them. */
export function PaymentMethodModal({ visible, charges, baseTotal, currency, onPick, onClose }: {
  visible: boolean;
  charges: ExtraCharge[];
  /** The bill total paying cash — i.e. with the card surcharge left out. */
  baseTotal: number;
  currency?: string;
  onPick: (method: 'cash' | 'card') => void;
  onClose: () => void;
}) {
  const card = cardCharge(charges);
  if (!card) return null;
  const method = paymentMethodOf(charges);
  const pick = (m: 'cash' | 'card') => { lightHaptic(); onPick(m); onClose(); };

  return (
    <CenteredModal visible={visible} onClose={onClose} title={<Text style={s.title}>How are you paying?</Text>}>
      <Text style={s.body}>
        This receipt prints a total for each — paying by card costs {fmt(card.amount, currency)} more.
      </Text>
      <View style={{ gap: 10 }}>
        <MethodRow method="cash" amount={baseTotal} currency={currency} chosen={method === 'cash'}
          note={`${card.name} left off`} onPress={() => pick('cash')} />
        <MethodRow method="card" amount={baseTotal + card.amount} currency={currency} chosen={method === 'card'}
          note={`${card.name} of ${fmt(card.amount, currency)} added`} onPress={() => pick('card')} />
      </View>
      <Text style={s.note}>
        {method === 'card'
          ? `${card.name} is split like the rest of the bill.`
          : 'Everyone splits the cash total.'}
      </Text>
    </CenteredModal>
  );
}

/**
 * The standing row: which way the open bill is being paid and what that comes to, and the pop-up
 * that asks. `ask` puts the question straight away (the bill's choice hasn't been made yet);
 * `onAsked` says it's been put, answered or not, so it isn't asked twice.
 */
export function PaymentMethodChooser({ charges, baseTotal, currency, ask, onChange, onAsked, style }: {
  charges: ExtraCharge[];
  /** The bill total paying cash — i.e. with the card surcharge left out. */
  baseTotal: number;
  currency?: string;
  /** Open the pop-up as soon as there's a choice to make. */
  ask?: boolean;
  onChange: (method: 'cash' | 'card') => void;
  onAsked?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const card = cardCharge(charges);
  // Up on its own while the question is still outstanding, and whenever the row is tapped.
  const [opened, setOpened] = useState(false);
  const open = opened || (!!card && !!ask);

  if (!card) return null;
  const method = paymentMethodOf(charges);
  // Waving the pop-up away leaves the bill as it stands (cash until they say otherwise), and
  // counts as having been asked — the row is there to change it.
  const close = () => { setOpened(false); onAsked?.(); };

  return (
    <View style={style}>
      <FieldLabel>Paying with</FieldLabel>
      <MethodRow
        method={method}
        amount={method === 'card' ? baseTotal + card.amount : baseTotal}
        currency={currency}
        chosen={false}
        note={method === 'card'
          ? `${card.name} of ${fmt(card.amount, currency)} added`
          : `${fmt(card.amount, currency)} less than paying by card`}
        onPress={() => { lightHaptic(); setOpened(true); }}
      />
      <PaymentMethodModal visible={open} charges={charges} baseTotal={baseTotal} currency={currency}
        onPick={onChange} onClose={close} />
    </View>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  body: { ...Type.body, color: C.textSub },
  rowTitle: { ...Type.cardTitle, color: C.text },
  rowNote: { ...Type.cardDesc, color: C.textSub },
  rowAmount: { ...Type.cardTitle, color: C.text },
  note: { ...Type.caption, color: C.textSub },
});
