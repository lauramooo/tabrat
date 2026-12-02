import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { DropdownRow } from '@/components/design';
import { Avatar } from '@/components/Avatar';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { supabase } from '@/lib/supabase';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import { lightHaptic } from '@/utils/haptics';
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
  return results.filter((a) => !added.has(a.displayName.toLowerCase()) && !linked.has(a.id));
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

// Dropdown rows for useAccountSearch results. Picking one adds them as a real rat (useAddAccount),
// then hands the name to the caller to add like any other rat.
export function AccountRows({ accounts, onPick }: { accounts: AccountMatch[]; onPick: (name: string) => void }) {
  const addAccount = useAddAccount();
  return (
    <>
      {accounts.map((a, i) => (
        <DropdownRow
          key={a.id}
          icon={<Avatar name={a.displayName} index={i} size={24} photoUri={a.photoUrl} />}
          onPress={() => {
            lightHaptic();
            addAccount(a);
            onPick(a.displayName);
          }}
        >
          <Text style={s.name}>{a.displayName}</Text>
          {!!a.username && <Text style={s.sub}>@{a.username}</Text>}
        </DropdownRow>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  name: { ...Type.labelMedium, color: C.text },
  sub: { ...Type.cardDesc, color: C.textDim },
});
