import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CouponIcon, GiftIcon, XMarkIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { Button, Card, FieldLabel, ProgressSummary } from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import type { Payer, Person } from '@/types';
import { fmt, getCurrencySymbol, getDisplayCurrency, sanitizeNumberInput, parseAmount } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { useMyName } from '@/utils/sortPeople';

/**
 * Who covered the bill: the rats as chips. One picked paid it all; several open a section below to say how
 * much each put in, as an amount or a percentage. Under that, an Extras section for a voucher or a treat.
 */
/** An extra on the bill (a voucher, someone treated): a chip in its own color, tap to change it, × to take it off. */
export type ExtraChip = { key: string; label: string; color: string; fill: string; kind: 'voucher' | 'gift'; onPress: () => void; onRemove: () => void };

const round2 = (n: number) => Math.round(n * 100) / 100;
/** A percentage as typed: no decimals unless there's something after the point (80, not 80.00; 33.33 stays). */
const pctText = (n: number) => String(round2(n));

export function WhoPaid({ people, payers, total, onChange, onVoucher, onGift, extras = [] }: {
  people: Person[];
  /** Who paid and how much; empty when no one is down yet. */
  payers: Payer[];
  total: number;
  onChange: (payers: Payer[]) => void;
  /** The dashed chips in Extras: a voucher taken off the bill, someone treated. Left out, no chip. */
  onVoucher?: () => void;
  onGift?: () => void;
  /** The extras already applied; each shows as a colored chip with a × and its dashed add chip steps aside (a voucher's stays, for another). */
  extras?: ExtraChip[];
}) {
  const myName = useMyName();
  const isMe = (p: Person) => !!myName && p.name.toLowerCase() === myName.toLowerCase();
  const [picked, setPicked] = useState<string[]>(() => payers.map((p) => p.personId));
  const [mode, setMode] = useState<'amount' | 'percent'>('amount');
  // Blank to start; only a bill already split between several shows what each put in.
  const [values, setValues] = useState<Record<string, string>>(
    () => Object.fromEntries(payers.length > 1 ? payers.map((p) => [p.personId, p.amount.toFixed(2)]) : []),
  );
  const many = picked.length > 1;

  const num = (v: Record<string, string>, id: string) => parseAmount(v[id] ?? '') || 0;
  const amountOf = (v: Record<string, string>, m: 'amount' | 'percent', id: string) => (m === 'percent' ? (total * num(v, id)) / 100 : num(v, id));
  const sum = (v: Record<string, string>, ids: string[]) => round2(ids.reduce((a, id) => a + num(v, id), 0));
  const target = (m: 'amount' | 'percent') => (m === 'percent' ? 100 : total);

  /** Tell the bill who paid: one rat all of it, several only once what they put in adds up to the bill. */
  const commit = (ids: string[], v: Record<string, string>, m: 'amount' | 'percent') => {
    if (ids.length === 0) return onChange([]);
    if (ids.length === 1) return onChange([{ personId: ids[0], amount: total }]);
    const given = ids.filter((id) => num(v, id) > 0);
    if (given.length === 0 || Math.abs(sum(v, ids) - target(m)) >= 0.005) return payers.length > 0 ? onChange([]) : undefined;
    const list = given.map((personId) => ({ personId, amount: round2(amountOf(v, m, personId)) }));
    // Percentages can leave a cent over or short; the last rat takes it.
    list[list.length - 1].amount = round2(total - list.slice(0, -1).reduce((a, x) => a + x.amount, 0));
    onChange(list);
  };

  const toggle = (id: string) => {
    selectionHaptic();
    const ids = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(ids);
    commit(ids, values, mode);
  };
  const setValue = (id: string, text: string) => {
    const v = { ...values, [id]: sanitizeNumberInput(text) };
    setValues(v);
    commit(picked, v, mode);
  };
  const switchMode = (m: 'amount' | 'percent') => {
    if (m === mode) return;
    selectionHaptic();
    // Carry what's typed across, so 50% becomes half the bill and back.
    const v = Object.fromEntries(picked.filter((id) => num(values, id) > 0).map((id) => {
      const n = num(values, id);
      return [id, m === 'percent' ? (total > 0 ? pctText((n / total) * 100) : '') : ((n * total) / 100).toFixed(2)];
    }));
    setMode(m);
    setValues(v);
    commit(picked, v, m);
  };

  const given = sum(values, picked);
  const left = round2(target(mode) - given);
  const unit = (n: number) => (mode === 'percent' ? `${n}%` : fmt(n));
  const balanced = Math.abs(left) < 0.005 && given > 0;
  const rows = people.map((person, i) => ({ person, i })).filter(({ person }) => picked.includes(person.id));

  return (
    <View>
      <FieldLabel>WHO COVERED THE BILL</FieldLabel>
      <View style={s.chips}>
        {people.map((person, i) => (
          <PersonChip key={person.id} name={isMe(person) ? 'me' : person.name} index={i} selected={picked.includes(person.id)} onPress={() => toggle(person.id)} />
        ))}
      </View>

      {many && (
        <View style={s.section}>
          <FieldLabel>HOW DID THEY SPLIT IT?</FieldLabel>
          <Text style={s.note}>Whatever a rat puts in is taken off what they owe.</Text>
          <View style={s.chips}>
            <PersonChip black name={`${getCurrencySymbol(getDisplayCurrency())} Amount`} index={0} selected={mode === 'amount'} onPress={() => switchMode('amount')} />
            <PersonChip black name="% Percentage" index={0} selected={mode === 'percent'} onPress={() => switchMode('percent')} />
          </View>
          <View style={s.rows}>
            {rows.map(({ person, i }) => (
              <Card key={person.id} row>
                <Avatar name={person.name} index={i} size={32} />
                <Text style={s.name} numberOfLines={1}>{person.name}</Text>
                {/* Once someone's down, the rest of the bill is one tap on anyone else who hasn't put anything in. */}
                {left > 0.005 && given > 0 && !(num(values, person.id) > 0) && (
                  <Button variant="secondary" size="small" label={`+ ${unit(left)}`}
                    onPress={() => { selectionHaptic(); setValue(person.id, mode === 'percent' ? pctText(left) : left.toFixed(2)); }} />
                )}
                <View style={s.amount}>
                  {mode === 'amount' && <Text style={s.sign}>{getCurrencySymbol(getDisplayCurrency())}</Text>}
                  <TextInput
                    style={[s.amountText, { outlineWidth: 0 } as any]}
                    value={values[person.id] ?? ''}
                    onChangeText={(v) => setValue(person.id, v)}
                    keyboardType="decimal-pad"
                    placeholder={mode === 'percent' ? '0' : '0.00'}
                    placeholderTextColor={C.textDim}
                  />
                  {mode === 'percent' && <Text style={s.sign}>%</Text>}
                </View>
              </Card>
            ))}
          </View>
          <ProgressSummary
            left={mode === 'percent' ? `${Math.min(given, 100)}% of 100% covered` : `${fmt(Math.min(given, total))} of ${fmt(total)} covered`}
            right={left < -0.005 ? `${unit(round2(-left))} over` : balanced ? 'All covered' : `${unit(Math.max(left, 0))} left`}
            progress={target(mode) > 0 ? given / target(mode) : 0} over={left < -0.005} />
        </View>
      )}

      {(onVoucher || onGift || extras.length > 0) && (
        <View style={s.section}>
          <FieldLabel>EXTRAS</FieldLabel>
          <View style={s.chips}>
            {extras.map((x) => (
              <View key={x.key} style={[s.extra, { backgroundColor: x.fill, borderColor: x.color }]}>
                <PressBtn style={s.extraBody} activeOpacity={0.7} noShadow onPress={() => { selectionHaptic(); x.onPress(); }}>
                  {x.kind === 'voucher' ? <CouponIcon color={C.text} size={13} /> : <GiftIcon color={C.text} size={13} />}
                  <Text style={s.multiText} numberOfLines={1}>{x.label}</Text>
                </PressBtn>
                <PressBtn style={s.extraX} activeOpacity={0.7} noShadow hitSlop={8} accessibilityLabel={`Remove ${x.label}`} onPress={() => { selectionHaptic(); x.onRemove(); }}>
                  <XMarkIcon color={C.text} size={10} />
                </PressBtn>
              </View>
            ))}
            {onVoucher && (
              <PressBtn style={s.multiChip} activeOpacity={0.7} onPress={() => { selectionHaptic(); onVoucher(); }}>
                <CouponIcon color={C.text} size={13} />
                <Text style={s.multiText}>Add voucher</Text>
              </PressBtn>
            )}
            {onGift && !extras.some((x) => x.kind === 'gift') && (
              <PressBtn style={s.multiChip} activeOpacity={0.7} onPress={() => { selectionHaptic(); onGift(); }}>
                <GiftIcon color={C.text} size={13} />
                <Text style={s.multiText}>Treat someone</Text>
              </PressBtn>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // Every section starts the same distance below the one before (the Bill breakdown's gap on Items).
  section: { marginTop: Spacing.xxl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  // The same size as a rat's chip, outlined with dashes, like the Add chip on Assign.
  multiChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, paddingVertical: 7,
    borderRadius: 999, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed',
  },
  extra: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5, maxWidth: '100%' },
  extraBody: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 13, paddingVertical: 7, flexShrink: 1 },
  extraX: { paddingHorizontal: 11, paddingVertical: 7 },
  multiText: { color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13 },
  rows: { gap: Spacing.sm, paddingVertical: 4, marginTop: 10 },
  name: { ...Type.cardDesc, color: C.text, flex: 1 },
  // The part-settle field's box (WhoOwesWho), with its $.
  amount: { width: 110, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: C.bg, borderRadius: InputMetrics.radius, height: 36, paddingHorizontal: Spacing.md },
  sign: { ...Type.pillLabel, color: C.textSub },
  amountText: { flex: 1, minWidth: 0, ...Type.note, color: C.text, padding: 0 },
  note: { ...Type.note, color: C.textSub, marginBottom: 10 },
});
