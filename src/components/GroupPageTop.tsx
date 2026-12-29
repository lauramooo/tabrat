import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BalanceCard } from '@/components/BalanceCard';
import { GroupCover } from '@/components/GroupCover';
import { groupActionItems, type GroupActions } from '@/components/GroupActionsMenu';
import { GroupArt, groupPhotoFallback } from '@/components/GroupArt';
import { groupLook, kindOf } from '@/utils/groupKinds';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { NudgeSheet } from '@/components/BalanceDetailsModal';
import { ShareLinkModal } from '@/components/ShareLinkModal';
import { useSplitStore } from '@/store/useSplitStore';
import { csvFileName, ledgerCsv, shareCsv } from '@/utils/exportCsv';
import { GroupTabs, type GroupTab } from '@/components/design';
import { useCoverSize } from '@/constants/cover';
import { Spacing } from '@/constants/spacing';
import { selectionHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { isCopiedPayment, myBalance } from '@/utils/useSettleUp';
import { useMyBalances } from '@/utils/useMyBalances';
import { useMyDebts } from '@/utils/useMyDebts';

// Everything above a trip or home's tab content: the cover, the Expenses | Balance menu, and where
// the user stands (Home's balance card, compact, when something is owed or due). Both tab screens render this, so the top stays put when switching tabs.
export function GroupPageTop({ kind, name, dateText, subtitle, people, photoUri, myName, settlement, currency, active, groupId, onBack, actions, onChangePhoto, onPressMine }: {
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
  /** What the cover's ⋮ fans out. */
  actions: GroupActions;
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
  const { width: coverWidth, height: coverHeight } = useCoverSize();
  const { owe, owed, oweRats, owedRats } = myBalance(settlement, myName);
  // Said paid on the view-only link, waiting on you to confirm.
  const side = owe > 0.005 ? 'owe' : owed > 0.005 ? 'owed' : null;
  // The reminders that can go out for this group.
  const { owedToMe } = useMyDebts(useMyBalances());
  const [reminding, setReminding] = useState(false);
  const [linking, setLinking] = useState(false);
  const group = useSplitStore((st) => (kind === 'Trip' ? st.trips.find((t) => t.id === groupId) : st.homes.find((h) => h.id === groupId)));
  // What it is (a trip, a couple, an event…): its colour, its name for itself and its picture.
  const groupKind = kindOf(kind === 'Trip' ? 'trip' : 'home', group);
  const { bg, fg, label } = groupLook(groupKind);
  // Every expense and payment, as a spreadsheet — free, any time.
  const exportLedger = () => {
    const st = useSplitStore.getState();
    const records = st.history.filter((r) => (kind === 'Trip' ? r.tripId : r.homeId) === groupId);
    const payments = kind === 'Trip' ? st.tripPayments.filter((p) => p.tripId === groupId) : (st.homePayments ?? []).filter((p) => p.homeId === groupId);
    void shareCsv(csvFileName(name), ledgerCsv(records, payments.filter((p) => !isCopiedPayment(p)), group?.currency ?? currency));
  };
  const items = groupActionItems({ ...actions, onViewLink: () => setLinking(true), onExport: exportLedger }, bg);

  return (
    <>
      <GroupCover kind={label} name={name} dateText={dateText} subtitle={subtitle} people={people}
        photoUri={photoUri} bg={bg} fg={fg}
        art={<GroupArt kind={groupKind} width={coverWidth} height={coverHeight} cover />} fallback={groupPhotoFallback(groupKind)} onBack={onBack} moreItems={items} onChangePhoto={onChangePhoto} />
      <GroupTabs active={active} onSelect={selectTab} />
      {side && (
        <View style={s.balance}>
          <BalanceCard compact side={side} amount={side === 'owe' ? owe : owed} currency={currency}
            rats={side === 'owe' ? oweRats : owedRats}
            onPress={side === 'owed' ? () => setReminding(true)
              : me ? () => (onPressMine ? onPressMine(me) : openBalance(me)) : undefined} />
        </View>
      )}
      {linking && <ShareLinkModal kind={kind === 'Trip' ? 'trip' : 'home'} id={groupId} name={name} token={group?.shareToken} onClose={() => setLinking(false)} />}
      {reminding && <NudgeSheet debts={owedToMe.filter((d) => d.itemId === groupId)} onClose={() => setReminding(false)} />}
    </>
  );
}

const s = StyleSheet.create({
  // 22 above it (Home's 10 under the header + 12 above its content), and the same 22 under it once
  // the Expenses tab's total bar (14 of its own padding) follows.
  balance: { marginHorizontal: Spacing.screen, marginTop: 22, marginBottom: 22 - 14 },
});
