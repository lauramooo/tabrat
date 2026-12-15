import { XMark } from '@/components/design/CircleButtons';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { CouponIcon, GiftIcon } from '@/components/FigmaIcons';
import { PersonChip } from '@/components/PersonChip';
import { PressBtn } from '@/components/PressBtn';
import { RatPicker } from '@/components/RatPicker';
import { Button, DetailsToggle, FieldLabel, HelperText, KeyboardAwareScrollView, ProgressSummary } from '@/components/design';
import { Text, TextInput } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { InputMetrics, SMALL_HEIGHT, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import type { Payer, Person } from '@/types';
import { fmt, getCurrencySymbol, getDisplayCurrency, sanitizeNumberInput, parseAmount } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { meFirst, useMyName } from '@/utils/sortPeople';

/**
 * Who covered the bill: the rats as chips. One picked paid it all; several open a section below to say how
 * much each put in, as an amount or a percentage. Under that, an Extras section for a voucher or a treat.
 */
/** An extra on the bill (a voucher, someone treated): a chip in its own color, tap to change it, × to take it off. */
export type ExtraChip = { key: string; label: string; color: string; fill: string; kind: 'voucher' | 'gift'; onPress: () => void; onRemove: () => void };

const round2 = (n: number) => Math.round(n * 100) / 100;
/** A percentage as typed: no decimals unless there's something after the point (80, not 80.00; 33.33 stays). */
const pctText = (n: number) => String(round2(n));

/** The bill shared out evenly between these rats; the last takes the odd cent. */
function evenPayers(ids: string[], total: number): Payer[] {
  const each = round2(total / ids.length);
  const list = ids.map((personId) => ({ personId, amount: each }));
  list[list.length - 1].amount = round2(total - each * (ids.length - 1));
  return list;
}
const sameAmounts = (a: Payer[], b: Payer[]) => a.length === b.length && a.every((x, i) => x.personId === b[i].personId && Math.abs(x.amount - b[i].amount) < 0.005);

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
  // Several rats split it evenly unless they say it wasn't; only a bill already split unevenly starts that way.
  const [uneven, setUneven] = useState(() => payers.length > 1 && !sameAmounts(payers, evenPayers(payers.map((p) => p.personId), total)));
  const [sheet, setSheet] = useState(false);
  const many = picked.length > 1;
  // What's picked under More options. The split that's on stays on when it's folded away; the figures typed under
  // Amount or Percentage are kept (`draft`) and only count once saved.
  const [choice, setChoice] = useState<SplitChoice>(() => (uneven ? 'amount' : 'even'));
  const [draft, setDraft] = useState<Draft>(() => ({ mode: 'amount', values: uneven ? Object.fromEntries(payers.map((p) => [p.personId, p.amount.toFixed(2)])) : {} }));

  /** Tell the bill who paid: one rat all of it, several an even share each. */
  const commitEven = (ids: string[]) => onChange(ids.length === 0 ? [] : evenPayers(ids, total));

  // The bill's total moved (a voucher, a treat): an even split follows it.
  useEffect(() => {
    if (uneven || picked.length === 0) return;
    const want = evenPayers(picked, total);
    if (!sameAmounts(payers, want)) onChange(want);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const toggle = (id: string) => {
    const ids = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(ids);
    // Someone added or taken off: the amounts they gave no longer fit, so it's even again.
    setUneven(false);
    setChoice('even');
    commitEven(ids);
  };

  const toggleOptions = () => {
    // Folding it away keeps what was saved on; a choice that wasn't saved goes back to what is on.
    if (sheet) setChoice(uneven ? draft.mode : 'even');
    setSheet((o) => !o);
  };

  // Folded away, the toggle says what it was saved as.
  const nameOf = (id: string) => { const p = people.find((x) => x.id === id); return p ? (isMe(p) ? 'me' : p.name) : ''; };
  const helper = !many ? null
    : uneven ? `Not split evenly: ${payers.map((p) => `${nameOf(p.personId)} ${fmt(p.amount)}`).join(', ')}`
    : 'Split evenly';

  return (
    <View>
      <FieldLabel>WHO COVERED THE BILL</FieldLabel>
      <RatPicker
        rats={people.map((person, i) => ({ id: person.id, name: person.name, index: i }))}
        selected={picked}
        onToggle={toggle}
      />
      {many && (
        <>
          <DetailsToggle noun="options" summary={helper ?? undefined} open={sheet} onPress={toggleOptions} style={s.toggle} />
        </>
      )}

      {sheet && many && (
        <UnevenOptions
          people={meFirst(people.map((person, i) => ({ person, i })).filter(({ person }) => picked.includes(person.id)), ({ person }) => person.name, myName)}
          total={total}
          choice={choice}
          draft={draft}
          onDraft={setDraft}
          onChoice={(c) => { setChoice(c); if (c === 'even' && uneven) { setUneven(false); commitEven(picked); } }}
          onSave={(list) => { setUneven(true); onChange(list); }}
        />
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
                  <XMark color={C.text} />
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

type SplitChoice = 'even' | 'amount' | 'percent';
/** What's been typed under Amount or Percentage, kept while it's folded away or another choice is on. */
type Draft = { mode: 'amount' | 'percent'; values: Record<string, string> };

/** How the rats split it: evenly, or how much each put in as an amount or a percentage. The typed figures are held in `draft` until Save. */
function UnevenOptions({ people, total, choice, draft, onDraft, onChoice, onSave }: {
  people: { person: Person; i: number }[]; total: number;
  choice: SplitChoice; draft: Draft; onDraft: (d: Draft) => void; onChoice: (c: SplitChoice) => void;
  onSave: (payers: Payer[]) => void;
}) {
  const ids = people.map(({ person }) => person.id);
  const { mode, values } = draft;

  const num = (v: Record<string, string>, id: string) => parseAmount(v[id] ?? '') || 0;
  const target = (m: 'amount' | 'percent') => (m === 'percent' ? 100 : total);
  const amountOf = (v: Record<string, string>, m: 'amount' | 'percent', id: string) => (m === 'percent' ? (total * num(v, id)) / 100 : num(v, id));
  const given = round2(ids.reduce((a, id) => a + num(values, id), 0));
  const left = round2(target(mode) - given);
  const unit = (n: number) => (mode === 'percent' ? `${n}%` : fmt(n));
  const balanced = Math.abs(left) < 0.005 && given > 0;

  const setValue = (id: string, text: string) => onDraft({ mode, values: { ...values, [id]: sanitizeNumberInput(text) } });
  const pick = (c: SplitChoice) => {
    if (c === choice) return;
    selectionHaptic();
    if (c === 'even') { onChoice(c); return; }
    // Carry what's typed across, so 50% becomes half the bill and back.
    if (c !== mode) {
      onDraft({ mode: c, values: Object.fromEntries(ids.filter((id) => num(values, id) > 0).map((id) => {
        const n = num(values, id);
        return [id, c === 'percent' ? (total > 0 ? pctText((n / total) * 100) : '') : ((n * total) / 100).toFixed(2)];
      })) });
    }
    onChoice(c);
  };
  const save = () => {
    const list = ids.filter((id) => num(values, id) > 0).map((personId) => ({ personId, amount: round2(amountOf(values, mode, personId)) }));
    // Percentages can leave a cent over or short; the last rat takes it.
    list[list.length - 1].amount = round2(total - list.slice(0, -1).reduce((a, x) => a + x.amount, 0));
    onSave(list);
  };

  return (
    <View style={s.options}>
      <FieldLabel>HOW DID THEY SPLIT IT?</FieldLabel>
      <View style={s.chips}>
        <PersonChip black name="Evenly" index={0} selected={choice === 'even'} onPress={() => pick('even')} />
        <PersonChip black name={`${getCurrencySymbol(getDisplayCurrency())} Amount`} index={0} selected={choice === 'amount'} onPress={() => pick('amount')} />
        <PersonChip black name="% Percentage" index={0} selected={choice === 'percent'} onPress={() => pick('percent')} />
      </View>
      {choice !== 'even' && (
        <>
          <HelperText>Whatever a rat puts in is taken off what they owe.</HelperText>
          <View style={s.rows}>
            {people.map(({ person, i }) => (
              <View key={person.id} style={s.row}>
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
              </View>
            ))}
          </View>
          <ProgressSummary
            left={mode === 'percent' ? `${Math.min(given, 100)}% of 100% covered` : `${fmt(Math.min(given, total))} of ${fmt(total)} covered`}
            right={left < -0.005 ? `${unit(round2(-left))} over` : balanced ? 'All covered' : `${unit(Math.max(left, 0))} left`}
            progress={target(mode) > 0 ? given / target(mode) : 0} over={left < -0.005} />
          <View style={s.btns}>
            <Button variant="primary" size="small" label="Save" onPress={save} disabled={!balanced} />
          </View>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  // Every section starts the same distance below the one before (the Bill breakdown's gap on Items).
  section: { marginTop: Spacing.section },
  toggle: { marginTop: Spacing.section },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  options: { marginTop: Spacing.optionsGap },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  // The same size as a rat's chip, outlined with dashes, like the Add chip on Assign.
  multiChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, height: SMALL_HEIGHT,
    borderRadius: 999, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed',
  },
  extra: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1.5, maxWidth: '100%' },
  extraBody: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 13, height: SMALL_HEIGHT - 3, flexShrink: 1 },
  extraX: { paddingHorizontal: 11, height: SMALL_HEIGHT - 3, justifyContent: 'center' },
  multiText: { color: C.text, fontFamily: 'Poppins_600SemiBold', fontSize: 13 },
  rows: { gap: Spacing.sm, paddingVertical: 4, marginTop: 10 },
  name: { ...Type.lineItem, color: C.text, flex: 1 },
  // The part-settle field's box (WhoOwesWho), with its $.
  amount: { width: 110, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: C.bg, borderRadius: InputMetrics.radius, height: 36, paddingHorizontal: Spacing.md },
  sign: { ...Type.pillLabel, color: C.textSub },
  amountText: { flex: 1, minWidth: 0, ...Type.note, color: C.text, padding: 0 },
  btns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 12 },
});
