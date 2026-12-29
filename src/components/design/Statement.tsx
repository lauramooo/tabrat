import { StyleSheet, View } from 'react-native';

import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt, type LedgerLine } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { balanceChipLabel } from './BalanceChip';
import { Divider } from './Divider';
import { Text } from './Text';

// One person's statement, bank-statement style — shared by the person pop-up's Expenses tab and
// their receipt on the Rats tab, so the two always read the same. Their share of an expense is a
// charge (positive); a bill they paid for others and a payment they make are negative. The running
// balance under each amount is what they owe — negative means they're owed. Payments (money
// actually changing hands) read green when received and red when made.

const DOTS = '.'.repeat(120);

/** The dots that run from a name to its amount. Laid out far wider than the space and cut off by the box around them: a Text that is itself too narrow ends in an ellipsis however it's told to clip. */
export function LeaderDots() {
  return (
    <View style={s.leaderBox} pointerEvents="none">
      <Text style={s.leader} aria-hidden>{DOTS}</Text>
    </View>
  );
}

const signed = (n: number, currency?: string) => (n < -0.005 ? `−${fmt(-n, currency)}` : fmt(Math.max(0, n), currency));
/** A line's name: a payment that settles an expense says which ("Ana settled Dinner"). */
const lineName = (l: LedgerLine) => (l.payment && l.forName ? (l.amount > 0 ? `${l.paidBy[0]} settled ${l.forName}` : `Settled ${l.forName}`) : l.payment && l.amount > 0 ? `${l.paidBy[0]} settled` : l.name);
const lineAmount = (l: LedgerLine, currency?: string) => (l.payment && l.amount > 0 ? `+${fmt(l.amount, currency)}` : signed(l.amount, currency));
const lineSub = (l: LedgerLine, currency?: string) => (l.payment
  ? `${l.paidBy[0]} settled with ${l.paidTo}${l.pending ? ' · waiting to confirm' : ''}`
  : `${l.paidBy.join(' & ')} paid${l.total != null ? ` · ${fmt(l.total, currency)} total` : ''}`);

/**
 * The ledger as it's laid out: a payment that settles one expense is its own line right under that expense's line
 * (whatever day it was made), and every other payment keeps its date-order place. `after` is the balance after each line.
 */
function layOut(ledger: LedgerLine[]) {
  const ids = new Set(ledger.filter((l) => !l.payment && l.id).map((l) => l.id));
  const under = (l: LedgerLine) => l.payment && !!l.forId && ids.has(l.forId);
  let balance = 0;
  return ledger.filter((l) => !under(l)).flatMap((line) => [line, ...(line.id ? ledger.filter((p) => under(p) && p.forId === line.id) : [])])
    .map((line) => ({ line, after: (balance += line.amount) }));
}

export function Statement({ ledger, currency, onPressLine, canPressLine, below }: {
  /** Their whole statement, oldest first. */
  ledger: LedgerLine[];
  currency?: string;
  onPressLine?: (line: LedgerLine) => void;
  canPressLine?: (line: LedgerLine) => boolean;
  /** Anything to show under a line, such as a payment's editor. */
  below?: (line: LedgerLine) => React.ReactNode;
}) {
  const rows = layOut(ledger);
  // Set like a bill's lines (`ReceiptLine mono`): DM Mono capitals, dots from the name to the amount,
  // a rule between lines; the date above each, who paid under it, with the balance after it at the right.
  return (
    <View>
      {ledger.length === 0 && <Text style={[s.sub, s.mono]}>No expenses yet</Text>}
      {rows.map(({ line: l, after }, i) => {
        const body = (
          <>
            {!!fmtMonthDay(l.date) && <Text style={[s.sub, s.mono]}>{fmtMonthDay(l.date)}</Text>}
            <View style={s.row}>
              <Text style={[s.name, s.mono, { flexShrink: 1 }]} numberOfLines={1}>{lineName(l)}</Text>
              <LeaderDots />
              <Text style={[s.amount, s.mono, l.payment && (l.amount > 0 ? s.received : s.made)]}>{lineAmount(l, currency)}</Text>
            </View>
            <View style={s.row}>
              <Text style={[s.sub, s.mono, { flex: 1 }]} numberOfLines={1}>{lineSub(l, currency)}</Text>
              <Text style={[s.sub, s.mono]}>{signed(after, currency)}</Text>
            </View>
            {/* A household's: whose part of it is whose. */}
            {(l.parts?.length ?? 0) > 0 && <Text style={[s.sub, s.mono]}>{l.parts!.map((p) => `${p.name} ${fmt(p.amount, currency)}`).join(' · ')}</Text>}
            {/* When they paid, the amount above is what they're owed back — show their own part too. */}
            {!l.payment && !l.parts && l.paid > 0.005 && <Text style={[s.sub, s.mono]}>My share {fmt(l.share, currency)}</Text>}
          </>
        );
        return (
          <View key={i}>
            {i > 0 && <Divider style={s.divider} />}
            {onPressLine && (canPressLine?.(l) ?? true) ? (
              <PressBtn style={s.line} onPress={() => { selectionHaptic(); onPressLine(l); }} activeOpacity={0.6} noShadow>{body}</PressBtn>
            ) : (
              <View style={s.line}>{body}</View>
            )}
            {below?.(l)}
          </View>
        );
      })}
    </View>
  );
}

/** The same statement as plain text, for when a receipt can't be shared as an image. */
export function statementText(ledger: LedgerLine[], balance: number, currency?: string) {
  return [
    balanceChipLabel(-balance, currency),
    ...layOut(ledger).map(({ line: l, after }) => `${fmtMonthDay(l.date)} · ${lineName(l)} (${lineSub(l, currency)}) ${lineAmount(l, currency)}, balance ${signed(after, currency)}`),
  ].join('\n');
}

/**
 * How one line of a receipt is set: the name and its amount on a row, anything else in smaller
 * grey type under them, and a rule between lines. Exported because a bill's receipt lines have to
 * be set the same way as a trip or home statement's — same file, so they can't drift apart.
 */
export const receiptLineStyles = StyleSheet.create({
  line: { paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // A line item's own type: the name regular, the amount bold (assign.tsx's item rows).
  name: { ...Type.cardDesc, color: C.text },
  amount: { ...Type.cardTitle, color: C.text },
  sub: { ...Type.caption, fontFamily: 'Poppins_400Regular', color: C.textDim },
  divider: { backgroundColor: C.border },
});

const s = StyleSheet.create({
  line: { ...receiptLineStyles.line, gap: 2 },
  row: receiptLineStyles.row,
  name: receiptLineStyles.name,
  amount: receiptLineStyles.amount,
  sub: receiptLineStyles.sub,
  divider: receiptLineStyles.divider,
  mono: { fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
  // Leader dots from the name (and its ÷n chip) to the amount.
  leaderBox: { flex: 1, overflow: 'hidden', height: 21 },
  leader: { width: 2000, fontFamily: 'DMMono_400Regular', fontSize: 14, lineHeight: 21, color: C.textDim },
  received: { color: C.successText },
  made: { color: C.errorText },
});
