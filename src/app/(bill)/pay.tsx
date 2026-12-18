import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ChevronSize, EditSheet, GiftPicker, KeyboardAwareScrollView } from '@/components/design';
import { WhoPaid, type ExtraChip } from '@/components/WhoPaid';
import { CreditModal } from '@/components/CreditModal';
import { ScissorIcon } from '@/components/FigmaIcons';
import { useBillSplits } from '@/components/BillShareModal';
import { BillHeader, BillSheet, BillSwipe, FlowSteps } from '@/components/FlowSteps';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { chargesTotal, fmt } from '@/utils/calculator';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import type { ExtraCharge, Payer } from '@/types';

/** Treat someone: picks are held here until Save, so closing it leaves the split as it was. */
function TreatSheet({ names, colorOrder, owed, covered, coveredBy, onSave, onClose }: {
  names: string[]; /** The rats in the order they were added, which is what colours them. */ colorOrder: string[]; /** What each of them owes, by name: the pot a treat takes out of their hands. */ owed: Record<string, number>;
  covered: string[]; coveredBy: string[];
  onSave: (covered: string[], coveredBy: string[]) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState({ covered, coveredBy });
  const ready = draft.covered.length > 0 && draft.coveredBy.length > 0;
  // What's being covered, and what each rat covering it takes on.
  const pot = draft.covered.reduce((sum, n) => sum + (owed[n] ?? 0), 0);
  const helper = draft.coveredBy.length > 1
    ? `${fmt(pot / draft.coveredBy.length)} each, ${fmt(pot)} between them.`
    : `Covering ${fmt(pot)}.`;
  return (
    <EditSheet visible onClose={onClose} title="Treat someone">
      <GiftPicker
        bare
        bubbles
        helper={helper}
        people={names}
        colorIndex={(name) => Math.max(colorOrder.indexOf(name), 0)}
        covered={draft.covered}
        coveredBy={draft.coveredBy}
        onChange={(c, by) => setDraft({ covered: c, coveredBy: by })}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" onPress={() => onSave(draft.covered, draft.coveredBy)} disabled={!ready} />
      </View>
    </EditSheet>
  );
}

// -- Screen --------------------------------------------------------------------

/** Who covered the bill, and any voucher or treat on it — between assigning the items and seeing the split. */
export default function PayScreen() {
  const router = useRouter();
  const { items, people, tax, tip, extraCharges, paidBy, coveredPeople, coveredBy, setGift, setPaidBy, removeExtraCharge, savedSplitId } = useSplitStore();
  const payersState = useSplitStore((s) => s.payers);
  const { rawSplits } = useBillSplits();
  const [extrasOpen, setExtrasOpen] = useState<'gift' | null>(null);
  const [creditModal, setCreditModal] = useState<{ credit: ExtraCharge | null } | null>(null);

  // Who paid, and how much each put in. The one-payer field keeps pointing at the first for older screens.
  const setPayers = (payers: Payer[]) => {
    lightHaptic();
    setPaidBy(payers[0]?.personId ?? null);
    // The saved copy of this bill carries them too, as setPaidBy does for the first.
    useSplitStore.setState((s) => ({
      payers,
      history: savedSplitId ? s.history.map((r) => (r.id === savedSplitId ? { ...r, payers: payers.length > 1 ? payers : undefined } : r)) : s.history,
    }));
  };

  // The extras on the bill, as the chips under who covered it: each voucher, and who's being treated.
  const extras: ExtraChip[] = [
    ...extraCharges.filter((c) => c.isDiscount && !!c.personIds?.length).map((c): ExtraChip => ({
      key: c.id, kind: 'voucher', color: C.homeBg, fill: C.blueSoft, label: `${c.name} −${fmt(c.amount)}`,
      onPress: () => setCreditModal({ credit: c }), onRemove: () => { lightHaptic(); removeExtraCharge(c.id); },
    })),
    ...(coveredPeople.length ? [{
      key: 'gift', kind: 'gift' as const, color: C.purpleBg, fill: C.purpleSoft, label: `Treating ${coveredPeople.join(' & ')}`,
      onPress: () => setExtrasOpen('gift'), onRemove: () => { lightHaptic(); setGift([], []); },
    }] : []),
  ];
  const total = items.reduce((s, i) => s + i.price, 0) + tax + tip + chargesTotal(extraCharges);
  // Nobody is assumed to have paid: Split waits until a rat who's still on the bill is picked.
  const hasPayer = [...payersState.map((p) => p.personId), ...(paidBy ? [paidBy] : [])].some((id) => people.some((p) => p.id === id));

  return (
    <BillSheet>
      <BillHeader />
      <FlowSteps active={2} />
      <BillSwipe active={2}>
      <KeyboardAwareScrollView style={st.scroll} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
        <WhoPaid
          people={people}
          total={total}
          payers={payersState.length ? payersState : paidBy ? [{ personId: paidBy, amount: total }] : []}
          onChange={setPayers}
          onVoucher={() => setCreditModal({ credit: null })}
          onGift={people.length > 1 ? () => setExtrasOpen('gift') : undefined}
          extras={extras}
        />
      </KeyboardAwareScrollView>

      <View style={[st.footer, { flexDirection: 'row', gap: 10 }]}>
        <Button variant="primary" size="big" label="Split" icon={<ScissorIcon color={C.text} size={ChevronSize.medium} />}
          onPress={() => { mediumHaptic(); router.replace('/summary'); }} disabled={!hasPayer} style={{ flex: 1 }} />
      </View>
      </BillSwipe>

      {extrasOpen === 'gift' && (
        <TreatSheet
          names={rawSplits.map((sp) => sp.person.name)}
          colorOrder={people.map((p) => p.name)}
          owed={Object.fromEntries(rawSplits.map((sp) => [sp.person.name, sp.total]))}
          covered={coveredPeople}
          coveredBy={coveredBy}
          onSave={(c, by) => { setGift(c, by); setExtrasOpen(null); }}
          onClose={() => setExtrasOpen(null)}
        />
      )}
      <CreditModal visible={creditModal !== null} credit={creditModal?.credit ?? null} onClose={() => setCreditModal(null)} />
    </BillSheet>
  );
}

const st = StyleSheet.create({
  scroll: { flex: 1 },
  content: { paddingHorizontal: Spacing.screen, paddingTop: Spacing.xl, paddingBottom: 16 },
  footer: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8, gap: 8 },
});
