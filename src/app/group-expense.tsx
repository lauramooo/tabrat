import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BillCard } from '@/components/BillCard';
import { useExpenseForm } from '@/components/ExpenseForm';
import { ReceiptIcon, TrashIcon } from '@/components/FigmaIcons';
import { Button, ConfirmModal, FullModal, KeyboardAwareScrollView, useSheetRise } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import type { SplitRecord } from '@/types';
import { convertToBase, getExchangeRates } from '@/utils/currency';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import { billFitsGroup } from '@/utils/sortPeople';
import { useMyBalances } from '@/utils/useMyBalances';

// A trip or home expense as a full pop-up over the group's page: editing one (`expenseId`), or
// `mode: 'link'` for the bills already split that can be linked in. Both are the group's Add expense
// sheet (AddExpenseMenu) as it is grown with Show more: full width, rising from the bottom.
export default function GroupExpenseScreen() {
  const { tripId, homeId, expenseId, mode } = useLocalSearchParams<{
    tripId?: string; homeId?: string; expenseId?: string; mode?: string;
  }>();
  const router = useRouter();
  const { trips, homes, history, deleteHistory, linkTabToTrip, linkTabToHome } = useSplitStore();
  const { bills: billBalances } = useMyBalances();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trip = trips.find((t) => t.id === tripId);
  const home = homes.find((h) => h.id === homeId);

  // The sheet rises on opening and drops before going back to the trip or home this was opened
  // from; the replace is only for a cold deep link.
  const sheet = useSheetRise();
  const goBack = () => sheet.close(() => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: homeId ? '/home/[id]' : '/trip/[id]', params: { id: homeId ?? tripId! } } as any);
  });
  const form = useExpenseForm({ tripId, homeId, expenseId, onDone: goBack });

  // Standalone bills that can be linked in. For a trip, only those where everyone on the bill is on
  // it — anyone else would show up in who owes who as a stranger to the trip.
  const linkable = history
    .filter((r) => (home ? !r.homeId && !r.tripId : billFitsGroup(r, trip?.people ?? [])))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const link = async (bill: SplitRecord) => {
    lightHaptic();
    if (homeId) linkTabToHome(bill.id, homeId);
    else {
      const from = bill.currency ?? 'USD';
      const base = trip?.currency ?? 'USD';
      const rates = from !== base ? await getExchangeRates(base) : null;
      linkTabToTrip(bill.id, tripId!, (amount) => convertToBase(amount, from, base, rates));
    }
    goBack();
  };

  if (mode === 'link') {
    return (
      <FullModal title="From my bills" enter={sheet.enter} onClose={goBack}>
        <ScrollView style={s.scroll} contentContainerStyle={s.linkList} showsVerticalScrollIndicator={false}>
          <Text style={s.linkHint}>
            {home ? 'Bills you have already split.' : 'Bills where all rats are on this trip. Anyone already marked settled stays settled.'}
          </Text>
          {linkable.length === 0 && (
            <View style={s.linkEmpty}>
              <ReceiptIcon size={40} color={C.textDim} />
              <Text style={s.linkMeta}>{home ? 'No standalone bills to link' : 'No bills with only this trip’s rats'}</Text>
            </View>
          )}
          {linkable.map((bill) => (
            <BillCard key={bill.id} bill={bill} balance={billBalances.find((b) => b.bill.id === bill.id)}
              closed={bill.status === 'closed'} onPress={() => link(bill)} />
          ))}
        </ScrollView>
      </FullModal>
    );
  }

  return (
    <FullModal title="Edit expense" enter={sheet.enter} onClose={goBack}>
      <View style={s.scroll}>
        <KeyboardAwareScrollView style={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {form.basics()}
          {form.details}
        </KeyboardAwareScrollView>
        <LinearGradient colors={[`${C.bg}00`, C.bg]} style={s.fade} />
      </View>
      {form.errorText}
      <View style={s.footer}>
        {/* PayModal's Delete and Save pair. */}
        {!!expenseId && (
          <Button variant="destructive" size="small" label="Delete" icon={<TrashIcon color={C.text} size={13} />}
            onPress={() => setConfirmDelete(true)} />
        )}
        <Button variant="primary" size="small" label="Update" onPress={form.save} />
      </View>

      <ConfirmModal
        visible={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete expense?"
        body="This will remove it from the trip."
        confirmLabel="Delete"
        confirmVariant="destructive"
        onConfirm={() => { mediumHaptic(); setConfirmDelete(false); deleteHistory(expenseId!); goBack(); }}
      />
      {form.categoryList}
    </FullModal>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1 },
  fade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 28, pointerEvents: 'none' },
  footer: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },

  // Link a bill
  linkList: { paddingVertical: 4, gap: 8 },
  linkHint: { ...Type.cardDesc, color: C.textSub },
  linkEmpty: { alignItems: 'center', paddingTop: 60, gap: 12 },
  linkMeta: { ...Type.cardDesc, color: C.textSub },
});
