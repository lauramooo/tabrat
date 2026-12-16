import { useState, type ComponentProps } from 'react';
import * as Clipboard from 'expo-clipboard';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { AvatarStrip } from '@/components/AvatarStrip';
import { CopyIcon, HomeTypeIcon, PayAppLogoIcon, TripTypeIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { PressBtn } from '@/components/PressBtn';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt, type LedgerLine, type PersonReceipt, type Settlement } from '@/utils/calculator';
import { fmtDateShort } from '@/utils/date';
import { mediumHaptic } from '@/utils/haptics';
import { openPayApp, prettyHandle, type PayMethod } from '@/utils/payMethods';
import { shareText } from '@/utils/share';
import type { SettlePayment } from '@/types';
import { BalanceChip, balanceChipLabel } from './BalanceChip';
import { Button } from './Button';
import { Chevron } from './CircleButtons';
import { useShowCopied } from './CopiedToast';
import { Divider } from './Divider';
import { IconBadge } from './IconBadge';
import { ShareCardHeader } from './ShareImageModal';
import { receiptLineStyles, Statement, statementText } from './Statement';
import { Stamp } from './Stamp';
import { Text } from './Text';
import { TotalsTotal } from './Totals';

// The white receipts on a trip or home's Rats tab: everyone together, or one person's own.

// -- Per-person receipt ----------------------------------------------------------

export function ReceiptSection({ label, mono }: { label: string; mono?: boolean }) {
  return <Text style={[s.rSection, mono && s.mono]}>{label}</Text>;
}

const DOTS = '.'.repeat(120);

/** The dots that run from a name to its amount. Laid out far wider than the space and cut off by the box around them: a Text that is itself too narrow ends in an ellipsis however it's told to clip. */
export function LeaderDots() {
  return (
    <View style={s.leaderBox} pointerEvents="none">
      <Text style={s.leader} aria-hidden>{DOTS}</Text>
    </View>
  );
}

export type ReceiptLineData = { key?: string; name: string; sub?: string; /** Left off, the line is only words ("No items"): no dots, no figure. */ amount?: number; muted?: boolean; divide?: number };

/** The ÷n pill on an item shared between people, sitting just left of the amount. */
export function DivideBadge({ n }: { n: number }) {
  if (n < 2) return null;
  return (
    <View style={s.rDivideBadge}>
      <Text style={s.rDivideText}>÷{n}</Text>
    </View>
  );
}

/**
 * A receipt's closing total, ruled off from the lines above it — set like the total under a bill's
 * own charges on the Items tab, since they are the same figure read in two places.
 */
export function ReceiptTotal({ label = 'Total', amount, currency, mono }: { label?: string; amount: number; currency?: string; mono?: boolean }) {
  return (
    <>
      <Divider style={receiptLineStyles.divider} />
      <TotalsTotal label={label} amount={amount} currency={currency} mono={mono} />
    </>
  );
}

/**
 * One printed line of a receipt — set exactly like a line of a trip or home statement
 * (`receiptLineStyles`): the name and its amount on one row, any detail in small grey type under.
 */
