import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AccountRows, FriendLabel, GuestRow, RatSearchNote, useAccountSearch, useGuestName, useIsGuest, useSubmitRat } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import { RatBubble } from '@/components/RatBubble';
import { BUBBLE_ROW_TOP } from '@/components/RatBubbles';
import { Dropdown, DropdownRow, FieldLabel } from '@/components/design';
import { Text, type TextInput } from '@/components/design/Text';
import { AppInput } from '@/components/design/AppInput';
import { C } from '@/constants/colors';
import { Spacing } from '@/constants/spacing';
import { Type } from '@/constants/typography';
import { useSplitStore } from '@/store/useSplitStore';
import type { Person } from '@/types';
import { lightHaptic, selectionHaptic } from '@/utils/haptics';
import { meFirst, sameName, useMyName } from '@/utils/sortPeople';

const MAX_RECENTS = 10;

/**
 * Who's on the bill being built, as bubbles: a dashed Invite bubble first (it opens a field for adding
 * a friend, an account by @username, or a guest by name), then the rats on the bill, ticked (tap one to
 * take them off — you too), then faded suggestions from the rats on your recent bills and groups (tap
 * one to add them, and they get the tick). Puts the device user on a new bill, and makes them the payer
 * if no one is yet. At the top of the Assign step, pinned above the page's scroll (never inside it, so it can't move
 * as the page scrolls); the list under the search opens in place and pushes the page down.
 */
export function AddRats({ colorIndex, onChange }: {
  /** Each chip's colour; the position in the list (the device user first) when left out. */
  colorIndex?: (person: Person, i: number) => number;
  /** After a rat is added or taken off. */
  onChange?: () => void;
}) {
  const { people, addPerson, removePerson, paidBy, setPaidBy } = useSplitStore();
  const myName = useMyName();

  // The device user starts on every bill they split (once their name is known), and can untick themselves
  // after: only a bill with no one on it yet gets them.
  useEffect(() => {
    if (!myName) return;
    const { people: now, addPerson: add } = useSplitStore.getState();
    if (now.length === 0) add(myName);
  }, [myName]);

  const names = people.map((p) => p.name);
  const links = useMemo(() => Object.fromEntries(people.flatMap((p) => (p.userId ? [[p.name, p.userId]] : []))), [people]);
  return (
    <View style={s.wrap}>
      <FieldLabel>{people.length > 0 ? `SPLITTING WITH  (${people.length})` : 'SPLITTING WITH'}</FieldLabel>
      <RatBubblesField
        names={names}
        links={links}
        colorIndex={colorIndex ? (_, i) => colorIndex(people[i], i) : undefined}
        onAdd={(name) => { addPerson(name); onChange?.(); }}
        onRemove={(name) => {
          const gone = people.find((p) => p.name === name);
          if (!gone) return;
          // Taking off whoever was down as the payer leaves no one pointing at a rat who isn't there.
          if (paidBy === gone.id) setPaidBy(null);
          removePerson(gone.id);
          onChange?.();
        }}
      />
    </View>
  );
}

/**
 * The rats as bubbles, for anything that has a list of them — a bill (`AddRats`), a new trip or home, a
 * group's edit form — so who's on it looks and works the same everywhere: the dashed Invite bubble,
 * the rats on it ticked (tap to take one off), and faded suggestions from your recent bills and groups.
 * Under its own label, which the screen gives it.
 */
