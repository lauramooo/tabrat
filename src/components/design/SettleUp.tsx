import { StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { PersonChip } from '@/components/PersonChip';
import { SendIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { fmt, personReceipt, type PersonReceipt, type Settlement, type SettleMode } from '@/utils/calculator';
import { fmtDateShort } from '@/utils/date';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { Button } from './Button';
import { Divider } from './Divider';
import { ShareCardHeader, ShareImageModal, shareCardStyles } from './ShareImageModal';
import { Text } from './Text';

export const SETTLE_MODE_LABELS: Record<SettleMode, string> = {
  simple: 'Simple',
  fewer: 'Fewer payments',
};
const SETTLE_MODES: SettleMode[] = ['simple', 'fewer'];

/**
 * Simple / Fewer payments toggle + Share button that sits under a WHO OWES WHO label —
 * shared by trip/[id].tsx and home/[id].tsx so both settle-up dashboards stay identical.
 */
export function SettleModeBar({ mode, onModeChange, onShare }: {
  mode: SettleMode;
  onModeChange: (mode: SettleMode) => void;
  onShare: () => void;
}) {
  return (
    <View style={s.bar}>
      <View style={s.toggle}>
        {SETTLE_MODES.map((m) => (
          <Button key={m} variant="filter" size="small" active={mode === m} label={SETTLE_MODE_LABELS[m]}
            onPress={() => { lightHaptic(); onModeChange(m); }} />
        ))}
      </View>
      <Button variant="secondary" size="small" label="Share" icon={<SendIcon color={C.text} size={13} />}
        onPress={() => { selectionHaptic(); onShare(); }} />
    </View>
  );
}

function SettleUpCardContent({ settlements, people, currency, title, subtitle, mode }: {
  settlements: Settlement[]; people: string[]; currency?: string; title: string; subtitle?: string; mode: SettleMode;
}) {
  return (
    <>
      <ShareCardHeader title={title} subtitle={subtitle} />
      <Text style={s.cardCaption}>
        {mode === 'simple' ? 'Who owes who' : 'Who owes who · fewer payments'}
      </Text>
      {settlements.length === 0 && <Text style={s.cardEmpty}>Everyone&apos;s settled up</Text>}
      {settlements.map((t, i) => {
        const idx = people.indexOf(t.from);
        return (
          <View key={`${t.from}→${t.to}`}>
            <View style={shareCardStyles.row}>
              <Avatar name={t.from} index={idx >= 0 ? idx : i} size={32} twoLetter />
              <View style={{ flex: 1 }}>
                <Text style={shareCardStyles.personName} numberOfLines={1}>{t.from}</Text>
                <Text style={s.cardPays} numberOfLines={1}>pays {t.to}</Text>
              </View>
              <Text style={shareCardStyles.bigAmount}>{fmt(t.amount, currency)}</Text>
            </View>
            {i < settlements.length - 1 && <View style={shareCardStyles.sep} />}
          </View>
        );
      })}
    </>
  );
}

function settleUpAsText(settlements: Settlement[], currency: string | undefined, title: string, subtitle?: string) {
  const header = [title, subtitle].filter(Boolean).join(' — ');
  const lines = settlements.length
    ? settlements.map((t) => `${t.from} pays ${t.to} ${fmt(t.amount, currency)}`)
    : ["Everyone's settled up"];
  return [header, '', 'Who owes who', ...lines].join('\n');
}

/** Share-as-image sheet for a trip/home's who owes who, with both settle modes to pick from. */
export function SettleUpShareModal({ title, subtitle, people, currency, settlements, initialMode, onClose }: {
  title: string;
  subtitle?: string;
  /** Group's people in display order — keeps avatar colors matching the dashboard. */
  people: string[];
  currency?: string;
  settlements: Record<SettleMode, Settlement[]>;
  initialMode: SettleMode;
  onClose: () => void;
}) {
  return (
    <ShareImageModal
      title="Share who owes who"
      fileName="who-owes-who.png"
      initialKey={initialMode}
      onClose={onClose}
      variants={SETTLE_MODES.map((m) => ({
        key: m,
        label: SETTLE_MODE_LABELS[m],
        content: <SettleUpCardContent settlements={settlements[m]} people={people} currency={currency} title={title} subtitle={subtitle} mode={m} />,
        text: settleUpAsText(settlements[m], currency, title, subtitle),
      }))}
    />
  );
}

// -- Per-person receipt ----------------------------------------------------------

type ReceiptRecord = Parameters<typeof personReceipt>[0][number];

function ReceiptSection({ label }: { label: string }) {
  return <Text style={s.rSection}>{label}</Text>;
}

function ReceiptLine({ name, sub, amount, currency, muted }: { name: string; sub?: string; amount: number; currency?: string; muted?: boolean }) {
  return (
    <View style={s.rLine}>
      <View style={{ flex: 1 }}>
        <Text style={[s.rName, muted && { color: C.textSub }]} numberOfLines={1}>{name}</Text>
        {!!sub && <Text style={s.rSub} numberOfLines={1}>{sub}</Text>}
      </View>
      <Text style={[s.rAmt, muted && { color: C.textSub }]}>{fmt(amount, currency)}</Text>
    </View>
  );
}

function ReceiptTotal({ label, amount, currency }: { label: string; amount: number; currency?: string }) {
  return (
    <>
      <Divider style={s.rDivider} />
      <View style={s.rLine}>
        <Text style={[s.rTotalLabel, { flex: 1 }]}>{label}</Text>
        <Text style={s.rTotalAmt}>{fmt(amount, currency)}</Text>
      </View>
    </>
  );
}

const paidByLabel = (paidBy: string[]) =>
  paidBy.length ? `Paid by ${paidBy.join(' & ')}` : 'No payer yet — not counted';

function lineSub(date: string | undefined, rest: string) {
  const d = date ? fmtDateShort(date) : '';
  return [d, rest].filter(Boolean).join(' · ');
}

function PersonReceiptContent({ person, index, receipt: r, currency, title, subtitle }: {
  person: string; index: number; receipt: PersonReceipt; currency?: string; title: string; subtitle?: string;
}) {
  const settled = r.toSend.length === 0 && r.toReceive.length === 0;
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={person} index={index} size={44} twoLetter />
        <ShareCardHeader title={person} subtitle={[title, subtitle].filter(Boolean).join(' · ')} />
      </View>

      <ReceiptSection label="Your share" />
      {r.shares.length === 0 && <Text style={s.rSub}>Nothing yet</Text>}
      {r.shares.map((x, i) => (
        <ReceiptLine key={i} name={x.name} sub={lineSub(x.date, paidByLabel(x.paidBy))} amount={x.amount} currency={currency} muted={x.paidBy.length === 0} />
      ))}
      <ReceiptTotal label="Your share total" amount={r.shareTotal} currency={currency} />

      {r.paid.length > 0 && (
        <>
          <ReceiptSection label="You paid" />
          {r.paid.map((x, i) => (
            <ReceiptLine key={i} name={x.name} sub={lineSub(x.date, '')} amount={x.amount} currency={currency} />
          ))}
          <ReceiptTotal label="You paid in total" amount={r.paidTotal} currency={currency} />
        </>
      )}

      {(r.sent.length > 0 || r.received.length > 0) && (
        <>
          <ReceiptSection label="Already settled" />
          {r.sent.map((x) => <ReceiptLine key={`s${x.name}`} name={`You sent ${x.name}`} amount={x.amount} currency={currency} />)}
          {r.received.map((x) => <ReceiptLine key={`r${x.name}`} name={`${x.name} sent you`} amount={x.amount} currency={currency} />)}
        </>
      )}

      <View style={s.rSettleBox}>
        <Text style={s.rSettleTitle}>
          {settled ? 'All square' : r.balance < 0 ? `You owe ${fmt(-r.balance, currency)}` : `You're owed ${fmt(r.balance, currency)}`}
        </Text>
        {r.toSend.map((t) => (
          <View key={`to${t.to}`} style={s.rLine}>
            <Text style={[s.rName, { flex: 1 }]}>Zelle {t.to}</Text>
            <Text style={s.rTotalAmt}>{fmt(t.amount, currency)}</Text>
          </View>
        ))}
        {r.toReceive.map((t) => (
          <View key={`from${t.from}`} style={s.rLine}>
            <Text style={[s.rName, { flex: 1 }]}>{t.from} Zelles you</Text>
            <Text style={s.rTotalAmt}>{fmt(t.amount, currency)}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

function personReceiptText(person: string, r: PersonReceipt, currency: string | undefined, title: string, subtitle?: string) {
  const lines = [`${person} — ${[title, subtitle].filter(Boolean).join(' · ')}`, '', 'Your share'];
  for (const x of r.shares) lines.push(`  ${x.name} (${paidByLabel(x.paidBy)}) ${fmt(x.amount, currency)}`);
  lines.push(`Your share total: ${fmt(r.shareTotal, currency)}`);
  if (r.paid.length) {
    lines.push('', 'You paid');
    for (const x of r.paid) lines.push(`  ${x.name} ${fmt(x.amount, currency)}`);
    lines.push(`You paid in total: ${fmt(r.paidTotal, currency)}`);
  }
  if (r.sent.length || r.received.length) {
    lines.push('', 'Already settled');
    for (const x of r.sent) lines.push(`  You sent ${x.name} ${fmt(x.amount, currency)}`);
    for (const x of r.received) lines.push(`  ${x.name} sent you ${fmt(x.amount, currency)}`);
  }
  lines.push('');
  for (const t of r.toSend) lines.push(`Zelle ${t.to} ${fmt(t.amount, currency)}`);
  for (const t of r.toReceive) lines.push(`${t.from} Zelles you ${fmt(t.amount, currency)}`);
  if (!r.toSend.length && !r.toReceive.length) lines.push('All square');
  return lines.join('\n');
}

/**
 * Receipt-style image for each person in a trip/home: their share of every expense (and who paid
 * it), what they paid, payments already made, and exactly who to Zelle. Pick the person with the
 * toggle; `settlements` should be the same who owes who the dashboard shows, so the two agree.
 */
export function PersonReceiptModal({ title, subtitle, people, currency, records, payments, settlements, initialPerson, onClose }: {
  title: string;
  subtitle?: string;
  people: string[];
  currency?: string;
  records: ReceiptRecord[];
  payments: Array<{ from: string; to: string; amount: number }>;
  settlements: Settlement[];
  initialPerson?: string;
  onClose: () => void;
}) {
  return (
    <ShareImageModal
      title="Receipts"
      fileName={(name) => `${name}-receipt.png`}
      initialKey={initialPerson}
      onClose={onClose}
      variants={people.map((person, i) => {
        const receipt = personReceipt(records, payments, settlements, person);
        return {
          key: person,
          label: person,
          content: <PersonReceiptContent person={person} index={i} receipt={receipt} currency={currency} title={title} subtitle={subtitle} />,
          text: personReceiptText(person, receipt, currency, title, subtitle),
        };
      })}
    />
  );
}

/** "RECEIPTS" row: one chip per person, opening that person's receipt. */
export function ReceiptPeopleRow({ people, onPick }: { people: string[]; onPick: (person: string) => void }) {
  return (
    <View style={s.chips}>
      {people.map((p, i) => (
        <PersonChip key={p} name={p} index={i} onPress={() => { selectionHaptic(); onPick(p); }} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rSection: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginTop: 8 },
  rLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rName: { ...Type.pillLabel, color: '#1a1a1a' },
  rSub: { ...Type.caption, color: C.textSub },
  rAmt: { ...Type.pillLabel, color: '#1a1a1a' },
  rDivider: { backgroundColor: '#eee', marginVertical: 4 },
  rTotalLabel: { ...Type.cardTitle, color: '#1a1a1a' },
  rTotalAmt: { fontFamily: 'Poppins_900Black', fontSize: 16, color: '#1a1a1a' },
  rSettleBox: { backgroundColor: '#f4f4f4', borderRadius: 12, padding: 12, gap: 6, marginTop: 8 },
  rSettleTitle: { fontFamily: 'Poppins_900Black', fontSize: 18, color: '#1a1a1a' },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  toggle: { flexDirection: 'row', gap: 8, flexShrink: 1, flexWrap: 'wrap' },
  cardCaption: { ...Type.fieldLabel, color: C.textSub, textAlign: 'center', textTransform: 'uppercase', marginBottom: 4 },
  cardEmpty: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', paddingVertical: 8 },
  cardPays: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },
});
