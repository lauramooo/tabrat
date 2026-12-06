import { useRouter } from 'expo-router';
import { GroupCover } from '@/components/GroupCover';
import { GroupSummaryCard } from '@/components/GroupSummaryCard';
import type { PickedPhoto } from '@/components/PhotoSourceModal';
import { GroupTabs, type GroupTab } from '@/components/design';
import { C } from '@/constants/colors';
import { personLedger } from '@/utils/calculator';
import { selectionHaptic } from '@/utils/haptics';
import { sameName } from '@/utils/sortPeople';
import { myBalance } from '@/utils/useSettleUp';
import type { SplitRecord } from '@/types';

// Everything above a trip or home's tab content: the cover, the Expenses | Balance menu, and where
// the user stands. Both tab screens render this, so the top stays put when switching tabs.
export function GroupPageTop({ kind, name, dateText, subtitle, people, photoUri, myName, expenses, settlement, currency, currencyPicker, active, groupId, onBack, onMore, onChangePhoto, onPressMine }: {
  kind: 'Trip' | 'Home';
  name: string;
  dateText?: string;
  /** Custom line in place of the dates (a home's month picker). */
  subtitle?: React.ReactNode;
  people: string[];
  photoUri?: string | null;
  myName: string;
  /** The expenses in view (a trip's, converted to its currency; a home's for the month). */
  expenses: SplitRecord[];
  settlement: Parameters<typeof myBalance>[0];
  currency: string;
  /** A multi-currency trip's choice of currency to show it in. */
  currencyPicker?: React.ReactNode;
  active: GroupTab;
  groupId: string;
  onBack: () => void;
  onMore: () => void;
  onChangePhoto: (photo: PickedPhoto | null) => void;
  /** Balance tab: opens the user's own rat sheet. On Expenses it goes to Balance and opens it there. */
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
  // The user's own share of the spending in view and what they paid.
  const mine = personLedger(expenses, [], myName).reduce((sum, l) => ({ share: sum.share + l.share, paid: sum.paid + l.paid }), { share: 0, paid: 0 });
  // The user's own rat, if they're one of the group's.
  const me = people.find((p) => sameName(p, myName));
  const [bg, fg] = kind === 'Trip' ? [C.tripBg, C.tripFg] : [C.homeBg, C.homeFg];

  return (
    <>
      <GroupCover kind={kind} name={name} dateText={dateText} subtitle={subtitle} people={people}
        photoUri={photoUri} bg={bg} fg={fg} onBack={onBack} onMore={onMore} onChangePhoto={onChangePhoto} />
      <GroupTabs active={active} onSelect={selectTab} right={currencyPicker} />
      <GroupSummaryCard {...myBalance(settlement, myName)} {...mine} currency={currency} expenses={expenses.length}
        onPressMine={me ? () => (onPressMine ? onPressMine(me) : openBalance(me)) : undefined} />
    </>
  );
}