export function ReceiptLine({ name, sub, amount, currency, muted, divide, mono }: ReceiptLineData & { currency?: string; mono?: boolean }) {
  const dim = muted && { color: C.textSub };
  const font = mono && s.mono;
  return (
    <View style={[receiptLineStyles.line, mono && s.monoLine]}>
      <View style={receiptLineStyles.row}>
        <Text style={[receiptLineStyles.name, mono ? { flexShrink: 1 } : { flex: 1 }, font, dim]} numberOfLines={1}>{name}</Text>
        {!!divide && <DivideBadge n={divide} />}
        {/* The dots are laid out far wider than the space and cut off by the box around them: a Text that is
            itself too narrow ends in an ellipsis however it's told to clip. */}
        {mono && amount !== undefined && <LeaderDots />}
        {/* A line that takes money off (a discount, or being treated) reads as a minus, not as a
            currency symbol in front of a negative number. */}
        {amount !== undefined && (
          <Text style={[receiptLineStyles.amount, font, dim]}>
            {amount < -0.005 ? `−${fmt(-amount, currency)}` : fmt(amount, currency)}
          </Text>
        )}
      </View>
      {!!sub && <Text style={[receiptLineStyles.sub, font]} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}

/** A run of receipt lines, ruled off from one another the way a statement's lines are. */
export function ReceiptLines({ lines, currency, mono }: { lines: ReceiptLineData[]; currency?: string; mono?: boolean }) {
  return (
    <View>
      {lines.map((l, i) => (
        <View key={l.key ?? `${l.name}-${i}`}>
          {i > 0 && !mono && <Divider style={receiptLineStyles.divider} />}
          <ReceiptLine name={l.name} sub={l.sub} divide={l.divide} amount={l.amount} muted={l.muted} currency={currency} mono={mono} />
        </View>
      ))}
    </View>
  );
}

/**
 * The grey box that closes every receipt — what's left to settle, in bold. One component so a
 * bill's receipt and a trip or home's end the same way.
 */
/** Someone an owes card sends money to: how much, and the way they like to be paid (none yet if they haven't said). */
export type PayTarget = { name: string; amount: number; method: PayMethod | null; /** Their colour order in the bill's rats. */ index: number };

/**
 * The stub joined under an owes card by a dotted line. One person to pay who has said how: their
 * logo, "lei's Zelle" and the handle in mono (phone numbers in groups of digits), with copy and Go.
 * Otherwise — several people, or someone with no payment info yet — "Zelle + Venmo / 2 places to
 * send" and a chevron that opens a white card under it: a row per person with the amount, copy and
 * Go, or, for someone who hasn't said, a Request button that asks them to add it.
 */
function PayStub({ targets, fg }: { targets: PayTarget[]; fg: string }) {
  const [open, setOpen] = useState(false);
  const showCopied = useShowCopied();
  const copy = async (handle: string) => { mediumHaptic(); await Clipboard.setStringAsync(handle); showCopied(); };
  const request = (x: PayTarget) => { void shareText(`Hey ${x.name}, can you add how you like to be paid in Tab Rat (Account → pay preferences)? I owe you ${fmt(x.amount)}.`); };
  const Logo = ({ x }: { x: PayTarget }) => x.method
    ? <View style={s.rClipLogo}><PayAppLogoIcon app={x.method.app} size={16} /></View>
    : <View style={s.rClipUnknown}><Text style={s.rClipUnknownText}>?</Text></View>;
  const Actions = ({ x }: { x: PayTarget }) => x.method ? (
    <View style={s.rStubActions}>
      <PressBtn onPress={() => copy(x.method!.handle)} activeOpacity={0.6} hitSlop={10} accessibilityLabel={`Copy ${x.method.handle}`}>
        <CopyIcon color={C.text} size={16} />
      </PressBtn>
      <Chevron direction="right" size="medium" onPress={() => { void openPayApp(x.method!, x.amount); }} accessibilityLabel={`Pay ${x.name}`} />
    </View>
  ) : (
    <Button variant="secondary" filled size="small" label="Request" onPress={() => request(x)} />
  );
  const one = targets.length === 1 && targets[0].method ? targets[0] : null;
  const known = targets.filter((x) => x.method);
  const apps = [...new Set(known.map((x) => x.method!.name))];
  return (
    <>
      <View style={s.rClipJoin} pointerEvents="none"><View style={[s.rClipLine, { borderColor: fg }]} /></View>
      {one ? (
        <View style={s.rClip}>
          <Logo x={one} />
          <View style={{ flex: 1 }}>
            <Text style={s.rClipTitle} numberOfLines={1}>{one.name}’s {one.method!.name}</Text>
            <Text style={s.rClipHandle} numberOfLines={1}>{prettyHandle(one.method!.handle)}</Text>
          </View>
          <Actions x={one} />
        </View>
      ) : (
        <PressBtn style={s.rClip} onPress={() => setOpen((o) => !o)} activeOpacity={0.7} accessibilityLabel={`${targets.length} places to send`}>
          {({ pressed }: { pressed: boolean }) => (
            <>
              <View style={s.rClipLogos}>
                {targets.slice(0, 3).map((x, i) => (
                  <View key={x.name} style={i > 0 && { marginLeft: -10 }}><Logo x={x} /></View>
                ))}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.rClipTitle} numberOfLines={1}>{apps.length ? apps.join(' + ') : 'No payment info yet'}</Text>
                <Text style={[s.rBalanceMeta, { color: fg }]} numberOfLines={1}>{targets.map((x) => x.name).join(' + ')}</Text>
              </View>
              <Chevron direction={open ? 'up' : 'down'} size="medium" pressed={pressed} restFill={C.white} />
            </>
          )}
        </PressBtn>
      )}
      {!one && open && (
        <View style={s.rStubList}>
          {targets.map((x, i) => (
            <View key={x.name}>
              {i > 0 && <Divider style={s.rRule} />}
            <View style={s.rStubRow}>
              <Logo x={x} />
              <View style={{ flex: 1 }}>
                <Text style={s.rStubName} numberOfLines={1}>{x.name} <Text style={s.rStubAmount}>{fmt(x.amount)}</Text></Text>
                <Text style={s.rClipHandle} numberOfLines={1}>{x.method ? `${x.method.name} · ${prettyHandle(x.method.handle)}` : 'No payment info yet'}</Text>
              </View>
              <Actions x={x} />
            </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

export function ReceiptSettleBox({ lines, empty, currency, tone, mono, onSettle, onNudge, onReopen, bubbles, payTo }: {
  lines: { label: string; amount: number; /** Said in place of the amount (the settled card's "Settled"). */ display?: string }[];
  /** Shown instead when there's nothing outstanding. */
  empty?: string;
  currency?: string;
  /** Pink for what someone owes, green for what they're owed (the plain card fill for settled, with its own stamp), in the same fills as the balance cards; unset it's grey. */
  tone?: 'owe' | 'owed' | 'settled' | 'treated' | 'nothing';
  /** Set in the receipt's mono capitals. */
  mono?: boolean;
  /** A Settle button in the card, like Send reminder on Home's balance card (the card grows to hold it). Left off what's shared as an image. */
  onSettle?: () => void;
  /** Beside Settle on a rat who owes: reminds them. */
  onNudge?: () => void;
  /** On the payer's owed card, in place of buttons: only those who still owe, overlapped like the group header's. */
  bubbles?: { names: string[]; colorOrder: string[] };
  /** On the settled card: a plain text "Reopen" in place of the button, to take the settling back. */
  onReopen?: () => void;
  /** On an owes card: a stub joined under it by a dotted line: where the person (or people) owed like to be paid, with copy buttons. */
  payTo?: PayTarget[];
}) {
  if (lines.length === 0 && !empty) return null;
  // The owes / is owed card is the group pages' balance card without its rat: the amount first,
  // what it is in small print under it, on the same pink or green.
  if (tone) {
    const fg = tone === 'owe' ? C.tripFg : tone === 'settled' || tone === 'nothing' ? C.textSub : tone === 'treated' ? C.purpleFg : C.billFg;
    return (
      <View style={{ gap: 8 }}>
        {lines.map((l) => (
          <View key={l.label}>
          <View style={[s.rBalanceCard, { backgroundColor: tone === 'owe' ? C.tripBg : tone === 'settled' || tone === 'nothing' ? C.card : tone === 'treated' ? C.purpleBg : C.billBg }, (!!onSettle || !!onReopen || !!bubbles?.names.length) && s.rBalanceCardTall]}>
            <Text style={s.rBalanceAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{l.display ?? fmt(l.amount, currency)}</Text>
            <Text style={[s.rBalanceMeta, { color: fg }]} numberOfLines={1}>{l.label}</Text>
            {!!onSettle && (
              <View style={s.rButtons}>
                <Button variant="black" size="small" label="Settle" onPress={onSettle} />
                {!!onNudge && <Button variant="black" size="small" label="Nudge" onPress={onNudge} />}
              </View>
            )}
            {!!onReopen && (
              <PressBtn style={s.rReopen} onPress={onReopen} activeOpacity={0.6} hitSlop={8}><Text style={s.rReopenText}>Reopen</Text></PressBtn>
            )}
            {!!bubbles?.names.length && (
              <AvatarStrip names={bubbles.names} colorOrder={bubbles.colorOrder} size={28} align="left" max={6} ringColor={C.billBg} style={s.rBubbles} />
            )}
            <View style={[s.rStamp, { top: ((onSettle || onReopen || bubbles?.names.length) ? 112 : 68) / 2 - 24 - STAMP_SIZE / 2 }]}><Stamp side={tone} size={STAMP_SIZE} /></View>
          </View>
          </View>
        ))}
        {/* One stub for the whole card, however many lines it has; the negative margin takes back the gap between the lines so it stays joined to the card above. */}
        {tone === 'owe' && !!payTo?.length && <View style={{ marginTop: -8 }}><PayStub targets={payTo} fg={C.tripFg} /></View>}
      </View>
    );
  }
  return (
    <View style={[s.rSettleBox, tone && { backgroundColor: tone === 'owe' ? C.tripBg : C.billBg, padding: 16 }]}>
      {lines.length === 0 && <Text style={s.rName}>{empty}</Text>}
      {lines.map((l) => (
        <View key={l.label} style={s.rLine}>
          <Text style={[s.rName, { flex: 1 }]} numberOfLines={1}>{l.label}</Text>
          <Text style={[s.rTotalAmt, !!tone && s.rTotalAmtTone]}>{fmt(l.amount, currency)}</Text>
        </View>
      ))}
    </View>
  );
}

const paidByLabel = (paidBy: string[]) =>
  paidBy.length ? `Paid by ${paidBy.join(' & ')}` : 'No payer yet — not counted';

function lineSub(date: string | undefined, rest: string) {
  const d = date ? fmtDateShort(date) : '';
  return [d, rest].filter(Boolean).join(' · ');
}

// What they still owe overall (negative = they get money back), from the payments still to make.
const owedBalance = (r: PersonReceipt) => r.toSend.reduce((sum, t) => sum + t.amount, 0) - r.toReceive.reduce((sum, t) => sum + t.amount, 0);

export function PersonReceiptContent({ person, index, receipt: r, ledger, currency, title, subtitle, ...lineProps }: {
  person: string; index: number; receipt: PersonReceipt; ledger: LedgerLine[]; currency?: string; title: string; subtitle?: string;
} & Pick<ComponentProps<typeof Statement>, 'onPressLine' | 'canPressLine' | 'below'>) {
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={person} index={index} size={44} twoLetter />
        <ShareCardHeader title={person} subtitle={[title, subtitle].filter(Boolean).join(' · ')} />
      </View>

      <Statement ledger={ledger} balance={owedBalance(r)} currency={currency} {...lineProps} />

      <ReceiptSettleBox
        currency={currency}
        lines={[
          ...r.toSend.map((t) => ({ label: `${person} owes ${t.to}`, amount: t.amount })),
          ...r.toReceive.map((t) => ({ label: `${t.from} owes ${person}`, amount: t.amount })),
        ]}
      />
    </>
  );
}

export function personReceiptText(person: string, r: PersonReceipt, ledger: LedgerLine[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [`${person} — ${[title, subtitle].filter(Boolean).join(' · ')}`, '', statementText(ledger, owedBalance(r), currency), ''];
  for (const t of r.toSend) lines.push(`${person} owes ${t.to} ${fmt(t.amount, currency)}`);
  for (const t of r.toReceive) lines.push(`${t.from} owes ${person} ${fmt(t.amount, currency)}`);
  return lines.join('\n');
}

// -- Everyone summary --------------------------------------------------------------

/** The rats summary, laid out like one rat's receipt: the group's picture over the name, each rat's
 *  share, what they paid and where they stand, then every debt still open. */
export function EveryoneReceiptContent({ kind, photoUri, people, receipts, settlements, currency, title, subtitle }: {
  kind: 'Trip' | 'Home';
  /** The trip or home's cover photo; without one its type icon shows. */
  photoUri?: string | null;
  people: string[];
  receipts: Record<string, PersonReceipt>;
  settlements: Settlement[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  const shown = people.filter((p) => receipts[p]);
  const groupTotal = shown.reduce((sum, p) => sum + receipts[p].shareTotal, 0);
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <IconBadge size={64} bg={kind === 'Trip' ? C.tripBg : C.homeBg} photoUri={photoUri}>
          {kind === 'Trip' ? <TripTypeIcon color={C.tripFg} size={28} /> : <HomeTypeIcon color={C.homeFg} size={28} />}
        </IconBadge>
        <ShareCardHeader title={title} subtitle={subtitle} />
      </View>

      <View>
        {shown.map((p, i) => (
          <View key={p}>
            {i > 0 && <Divider style={s.rRule} />}
            <View style={s.rPerson}>
              <Avatar name={p} index={people.indexOf(p)} size={32} twoLetter />
              <View style={{ flex: 1 }}>
                <Text style={s.rName} numberOfLines={1}>{p}</Text>
                <Text style={s.rDetail} numberOfLines={1}>Share {fmt(receipts[p].shareTotal, currency)} · Paid {fmt(receipts[p].paidTotal, currency)}</Text>
              </View>
              <BalanceChip balance={receipts[p].balance} currency={currency} />
            </View>
          </View>
        ))}
        <Divider style={s.rRule} />
        <TotalsTotal label="Group total" amount={groupTotal} currency={currency} />
      </View>

      <ReceiptSettleBox
        currency={currency}
        empty="Settled"
        lines={settlements.map((t) => ({ label: `${t.from} owes ${t.to}`, amount: t.amount }))}
      />
    </>
  );
}

export function everyoneReceiptText(people: string[], receipts: Record<string, PersonReceipt>, settlements: Settlement[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), ''];
  for (const p of people) {
    const r = receipts[p];
    if (r) lines.push(`${p}: share ${fmt(r.shareTotal, currency)}, paid ${fmt(r.paidTotal, currency)} — ${balanceChipLabel(r.balance, currency).toLowerCase()}`);
  }
  lines.push('');
  if (settlements.length === 0) lines.push('Settled');
  for (const t of settlements) lines.push(`${t.from} owes ${t.to} ${fmt(t.amount, currency)}`);
  return lines.join('\n');
}

// -- Who owes who ----------------------------------------------------------------

const paymentNote = (x: SettlePayment) => (x.confirmed === false ? 'waiting to confirm' : '');

/** What the dashboard's WHO OWES WHO shares: the debts still open, then the payments already made. */
export function SettleReceiptContent({ settlements, payments, currency, title, subtitle }: {
  settlements: Settlement[];
  /** Newest first. */
  payments: SettlePayment[];
  currency?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <>
      <ShareCardHeader title={title} subtitle={subtitle} />

      <ReceiptSection label="Who owes who" />
      {settlements.length === 0 && <Text style={s.rSub}>All settled up</Text>}
      {settlements.map((t) => (
        <ReceiptLine key={`${t.from}→${t.to}`} name={`${t.from} owes ${t.to}`} amount={t.amount} currency={currency} />
      ))}

      {payments.length > 0 && (
        <>
          <Divider style={s.rDivider} />
          <ReceiptSection label="Settled so far" />
          {payments.map((x) => (
            <ReceiptLine key={x.id} name={`${x.from} settled with ${x.to}`} sub={lineSub(x.date, paymentNote(x))} amount={x.amount} currency={currency} muted />
          ))}
        </>
      )}
    </>
  );
}

export function settleReceiptText(settlements: Settlement[], payments: SettlePayment[], currency: string | undefined, title: string, subtitle?: string) {
  const lines = [[title, subtitle].filter(Boolean).join(' — '), '', 'Who owes who'];
  if (settlements.length === 0) lines.push('  All settled up');
  for (const t of settlements) lines.push(`  ${t.from} owes ${t.to} ${fmt(t.amount, currency)}`);
  if (payments.length) {
    lines.push('', 'Settled so far');
    for (const x of payments) lines.push(`  ${x.from} settled with ${x.to} ${fmt(x.amount, currency)}${paymentNote(x) ? ` (${paymentNote(x)})` : ''}`);
  }
  return lines.join('\n');
}

const STAMP_SIZE = 96;

const s = StyleSheet.create({
  // Tighter than a statement's lines: a bill's items run together like a printed receipt.
  monoLine: { paddingVertical: 4 },
  // BalanceCard's compact card (amount over small print), minus the rat.
  rBalanceCard: { borderRadius: Radius.lg, padding: Spacing.md, paddingRight: STAMP_SIZE + 50, height: 68, justifyContent: 'center', marginTop: 32 },
  // Pressed on the card's right end, standing out over its top edge.
  // Its centre sits 24 above the card's middle, whatever the card's height (set where it's drawn).
  rStamp: { position: 'absolute', right: 40 },
  rBalanceAmount: { ...Type.h3, color: C.text, lineHeight: 24 },
  rBalanceMeta: { ...Type.caption },
  // Room for the Settle button under the two lines of text: the amount (24) + the small print (~18) + the button (32) + the gaps.
  rBalanceCardTall: { height: 112 },
  // The pay-here clip under an owes card: a short strip of the same fill, both cards keeping their rounded corners, with a dotted line across the seam between them.
  rClipJoin: { height: 2, marginVertical: -1, paddingHorizontal: Radius.lg, zIndex: 1 },
  rClipLine: { borderTopWidth: 2, borderStyle: 'dotted' },
  rClip: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.lg, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, minHeight: 56, backgroundColor: C.tripBg },
  rClipLogos: { flexDirection: 'row', alignItems: 'center' },
  rClipLogo: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  rClipTitle: { ...Type.pillLabel, color: C.text },
  rClipHandle: { fontFamily: 'Poppins_400Regular', fontSize: 13, color: C.textSub },
  rClipUnknown: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.oweSoft, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  rClipUnknownText: { fontFamily: 'Poppins_700Bold', fontSize: 14, lineHeight: 20, color: C.tripFg },
  rStubList: { backgroundColor: C.bg, borderRadius: Radius.lg, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, marginTop: Spacing.sm },
  rStubActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  rStubRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.md },
  rStubName: { ...Type.pillLabel, color: C.text },
  rStubAmount: { ...Type.pillLabel, color: C.textSub },
  rReopen: { alignSelf: 'flex-start', marginTop: Spacing.sm },
  rReopenText: { ...Type.caption, color: C.textDim, textDecorationLine: 'underline' },
  rButtons: { flexDirection: 'row', alignSelf: 'flex-start', gap: Spacing.sm, marginTop: Spacing.sm },
  rBubbles: { marginTop: Spacing.sm },
  rSettleBtn: { alignSelf: 'flex-start', marginTop: Spacing.sm },
  mono: { fontFamily: 'DMMono_400Regular', textTransform: 'uppercase' },
  // Leader dots from the name (and its ÷n chip) to the amount.
  leaderBox: { flex: 1, overflow: 'hidden', height: 21 },
  leader: { width: 2000, fontFamily: 'DMMono_400Regular', fontSize: 14, lineHeight: 21, color: C.textDim },
  rSection: { ...Type.fieldLabel, color: C.textSub, textTransform: 'uppercase', marginTop: 8 },
  rLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rName: { ...Type.pillLabel, color: '#1a1a1a' },
  rSub: { ...Type.caption, color: C.textSub },
  rDivider: { backgroundColor: '#eee', marginVertical: 4 },
  rDetail: { ...Type.caption, fontFamily: 'Poppins_400Regular', color: C.textDim },
  rRule: { backgroundColor: C.border },
  rPerson: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  rTotalAmt: { fontFamily: 'Poppins_900Black', fontSize: 16, color: '#1a1a1a' },
  rTotalAmtTone: { fontSize: 22 },
  rSettleBox: { backgroundColor: '#f4f4f4', borderRadius: 12, padding: 12, gap: 6, marginTop: 8 },
  // The negative margin and fixed line height keep the pill from making its line any taller than the name beside it.
  rDivideBadge: { backgroundColor: C.border, borderRadius: 999, paddingHorizontal: 6, marginVertical: -4, flexShrink: 0 },
  rDivideText: { color: C.textSub, textTransform: 'uppercase', fontFamily: 'DMMono_500Medium', fontSize: 11, lineHeight: 16 },
});
