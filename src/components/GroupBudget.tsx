import { ProgressBar } from 'react-native-paper';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { getCurrencySymbol } from '@/utils/calculator';

/**
 * A group's BUDGET section on its Expenses tab, the same on a trip and a home: what's left to spend (or how far over)
 * over a bar. Your own budget only when the page is filtered to you, the group's only for all rats; nothing when
 * neither shows. Amounts already in `currency` (a trip's converted to the one it's shown in).
 */
export function GroupBudget({ budget, groupBudget, mySpent, groupSpent, currency, scopePerson, myName }: {
  budget?: number; groupBudget?: number;
  mySpent: number; groupSpent: number;
  currency: string;
  /** The rat the page is filtered to; '' = all rats. */
  scopePerson: string;
  myName: string;
}) {
  const showMine = !!budget && scopePerson === myName;
  const showGroup = !!groupBudget && !scopePerson;
  if (!showMine && !showGroup) return null;
  const bar = (limit: number, spent: number) => {
    const remaining = limit - spent;
    const over = remaining < 0;
    return (
      <View style={s.row}>
        <Text style={s.figure}>
          <Text style={[s.amount, over && { color: C.errorText }]}>{getCurrencySymbol(currency)}{Math.round(Math.abs(remaining))}</Text>
          <Text style={s.sub}> {over ? 'over budget' : 'left to spend'}</Text>
        </Text>
        <ProgressBar progress={Math.min(1, spent / limit)} color={over ? C.error : C.yellow} style={s.bar} />
      </View>
    );
  };
  return (
    <View style={s.section}>
      <Text style={s.label}>BUDGET</Text>
      <View style={s.bars}>
        {showMine && bar(budget!, mySpent)}
        {showGroup && bar(groupBudget!, groupSpent)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: { paddingHorizontal: Spacing.screen, paddingTop: 16 },
  label: { ...Type.fieldLabel, color: C.textSub, marginBottom: 10 },
  bars: { gap: 14 },
  row: { gap: 6 },
  figure: { alignSelf: 'flex-end' },
  amount: { ...Type.cardTitle, color: C.text },
  sub: { ...Type.cardDesc, color: C.textSub },
  bar: { height: 8, borderRadius: 4, backgroundColor: C.border },
});
