import { StyleSheet, View } from 'react-native';
import { CenteredModal, EmptyHint, ItemCaption, KeyboardAwareScrollView } from '@/components/design';
import { Text } from '@/components/design/Text';
import { SettleForm } from '@/components/design/WhoOwesWho';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { mediumHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { MyDebt } from '@/utils/useMyDebts';

/** Everything the user owes, each settled in full or in part right here. */
export function SettleDebtsModal({ debts, onClose }: { debts: MyDebt[]; onClose: () => void }) {
  const myName = useMyName();
  const { history, addTripPayment, addHomePayment, setPersonPaid, logActivity } = useSplitStore();

  const settle = ({ kind, itemId, debt, currency }: MyDebt, amount: number) => {
    mediumHaptic();
    if (kind === 'trip') addTripPayment(itemId, debt.from, debt.to, amount, myName);
    else if (kind === 'home') addHomePayment(itemId, debt.from, debt.to, amount, myName);
    else {
      // A bill keeps a running "paid so far" per person instead of separate payments.
      const bill = history.find((r) => r.id === itemId);
      const person = bill?.fullPeople?.find((p) => sameName(p.name, debt.from));
      if (!person) return;
      const before = bill?.paymentStatuses?.find((p) => p.personId === person.id)?.amountPaid ?? 0;
      setPersonPaid(itemId, person.id, amount >= debt.amount - 0.005, before + amount);
      logActivity({ kind: 'payment', tier: 'self', text: `You marked ${fmt(amount, currency)} settled from ${debt.from} to ${debt.to}` });
    }
  };

  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.title}>Settle</Text>}>
      <KeyboardAwareScrollView style={s.scroll} contentContainerStyle={s.list} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {debts.map((d) => (
          <View key={d.key} style={s.item}>
            <ItemCaption>{d.itemName}</ItemCaption>
            <SettleForm debt={d.debt} people={d.people} myName={myName} currency={d.currency} onSettle={(amount) => settle(d, amount)} />
          </View>
        ))}
        {debts.length === 0 && <EmptyHint text="All settled up" />}
      </KeyboardAwareScrollView>
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { ...Type.h3, color: C.text },
  scroll: { flexGrow: 0, flexShrink: 1, maxHeight: 420 },
  list: { gap: Spacing.lg },
  item: { gap: Spacing.xs },
});
