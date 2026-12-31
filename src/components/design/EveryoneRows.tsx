import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RatBubbleSection, RatBubbles } from '@/components/RatBubbles';
import { PressBtn } from '@/components/PressBtn';
import { SendIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { type LedgerLine, type PersonReceipt, type Settlement } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { EveryoneReceiptContent, everyoneReceiptText, PayChips, PersonReceiptContent, usePayTargets } from './Receipts';
import { ReceiptFrame, ShareImageModal } from './ShareImageModal';
import type { GroupKind, GroupRatId } from '@/types';

/**
 * A trip or home Balance tab's BALANCES section, set like a bill's Split tab: the rats side by side (All first), and
 * under them the receipt of the one picked — everyone's, or their own statement with, under it, chips to copy where to pay. Settling is the page's footer. A plane icon shares the rats summary. One canonical version, so trips and homes stay identical.
 */
export function EveryoneRows({ heading, kind, rat, photoUri, title, subtitle, people, myName, currency, receipts, ledgerOf, settlement, about, onOpenExpense }: {
  /** Draws a section heading the way this screen draws its other ones. */
  heading: (text: string) => React.ReactNode;
  /** What the group is (its receipt's picture). */
  kind: GroupKind;
  /** A couple's picture. */
  rat?: GroupRatId;
  /** The trip or home's cover photo, shown on the shared summary. */
  photoUri?: string | null;
  /** The trip or home's name, and its dates or month — the heading on the shared image. */
  title: string;
  subtitle?: string;
  /** Everyone in the trip or home, in avatar-color order. */
  people: string[];
  myName: string;
  currency?: string;
  /** Each person's receipt, keyed by name; a household has one, under the rat it goes by. */
  receipts: Record<string, PersonReceipt>;
  /** A person's whole statement, shown under their bubble. */
  ledgerOf: (person: string) => LedgerLine[];
  /** The debts still open, after recorded payments. */
  settlement: Settlement[];
  /** The trip or home itself, for asking a payee how they like to be paid. */
  about: { kind: 'trip' | 'home'; id: string; name: string };
  /** Opens an expense from a line of a rat's statement (settle-up payments aren't expenses, so they don't open). */
  onOpenExpense?: (expenseId: string) => void;
}) {
  const [sharing, setSharing] = useState(false);
  // Whose receipt is on show: a rat's name, or '' for all rats.
  const [picked, setPicked] = useState('');
  const scope = people.includes(picked) ? picked : '';
  const ratIndex = scope ? Math.max(0, people.indexOf(scope)) : 0;
  // Who the rat shown still owes, for the copy / open chips under their receipt — as under a rat's receipt on a bill.
  const payTargets = usePayTargets((scope ? receipts[scope]?.toSend ?? [] : []).map((x) => ({ name: x.to, amount: x.amount, all: x.toAll })), (n) => people.indexOf(n));

  return (
    <View style={s.list}>
      <RatBubbleSection heading={heading('BALANCES')} right={(
        <PressBtn onPress={() => { selectionHaptic(); setSharing(true); }} hitSlop={10} activeOpacity={0.6} noShadow
          accessibilityLabel="Share the balances summary">
          <SendIcon color={C.text} size={18} />
        </PressBtn>
      )}>
        <RatBubbles names={people.flatMap((p, i) => (receipts[p] ? [{ id: p, name: p, index: i, household: receipts[p].members?.map((n) => ({ name: n, index: people.indexOf(n) })) }] : []))} scope={scope} onPick={setPicked} myName={myName} />
      </RatBubbleSection>

      <View style={s.receipt}>
        <ReceiptFrame fluid>
          {scope ? (
            <PersonReceiptContent
              person={scope} index={ratIndex} people={people} receipt={receipts[scope]} ledger={ledgerOf(scope)} currency={currency}
              title={title} subtitle={subtitle}
              canPressLine={(l) => !!(l.id && onOpenExpense)}
              onPressLine={(l) => { if (l.id) onOpenExpense?.(l.id); }}
            />
          ) : (
            <EveryoneReceiptContent kind={kind} rat={rat} photoUri={photoUri} people={people} receipts={receipts} settlements={settlement} currency={currency} title={title} subtitle={subtitle} />
          )}
        </ReceiptFrame>
      </View>
      {/* Under the receipt, not inside its narrower box: the chips start at the page's own left margin. */}
      {!!scope && <PayChips targets={payTargets} currency={currency} about={about} />}

      {sharing && (
        <ShareImageModal
          fileName="rats-summary.png"
          title="Balances summary"
          onClose={() => setSharing(false)}
          variants={[{
            key: 'everyone',
            label: 'Balances',
            content: <EveryoneReceiptContent kind={kind} rat={rat} photoUri={photoUri} people={people} receipts={receipts} settlements={settlement} currency={currency} title={title} subtitle={subtitle} />,
            text: everyoneReceiptText(people, receipts, settlement, currency, title, subtitle),
          }]}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: Spacing.sm },
  // A receipt is a slip, not a page: the same width as the bill's.
  receipt: { width: '100%', maxWidth: 360, alignSelf: 'center', gap: Spacing.md },
});
