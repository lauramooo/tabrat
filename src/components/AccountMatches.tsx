import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, CenteredModal, DropdownRow } from '@/components/design';
import { Avatar } from '@/components/Avatar';
import { AVATAR_PALETTE, C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { sameName, useMyName } from '@/utils/sortPeople';
import { lightHaptic, mediumHaptic } from '@/utils/haptics';
import type { Person } from '@/types';
import { Text } from '@/components/design/Text';

export type AccountMatch = { id: string; displayName: string; username: string | null; photoUrl: string | null };

// Real Tab Rat accounts whose own chosen name matches what's typed into an add-rat search (see
// search_accounts in supabase/migrations/0012_linked_rats.sql). Leaves out names already added and
// accounts already linked to one of your rats (that rat's own row already stands for them).
// Signed out, it never searches — every rat is a guest.
export function useAccountSearch(query: string, addedNames: string[]): AccountMatch[] {
  const friends = useSplitStore((s) => s.friends);
  // Tagged with the query they answer, so stale results never show against newer text.
  const [found, setFound] = useState<{ q: string; accounts: AccountMatch[] }>({ q: '', accounts: [] });
  const q = query.trim();
  const searchable = !!syncUserId && q.length >= 2;

  useEffect(() => {
    if (!searchable) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('search_accounts', { q });
      if (cancelled) return;
      if (error) console.warn('[accountSearch]', error.message);
      setFound({ q, accounts: (data ?? []).map((r: { id: string; display_name: string; username: string | null; photo_url: string | null }) =>
        ({ id: r.id, displayName: r.display_name, username: r.username, photoUrl: r.photo_url })) });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [q, searchable]);

  const results = searchable && found.q === q ? found.accounts : [];
  const added = new Set(addedNames.map((n) => n.toLowerCase()));
  const linked = new Set(friends.map((f) => f.userId).filter(Boolean));
  // Never yourself: you're on everything you make already.
  return results.filter((a) => a.id !== syncUserId && !added.has(a.displayName.toLowerCase()) && !linked.has(a.id));
}

// Adds a real account as a rat: links a rat of that name to it in your rat list (turning a guest of
// the same name into a real rat) and caches their photo. Used by the search rows, typing a full
// @username on the Rats screen, and the add-me screen a scanned QR code opens.
export function useAddAccount() {
  const linkFriend = useSplitStore((s) => s.linkFriend);
  const setAccountPhotos = useSplitStore((s) => s.setAccountPhotos);
  return (a: AccountMatch) => {
    linkFriend(a.displayName, a.id);
    setAccountPhotos({ [a.id]: a.photoUrl ?? '' });
  };
}

// Adding a real account as a new rat — but they may already be one of your rats as a guest (added
// by name before they joined). When there are guests to pick from, asks "Is this one of your rats?"
// before adding; a guest with exactly their name is linked without asking (as useAddAccount does).
// Render `modal` somewhere on the screen. `onAdded` gets the rat's name once they're added/linked.
export function useAddAccountAsking() {
  const addAccount = useAddAccount();
  const linkRat = useSplitStore((s) => s.linkRat);
  const setAccountPhotos = useSplitStore((s) => s.setAccountPhotos);
  const friends = useSplitStore((s) => s.friends);
  const [pending, setPending] = useState<{ account: AccountMatch; onAdded?: (name: string) => void } | null>(null);

  const add = (a: AccountMatch, onAdded?: (name: string) => void) => {
    const { friends } = useSplitStore.getState();
    const already = friends.find((f) => f.userId === a.id);
    if (already) { onAdded?.(already.name); return; }
    const guests = friends.filter((f) => !f.userId);
    const sameName = guests.some((f) => f.name.toLowerCase() === a.displayName.toLowerCase());
    if (guests.length === 0 || sameName) { addAccount(a); onAdded?.(a.displayName); return; }
    setPending({ account: a, onAdded });
  };

  const linkGuest = (guest: Person) => {
    if (!pending) return;
    mediumHaptic();
    linkRat(guest.id, pending.account.id, pending.account.displayName);
    setAccountPhotos({ [pending.account.id]: pending.account.photoUrl ?? '' });
    pending.onAdded?.(useSplitStore.getState().friends.find((f) => f.id === guest.id)?.name ?? guest.name);
    setPending(null);
  };
  const addNew = () => {
    if (!pending) return;
    mediumHaptic();
    addAccount(pending.account);
    pending.onAdded?.(pending.account.displayName);
    setPending(null);
  };

  const guests = friends.filter((f) => !f.userId).sort((a, b) => a.name.localeCompare(b.name));
  const modal = (
    <CenteredModal visible={!!pending} onClose={() => setPending(null)} title={<Text style={s.title}>Is this one of your rats?</Text>}>
      <Text style={s.desc}>
        {`If ${pending?.account.displayName ?? 'they'} ${pending?.account.username ? `(@${pending.account.username}) ` : ''}is already a rat on your list, pick them to link their account. They'll go by their real name everywhere.`}
      </Text>
      <View style={{ gap: 8, marginTop: 14 }}>
        {guests.map((g, i) => (
          <Card key={g.id} onPress={() => linkGuest(g)} pressBorderColor={AVATAR_PALETTE[i % AVATAR_PALETTE.length].bg} style={s.guestRow}>
            <Avatar name={g.name} index={i} size={36} />
            <Text style={s.guestName} numberOfLines={1}>{g.name}</Text>
          </Card>
        ))}
      </View>
      <Button variant="secondary" size="small" label="No, add as a new rat" onPress={addNew} style={{ marginTop: 16, alignSelf: 'flex-end' }} />
    </CenteredModal>
  );

  return { add, modal };
}

// The account with exactly this username (with or without the @) — null when there's no such
// account, or when signed out.
export async function findAccountByHandle(handle: string): Promise<AccountMatch | null> {
  const h = handle.trim().replace(/^@/, '').toLowerCase();
  if (!syncUserId || !h) return null;
  const { data, error } = await supabase.rpc('search_accounts', { q: `@${h}` });
  if (error) console.warn('[accountByHandle]', error.message);
  const row = ((data ?? []) as { id: string; display_name: string; username: string | null; photo_url: string | null }[])
    .find((r) => r.username?.toLowerCase() === h);
  return row ? { id: row.id, displayName: row.display_name, username: row.username, photoUrl: row.photo_url } : null;
}

/** A name in an add-a-rat list, with where they stand on the right. */
export function RatLabel({ name, status }: { name: string; status: string }) {
  return (
    <View style={s.label}>
      <Text style={[s.name, { flexShrink: 1 }]} numberOfLines={1}>{name}</Text>
      <Text style={s.sub} numberOfLines={1}>{status}</Text>
    </View>
  );
}

/** Whether one of your rats is on Tab Rat: linked to an account, or it's you under your own name. */
export function useIsOnTabRat(friend: Person) {
  const myName = useMyName();
  return !!friend.userId || (!!syncUserId && !!myName && sameName(friend.name, myName));
}

/** One of your rats in that list: on Tab Rat or a guest. */
export function FriendLabel({ friend }: { friend: Person }) {
  return <RatLabel name={friend.name} status={useIsOnTabRat(friend) ? 'On Tab Rat' : 'Guest'} />;
}

// Dropdown rows for useAccountSearch results. Picking one adds them as a real rat (useAddAccount),
// then hands the name to the caller to add like any other rat. Pass `add` to handle the pick
// yourself instead (e.g. useAddAccountAsking, or linking an existing rat).
export function AccountRows({ accounts, onPick, add }: {
  accounts: AccountMatch[];
  onPick: (name: string) => void;
  add?: (a: AccountMatch) => void;
}) {
  const addAccount = useAddAccount();
  const pick = add ?? addAccount;
  return (
    <>
      {accounts.map((a, i) => (
        <DropdownRow
          key={a.id}
          icon={<Avatar name={a.displayName} index={i} size={24} photoUri={a.photoUrl} />}
          onPress={() => {
            lightHaptic();
            pick(a);
            onPick(a.displayName);
          }}
        >
          <RatLabel name={a.displayName} status={a.username ? `@${a.username} · on Tab Rat` : 'On Tab Rat'} />
        </DropdownRow>
      ))}
    </>
  );
}

/** What every add-a-rat search says. */
export const RAT_SEARCH_PLACEHOLDER = 'Search rats or @username';

// Whether the typed name can be added as a guest: not an @username, not someone already added, and
// not exactly one of your rats (their own row stands for them).
export function useGuestName(query: string, addedNames: string[]) {
  const friends = useSplitStore((s) => s.friends);
  const q = query.trim();
  if (!q || q.startsWith('@')) return null;
  return [...friends.map((f) => f.name), ...addedNames].some((n) => sameName(n, q)) ? null : q;
}

/** The last row of an add-a-rat list: add the typed name as someone who isn't on the app. */
export function GuestRow({ name, onPick }: { name: string | null; onPick: (name: string) => void }) {
  if (!name) return null;
  return (
    <DropdownRow icon={<Avatar name={name} index={0} size={24} />} onPress={() => { lightHaptic(); onPick(name); }}>
      <RatLabel name={name} status="Add as guest" />
    </DropdownRow>
  );
}

// Enter or + on an add-a-rat search. "@username" adds that account (to your rats, then through
// `add`) and never becomes a guest called "@…"; anything else is added as typed. `notFound` is the
// text that matched no account.
export function useSubmitRat(add: (name: string) => void) {
  const addAccount = useAddAccount();
  const [notFound, setNotFound] = useState<string | null>(null);
  const submit = async (text: string) => {
    const t = text.trim();
    if (!t) return;
    if (!t.startsWith('@')) { add(t); return; }
    const account = await findAccountByHandle(t);
    if (!account) { setNotFound(t); return; }
    mediumHaptic();
    addAccount(account);
    add(account.displayName);
  };
  return { submit, notFound };
}

/** Whether a rat of a trip or home isn't on Tab Rat: not you, not linked to an account there, and
 * not one of your rats who has one. */
export function useIsGuest(links?: Record<string, string>) {
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();
  return (n: string) => !(myName && sameName(n, myName)) && !links?.[n]
    && !friends.some((f) => f.userId && sameName(f.name, n));
}

/**
 * Under an add-a-rat search: says when an @username matched nobody, and which of the people added
 * are guests.
 */
export function RatSearchNote({ query = '', notFound, names = [], links }: {
  query?: string;
  notFound?: string | null;
  names?: string[];
  /** The trip or home's name → account links. */
  links?: Record<string, string>;
}) {
  const isGuest = useIsGuest(links);
  const guests = names.filter(isGuest);
  const missed = !!notFound && notFound === query.trim();
  if (!missed && guests.length === 0) return null;
  return (
    <View style={s.note}>
      {missed && <Text style={s.sub}>No one has the username {notFound}.</Text>}
      {guests.length > 0 && <Text style={s.sub}>Not on Tab Rat (guests): {guests.join(', ')}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  note: { gap: 4, marginTop: 6 },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { ...Type.labelMedium, color: C.text },
  sub: { ...Type.cardDesc, color: C.textDim },
  title: { ...Type.h3, color: C.text },
  desc: { ...Type.cardDesc, color: C.textSub },
  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  guestName: { ...Type.cardTitle, color: C.text, flex: 1 },
});
