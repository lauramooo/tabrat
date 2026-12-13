import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { PersonChip } from '@/components/PersonChip';
import { BigAmountInput, Button, EditSheet, FieldLabel, Input, KeyboardAwareScrollView } from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt, parseAmount, rateOf } from '@/utils/calculator';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import type { ExtraCharge } from '@/types';

/**
 * A coupon, gift card or credit being used on the bill: money off, for everyone (shared out by
 * what each person ordered, like any discount) or for only some of them, who split it evenly —
 * for when the gift card is one person's, or a coupon only covers some of the food. Added or opened
 * again to change.
 */
export function CreditModal({ visible, credit, onClose }: { visible: boolean; credit: ExtraCharge | null; onClose: () => void }) {
  return visible ? <CreditSheet credit={credit} onClose={onClose} /> : null;
}

function CreditSheet({ credit, onClose }: { credit: ExtraCharge | null; onClose: () => void }) {
  const { people, items, currency, addExtraChargeWithDetails, updateExtraCharge, removeExtraCharge } = useSplitStore();
  const [name, setName] = useState(credit?.name ?? '');
  const [amount, setAmount] = useState(credit ? credit.amount.toFixed(2) : '');
  // Everyone on the bill to start; tick it down to the people it's for.
  const [who, setWho] = useState<string[]>(credit?.personIds ?? people.map((p) => p.id));
  const [splitBy, setSplitBy] = useState<'proportional' | 'equal'>(credit?.splitBy ?? 'proportional');
  const parsed = parseAmount(amount) || 0;
  // What the chosen rats ordered between them: the same share of it comes off each one's own food.
  const ordered = items.reduce((sum, i) => {
    const mine = i.assignedTo.filter((id) => who.includes(id)).length;
    return i.assignedTo.length ? sum + (i.price * mine) / i.assignedTo.length : sum;
  }, 0);
  const rate = rateOf(parsed, ordered);
  const canSave = parsed > 0 && who.length > 0;

  const save = () => {
    if (!canSave) return;
    lightHaptic();
    const label = name.trim() || 'Credit';
    const target = { personIds: who, splitBy };
    if (credit) updateExtraCharge(credit.id, label, parsed, { itemId: undefined, ...target });
    else addExtraChargeWithDetails(label, parsed, true, target);
    onClose();
  };
  const remove = () => { lightHaptic(); if (credit) removeExtraCharge(credit.id); onClose(); };

  return (
    <EditSheet visible onClose={onClose} title={credit ? 'Edit voucher' : 'Add voucher'}>
      <KeyboardAwareScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={s.body}>
        <BigAmountInput value={amount} onChangeText={setAmount} currency={currency} autoFocus={!credit} />
        <View>
          <FieldLabel>NAME</FieldLabel>
          <Input placeholder="Gift card, birthday coupon..." placeholderTextColor={C.textDim} value={name} onChangeText={setName}
            returnKeyType="done" onSubmitEditing={save} />
        </View>
            <View>
              <FieldLabel>WHO IT APPLIES TO</FieldLabel>
              <View style={s.chips}>
                {people.map((p, i) => (
                  <PersonChip key={p.id} name={p.name} index={i} selected={who.includes(p.id)}
                    onPress={() => { selectionHaptic(); setWho((w) => (w.includes(p.id) ? w.filter((x) => x !== p.id) : [...w, p.id])); }} />
                ))}
              </View>
            </View>
            <View>
              <FieldLabel>HOW TO SPLIT IT</FieldLabel>
              <View style={s.chips}>
                <PersonChip black name="Proportionally" index={0} selected={splitBy === 'proportional'}
                  onPress={() => { lightHaptic(); setSplitBy('proportional'); }} />
                <PersonChip black name="Equally" index={0} selected={splitBy === 'equal'}
                  onPress={() => { lightHaptic(); setSplitBy('equal'); }} />
              </View>
              <Text style={s.hint}>
                {splitBy === 'proportional' ? (rate ? `${rate} off what each rat ordered` : 'by what each rat ordered') : parsed > 0 && who.length > 0 ? `${fmt(parsed / who.length)} per rat` : ' '}
              </Text>
            </View>
      </KeyboardAwareScrollView>
      <View style={s.btns}>
        <View style={s.btnRow}>
          {!!credit && <Button variant="destructive" size="small" label="Remove" onPress={remove} />}
          <Button variant="primary" size="small" label={credit ? 'Save' : 'Add'} onPress={save} disabled={!canSave} />
        </View>
      </View>
    </EditSheet>
  );
}

const s = StyleSheet.create({
  body: { gap: Spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { ...Type.caption, color: C.textDim, marginTop: 6 },
  btns: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
  btnRow: { flexDirection: 'row', gap: 10 },
});
