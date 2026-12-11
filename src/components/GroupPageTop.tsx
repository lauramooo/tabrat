import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BalanceCard, PREVIEW_BALANCE_SIDES, useBalancePreview } from '@/components/BalanceCard';
import { GroupCover } from '@/components/GroupCover';
import { HOME_PARTY_COVER_BOX, HomePartyRatArt } from '@/components/FigmaIcons';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { RemindModal } from '@/components/RemindModal';
import { GroupTabs, type GroupTab } from '@/components/design';
import { C } from '@/constants/colors';
import { useCoverSize } from '@/constants/cover';
import { Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { myBalance } from '@/utils/useSettleUp';
import { useMyBalances } from '@/utils/useMyBalances';
import { useMyDebts } from '@/utils/useMyDebts';

// Everything above a trip or home's tab content: the cover, the Expenses | Balance menu, and where
// the user stands (Home's balance card, compact, when something is owed or due). Both tab screens render this, so the top stays put when switching tabs.
export function GroupPageTop({ kind, name, dateText, subtitle, people, photoUri, myName, settlement, currency, active, groupId, onBack, onMore, onChangePhoto, onPressMine }: {
  kind: 'Trip' | 'Home';
  name: string;
  dateText?: string;
  /** Custom line in place of the dates (a home's month picker), in the cover's text color. */
  subtitle?: (ink: string) => React.ReactNode;
  people: string[];
  photoUri?: string | null;
  myName: string;
  settlement: Parameters<typeof myBalance>[0];
  currency: string;
  active: GroupTab;
  groupId: string;
  onBack: () => void;
  onMore: () => void;
  onChangePhoto: (photo: PickedPhoto | null) => void;
  /** Tapping the card when the user owes: the Balance tab opens the user's own rat sheet; on Expenses it goes to Balance and opens it there. */
  onPressMine?: (me: string) => void;
}) {
  const router = useRouter();
  // Expenses is the page underneath: Balance sits on top of it.
  const openBalance = (openRat?: string) => {
    const group = kind === 'Trip' ? 'trip' : 'home';
    router.push({ pathname: `/${group}/balance` as any, params: { [`${group}Id`]: groupId, ...(openRat ? { openRat } : null) } });
  };
  const selectTab = (tab: GroupTab) => {
    selectionHaptic();
    if (tab === 'expenses') { router.back(); return; }
    openBalance();
  };
  // The user's own rat, if they're one of the group's.
  const me = people.find((p) => sameName(p, myName));
  const [bg, fg] = kind === 'Trip' ? [C.tripBg, C.tripFg] : [C.homeBg, C.homeFg];
  const { width: coverWidth, height: coverHeight } = useCoverSize();
  const { owe, owed, oweRats, owedRats } = myBalance(settlement, myName);
  const preview = useBalancePreview();
  const side = PREVIEW_BALANCE_SIDES ? preview.side : owe > 0.005 ? 'owe' : owed > 0.005 ? 'owed' : null;
  // The reminders that can go out for this group.
  const { owedToMe } = useMyDebts(useMyBalances());
  const [reminding, setReminding] = useState(false);

  return (
    <>
      <GroupCover kind={kind} name={name} dateText={dateText} subtitle={subtitle} people={people}
        photoUri={photoUri} bg={bg} fg={fg}
        art={kind === 'Home' ? <HomePartyRatArt width={coverWidth} height={coverHeight} box={HOME_PARTY_COVER_BOX} color={C.homeFg} /> : undefined} onBack={onBack} onMore={onMore} onChangePhoto={onChangePhoto} />
      <GroupTabs active={active} onSelect={selectTab} />
      {side && (
        <View style={s.balance}>
          {/* Over the gap above the card, so the gap stays the same as the one above the tabs. */}
          {preview.dots && <View style={s.dots}>{preview.dots}</View>}
          <BalanceCard compact side={side} amount={side === 'owe' ? owe : owed} currency={currency}
            rats={side === 'owe' ? oweRats : owedRats}
            onPress={side === 'owed' ? () => setReminding(true)
              : me ? () => (onPressMine ? onPressMine(me) : openBalance(me)) : undefined} />
        </View>
      )}
      {reminding && <RemindModal debts={owedToMe.filter((d) => d.itemId === groupId)} onClose={() => setReminding(false)} />}
    </>
  );
}

const s = StyleSheet.create({
  // 22 above it (Home's 10 under the header + 12 above its content), and the same 22 under it once
  // the Expenses tab's total bar (14 of its own padding) follows.
  balance: { marginHorizontal: Spacing.screen, marginTop: 22, marginBottom: 22 - 14 },
  dots: { position: 'absolute', right: 0, bottom: '100%' },
});
