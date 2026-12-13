import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ChevronSize, EditSheet, GiftPicker, KeyboardAwareScrollView } from '@/components/design';
import { WhoPaid, type ExtraChip } from '@/components/WhoPaid';
import { CreditModal } from '@/components/CreditModal';
import { ScissorIcon } from '@/components/FigmaIcons';
import { useBillSplits } from '@/components/BillShareModal';
import { BillHeader, BillSheet, BillSwipe, FlowSteps, ReceiptButton } from '@/components/FlowSteps';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { useSplitStore } from '@/store/useSplitStore';
import { chargesTotal, fmt } from '@/utils/calculator';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import type { ExtraCharge, Payer } from '@/types';

/** Treat someone: picks are held here until Save, so closing it leaves the split as it was. */
function TreatSheet({ names, covered, coveredBy, defaultCoverer, onSave, onClose }: {
  names: string[]; covered: string[]; coveredBy: string[]; defaultCoverer?: string;
  onSave: (covered: string[], coveredBy: string[]) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState({ covered, coveredBy });
  const ready = draft.covered.length > 0 && draft.coveredBy.length > 0;
  return (
    <EditSheet visible onClose={onClose} title="Treat someone">
      <GiftPicker
        bare
        people={names}
        colorIndex={(name) => names.indexOf(name)}
        covered={draft.covered}
        coveredBy={draft.coveredBy}
        onChange={(c, by) => setDraft({ covered: c, coveredBy: by })}
        defaultCoverer={defaultCoverer}
      />
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 12 }}>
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
  const payer = paidBy ? people.find((p) => p.id === paidBy) ?? null : null;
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
  // Nobody to treat until something has been put against someone's name.
  const anyAssigned = items.some((i) => i.assignedTo.length > 0);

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
          onGift={anyAssigned ? () => setExtrasOpen('gift') : undefined}
          extras={extras}
        />
      </KeyboardAwareScrollView>

      <View style={[st.footer, { flexDirection: 'row', gap: 10 }]}>
        <ReceiptButton />
        <Button variant="primary" size="big" label="Split" icon={<ScissorIcon color={C.text} size={ChevronSize.medium} />}
          onPress={() => { mediumHaptic(); router.replace('/summary'); }} style={{ flex: 1 }} />
      </View>
      </BillSwipe>

      {extrasOpen === 'gift' && (
        <TreatSheet
          names={rawSplits.map((sp) => sp.person.name)}
          covered={coveredPeople}
          coveredBy={coveredBy}
          defaultCoverer={payer?.name}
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
