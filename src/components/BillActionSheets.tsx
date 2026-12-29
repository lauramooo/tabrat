import { cloneElement, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { AlertIcon, BellIcon, CheckCircleIcon, ReopenIcon, SaveIcon, SendIcon } from '@/components/FigmaIcons';
import { AppInput, BottomSheet, Button, CheckMark, Chevron, CopiedToastHost, FanMenu, FieldLabel, FooterBar, measureFanAnchor, ModalButtons, SegmentedToggle, TurningPlus, useShowToast, type FanAnchor, type FanItem } from '@/components/design';
import type { PaymentMethod } from '@/types';
import { InFooter } from '@/components/design/FooterBar';
import { PressBtn } from '@/components/PressBtn';
import { Text } from '@/components/design/Text';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { fmt, sanitizeNumberInput } from '@/utils/calculator';
import { lightHaptic, mediumHaptic, selectionHaptic, successHaptic } from '@/utils/haptics';

/** One line of a sheet's details: the rat, who owes whom ("Lei owes Laura"), and how much. `note` is a second line, only when there's something to warn of. */
export type SheetRow = { key: string; name: string; index: number; sub: string; amount: number; note?: string; /** Settled, but not by anyone here to take back. */ locked?: boolean };

/** A line's own action: does it at once and hands back what undoes it. */
type RowAct = (key: string, amount: number, method?: PaymentMethod) => () => void;

/** How the payments in a group's sheet were made: through a pay app (unset), cash, or another way. */
const METHODS: { key: 'app' | 'cash' | 'other'; label: string }[] = [
  { key: 'app', label: 'Pay app' },
  { key: 'cash', label: 'Cash' },
  { key: 'other', label: 'Other way' },
];

const cents = (n: number) => Math.round(n * 100) / 100;

/** A sheet's line: the rat, who owes whom, then whatever sits at the right. */
function RowLine({ r, muted, children }: { r: SheetRow; muted?: boolean; children?: React.ReactNode }) {
  return (
    <View style={s.row}>
      <Avatar name={r.name} index={r.index} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={[s.name, muted && s.mutedText]} numberOfLines={1}>{r.sub}</Text>
        {!!r.note && <Text style={s.sub} numberOfLines={1}>{r.note}</Text>}
      </View>
      {children}
    </View>
  );
}

const cloneSpaced = (el: React.ReactElement<{ spaced?: boolean }>, spaced: boolean) => cloneElement(el, { spaced });

/** A heading that folds its lines away, like a group's settled payments. */
function SheetSection({ label, open, onToggle, spaced, children }: { label: string; open: boolean; onToggle: () => void; /** The second section: set off from the first by a full step. */ spaced?: boolean; children: React.ReactNode }) {
  return (
    <View style={[s.section, spaced && { marginTop: Spacing.md }]}>
      <PressBtn style={s.sectionToggle} onPress={() => { selectionHaptic(); onToggle(); }} hitSlop={10} activeOpacity={0.6} noShadow accessibilityState={{ expanded: open }}>
        {({ pressed }: { pressed: boolean }) => (
          <>
            <FieldLabel style={{ marginBottom: 0 }}>{label}</FieldLabel>
            <Chevron open={open} pressed={pressed} color={C.textDim} size="small" />
          </>
        )}
      </PressBtn>
      {open && children}
    </View>
  );
}

/**
 * A bill's or a group's footer, the same on both: Save (or Done), then More options. Save shows while something has
 * changed since the page was opened; it only reassures (everything is already saved as it's made) — a haptic and a
 * "Saved" chip — and then turns into Done, which leaves. More options fans out the + button's menu: Nudge (while
 * anyone owes you), Settle (while anyone owes), Reopen (once anyone has paid) and Share.
 */
export function SettleFooter(props: SettleFooterProps) {
  // Its own chip host, so Save's "Saved" shows on every page the footer is on.
  return <CopiedToastHost><SettleFooterBar {...props} /></CopiedToastHost>;
}

type SettleFooterProps = {
  /** How many still owe, and how many have paid. */
  owing: number;
  settled: number;
  /** Settle (false) or Reopen (true): opens the settle sheet leading with that side. */
  onSettle: (reopen: boolean) => void;
  /** Whether there's anyone to remind (someone owes you here). */
  canNudge: boolean;
  onNudge: () => void;
  canShare?: boolean;
  onShare: () => void;
  /** "Something's off": flag the bill as not right for you (`FlagSheet`). Unset when you can't (not on it, or already flagged). */
  onFlag?: () => void;
  /** Something has changed since the page was opened: the button says Save, not Done. */
  changed: boolean;
  /** Save was tapped: what's there now is the new starting point, so the button turns to Done. */
  onSaved: () => void;
  onDone: () => void;
};

function SettleFooterBar({ owing, settled, onSettle, canNudge, onNudge, canShare = true, onShare, onFlag, changed, onSaved, onDone }: SettleFooterProps) {
  const showToast = useShowToast();
  const moreRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<FanAnchor | null>(null);
  const items: FanItem[] = [
    ...(owing > 0 && canNudge ? [{ key: 'nudge', label: 'Nudge', Icon: BellIcon, pressBorderColor: AVATAR_PALETTE[0].bg, onPress: () => { mediumHaptic(); onNudge(); } }] : []),
    ...(owing > 0 ? [{ key: 'settle', label: 'Settle', Icon: CheckCircleIcon, pressBorderColor: AVATAR_PALETTE[1].bg, onPress: () => { mediumHaptic(); onSettle(false); } }] : []),
    ...(settled > 0 ? [{ key: 'reopen', label: 'Reopen', Icon: ReopenIcon, pressBorderColor: AVATAR_PALETTE[2].bg, onPress: () => { mediumHaptic(); onSettle(true); } }] : []),
    ...(canShare ? [{ key: 'share', label: 'Share', Icon: SendIcon, pressBorderColor: AVATAR_PALETTE[3].bg, onPress: () => { lightHaptic(); onShare(); } }] : []),
    ...(onFlag ? [{ key: 'flag', label: 'Something’s off', Icon: AlertIcon, pressBorderColor: AVATAR_PALETTE[4].bg, onPress: () => { lightHaptic(); onFlag(); } }] : []),
  ];
  const more = (
    <Button variant="primary" size="big" label="More options" icon={<TurningPlus />} disabled={!items.length}
      onPress={() => { lightHaptic(); measureFanAnchor(moreRef, setAnchor); }} />
  );
  return (
    <FooterBar row>
      {changed ? (
        <Button variant="secondary" size="big" label="Save" icon={<SaveIcon color={C.text} />}
          onPress={() => { successHaptic(); onSaved(); showToast({ message: 'Saved' }); }} style={s.side} />
      ) : (
        <Button variant="secondary" size="big" label="Done" onPress={() => { lightHaptic(); onDone(); }} style={s.side} />
      )}
      <View ref={moreRef} collapsable={false} style={{ flex: 1 }}>{more}</View>
      {anchor && (
        <FanMenu anchor={anchor} items={items} onClose={() => setAnchor(null)}
          // The same black footer button, over the dim in its place, its + turned into the X that closes the menu.
          button={MoreCopy} />
      )}
    </FooterBar>
  );
}

/** More options over the fan's dim, in its own place: the same black footer button, its + turned into the X that closes the menu. */
function MoreCopy({ turn, onPress }: { turn: Animated.Value; onPress: () => void }) {
  return (
    <InFooter.Provider value>
      <Button variant="primary" size="big" label="More options" icon={<TurningPlus turn={turn} />} onPress={() => { lightHaptic(); onPress(); }} />
    </InFooter.Provider>
  );
}

/**
 * Mark settled / Reopen: one sheet, two sections — who still owes and who's already paid — with the line that
 * acts on its own (Settle on the first, Reopen on the second) and one button at the bottom that acts on all of
 * them. They differ only in which comes first and which is open: Mark settled leads with who still owes,
 * Reopen with who's already paid. A line that's acted on moves to the other section, where its button undoes it.
 * `onConfirm` runs once the sheet has dropped; if it hands back an undo, the black Undo chip offers it.
 */
export function SettleSheet({ reopen: liveReopen, rows: owingRows, settledRows = [], onSettleRow, onReopenRow, onConfirm, onClose, withMethod }: {
  reopen: boolean;
  /** Who still owes, with what. */
  rows: SheetRow[];
  /** Who's already paid. */
  settledRows?: SheetRow[];
  /** A line's own Settle: does it at once and hands back what undoes it. */
  onSettleRow?: RowAct;
  /** A line's own Reopen: the same. */
  onReopenRow?: (key: string) => () => void;
  /** The bottom button; `reopen` says which sheet it is. */
  onConfirm: (amounts: Record<string, number>, reopen: boolean, method?: PaymentMethod) => (() => void) | void;
  onClose: () => void;
  /** A group's sheet: asks how it was paid (a bill keeps its own paid marks, which don't say). */
  withMethod?: boolean;
}) {
  const showToast = useShowToast();
  // The lines as they were when it opened, and the mode it opened in: settling the last rat from here mustn't
  // turn the sheet into a Reopen sheet under their finger.
  const [owing0] = useState(owingRows);
  const [paid0] = useState(settledRows);
  const [reopen] = useState(liveReopen);
  const [text, setText] = useState<Record<string, string>>({});
  // Lines acted on from here, by key: what puts each back.
  const [flipped, setFlipped] = useState<Record<string, () => void>>({});
  const [showOwing, setShowOwing] = useState(!reopen);
  const [showPaid, setShowPaid] = useState(reopen);
  const [methodKey, setMethodKey] = useState<'app' | 'cash' | 'other'>('app');
  const method = withMethod && methodKey !== 'app' ? methodKey : undefined;

  const amountOf = (r: SheetRow) => {
    const n = text[r.key] === undefined ? r.amount : parseFloat(text[r.key]);
    return Number.isFinite(n) ? cents(n) : 0;
  };
  const owing = [...owing0.filter((r) => !flipped[r.key]), ...paid0.filter((r) => flipped[r.key])];
  const paid = [...paid0.filter((r) => !flipped[r.key]), ...owing0.filter((r) => flipped[r.key])];
  const flip = (key: string, back: (() => void) | undefined) => { if (back) setFlipped((f) => ({ ...f, [key]: back })); };
  const unflip = (key: string) => { flipped[key]?.(); setFlipped((f) => { const { [key]: _gone, ...rest } = f; return rest; }); };

  // What the bottom button acts on: the lines still owing (with their amounts), or the paid ones that can be taken back.
  const pickedOwing = owing0.filter((r) => !flipped[r.key] && amountOf(r) > 0.005).map((r) => ({ row: r, amount: amountOf(r) }));
  const pickedPaid = paid0.filter((r) => !flipped[r.key] && !r.locked);
  const count = reopen ? pickedPaid.length : pickedOwing.length;
  const total = pickedOwing.reduce((sum, x) => sum + x.amount, 0);

  const owingSection = owing.length > 0 && (
    <SheetSection key="owing" label="STILL OWE" open={showOwing} onToggle={() => setShowOwing((v) => !v)}>
      <View style={s.rows}>
        {owing.map((r) => (
          <RowLine key={r.key} r={r}>
            {flipped[r.key] ? (
              <>
                <Text style={s.amount}>{fmt(r.amount)}</Text>
                <Button variant="secondary" size="small" label="Settle" style={{ alignSelf: 'center' }} onPress={() => { mediumHaptic(); unflip(r.key); }} />
              </>
            ) : (
              <>
                {/* A field in the card colour, with its own $: it starts at what's owed and can be changed. */}
                <AppInput
                  style={s.amountField}
                  leading={<Text style={s.sub}>$</Text>}
                  value={text[r.key] ?? r.amount.toFixed(2)}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  onChangeText={(v) => setText((x) => ({ ...x, [r.key]: sanitizeNumberInput(v) }))}
                />
                <Button variant="secondary" size="small" label="Settle" style={{ alignSelf: 'center' }} disabled={amountOf(r) < 0.005}
                  onPress={() => { mediumHaptic(); flip(r.key, onSettleRow?.(r.key, amountOf(r), method)); }} />
              </>
            )}
          </RowLine>
        ))}
      </View>
    </SheetSection>
  );
  const paidSection = paid.length > 0 && (
    <SheetSection key="paid" label="ALREADY PAID" open={showPaid} onToggle={() => setShowPaid((v) => !v)}>
      <View style={s.rows}>
        {paid.map((r) => (
          <RowLine key={r.key} r={r} muted>
            <CheckMark selected={false} color={C.success} />
            <Text style={s.settledAmount}>{fmt(r.amount)}</Text>
            {flipped[r.key] ? (
              <Button variant="secondary" size="small" label="Reopen" style={{ alignSelf: 'center' }} onPress={() => { mediumHaptic(); unflip(r.key); }} />
            ) : !r.locked && (
              <Button variant="secondary" size="small" label="Reopen" style={{ alignSelf: 'center' }} onPress={() => { mediumHaptic(); flip(r.key, onReopenRow?.(r.key)); }} />
            )}
          </RowLine>
        ))}
      </View>
    </SheetSection>
  );

  return (
    <BottomSheet title={reopen ? 'Reopen' : 'Mark settled'} onClose={onClose}>
      {(close) => (
        <>
          {withMethod && !reopen && owing.length > 0 && <SegmentedToggle compact options={METHODS} value={methodKey} onChange={setMethodKey} />}
          {reopen ? [paidSection, owingSection && cloneSpaced(owingSection, !!paidSection)] : [owingSection, paidSection && cloneSpaced(paidSection, !!owingSection)]}
          {!reopen && pickedOwing.length > 1 && <Text style={s.total}>Total {fmt(total)}</Text>}
          <ModalButtons>
            <Button variant="secondary" size="small" label="Cancel" onPress={() => close()} />
            <Button variant={reopen ? 'secondary' : 'primary'} filled={reopen} size="small"
              label={reopen ? (count > 1 ? 'Reopen all' : 'Reopen') : count > 1 ? 'Settle all' : 'Mark settled'} disabled={!count}
              onPress={() => {
                mediumHaptic();
                const amounts = Object.fromEntries(pickedOwing.map((x) => [x.row.key, x.amount]));
                close(() => { const undo = onConfirm(amounts, reopen, method); if (undo) showToast({ action: { label: 'Undo', onPress: undo } }); });
              }} />
          </ModalButtons>
        </>
      )}
    </BottomSheet>
  );
}

const s = StyleSheet.create({
  // Save and Done the same width, so the swap doesn't move More options.
  side: { minWidth: 112 },
  rows: { gap: Spacing.sm },
  section: { gap: Spacing.sm },
  sectionToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: Spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs },
  // The same text as a line on the Items tab.
  name: { ...Type.lineItem, color: C.text },
  sub: { ...Type.caption, color: C.textDim },
  amount: { ...Type.cardTitle, color: C.text },
  mutedText: { color: C.textDim },
  settledAmount: { ...Type.cardTitle, color: C.textSub, textDecorationLine: 'line-through' },
  amountField: { width: 104, height: 36, paddingHorizontal: 10, gap: 4 },
  total: { ...Type.pillLabel, color: C.textSub, textAlign: 'right' },
});