export function RatBubblesField({ names, onAdd, onRemove, links, colorIndex }: {
  names: string[];
  onAdd: (name: string) => void;
  onRemove: (name: string) => void;
  /** Name → account links, for which of them are guests. */
  links?: Record<string, string>;
  /** Each bubble's colour; its place in `names` when left out. */
  colorIndex?: (name: string, i: number) => number;
}) {
  const { friends, history, trips } = useSplitStore();
  const myName = useMyName();
  const [search, setSearch] = useState('');
  const [dropOpen, setDropOpen] = useState(false);
  // The Invite bubble, turned into the field that adds a rat.
  const [adding, setAdding] = useState(false);
  const inputRef = useRef<TextInput>(null);
  const [dupError, setDupError] = useState<string | null>(null);
  // Rats taken off, back in the faded pool (first in it) so a slip is one tap to undo.
  const [removed, setRemoved] = useState<string[]>([]);

  const handleAdd = (nameToAdd?: string) => {
    const trimmed = (nameToAdd ?? search).trim();
    if (!trimmed) return;
    if (names.some((n) => sameName(n, trimmed))) {
      setDupError(`${trimmed} is already added.`);
      return;
    }
    setDupError(null);
    lightHaptic();
    onAdd(trimmed);
    setSearch('');
    setDropOpen(false);
    setAdding(false);
  };

  // You first, then the order they were added; a rat's color stays with their place in that order.
  const sorted = meFirst(names.map((name, i) => ({ name, i })), (x) => x.name, myName);
  const take = (name: string) => {
    setRemoved((r) => [name, ...r.filter((n) => !sameName(n, name))]);
    onRemove(name);
  };
  // Guests: not you, and not linked to a Tab Rat account.
  const isGuest = useIsGuest(links);
  const q = search.toLowerCase().trim();
  const selectedNames = names.map((n) => n.toLowerCase());
  const filteredFriends = friends.filter(
    (f) => !selectedNames.includes(f.name.toLowerCase()) && (q ? f.name.toLowerCase().includes(q) : true),
  );
  const accounts = useAccountSearch(search, names);
  const guestName = useGuestName(search, names);
  const { submit, notFound } = useSubmitRat(handleAdd);
  // Suggestions: the rats from your recent bills and groups, newest first, then your own rats.
  const recents = useMemo(() => {
    const seen = new Set<string>();
    const out: { name: string; when: number }[] = [];
    const add = (name: string, when: number) => {
      const key = name.trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ name: name.trim(), when });
    };
    const stamp = (d?: string) => { const n = d ? Date.parse(d) : NaN; return Number.isNaN(n) ? 0 : n; };
    for (const n of removed) add(n, Number.MAX_SAFE_INTEGER);
    const dated = [
      ...history.flatMap((r) => r.people.map((n) => ({ n, when: stamp(r.date) }))),
      ...trips.flatMap((tr) => (tr.people ?? []).map((n) => ({ n, when: stamp(tr.createdAt) }))),
    ].sort((a, b) => b.when - a.when);
    for (const d of dated) add(d.n, d.when);
    for (const f of friends) add(f.name, 0);
    return out.map((r) => r.name);
  }, [history, trips, friends, removed]);
  const suggestions = recents
    .filter((n) => !selectedNames.includes(n.toLowerCase()) && (!q || n.toLowerCase().includes(q)))
    .slice(0, MAX_RECENTS);
  const showDrop = dropOpen && (filteredFriends.length > 0 || accounts.length > 0 || !!guestName);

  return (
    <View style={s.wrap}>
      <View style={s.chipsSection}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={s.scroll} contentContainerStyle={s.row}>
          {/* Dashed and first: there's no rat there yet. */}
          <RatBubble kind="invite" label="Invite" reserveCaption onPress={() => { selectionHaptic(); setAdding(true); setDropOpen(true); }} />
          {sorted.map(({ name, i }) => {
            const isMe = !!myName && sameName(name, myName);
            const guest = !isMe && isGuest(name);
            return (
              <RatBubble key={name} reserveCaption name={name} index={colorIndex ? colorIndex(name, i) : i} checked emphasis="on"
                caption={isMe ? 'you' : guest ? 'guest' : undefined} accessibilityLabel={`Take ${name} off`}
                onPress={() => { selectionHaptic(); take(name); setDupError(null); }} />
            );
          })}
          {/* Faded: not on it yet. One tap adds them, with the tick. */}
          {suggestions.map((name, i) => (
            <RatBubble key={`r-${name}`} reserveCaption name={name} index={names.length + i} faded emphasis="off"
              accessibilityLabel={`Add ${name}`} onPress={() => handleAdd(name)} />
          ))}
        </ScrollView>
        {adding && (
          <AppInput
              ref={inputRef}
              autoFocus
              value={search}
              onChangeText={(t) => { setSearch(t); setDupError(null); setDropOpen(true); }}
              placeholder="Name or @username"
              placeholderTextColor={C.textDim}
              autoCapitalize={search.startsWith('@') ? 'none' : 'words'}
              autoCorrect={false}
              onSubmitEditing={() => submit(search)}
              returnKeyType="done"
              // Picking a row closes the list; an empty field folds away.
              onBlur={() => setTimeout(() => { setDropOpen(false); if (!search.trim()) setAdding(false); }, 150)}
              style={s.addField}
            />
        )}
      </View>

      <View style={{ position: 'relative', zIndex: showDrop ? 20 : 0 }}>
        <Dropdown mode="inline" visible={showDrop} position={{ top: 0 }} onClose={() => setDropOpen(false)}>
          {filteredFriends.map((f, i) => (
            <DropdownRow key={f.id} icon={<Avatar name={f.name} index={i} size={24} />} onPress={() => { lightHaptic(); handleAdd(f.name); }}>
              <FriendLabel friend={f} />
            </DropdownRow>
          ))}
          <AccountRows accounts={accounts} onPick={handleAdd} />
          <GuestRow name={guestName} onPick={handleAdd} />
        </Dropdown>
        {/* Only for a @username that matched no one: who's a guest is said on their chip. */}
        <RatSearchNote query={search} notFound={notFound} />
      </View>

      {dupError ? <Text style={s.errorText}>{dupError}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {},
  chipsSection: {},
  scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -Spacing.screen },
  row: { paddingHorizontal: Spacing.screen, paddingTop: BUBBLE_ROW_TOP, gap: 4 },
  addField: {
    marginTop: 10, paddingHorizontal: 13, backgroundColor: 'transparent',
    borderRadius: 999, borderWidth: 1.5, borderColor: C.textDim, borderStyle: 'dashed',
  },
  errorText: { color: C.error, ...Type.cardDesc, marginTop: 10 },
});
