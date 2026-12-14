import { PressBtn } from '@/components/PressBtn';
import { useSwipeGuard } from '@/utils/useSwipeGuard';
import { ActionPill } from '@/components/ActionPill';
import { AccountRows, findAccountByHandle, GuestRow, RAT_SEARCH_PLACEHOLDER, RatSearchNote, useAccountSearch, useGuestName, useAddAccountAsking, useIsOnTabRat, type AccountMatch } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import { PencilIcon, PlusCircleIcon, TrashIcon, UserIcon } from '@/components/FigmaIcons';
import { useMemo, useRef, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, EditSheet, Dropdown, FieldLabel, IconBadge, Input, SearchInput, SectionLabel, ChevronSize } from '@/components/design';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import { syncUserId } from '@/lib/sync';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { sameName, useMyName } from '@/utils/sortPeople';
import type { Person } from '@/types';
import { Text } from '@/components/design/Text';

function initials(name: string) {
  return name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

// -- Edit friend modal ---------------------------------------------------------

function EditFriendModal({ friend, onClose }: { friend: Person | null; onClose: () => void }) {
  const { updateFriend } = useSplitStore();
  // Read live: linking renames the rat to their account's own name while this is open.
  const current = useSplitStore((s) => s.friends.find((f) => f.id === friend?.id)) ?? friend;
  const linked = !!current?.userId;
  const [name, setName] = useState(friend?.name ?? '');

  const handleSave = () => {
    if (!friend || !name.trim()) return;
    mediumHaptic();
    // A linked rat goes by their account's own name, so there's nothing to rename.
    if (!linked) updateFriend(friend.id, name.trim());
    onClose();
  };

  return (
    <EditSheet visible={!!friend} onClose={onClose} title="Edit rat">
      <FieldLabel>NAME</FieldLabel>
      {linked ? (
        <Text style={s.linkedName}>{current?.name}</Text>
      ) : (
        <Input
          style={s.input}
          value={name}
          onChangeText={setName}
          placeholder="Rat's name"
          placeholderTextColor={C.textDim}
        />
      )}

      {friend && <LinkAccountField friend={friend} />}

      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" onPress={handleSave} disabled={linked || name.trim() === (friend?.name ?? '').trim() || !name.trim()} />
      </View>
    </EditSheet>
  );
}

// A guest rat (just a name) can be linked to their real Tab Rat account — search by name or type their
// @username. They then go by the account's own name, here and on every trip/home/bill they're on.
function LinkAccountField({ friend }: { friend: Person }) {
  const linkRat = useSplitStore((s) => s.linkRat);
  const setAccountPhotos = useSplitStore((s) => s.setAccountPhotos);
  const linked = useSplitStore((s) => !!s.friends.find((f) => f.id === friend.id)?.userId);
  const [search, setSearch] = useState('');
  const [notFound, setNotFound] = useState<string | null>(null);
  const accounts = useAccountSearch(search, []);

  const link = (a: AccountMatch) => {
    mediumHaptic();
    linkRat(friend.id, a.id, a.displayName);
    setAccountPhotos({ [a.id]: a.photoUrl ?? '' });
    setSearch('');
  };
  const submit = async () => {
    const trimmed = search.trim();
    if (!trimmed) return;
    const account = await findAccountByHandle(trimmed);
    if (!account) { setNotFound(trimmed.replace(/^@/, '')); return; }
    if (useSplitStore.getState().friends.some((f) => f.userId === account.id)) {
      setNotFound(null);
      setSearch('');
      return;
    }
    link(account);
  };

  if (linked) {
    return <Text style={[s.linkHint, { marginTop: 6 }]}>Linked to their Tab Rat account, so they go by their own name.</Text>;
  }
  return (
    <>
      <FieldLabel style={{ marginTop: 12 }}>LINK TO AN ACCOUNT</FieldLabel>
      {syncUserId ? (
        <>
          <Input
            value={search}
            onChangeText={(v) => { setSearch(v); setNotFound(null); }}
            onSubmitEditing={submit}
            returnKeyType="search"
            placeholder="Name or @username"
            placeholderTextColor={C.textDim}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Dropdown mode="inline" visible={accounts.length > 0} position={{ top: 4 }} onClose={() => setSearch('')}>
            <AccountRows accounts={accounts} add={link} onPick={() => {}} />
          </Dropdown>
          {notFound !== null && <Text style={[s.linkHint, { marginTop: 6 }]}>{`No one has the username @${notFound}.`}</Text>}
        </>
      ) : (
        <Text style={s.linkHint}>Sign in to link rats to their accounts.</Text>
      )}
    </>
  );
}

// -- Friend row ----------------------------------------------------------------

function FriendRow({ friend, index, sharedCount, onEdit }: { friend: Person; index: number; sharedCount: number; onEdit: () => void }) {
  const { removeFriend } = useSplitStore();
  const swipeRef = useRef<Swipeable>(null);
  const { swipeProps, guard } = useSwipeGuard(swipeRef);
  const color = AVATAR_PALETTE[index % AVATAR_PALETTE.length];
  const bills = sharedCount > 0 ? `${sharedCount} shared bill${sharedCount !== 1 ? 's' : ''}` : 'No shared bills yet';
  // A real account (linked, or you) vs. a guest who's just a name.
  const subtitle = `${useIsOnTabRat(friend) ? 'On Tab Rat' : 'Not on Tab Rat'} · ${bills}`;

  return (
    <Swipeable
      ref={swipeRef}
      {...swipeProps}
      overshootLeft={false}
      overshootRight={false}
      renderRightActions={(p) => (
        <ActionPill progress={p} iconNode={(c) => <TrashIcon color={c} size={15} />} label="Remove" color="#D95F52" textColor="#fff"
          onPress={() => { lightHaptic(); swipeRef.current?.close(); removeFriend(friend.id); }} />
      )}
      renderLeftActions={(p) => (
        <ActionPill progress={p} iconNode={(c) => <PencilIcon color={c} size={15} />} label="Edit" color="#4A90D9" textColor="#fff"
          onPress={() => { lightHaptic(); swipeRef.current?.close(); onEdit(); }} />
      )}
    >
      <Card onPress={guard(onEdit)} pressBorderColor={color.bg} style={s.row}>
        <Avatar name={friend.name} index={index} size={42} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.name} numberOfLines={1}>{friend.name}</Text>
          <Text style={s.friendSub} numberOfLines={1}>{subtitle}</Text>
        </View>
      </Card>
    </Swipeable>
  );
}

