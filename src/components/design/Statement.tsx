import { StyleSheet, View } from 'react-native';

import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt, type LedgerLine } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { selectionHaptic } from '@/utils/haptics';
import { BalanceChip, balanceChipLabel } from './BalanceChip';
import { Divider } from './Divider';
import { Text } from './Text';

// One person's statement, bank-statement style — shared by the person pop-up's Expenses tab and
// their receipt on the Rats tab, so the two always read the same. Their share of an expense is a
// charge (positive); a bill they paid for others and a payment they make are negative. The running
// balance under each amount is what they owe — negative means they're owed. Payments (money
// actually changing hands) read green when received and red when made.

const signed = (n: number, currency?: string) => (n < -0.005 ? `−${fmt(-n, currency)}` : fmt(Math.max(0, n), currency));
const lineAmount = (l: LedgerLine, currency?: string) => (l.payment && l.amount > 0 ? `+${fmt(l.amount, currency)}` : signed(l.amount, currency));
const lineSub = (l: LedgerLine, currency?: string) => (l.payment
  ? `${l.paidBy[0]} settled with ${l.paidTo}${l.pending ? ' · waiting to confirm' : ''}`
  : `${l.paidBy.join(' & ')} paid${l.total != null ? ` · ${fmt(l.total, currency)} total` : ''}`);
// Bank-statement style: each line shows the balance after it.
const runningBalances = (ledger: LedgerLine[]) => ledger.reduce<number[]>((acc, l) => [...acc, (acc[acc.length - 1] ?? 0) + l.amount], []);

export function Statement({ ledger, balance, currency, onPressLine, canPressLine, below }: {
  /** Their whole statement, oldest first. */
  ledger: LedgerLine[];
  /** What they still owe overall (negative = they get money back). */
  balance: number;
  currency?: string;
  onPressLine?: (line: LedgerLine) => void;
  canPressLine?: (line: LedgerLine) => boolean;
  /** Anything to show under a line, such as a payment's editor. */
  below?: (line: LedgerLine) => React.ReactNode;
}) {
  const running = runningBalances(ledger);
  return (
    <View>
      {/* `balance` is what they owe, the chip's is what they're owed — hence the flip. */}
      <BalanceChip balance={-balance} currency={currency} style={s.chip} />
      {ledger.length > 0 && <Divider style={s.divider} />}
      {ledger.length === 0 && <Text style={s.sub}>No expenses yet</Text>}
      {ledger.map((l, i) => {
        const body = (
          <>
            <Text style={s.sub}>{fmtMonthDay(l.date)}</Text>
            <View style={s.row}>
              <Text style={[s.name, { flex: 1 }]} numberOfLines={1}>{l.name}</Text>
              <Text style={[s.amount, l.payment && (l.amount > 0 ? s.received : s.made)]}>{lineAmount(l, currency)}</Text>
            </View>
            <View style={s.row}>
              <Text style={[s.sub, { flex: 1 }]} numberOfLines={1}>{lineSub(l, currency)}</Text>
              <Text style={s.sub}>{signed(running[i], currency)}</Text>
            </View>
            {/* When they paid, the amount above is what they're owed back — show their own part too. */}
            {!l.payment && l.paid > 0.005 && <Text style={s.sub}>My share: {fmt(l.share, currency)}</Text>}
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
  const running = runningBalances(ledger);
  return [
    balanceChipLabel(-balance, currency),
    ...ledger.map((l, i) => `${fmtMonthDay(l.date)} · ${l.name} (${lineSub(l, currency)}) ${lineAmount(l, currency)}, balance ${signed(running[i], currency)}`),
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
  line: receiptLineStyles.line,
  row: receiptLineStyles.row,
  name: receiptLineStyles.name,
  amount: receiptLineStyles.amount,
  sub: receiptLineStyles.sub,
  divider: receiptLineStyles.divider,
  chip: { alignSelf: 'center', marginBottom: 8 },
  received: { color: C.successBg },
  made: { color: C.error },
});
