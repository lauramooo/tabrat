import { useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { CheckCircleIcon, SortIcon, TrashIcon } from '@/components/FigmaIcons';
import { PressBtn } from '@/components/PressBtn';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { InputMetrics } from '@/constants/spacing';
import { fmt, getCurrencySymbol, sanitizeNumberInput, type LedgerLine, type Settlement } from '@/utils/calculator';
import { fmtMonthDay } from '@/utils/date';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Button } from './Button';
import { CenteredModal } from './CenteredModal';
import { Divider } from './Divider';
import { ReceiptFrame } from './ShareImageModal';
import { Text, TextInput } from './Text';

type Tab = 'expenses' | 'summary';
const TABS: { key: Tab; label: string }[] = [
  { key: 'expenses', label: 'Expenses' },
  { key: 'summary', label: 'Summary' },
];

/**
 * Modal shown when tapping a WHO OWES WHO card, in two tabs: Expenses (their statement, payments
 * included, under their balance) and Summary (share, what they paid, payments with each record,
 * what they owe or get back, and a row to record each payment still to be made, fully or partly) — one canonical version
 * (trip/[id].tsx is the reference) so every screen that settles up looks and behaves the same.
 */
export function PayModal({ person, payments, currency, ledger, onOpenExpense, canEditPayment, onEditPayment, onRemovePayment, onClose, onConfirm }: {
  person: string;
  /** Each payment still to be made that they send or get. */
  payments: Settlement[];
  currency?: string;
  /** Their whole statement, adding up to what they owe overall (negative = they get money back). */
  ledger: LedgerLine[];
  /** Tapping an expense line opens that expense (by record id). */
  onOpenExpense?: (id: string) => void;
  /** Whether a recorded payment (by id) may be changed here — tapping it then opens an editor. */
  canEditPayment?: (id: string) => boolean;
  onEditPayment?: (id: string, amount: number) => void;
  onRemovePayment?: (id: string) => void;
  onClose: () => void;
  onConfirm: (payment: Settlement, amount: number) => void;
}) {
  const [tab, setTab] = useState<Tab>('expenses');
  const [partial, setPartial] = useState<Record<string, string>>({});
  // The payment line being edited (amount field + delete / save under it), and its typed amount.
  const [editing, setEditing] = useState<{ id: string; amount: string } | null>(null);
  const editedAmount = parseFloat(editing?.amount ?? '');
  const sym = getCurrencySymbol(currency ?? 'USD');
  const balance = payments.reduce((sum, p) => sum + (p.from === person ? p.amount : -p.amount), 0);
  const key = (p: Settlement) => `${p.from}→${p.to}`;
  // Statement style: their share of an expense is a charge (positive); a bill they paid for others
  // and a payment they make are negative. The running balance is what they owe — negative means
  // they're owed. Payments (money actually changing hands) read green.
  const signed = (n: number) => (n < -0.005 ? `−${fmt(-n, currency)}` : fmt(Math.max(0, n), currency));
  // One fixed height for every tab, so switching tabs never makes the modal jump.
  const { height: windowH } = useWindowDimensions();
  const bodyH = Math.min(440, Math.round(windowH * 0.55));
  // Bank-statement style: each line shows the balance after it.
  const running = ledger.reduce<number[]>((acc, l) => [...acc, (acc[acc.length - 1] ?? 0) + l.amount], []);
  const sum = (f: (l: LedgerLine) => number) => ledger.reduce((t, l) => t + f(l), 0);
  const shareTotal = sum((l) => l.share);
  const paidTotal = sum((l) => l.paid);
  const sentTotal = sum((l) => (l.payment && l.amount < 0 ? -l.amount : 0));
  const receivedTotal = sum((l) => (l.payment && l.amount > 0 ? l.amount : 0));
  const total = (l: LedgerLine) => (l.total != null ? ` · ${fmt(l.total, currency)} total` : '');
  // What the expenses alone come to, before any payments.
  const expenseNet = shareTotal - paidTotal;
  const balanceLabel = balance > 0.005 ? 'Owes' : balance < -0.005 ? 'Gets back' : 'All square';
  // Same text style as a bill's tax / tip lines — label left, amount right.
  // Each recorded payment under its total: when, and between who.
  const paymentRecords = (sent: boolean) => ledger
    .filter((l) => l.payment && (sent ? l.amount < 0 : l.amount > 0))
    .map((l, i) => (
      <View key={`${sent}${i}`} style={[s.ledgerRow, { paddingLeft: 10 }]}>
        <Text style={[s.ledgerSub, { flex: 1 }]} numberOfLines={1}>{fmtMonthDay(l.date)} · {l.paidBy[0]} paid {l.paidTo}</Text>
        <Text style={s.ledgerSub}>{fmt(Math.abs(l.amount), currency)}</Text>
      </View>
    ));
  const summaryStat = (label: string, value: string, tint?: 'green' | 'red') => (
    <View style={s.ledgerRow}>
      <Text style={[s.statLabel, { flex: 1 }]}>{label}</Text>
      <Text style={[s.statAmt, tint === 'green' && s.payment, tint === 'red' && s.red]}>{value}</Text>
    </View>
  );
  return (
    <CenteredModal visible onClose={onClose} title={<Text style={s.title}>{person}</Text>}>
      <View style={s.tabs}>
        {TABS.map((t) => (
          <Button key={t.key} variant="filter" size="small" active={tab === t.key} label={t.label}
            onPress={() => { lightHaptic(); setTab(t.key); }} />
        ))}
      </View>

      <View style={{ height: bodyH }}>
        {tab === 'expenses' && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 8 }}>
            <ReceiptFrame fluid>
              <View style={s.totalRow}>
                <Text style={s.totalLabel}>{balanceLabel}</Text>
                <Text style={s.totalAmt}>{fmt(Math.abs(balance), currency)}</Text>
              </View>
              {ledger.length > 0 && <Divider style={s.divider} />}
              {ledger.length === 0 && <Text style={s.ledgerSub}>No expenses yet</Text>}
              {ledger.length > 0 && (
                <View>
                  {ledger.map((l, j) => {
                    const sub = l.payment
                      ? `${l.paidBy[0]} paid ${l.paidTo}${l.pending ? ' · waiting to confirm' : ''}`
                      : `${l.paidBy.join(' & ')} paid${total(l)}`;
                    const editable = !!l.paymentId && !!canEditPayment?.(l.paymentId);
                    return (
                      <View key={j}>
                        {j > 0 && <Divider style={s.divider} />}
                        <PressBtn
                          style={s.ledgerLine}
                          disabled={!(l.id && onOpenExpense) && !editable}
                          onPress={() => {
                            selectionHaptic();
                            if (l.id && onOpenExpense) onOpenExpense(l.id);
                            else if (editable) setEditing((e) => (e?.id === l.paymentId ? null : { id: l.paymentId!, amount: Math.abs(l.amount).toFixed(2) }));
                          }}
                          activeOpacity={0.6}
                          noShadow
                        >
                          <Text style={s.ledgerSub}>{fmtMonthDay(l.date)}</Text>
                          <View style={s.ledgerRow}>
                            <Text style={[s.ledgerName, { flex: 1 }]} numberOfLines={1}>{l.name}</Text>
                            <Text style={[s.ledgerName, l.payment && (l.amount > 0 ? s.payment : s.red)]}>{l.payment && l.amount > 0 ? `+${fmt(l.amount, currency)}` : signed(l.amount)}</Text>
                          </View>
                          <View style={s.ledgerRow}>
                            <Text style={[s.ledgerSub, { flex: 1 }]} numberOfLines={1}>{sub}</Text>
                            <Text style={s.ledgerSub}>{signed(running[j])}</Text>
                          </View>
                          {/* When they paid, the amount above is what they're owed back — show their own part too. */}
                          {!l.payment && l.paid > 0.005 && (
                            <Text style={s.ledgerSub}>My share: {fmt(l.share, currency)}</Text>
                          )}
                        </PressBtn>
                        {editing && editing.id === l.paymentId && (
                          <View style={s.editRow}>
                            <View style={[s.partialRow, { flex: 1 }]}>
                              <Text style={s.partialSign}>{sym}</Text>
                              <TextInput
                                style={[s.partialInput, { outlineWidth: 0 } as any]}
                                value={editing.amount}
                                onChangeText={(v) => setEditing({ ...editing, amount: sanitizeNumberInput(v) })}
                                keyboardType="decimal-pad"
                                autoFocus
                              />
                            </View>
                            <Button variant="destructive" size="small" label="Delete"
                              icon={<TrashIcon color={C.text} size={13} />}
                              onPress={() => { onRemovePayment?.(editing.id); setEditing(null); }} />
                            <Button variant="primary" size="small" label="Save" disabled={!(editedAmount > 0)}
                              onPress={() => { onEditPayment?.(editing.id, editedAmount); setEditing(null); }} />
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </ReceiptFrame>
          </ScrollView>
        )}

        {tab === 'summary' && (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 4, paddingTop: 8 }}>
            {summaryStat(`${person}'s share`, signed(shareTotal))}
            {paidTotal > 0.005 && summaryStat('Paid for the group', signed(-paidTotal))}
            <Divider style={[s.divider, { marginVertical: 6 }]} />
            {/* Before any payments — what they owe or get back from the expenses alone. */}
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>{expenseNet > 0.005 ? 'Owes' : expenseNet < -0.005 ? 'Gets back' : 'All square'}</Text>
              <Text style={s.totalAmt}>{fmt(Math.abs(expenseNet), currency)}</Text>
            </View>

            {(sentTotal > 0.005 || receivedTotal > 0.005 || payments.length > 0) && (
              <View style={{ gap: 4 }}>
                <Divider style={[s.divider, { marginVertical: 14 }]} />
                <Text style={s.sectionLabel}>Payments</Text>
                {sentTotal > 0.005 && summaryStat('Payments made', signed(-sentTotal), 'red')}
                {sentTotal > 0.005 && paymentRecords(true)}
                {receivedTotal > 0.005 && summaryStat('Payments received', `+${fmt(receivedTotal, currency)}`, 'green')}
                {receivedTotal > 0.005 && paymentRecords(false)}
                {payments.length === 0 && <Text style={s.statLabel}>All paid up</Text>}
              </View>
            )}

            {/* One row per payment still to make: leave the amount empty to pay it all, or type part of it. */}
            {payments.map((p) => {
              const parsed = parseFloat(partial[key(p)] ?? '');
              const amount = parsed > 0 ? Math.min(parsed, p.amount) : p.amount;
              return (
                <View key={key(p)} style={{ gap: 8, marginTop: 12 }}>
                  <View style={s.payHeader}>
                    <Text style={s.payName} numberOfLines={1}>{p.from}</Text>
                    <View style={{ transform: [{ rotate: '90deg' }] }}>
                      <SortIcon size={12} color={C.textSub} />
                    </View>
                    <Text style={[s.payName, { flex: 1 }]} numberOfLines={1}>{p.to}</Text>
                    <Text style={s.statLabel}>{fmt(p.amount, currency)} left</Text>
                  </View>
                  <View style={s.payActions}>
                    <View style={[s.partialRow, { flex: 1 }]}>
                      <Text style={s.partialSign}>{sym}</Text>
                      <TextInput
                        style={[s.partialInput, { outlineWidth: 0 } as any]}
                        value={partial[key(p)] ?? ''}
                        onChangeText={(v) => setPartial((m) => ({ ...m, [key(p)]: sanitizeNumberInput(v) }))}
                        keyboardType="decimal-pad"
                        placeholder={p.amount.toFixed(2)}
                        placeholderTextColor={C.textDim}
                      />
                    </View>
                    <Button
                      variant="primary" size="small" label={`Pay ${fmt(amount, currency)}`} icon={<CheckCircleIcon color={C.text} size={13} />}
                      onPress={() => { setPartial((m) => ({ ...m, [key(p)]: '' })); onConfirm(p, amount); }}
                      style={{ backgroundColor: C.billBg }}
                    />
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </CenteredModal>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: 'Poppins_900Black', fontSize: 20, color: C.text },
  ledgerLine: { paddingVertical: 8 },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ledgerName: { ...Type.pillLabel, color: C.text },
  sectionLabel: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginBottom: 2 },
  statLabel: { ...Type.cardDesc, color: C.textSub },
  statAmt: { ...Type.pillLabel, color: C.textSub },
  ledgerSub: { ...Type.caption, fontFamily: 'Poppins_400Regular', color: C.textDim },
  divider: { backgroundColor: C.border },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  totalLabel: { ...Type.cardTitle, color: C.text },
  totalAmt: { fontFamily: 'Poppins_900Black', fontSize: 18, color: C.text },
  tabs: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  // Payments — money actually changing hands: received in the light green, made in red.
  payment: { color: C.successBg },
  red: { color: C.error },
  payHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payName: { ...Type.pillLabel, color: C.text },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  payActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partialRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.card, borderRadius: InputMetrics.radius, height: InputMetrics.height, paddingHorizontal: 12 },
  partialSign: { ...Type.buttonLg, color: C.textSub },
  partialInput: { flex: 1, minWidth: 0, ...Type.bodySmall, color: C.text, padding: 0 },
});
