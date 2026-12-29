import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CloseButton } from '@/components/design/CircleButtons';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { usePullToRefresh } from '@/utils/usePullToRefresh';
import { ActionPill } from '@/components/ActionPill';
import { AccountRows, findAccountByHandle, GuestRow, RatLabel, RatSearchNote, useAccountSearch, useAddAccountAsking, useGuestName, useIsOnTabRat, type AccountMatch } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import { PencilIcon, PlusIcon, TrashIcon, UserIcon } from '@/components/FigmaIcons';
import { RatEditSheet, ratSettled, sortRats, RemoveRatConfirm, standingWord, useRatBalances, type RatBalance } from '@/components/RatSheets';
import { RAT_BUBBLE, RatBubble } from '@/components/RatBubble';
import { RatBubbleRow, RatBubbleSection } from '@/components/RatBubbles';
import { Button, KeyboardTapAway, Dropdown, DropdownRow, IconBadge, ListRow, ListRowFigure, ListRows, SearchInput, SectionHeading } from '@/components/design';
import { C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { fmt } from '@/utils/calculator';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import { useContactMatches } from '@/utils/deviceContacts';
import { useInviteRats } from '@/utils/useInviteRats';
import type { Person } from '@/types';
import { Text } from '@/components/design/Text';

// -- Opening a rat -----------------------------------------------------------------

type RatActions = { onEdit: () => void; onRemove: () => void };

/** Tapping a rat opens their page (app/rat/[id].tsx): who they are, what's between you, the bills and groups you share. */
function useOpenRat() {
  const router = useRouter();
  return (rat: Person) => { selectionHaptic(); router.push({ pathname: '/rat/[id]', params: { id: rat.id } } as any); };
}

// A rat to settle with: their bubble, with where you stand as its caption. Tapping it opens the rat's page.
function RecentBubble({ rat, index, balance, colorOf }: { rat: Person; index: number; balance?: RatBalance; /** Any rat's colour on this page, by name. */ colorOf: (name: string) => number }) {
  const openRat = useOpenRat();
  // Where you stand, from your side, under their name: You owe (red) or Owes you (green), then the amount.
  const open = !ratSettled(balance);
  const side = open && balance!.net > 0 ? 'owed' : 'owe';
  const caption = open ? (
    <View style={s.standing}>
      <Text style={[s.standingWord, { color: side === 'owed' ? C.successText : C.errorText }]} numberOfLines={1}>{balance!.household && side === 'owed' ? 'Owe you' : standingWord(balance)}</Text>
      <Text style={s.standingAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{fmt(Math.abs(balance!.net), balance!.currency)}</Text>
    </View>
  ) : undefined;
  // The shared bubble with its name as a tab's and a group's rats have theirs (emphasis off), no ring.
  return (
    <RatBubble name={rat.name} index={index} household={balance?.household?.map((name) => ({ name, index: colorOf(name) }))} emphasis="off" reserveCaption caption={caption} onPress={() => openRat(rat)} />
  );
}



// -- Friend row ----------------------------------------------------------------

function FriendRow({ friend, index, sharedCount, balance, onEdit, onRemove, onInvite }: RatActions & {
  friend: Person; index: number; sharedCount: number; balance?: RatBalance; onInvite: () => void;
}) {
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);
  const openRat = useOpenRat();

  return (
    <>
      <Swipeable
        ref={swipeRef}
        {...swipeProps}
        overshootLeft={false}
        overshootRight={false}
        renderRightActions={(p) => (
          <ActionPill progress={p} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Remove" color="#D95F52" textColor="#fff"
            onPress={() => { lightHaptic(); swipeRef.current?.close(); onRemove(); }} />
        )}
        renderLeftActions={(p) => (
          <View style={{ flexDirection: 'row' }}>
            <ActionPill progress={p} iconNode={(c) => <PencilIcon color={c} size={15} />} label="Edit" color="#4A90D9" textColor="#fff"
              onPress={() => { lightHaptic(); swipeRef.current?.close(); onEdit(); }} />
          </View>
        )}
      >
        <FriendCard friend={friend} index={index} sharedCount={sharedCount} balance={balance} onPress={guard(() => openRat(friend))} onInvite={onInvite} />
      </Swipeable>
    </>
  );
}

// The row itself.
function FriendCard({ friend, index, sharedCount, balance, onPress, onInvite }: {
  friend: Person; index: number; sharedCount: number; balance?: RatBalance; onPress: () => void; onInvite: () => void;
}) {
  const onTabRat = useIsOnTabRat(friend);
  const status = !onTabRat
    ? 'Not on Tab Rat yet'
    : sharedCount > 0 ? `${sharedCount} tab${sharedCount !== 1 ? 's' : ''} together` : 'No tabs together yet';
  // A nicknamed rat's real name stays in view under it.
  const subtitle = friend.nickname ? `${friend.name} · ${status}` : status;

  return (
    // The same row as a tab's or a group's: no card, the bubble big.
    <ListRow lead={<Avatar name={friend.name} index={index} size={RAT_BUBBLE} />}
      title={friend.nickname || friend.name} sub={subtitle} onPress={onPress}
      right={!onTabRat ? <Button variant="secondary" size="small" label="Invite" style={{ alignSelf: 'center' }} onPress={onInvite} />
        : !ratSettled(balance) ? <ListRowFigure amount={fmt(Math.abs(balance!.net), balance!.currency)} caption={standingWord(balance)} />
        : null} />
  );
}

// -- Screen --------------------------------------------------------------------

export default function RatsTab() {
  const router = useRouter();
  const refreshControl = usePullToRefresh();
  const { friends, history, addFriend } = useSplitStore();
  const { invite } = useInviteRats();
  const asking = useAddAccountAsking();
  const [query, setQuery] = useState('');
  const [missed, setMissed] = useState<string | null>(null);
  const [editFriend, setEditFriend] = useState<Person | null>(null);
  const [removing, setRemoving] = useState<Person | null>(null);
  const myName = useMyName();
  const balances = useRatBalances(friends);
  // The search also adds: real accounts matching what's typed, and the name itself as a guest. Names aren't
  // filtered out of the accounts: picking one whose name matches a guest rat links that guest.
  const accounts = useAccountSearch(query, []);
  const guestName = useGuestName(query, []);

  // Never you: your own entry (your account, or a rat with your name) isn't one of your rats.
  const sorted = useMemo(() => sortRats(friends, myName), [friends, myName]);
  // A rat keeps one avatar color wherever they appear on this page.
  const indexOf = (p: Person) => sorted.findIndex((f) => f.id === p.id);
  const sharedCount = (p: Person) => history.filter((r) => r.people.some((n) => sameName(n, p.name))).length;

  const q = query.trim().toLowerCase();
  const matches = (p: Person) => !q || p.name.toLowerCase().includes(q) || !!p.nickname?.toLowerCase().includes(q);
  // Squeaky rats: every rat there's money open with, the most first.
  const unsettled = sorted.filter((f) => !ratSettled(balances[f.id]))
    .sort((a, b) => Math.abs(balances[b.id]!.net) - Math.abs(balances[a.id]!.net));
  // What's typed searches in the list under the field; the page below stays as it is.
  const ratMatches = q ? sorted.filter(matches) : [];
  // A rat picked from the list opens their page, as tapping them on the page does.
  const openRat = useOpenRat();
  const phone = useContactMatches(query);
  // Contacts who aren't one of your rats already (their row stands for them).
  const contacts = phone.contacts.filter((c) => !friends.some((f) => sameName(f.name, c.name)));
  // Before you've said yes, a row that asks, under anything typed that isn't an @username.
  const askContacts = phone.available && phone.allowed === false && !!q && !q.startsWith('@');
  const addContact = (name: string) => { mediumHaptic(); addFriend(name); setQuery(''); };

  // Enter: "@username" adds that account and never becomes a guest named "@…"; anything else that isn't
  // already one of your rats is added as a guest by that name.
  const handleAdd = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('@')) {
      const account = await findAccountByHandle(trimmed);
      if (!account) { setMissed(trimmed); return; }
      mediumHaptic();
      asking.add(account);
      setQuery('');
      return;
    }
    if (friends.some((f) => sameName(f.name, trimmed))) return;
    mediumHaptic();
    addFriend(trimmed);
    setQuery('');
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* A touch anywhere but the search field puts the keyboard away (and still does what it touched). */}
      <KeyboardTapAway style={s.header}>
        <Text style={s.headerTitle}>Rats</Text>
        {/* Add a rat: Profile's Scan — scan their code, or add them by @username. */}
        <Button variant="secondary" size="small" label="Add rat" style={{ alignSelf: 'center' }} icon={<PlusIcon color={C.text} size={12} />}
          onPress={() => { selectionHaptic(); router.push({ pathname: '/my-code', params: { tab: 'scan' } } as any); }} />
      </KeyboardTapAway>
      <View style={s.searchBar}>
        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search rats or add a new one"
          onSubmitEditing={handleAdd}
          returnKeyType="done"
          autoCapitalize={query.startsWith('@') ? 'none' : 'words'}
          autoCorrect={false}
          trailing={query.length > 0 && (
            <CloseButton size="medium" color={C.textDim} accessibilityLabel="Clear search" onPress={() => setQuery('')} style={{ paddingHorizontal: 6 }} />
          )}
        />
      </View>
      <Dropdown mode="inline" visible={ratMatches.length > 0 || accounts.length > 0 || contacts.length > 0 || askContacts || !!guestName}
        position={{ top: 0 }} onClose={() => setQuery('')} style={s.accountDrop}>
        {ratMatches.map((r) => (
          <DropdownRow key={r.id} icon={<Avatar name={r.name} index={indexOf(r)} size={24} />}
            onPress={() => { setQuery(''); openRat(r); }}>
            <RatLabel name={r.nickname || r.name} status={r.nickname ? `${r.name} · your rat` : 'Your rat'} />
          </DropdownRow>
        ))}
        <AccountRows accounts={accounts} add={(a: AccountMatch) => asking.add(a)} onPick={() => { mediumHaptic(); setQuery(''); }} />
        {contacts.map((c, i) => (
          <DropdownRow key={c.id} icon={<Avatar name={c.name} index={i} size={24} />} onPress={() => addContact(c.name)}>
            <RatLabel name={c.name} status="From your contacts · add as guest" />
          </DropdownRow>
        ))}
        {askContacts && (
          <DropdownRow icon={<UserIcon size={18} color={C.text} />} onPress={() => { selectionHaptic(); void phone.ask(); }}>
            <RatLabel name="Search your contacts" status="Find them in your phone's contacts" />
          </DropdownRow>
        )}
        <GuestRow name={guestName} onPick={handleAdd} />
      </Dropdown>
      {missed === query.trim() && <View style={s.accountDrop}><RatSearchNote query={query} notFound={missed} /></View>}

      <KeyboardTapAway style={s.body}>
        {sorted.length === 0 ? (
          !q && (
            <View style={s.empty}>
              <IconBadge size={72} bg={C.card}>
                <UserIcon size={32} color={C.textSub} />
              </IconBadge>
              <Text style={s.emptyTitle}>No rats yet</Text>
              <Text style={s.emptyDesc}>Type an @username to add a real rat, a name for a guest, or scan their code.</Text>
            </View>
          )
        ) : (
          <ScrollView refreshControl={refreshControl} contentContainerStyle={s.listContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {unsettled.length > 0 && (
              <View style={s.section}>
                {/* Every rat with money open, the most first, straight on the page: their bubble, name, which way and how much. */}
                <View style={s.squeaky}>
                  <RatBubbleSection heading={<SectionHeading>Squeaky rats</SectionHeading>}>
                    <RatBubbleRow>
                      {unsettled.map((p) => (
                        <RecentBubble key={p.id} rat={p} index={indexOf(p)} balance={balances[p.id]} colorOf={(name) => Math.max(sorted.findIndex((f) => sameName(f.name, name)), 0)} />
                      ))}
                    </RatBubbleRow>
                  </RatBubbleSection>
                </View>
              </View>
            )}

            {sorted.length > 0 && (
              <View style={s.section}>
                <View style={s.sectionHeader}>
                  <SectionHeading>My rats</SectionHeading>
                </View>
                {/* A to Z by the name you see them by, a hairline between each. */}
                <ListRows>
                  {sorted.map((f) => (
                    <FriendRow key={f.id} friend={f} index={indexOf(f)} sharedCount={sharedCount(f)} balance={balances[f.id]}
                      onEdit={() => setEditFriend(f)} onRemove={() => setRemoving(f)} onInvite={() => { selectionHaptic(); void invite(); }} />
                  ))}
                </ListRows>
              </View>
            )}
          </ScrollView>
        )}
      </KeyboardTapAway>

      <RatEditSheet key={editFriend?.id} friend={editFriend} index={editFriend ? indexOf(editFriend) : 0} onClose={() => setEditFriend(null)} />
      <RemoveRatConfirm rat={removing} onClose={() => setRemoving(null)} />

      {asking.modal}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerTitle: { ...Type.display, color: C.text },
  accountDrop: { marginHorizontal: Spacing.screen, marginBottom: 8 },
  searchBar: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 8 },
  // Under the search: the list (or the empty page), filling the rest.
  body: { flex: 1 },
  listContent: { paddingVertical: 16, paddingTop: 8 },

  section: { marginBottom: Spacing.section },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm, paddingHorizontal: Spacing.screen },
  // The page margin RatBubbleRow reaches out past, to the screen's edges.
  // A page margin in, the bubble row running out to the screen's edges.
  squeaky: { paddingHorizontal: Spacing.screen },
  // Under a squeaky rat's name: which way (red / green), then the amount, bold.
  standing: { alignItems: 'center' },
  standingWord: { ...Type.caption },
  standingAmount: { ...Type.cardTitle, fontFamily: 'Poppins_900Black', color: C.text },

  suggRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, padding: Spacing.md },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
  avatarText: { ...Type.cardTitle, color: C.primary },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
  emptyDesc: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', lineHeight: 22 },
});
