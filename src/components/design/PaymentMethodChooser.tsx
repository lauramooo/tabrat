import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { CheckCircleIcon, CircleIcon, MoneyIcon, WalletPaidIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import type { ExtraCharge } from '@/types';
import { cardCharge, cardMethodName, fmt, paymentMethodOf, rateAndAmount } from '@/utils/calculator';
import { lightHaptic } from '@/utils/haptics';
import { Card } from './Card';
import { CenteredModal } from './CenteredModal';
import { IconBadge } from './IconBadge';
import { NoticeCard } from './NoticeCard';
import { Text } from './Text';

/**
 * Cash or card, on a bill whose receipt printed a separate total for each. Picking card counts
 * the surcharge between the two printed totals, so the bill — and everyone's share of it — adds
 * up to the figure they'll actually be charged. Nothing shows on a bill without one.
 *
 * It's asked outright, in a pop-up, as soon as a scan turns out to print two totals — the choice
 * changes every figure on every tab, so it isn't something to be noticed in passing. After that it
 * stays on the Items tab as a select inside its notice, so which way the bill is being read can be
 * seen and changed where the figures it governs are; it's not on the Split tab at all, since by
 * then it's settled and only in the way.
 */

// Cash and card keep one color each wherever they appear, so the row and the pop-up match.
const CASH = AVATAR_PALETTE[1];
const CARD = AVATAR_PALETTE[0];

function MethodRow({ method, label, amount, note, chosen, currency, onPress }: {
  method: 'cash' | 'card';
  /** What the receipt calls this way of paying — "Non-cash", "Credit", "Card". */
  label: string;
  amount: number; note: string; chosen: boolean;
  currency?: string; onPress: () => void;
}) {
  const palette = method === 'cash' ? CASH : CARD;
  const Icon = method === 'cash' ? MoneyIcon : WalletPaidIcon;
  return (
    // The way it's set keeps its stroke rather than only flashing one on press — the same stroke
    // the row draws when touched, left standing, so the choice reads at a glance.
    <Card onPress={onPress} pressBorderColor={palette.bg} style={chosen && { borderColor: palette.bg }}>
      <IconBadge bg={palette.bg}>
        <Icon size={16} color={palette.text} />
      </IconBadge>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{label}</Text>
        <Text style={s.rowNote}>{note}</Text>
      </View>
      <Text style={s.rowTitle}>{fmt(amount, currency)}</Text>
      {chosen && <CheckCircleIcon size={16} color={C.text} filled fillColor={C.yellow} />}
    </Card>
  );
}

/**
 * Every way the receipt prints a total for, each with what the bill comes to that way — the whole
 * choice, laid out. Anything written around these rows is the same sentence twice, so there's
 * nothing else to either the pop-up or the block on the page.
 */
export function PaymentMethodRows({ charges, baseTotal, currency, onPick, style }: {
  charges: ExtraCharge[];
  /** The bill total paying cash — i.e. with the card surcharge left out. */
  baseTotal: number;
  currency?: string;
  onPick: (method: 'cash' | 'card') => void;
  style?: StyleProp<ViewStyle>;
}) {
  const card = cardCharge(charges);
  if (!card) return null;
  const method = paymentMethodOf(charges);
  const pick = (m: 'cash' | 'card') => { lightHaptic(); onPick(m); };
  return (
    <View style={[{ gap: 10 }, style]}>
      <MethodRow method="cash" label="Cash" amount={baseTotal} currency={currency} chosen={method === 'cash'}
        note="No surcharge" onPress={() => pick('cash')} />
      {/* The receipt's own word for the surcharge — "non-cash", "CC fee" — is the wrong half of
          the sentence here: the row already says Card, so the note says what paying by card adds,
          both ways over, the way every other charge on this bill is quoted. */}
      <MethodRow method="card" label={cardMethodName(card)} amount={baseTotal + card.amount} currency={currency}
        chosen={method === 'card'} note={`+${rateAndAmount(card.amount, baseTotal, currency)}`}
        onPress={() => pick('card')} />
    </View>
  );
}

/** The question itself, put outright as soon as a scan turns out to print two totals. */
export function PaymentMethodModal({ visible, charges, baseTotal, currency, onPick, onClose }: {
  visible: boolean;
  charges: ExtraCharge[];
  /** The bill total paying cash — i.e. with the card surcharge left out. */
  baseTotal: number;
  currency?: string;
  onPick: (method: 'cash' | 'card') => void;
  onClose: () => void;
}) {
  if (!cardCharge(charges)) return null;
  return (
    <CenteredModal visible={visible} onClose={onClose} title={<Text style={s.title}>How are you paying?</Text>}>
      <PaymentMethodRows charges={charges} baseTotal={baseTotal} currency={currency}
        onPick={(m) => { onPick(m); onClose(); }} />
    </CenteredModal>
  );
}

/**
 * The choice standing open at the top of the bill: a line for each total the receipt printed, the
 * set one checked. It sits over the line items because it changes every figure under it — a bill
 * read as cash and a bill read as card are two different bills, and which one you're looking at
 * shouldn't have to be remembered from a line of text further down.
 *
 * `ask` also puts it as a pop-up straight away (the bill's choice hasn't been made yet), since a
 * fresh scan's figures are being read before anyone scrolls; `onAsked` says it's been put,
 * answered or not, so it isn't asked twice. Nothing shows on a bill that printed one total.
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
  if (!card) return null;
  const method = paymentMethodOf(charges);
  // Waving the pop-up away leaves the bill as it stands (cash until they say otherwise), and
  // counts as having been asked — the select on the page is there to change it.
  const close = () => { onAsked?.(); };
  const pick = (m: 'cash' | 'card') => { lightHaptic(); onChange(m); };

  // The same notice as the service charge over it — both are the restaurant's decision about what
  // this bill comes to — with the choice it's about carried underneath: one line per way of
  // paying, each with what the bill comes to that way. By the time the bill is being read this is
  // a setting to glance at, not a question; the pop-up that opened on the scan is where the two
  // totals get laid out side by side and explained.
  const cardName = cardMethodName(card);
  // 23, not 18: the wallet's artboard is 19×14, so it needs the extra to stand as tall as the
  // megaphone in the notice above it (17×16 at 18). See NoticeCard's icon slot. Outlined in the
  // page's own black like every other icon, with the card in the hand filled in the notice's blue
  // — the same way the megaphone over it is filled in its notice's yellow.
  const icon = <WalletPaidIcon size={23} color={C.text} filled fillColor={C.homeBg} />;
  return (
    <>
      <NoticeCard
        style={style}
        tone="blue"
        icon={icon}
        text="This receipt prints two totals — how are you paying?"
        below={
          // Both totals as the receipt printed them, in its own words, with the surcharge carried
          // on the one that's higher — so the figures on screen can be read straight off the
          // paper, in the units the paper uses. A select rather than two chips: the two are one
          // either/or question, and stacked lines leave room for each total and its uplift in
          // full, which a pill the width of its label never had.
          <View>
            <MethodOption label="Cash" amount={baseTotal} currency={currency}
              chosen={method === 'cash'} onPress={() => pick('cash')} />
            <MethodOption label={cardName} amount={baseTotal + card.amount} currency={currency}
              note={`+${fmt(card.amount, currency)}`} chosen={method === 'card'} onPress={() => pick('card')} />
          </View>
        }
      />
      <PaymentMethodModal visible={!!ask} charges={charges} baseTotal={baseTotal} currency={currency}
        onPick={onChange} onClose={close} />
    </>
  );
}

/**
 * One way of paying in the notice's select: the app's checkmark-in-a-circle against the one in
 * force, an empty circle against the other — the same filled-yellow check that marks the live
 * option in every dropdown, so what's set here reads the way it does everywhere else. Only the
 * one in force is bold, and the figure sits straight after the label rather than out at the right
 * edge: the two are read as one phrase — "cash, £42" — not as a column of totals to compare.
 */
function MethodOption({ label, amount, note, chosen, currency, onPress }: {
  label: string; amount: number; note?: string; chosen: boolean;
  currency?: string; onPress: () => void;
}) {
  const text = chosen ? s.optionOn : s.optionOff;
  return (
    <PressBtn style={s.option} onPress={onPress}>
      {chosen
        ? <CheckCircleIcon size={16} color={C.text} filled fillColor={C.yellow} />
        : <CircleIcon size={16} color={C.textDim} />}
      <Text style={text}>{label}</Text>
      <Text style={text}>{fmt(amount, currency)}</Text>
      {/* What paying this way adds, after the total it's already in — the figure comes first
          because it's what the bill comes to; the uplift only explains it. */}
      {!!note && <Text style={s.rowNote}>{note}</Text>}
    </PressBtn>
  );
}

const s = StyleSheet.create({
  // A line of the select in the notice: the check, the way of paying, what it comes to. No fill
  // or stroke of its own — the notice it sits in is already a box, and a box inside a box is one
  // too many — and the two lines sit close, since they're one question rather than two rows.
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs + 2, minHeight: 26 },
  // Bold against the option in force, the same size unbolded against the other — so the text
  // doesn't shift along the line as the choice changes.
  optionOn: { ...Type.cardTitle, color: C.text },
  optionOff: { ...Type.cardDesc, color: C.text },
  title: { ...Type.h3, color: C.text },
  // The pop-up's cards: the label and the figure carry the same weight.
  rowTitle: { ...Type.cardTitle, color: C.text },
  // The same muted line as a line item's modifiers and a person row's subtitle.
  rowNote: { ...Type.caption, color: C.textDim },
});
