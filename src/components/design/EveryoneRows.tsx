import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/Avatar';
import { PressBtn } from '@/components/PressBtn';
import { SendIcon } from '@/components/FigmaIcons';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { type PersonReceipt, type Settlement } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { BalanceChip } from './BalanceChip';
import { EveryoneReceiptContent, everyoneReceiptText } from './Receipts';
import { ShareImageModal } from './ShareImageModal';
import { Text } from './Text';

/**
 * A trip or home Balance tab's BALANCES section: a large bubble per rat with their name and a chip for
 * where they stand (is owed / owes / settled), with a plane icon to share the rats summary. Tapping a bubble opens that
 * person's sheet. One canonical version, so trips and homes stay identical.
 */
export function EveryoneRows({ heading, kind, photoUri, title, subtitle, people, myName, currency, receipts, settlement, onPressPerson }: {
  /** Draws a section heading the way this screen draws its other ones. */
  heading: (text: string) => React.ReactNode;
  kind: 'Trip' | 'Home';
  /** The trip or home's cover photo, shown on the shared summary. */
  photoUri?: string | null;
  /** The trip or home's name, and its dates or month — the heading on the shared image. */
  title: string;
  subtitle?: string;
  /** Everyone in the trip or home, in avatar-color order. */
  people: string[];
  myName: string;
  currency?: string;
  /** Each person's receipt, keyed by name. */
  receipts: Record<string, PersonReceipt>;
  /** The debts still open, after recorded payments. */
  settlement: Settlement[];
  onPressPerson: (name: string) => void;
}) {
  const [sharing, setSharing] = useState(false);
  const isMe = (name: string) => !!myName && sameName(name, myName);

  return (
    <View style={s.list}>
      <View style={s.header}>
        {heading('BALANCES')}
        <PressBtn onPress={() => { selectionHaptic(); setSharing(true); }} hitSlop={10} activeOpacity={0.6} noShadow
          accessibilityLabel="Share the balances summary">
          <SendIcon color={C.text} size={18} />
        </PressBtn>
      </View>

      <View style={s.grid}>
        {people.map((person, i) => (
          <PressBtn key={person} style={s.person} onPress={() => { selectionHaptic(); onPressPerson(person); }} activeOpacity={0.6} noShadow>
            <Avatar name={person} index={i} size={72} />
            <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{isMe(person) ? `${person} (you)` : person}</Text>
            <BalanceChip balance={receipts[person]?.balance ?? 0} currency={currency} style={s.chip} />
          </PressBtn>
        ))}
      </View>

      {sharing && (
        <ShareImageModal
          fileName="rats-summary.png"
          title="Balances summary"
          onClose={() => setSharing(false)}
          variants={[{
            key: 'everyone',
            label: 'Balances',
            content: <EveryoneReceiptContent kind={kind} photoUri={photoUri} people={people} receipts={receipts} settlements={settlement} currency={currency} title={title} subtitle={subtitle} />,
            text: everyoneReceiptText(people, receipts, settlement, currency, title, subtitle),
          }]}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  list: { gap: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.lg },
  person: { width: '33.33%', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.xs },
  // The caption size the chips' text uses, so a full name and "(you)" fit under the bubble.
  name: { ...Type.caption, fontFamily: 'Poppins_600SemiBold', color: C.text, textAlign: 'center' },
  chip: { marginTop: -Spacing.xs },
});
