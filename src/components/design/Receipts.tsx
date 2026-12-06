import type { ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { HomeTypeIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt, type LedgerLine, type PersonReceipt, type Settlement } from '@/utils/calculator';
import { fmtDateShort } from '@/utils/date';
import type { SettlePayment } from '@/types';
import { BalanceChip, balanceChipLabel } from './BalanceChip';
import { Divider } from './Divider';
import { IconBadge } from './IconBadge';
import { ShareCardHeader } from './ShareImageModal';
import { receiptLineStyles, Statement, statementText } from './Statement';
import { Text } from './Text';

// The white receipts on a trip or home's Rats tab: everyone together, or one person's own.

// -- Per-person receipt ----------------------------------------------------------

export function ReceiptSection({ label }: { label: string }) {
  return <Text style={s.rSection}>{label}</Text>;
}

export type ReceiptLineData = { key?: string; name: string; sub?: string; amount: number; muted?: boolean; divide?: number };

/** The ÷n pill on an item shared between people, sitting just left of the amount. */
export function DivideBadge({ n }: { n: number }) {
  if (n < 2) return null;
  return (
    <View style={s.rDivideBadge}>
      <Text style={s.rDivideText}>÷{n}</Text>
    </View>
  );
}

/** A receipt's closing total, ruled off from the lines above it. */
export function ReceiptTotal({ label = 'Total', amount, currency }: { label?: string; amount: number; currency?: string }) {
  return (
    <>
      <Divider style={receiptLineStyles.divider} />
      <View style={[receiptLineStyles.row, s.rGroupTotal]}>
        <Text style={[receiptLineStyles.name, { flex: 1 }]}>{label}</Text>
        <Text style={s.rTotalAmt}>{fmt(amount, currency)}</Text>
      </View>
    </>
  );
}

/**
 * One printed line of a receipt — set exactly like a line of a trip or home statement
 * (`receiptLineStyles`): the name and its amount on one row, any detail in small grey type under.
 */
export function ReceiptLine({ name, sub, amount, currency, muted, divide }: ReceiptLineData & { currency?: string }) {
  const dim = muted && { color: C.textSub };
  return (
    <View style={receiptLineStyles.line}>
      <View style={receiptLineStyles.row}>
        <Text style={[receiptLineStyles.name, { flex: 1 }, dim]} numberOfLines={1}>{name}</Text>
        {!!divide && <DivideBadge n={divide} />}
        {/* A line that takes money off (a discount, or being treated) reads as a minus, not as a
            currency symbol in front of a negative number. */}
        <Text style={[receiptLineStyles.name, dim]}>
          {amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}
        </Text>
      </View>
      {!!sub && <Text style={receiptLineStyles.sub} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}

/** A run of receipt lines, ruled off from one another the way a statement's lines are. */
export function ReceiptLines({ lines, currency }: { lines: ReceiptLineData[]; currency?: string }) {
  return (
    <View>
      {lines.map((l, i) => (
        <View key={l.key ?? `${l.name}-${i}`}>
          {i > 0 && <Divider style={receiptLineStyles.divider} />}
          <ReceiptLine {...l} currency={currency} />
        </View>
      ))}
    </View>
  );
}

/**
 * The grey box that closes every receipt — what's left to settle, in bold. One component so a
 * bill's receipt and a trip or home's end the same way.
 */
export function ReceiptSettleBox({ lines, empty, currency }: {
  lines: { label: string; amount: number }[];
  /** Shown instead when there's nothing outstanding. */
  empty?: string;
  currency?: string;
}) {
  if (lines.length === 0 && !empty) return null;
  return (
    <View style={s.rSettleBox}>
      {lines.length === 0 && <Text style={s.rName}>{empty}</Text>}
      {lines.map((l) => (
        <View key={l.label} style={s.rLine}>
          <Text style={[s.rName, { flex: 1 }]} numberOfLines={1}>{l.label}</Text>
          <Text style={s.rTotalAmt}>{fmt(l.amount, currency)}</Text>
        </View>
      ))}
    </View>
  );
}

const paidByLabel = (paidBy: string[]) =>
  paidBy.length ? `Paid by ${paidBy.join(' & ')}` : 'No payer yet — not counted';

function lineSub(date: string | undefined, rest: string) {
  const d = date ? fmtDateShort(date) : '';
  return [d, rest].filter(Boolean).join(' · ');
}

// What they still owe overall (negative = they get money back), from the payments still to make.
const owedBalance = (r: PersonReceipt) => r.toSend.reduce((sum, t) => sum + t.amount, 0) - r.toReceive.reduce((sum, t) => sum + t.amount, 0);

export function PersonReceiptContent({ person, index, receipt: r, ledger, currency, title, subtitle, ...lineProps }: {
  person: string; index: number; receipt: PersonReceipt; ledger: LedgerLine[]; currency?: string; title: string; subtitle?: string;
} & Pick<ComponentProps<typeof Statement>, 'onPressLine' | 'canPressLine' | 'below'>) {
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={person} index={index} size={44} twoLetter />
        <ShareCardHeader title={person} subtitle={[title, subtitle].filter(Boolean).join(' · ')} />
      </View>

      <Statement ledger={ledger} balance={owedBalance(r)} currency={currency} {...lineProps} />

      <ReceiptSettleBox
        currency={currency}
        lines={[
          ...r.toSend.map((t) => ({ label: `${person} owes ${t.to}`, amount: t.amount })),
          ...r.toReceive.map((t) => ({ label: `${t.from} owes ${person}`, amount: t.amount })),
        ]}
      />
    </>
  );
}

export function personReceiptText(person: string, r: PersonReceipt, ledger: LedgerLine[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [`${person} — ${[title, subtitle].filter(Boolean).join(' · ')}`, '', statementText(ledger, owedBalance(r), currency), ''];
  for (const t of r.toSend) lines.push(`${person} owes ${t.to} ${fmt(t.amount, currency)}`);
  for (const t of r.toReceive) lines.push(`${t.from} owes ${person} ${fmt(t.amount, currency)}`);
  return lines.join('\n');
}

// -- Everyone summary --------------------------------------------------------------

/** The rats summary, laid out like one rat's receipt: the group's picture over the name, each rat's
 *  share, what they paid and where they stand, then every debt still open. */
export function EveryoneReceiptContent({ kind, photoUri, people, receipts, settlements, currency, title, subtitle }: {
  kind: 'Trip' | 'Home';
  /** The trip or home's cover photo; without one its type icon shows. */
  photoUri?: string | null;
  people: string[];
  receipts: Record<string, PersonReceipt>;
  settlements: Settlement[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  const shown = people.filter((p) => receipts[p]);
  const groupTotal = shown.reduce((sum, p) => sum + receipts[p].shareTotal, 0);
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <IconBadge size={64} bg={kind === 'Trip' ? C.tripBg : C.homeBg} photoUri={photoUri}>
          {kind === 'Trip' ? <TripTypeIcon color={C.tripFg} size={28} /> : <HomeTypeIcon color={C.homeFg} size={28} />}
        </IconBadge>
        <ShareCardHeader title={title} subtitle={subtitle} />
      </View>

      <View>
        {shown.map((p, i) => (
          <View key={p}>
            {i > 0 && <Divider style={s.rRule} />}
            <View style={s.rPerson}>
              <Avatar name={p} index={people.indexOf(p)} size={32} twoLetter />
              <View style={{ flex: 1 }}>
                <Text style={s.rName} numberOfLines={1}>{p}</Text>
                <Text style={s.rDetail} numberOfLines={1}>Share {fmt(receipts[p].shareTotal, currency)} · Paid {fmt(receipts[p].paidTotal, currency)}</Text>
              </View>
              <BalanceChip balance={receipts[p].balance} currency={currency} />
            </View>
          </View>
        ))}
        <Divider style={s.rRule} />
        <View style={[s.rLine, s.rGroupTotal]}>
          <Text style={[s.rName, { flex: 1 }]}>Group total</Text>
          <Text style={s.rAmt}>{fmt(groupTotal, currency)}</Text>
        </View>
      </View>

      <ReceiptSettleBox
        currency={currency}
        empty="Settled"
        lines={settlements.map((t) => ({ label: `${t.from} owes ${t.to}`, amount: t.amount }))}
      />
    </>
  );
}

export function everyoneReceiptText(people: string[], receipts: Record<string, PersonReceipt>, settlements: Settlement[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), ''];
  for (const p of people) {
    const r = receipts[p];
    if (r) lines.push(`${p}: share ${fmt(r.shareTotal, currency)}, paid ${fmt(r.paidTotal, currency)} — ${balanceChipLabel(r.balance, currency).toLowerCase()}`);
  }
  lines.push('');
  if (settlements.length === 0) lines.push('Settled');
  for (const t of settlements) lines.push(`${t.from} owes ${t.to} ${fmt(t.amount, currency)}`);
  return lines.join('\n');
}

// -- Who owes who ----------------------------------------------------------------

const paymentNote = (x: SettlePayment) => (x.confirmed === false ? 'waiting to confirm' : '');

/** What the dashboard's WHO OWES WHO shares: the debts still open, then the payments already made. */
export function SettleReceiptContent({ settlements, payments, currency, title, subtitle }: {
  settlements: Settlement[];
  /** Newest first. */
  payments: SettlePayment[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <>
      <ShareCardHeader title={title} subtitle={subtitle} />

      <ReceiptSection label="Who owes who" />
      {settlements.length === 0 && <Text style={s.rSub}>All settled up</Text>}
      {settlements.map((t) => (
        <ReceiptLine key={`${t.from}→${t.to}`} name={`${t.from} owes ${t.to}`} amount={t.amount} currency={currency} />
      ))}

      {payments.length > 0 && (
        <>
          <Divider style={s.rDivider} />
          <ReceiptSection label="Settled so far" />
          {payments.map((x) => (
            <ReceiptLine key={x.id} name={`${x.from} settled with ${x.to}`} sub={lineSub(x.date, paymentNote(x))} amount={x.amount} currency={currency} muted />
          ))}
        </>
      )}
    </>
  );
}

export function settleReceiptText(settlements: Settlement[], payments: SettlePayment[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), '', 'Who owes who'];
  if (settlements.length === 0) lines.push('  All settled up');
  for (const t of settlements) lines.push(`  ${t.from} owes ${t.to} ${fmt(t.amount, currency)}`);
  if (payments.length) {
    lines.push('', 'Settled so far');
    for (const x of payments) lines.push(`  ${x.from} settled with ${x.to} ${fmt(x.amount, currency)}${paymentNote(x) ? ` (${paymentNote(x)})` : ''}`);
  }
  return lines.join('\n');
}

const s = StyleSheet.create({
  rSection: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginTop: 8 },
  rLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rName: { ...Type.pillLabel, color: '#1a1a1a' },
  rSub: { ...Type.caption, color: C.textSub },
  rAmt: { ...Type.pillLabel, color: '#1a1a1a' },
  rDivider: { backgroundColor: '#eee', marginVertical: 4 },
  rDetail: { ...Type.caption, fontFamily: 'Poppins_400Regular', color: C.textDim },
  rRule: { backgroundColor: C.border },
  rPerson: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rGroupTotal: { paddingTop: 8 },
  rTotalAmt: { fontFamily: 'Poppins_900Black', fontSize: 16, color: '#1a1a1a' },
  rSettleBox: { backgroundColor: '#f4f4f4', borderRadius: 12, padding: 12, gap: 6, marginTop: 8 },
  rDivideBadge: { backgroundColor: C.border, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, flexShrink: 0 },
  rDivideText: { color: C.textSub, fontFamily: 'Poppins_500Medium', fontSize: 11 },
});
