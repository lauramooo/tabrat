import { StyleSheet, View } from 'react-native';
import { useNickname } from '@/utils/nicknames';

import { AlertIcon, ProgressIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useRowSyncStatus } from '@/lib/outbox';
import { fmt, toSettlementTabs } from '@/utils/calculator';
import { personShare } from '@/utils/sortPeople';
import type { SplitRecord } from '@/types';
import { Text } from './Text';

/**
 * What an expense row on a trip or home's Expenses tab says: the name over who paid (or that the
 * payer is missing), and on the right the category chip beside the total (over the full total, when
 * it's one rat's share).
 */
export function ExpenseRowText({ expense, catColor, scopePerson }: {
  expense: SplitRecord;
  catColor?: { bg: string; text: string };
  /** When set, the amount is this person's share, with the full total beside it. */
  scopePerson?: string;
}) {
  const currency = expense.currency ?? 'USD';
  // Whether this expense has actually reached everyone else yet, marked beside its amount — the
  // figure is the thing that's provisional, so that's where it's said.
  const sync = useRowSyncStatus('split_records', expense.id);
  const nick = useNickname();
  const payers = [...new Set(toSettlementTabs([expense]).map((e) => e.paidByName).filter(Boolean))];
  return (
    <View style={s.row}>
      <View style={s.left}>
        <Text style={s.name} numberOfLines={1}>{expense.restaurantName || expense.expenseCategory || 'Expense'}</Text>
        {/* An open "I didn't have this" is the first thing said about it, in the missing payer's red. */}
        {expense.disputes?.length ? (
          <View style={s.missing}>
            <AlertIcon size={12} color={C.error} />
            <Text style={[s.sub, s.missingText]} numberOfLines={1}>{nick(expense.disputes[0].name)} didn&apos;t have this</Text>
          </View>
        ) : payers.length ? (
          <Text style={s.sub} numberOfLines={1}>{payers.map((n) => nick(n ?? '')).join(' & ')} paid</Text>
        ) : (
          <View style={s.missing}>
            <AlertIcon size={12} color={C.error} />
            <Text style={[s.sub, s.missingText]} numberOfLines={1}>Missing payer</Text>
          </View>
        )}
      </View>
      <View style={s.right}>
        {/* The category chip sits on the amount's line. */}
        <View style={s.amountLine}>
          <View style={[s.category, catColor && { backgroundColor: catColor.bg }]}>
            <Text style={[s.categoryText, catColor && { color: catColor.text }]} numberOfLines={1}>{expense.expenseCategory || 'Uncategorized'}</Text>
          </View>
          {sync === 'failed' && <AlertIcon size={12} color={C.error} />}
          {sync === 'pending' && <ProgressIcon size={11} color={C.textDim} />}
          <Text style={s.amount}>{fmt(scopePerson ? personShare(expense, scopePerson) : expense.total, currency)}</Text>
        </View>
        {!!scopePerson && <Text style={s.sub}>of {fmt(expense.total, currency)}</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  left: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '60%' },
  amountLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  missing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  missingText: { color: C.errorText },
  name: { ...Type.pillLabel, color: C.text },
  sub: { ...Type.caption, color: C.textDim },
  amount: { ...Type.cardTitle, color: C.text },
  category: { flexShrink: 1, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.pill, backgroundColor: C.primaryDim },
  categoryText: { fontFamily: 'Poppins_500Medium', fontSize: 10, color: C.primary },
});