// -- Suggestion row (from transactions) ---------------------------------------

function SuggestionRow({ name, onAdd }: { name: string; onAdd: () => void }) {
  return (
    <View style={s.suggRow}>
      <View style={[s.avatar, { backgroundColor: C.bg, borderWidth: 1, borderColor: C.border }]}>
        <Text style={[s.avatarText, { color: C.textSub }]}>{initials(name)}</Text>
      </View>
      <Text style={[s.name, { flex: 1, color: C.textSub }]}>{name}</Text>
      <Button variant="secondary" size="small" icon={<PlusCircleIcon color={C.text} size={14} />} label="Add" onPress={onAdd} />
    </View>
  );
}

// -- Screen --------------------------------------------------------------------

export default function RatsTab() {
  const { friends, addFriend, linkFriend, history, trips, homes } = useSplitStore();
  const myName = useMyName();
  const [addPressed, setAddPressed] = useState(false);
  const asking = useAddAccountAsking();
  const [input, setInput] = useState('');
  const [editFriend, setEditFriend] = useState<Person | null>(null);

  // People on your bills who have a Tab Rat account but aren't your rats yet. Guests (just a name)
  // aren't offered.
  const suggestions = useMemo(() => {
    const taken = new Set(friends.flatMap((f) => (f.userId ? [f.userId] : [])));
    if (syncUserId) taken.add(syncUserId);
    const found: { id: string; name: string }[] = [];
    for (const r of history) {
      const group = r.tripId ? trips.find((x) => x.id === r.tripId) : homes.find((x) => x.id === r.homeId);
      for (const name of r.people) {
        const userId = r.fullPeople?.find((p) => sameName(p.name, name))?.userId
          ?? Object.entries(group?.personLinks ?? {}).find(([n]) => sameName(n, name))?.[1];
        if (!userId || taken.has(userId) || (myName && sameName(name, myName))) continue;
        taken.add(userId);
        found.push({ id: userId, name });
      }
    }
    return found.slice(0, 10);
  }, [history, trips, homes, friends, myName]);

  // Names aren't filtered out here: picking a real account whose name matches a guest rat links that
  // guest, turning them into a real rat. (Accounts already linked to a rat are still left out.)
  const accounts = useAccountSearch(input, []);
  const guestName = useGuestName(input, []);
  const [missed, setMissed] = useState<string | null>(null);

  const handleAdd = async () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    // "@username" adds that account and never becomes a guest named "@…". Without the @ it's a
    // guest's name here (this box takes both) — so a guest called Sam never links to user "sam".
    if (trimmed.startsWith('@')) {
      const account = await findAccountByHandle(trimmed);
      if (!account) { setMissed(trimmed); return; }
      mediumHaptic();
      asking.add(account);
      setInput('');
      return;
    }
    if (friends.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) return;
    mediumHaptic();
    addFriend(trimmed);
    setInput('');
  };


  const sorted = [...friends].sort((a, b) => a.name.localeCompare(b.name));

  const sections = [
    ...(sorted.length > 0 ? [{ title: 'MY RATS', data: sorted, kind: 'friend' as const }] : []),
    ...(suggestions.length > 0 ? [{ title: 'FROM YOUR BILLS', data: suggestions, kind: 'suggestion' as const }] : []),
  ];

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <Text style={s.headerTitle}>Rats</Text>
      </View>
      {/* Add bar — the same search-and-add field as on a new trip. */}
      <View style={s.addBar}>
        <SearchInput
          value={input}
          onChangeText={setInput}
          placeholder={RAT_SEARCH_PLACEHOLDER}
          onSubmitEditing={handleAdd}
          returnKeyType="done"
          autoCapitalize={input.startsWith('@') ? 'none' : 'words'}
          autoCorrect={false}
          trailing={!!input.trim() && (
            <PressBtn onPress={handleAdd} onPressIn={() => setAddPressed(true)} onPressOut={() => setAddPressed(false)} hitSlop={8} activeOpacity={0.7}>
              <PlusCircleIcon color={C.primary} size={ChevronSize.medium} strokeWidth={1.8} filled={addPressed} />
            </PressBtn>
          )}
        />
      </View>
      <Dropdown mode="inline" visible={accounts.length > 0 || !!guestName} position={{ top: 0 }} onClose={() => setInput('')} style={s.accountDrop}>
        <AccountRows accounts={accounts} add={(a) => asking.add(a)} onPick={() => { mediumHaptic(); setInput(''); }} />
        <GuestRow name={guestName} onPick={handleAdd} />
      </Dropdown>
      {missed === input.trim() && <View style={s.accountDrop}><RatSearchNote query={input} notFound={missed} /></View>}

      {sections.length === 0 ? (
        <View style={s.empty}>
          <IconBadge size={72} bg={C.card}>
            <UserIcon size={32} color={C.textSub} />
          </IconBadge>
          <Text style={s.emptyTitle}>No rats yet</Text>
          <Text style={s.emptyDesc}>Type someone&apos;s @username to add them as a real rat, or just a name for a guest.</Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index, section }) =>
            (section as any).kind === 'friend' ? (
              <FriendRow
                friend={item as Person}
                index={index}
                sharedCount={history.filter((r) => r.people.some((p) => p.toLowerCase() === (item as Person).name.toLowerCase())).length}
                onEdit={() => setEditFriend(item as Person)}
              />
            ) : (
              <SuggestionRow name={item.name}
                onAdd={() => { selectionHaptic(); linkFriend(item.name, item.id); }} />
            )
          }
          renderSectionHeader={({ section: { title } }) => (
            <View style={s.sectionHeader}>
              <SectionLabel>{title}</SectionLabel>
            </View>
          )}
          ItemSeparatorComponent={() => <View style={s.sep} />}
          SectionSeparatorComponent={() => <View style={{ height: 8 }} />}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      <EditFriendModal key={editFriend?.id} friend={editFriend} onClose={() => setEditFriend(null)} />
      {asking.modal}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg, paddingBottom: 90 },
  header: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 10 },
  headerTitle: { ...Type.display, color: C.text },
  listContent: { paddingHorizontal: Spacing.screen, paddingVertical: 16, paddingTop: 8 },
  sep: { height: 8 },

  addBar: { paddingHorizontal: Spacing.screen, paddingTop: 10, paddingBottom: 8 },

  accountDrop: { marginHorizontal: Spacing.screen, marginBottom: 8 },

  sectionHeader: { paddingTop: 8, paddingBottom: 8, backgroundColor: C.bg },

  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, padding: Spacing.md },
  suggRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, backgroundColor: C.card, borderRadius: Radius.sm, padding: Spacing.md },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.primaryDim, justifyContent: 'center', alignItems: 'center' },
  avatarText: { ...Type.cardTitle, color: C.primary },
  name: { ...Type.cardTitle, color: C.text },
  friendSub: { ...Type.cardDesc, color: C.textSub, marginTop: -2 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
  emptyTitle: { ...Type.emptyTitle, color: C.text },
  emptyDesc: { ...Type.cardDesc, color: C.textSub, textAlign: 'center', lineHeight: 22 },

  // Modal
  input: {},
  linkHint: { ...Type.cardDesc, color: C.textSub },
  linkedName: { ...Type.cardTitle, color: C.text },
});
