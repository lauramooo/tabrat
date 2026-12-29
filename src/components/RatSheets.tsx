import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { RatLabel } from '@/components/AccountMatches';
import { Avatar } from '@/components/Avatar';
import {
  BalanceChip, Button, ConfirmModal, DropdownRow, EditSheet, FieldLabel, Input, ModalButtons,
} from '@/components/design';
import { Text } from '@/components/design/Text';
import { C } from '@/constants/colors';
import { Type } from '@/constants/typography';
import { syncUserId } from '@/lib/sync';
import { useSplitStore } from '@/store/useSplitStore';
import type { Person } from '@/types';
import { fmt } from '@/utils/calculator';
import { lightHaptic, mediumHaptic, selectionHaptic } from '@/utils/haptics';
import { useNickname } from '@/utils/nicknames';
import { fromNames, toNames } from '@/utils/households';
import { sameName, useMyName } from '@/utils/sortPeople';
import { useMyBalances } from '@/utils/useMyBalances';
import { useMyDebts } from '@/utils/useMyDebts';

// A rat's Edit sheet, asking before removing one, and where you stand with each — shared by the Rats tab and a
// rat's own page (app/rat/[id].tsx).

// -- Removing a rat --------------------------------------------------------------

/** Asks before taking `rat` off your rats. Only off the list: every bill and group they're on keeps them. */
export function RemoveRatConfirm({ rat, onClose, onRemoved }: { rat: Person | null; onClose: () => void; onRemoved?: () => void }) {
  const { removeFriend, togglePin } = useSplitStore();
  const remove = () => {
    if (!rat) return;
    lightHaptic();
    if (useSplitStore.getState().pinned?.[rat.id]) togglePin(rat.id);
    removeFriend(rat.id);
    onClose();
    onRemoved?.();
  };
  return (
    <ConfirmModal visible={!!rat} onClose={onClose} onConfirm={remove}
      title={`Remove ${rat?.nickname || rat?.name || 'rat'}?`}
      body="They'll come off your rats, but stay on every tab and group they're on."
      confirmLabel="Remove" confirmVariant="destructive" />
  );
}

// -- Edit a rat ---------------------------------------------------------

/**
 * Edit rat, from the bottom: one field. For someone on Tab Rat it's your nickname for them — only you see it, and
 * left empty they go by their own name (shown as the placeholder). A guest is only a name, yours to change.
 * Removing them and linking a guest to an account are on their page and the Rats list, not here.
 */
export function RatEditSheet({ friend, onClose }: { friend: Person | null; index?: number; onClose: () => void }) {
  const { updateFriend, setFriendNickname } = useSplitStore();
  // Read live: linking renames the rat to their account's own name while this is open.
  const current = useSplitStore((s) => s.friends.find((f) => f.id === friend?.id)) ?? friend;
  const linked = !!current?.userId;
  const [name, setName] = useState(friend?.name ?? '');
  const [nickname, setNickname] = useState(friend?.nickname ?? '');
  const renamed = !linked && !!name.trim() && name.trim() !== (friend?.name ?? '').trim();
  const renicked = linked && nickname.trim() !== (current?.nickname ?? '').trim();

  const handleSave = () => {
    if (!friend) return;
    mediumHaptic();
    if (renamed) updateFriend(friend.id, name.trim());
    if (renicked) setFriendNickname(friend.id, nickname.trim());
    onClose();
  };

  return (
    <EditSheet visible={!!friend} onClose={onClose} title="Edit rat">
      <View>
        <FieldLabel>{linked ? 'NICKNAME' : 'NAME'}</FieldLabel>
        {linked ? (
          <Input style={s.input} value={nickname} onChangeText={setNickname} autoFocus
            placeholder={current?.name ?? 'Nickname'} placeholderTextColor={C.textDim} returnKeyType="done"
            onSubmitEditing={renicked ? handleSave : undefined} />
        ) : (
          <Input style={s.input} value={name} onChangeText={setName} autoFocus
            placeholder="Rat's name" placeholderTextColor={C.textDim} returnKeyType="done"
            onSubmitEditing={renamed ? handleSave : undefined} />
        )}
        {linked && <Text style={s.nickNote}>Only you see it. Leave it empty to use their name.</Text>}
      </View>
      <ModalButtons>
        <Button variant="secondary" size="small" label="Cancel" onPress={onClose} />
        <Button variant="primary" size="small" label="Save" onPress={handleSave} disabled={!renamed && !renicked} />
      </ModalButtons>
    </EditSheet>
  );
}

// A guest rat (just a name) can be linked to the Tab Rat account of one of your rats. They then go by that account's
// own name, here and on every trip/home/bill they're on.

/**
 * Link account, from a guest's page: your rats who are on Tab Rat, one row each — no search. Tapping one asks first,
 * then the guest and that rat become one: the rat comes off your list (their bills and groups untouched) and the guest
 * takes their account, name, nickname and pin, here and on every bill and group the guest is on.
 */
export function LinkRatSheet({ friend, onClose }: { friend: Person; onClose: () => void }) {
  const linkRat = useSplitStore((s) => s.linkRat);
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();
  const nick = useNickname();
  const [picked, setPicked] = useState<Person | null>(null);
  // Your rats already on Tab Rat: never you, never this guest.
  const real = useMemo(() => friends
    .filter((f) => f.id !== friend.id && !!f.userId && f.userId !== syncUserId && !(myName && sameName(f.name, myName)))
    .sort((a, b) => nick(a.name).localeCompare(nick(b.name))), [friends, friend.id, myName, nick]);

  const linkTo = (rat: Person) => {
    mediumHaptic();
    const { pinned, togglePin, removeFriend, setFriendNickname } = useSplitStore.getState();
    const wasPinned = !!pinned?.[rat.id];
    if (wasPinned) togglePin(rat.id);
    removeFriend(rat.id);
    linkRat(friend.id, rat.userId!, rat.name);
    if (rat.nickname) setFriendNickname(friend.id, rat.nickname);
    if (wasPinned && !useSplitStore.getState().pinned?.[friend.id]) togglePin(friend.id);
    setPicked(null);
    onClose();
  };

  return (
    <EditSheet visible onClose={onClose} title="Link account">
      {!syncUserId ? (
        <Text style={s.linkHint}>Sign in to link rats to their accounts.</Text>
      ) : real.length === 0 ? (
        <Text style={s.linkHint}>None of your rats are on Tab Rat yet.</Text>
      ) : (
        <>
          <Text style={s.linkHint}>{`Which of your rats is ${friend.name}?`}</Text>
          <View>
            {real.map((r, i) => (
              <DropdownRow key={r.id} icon={<Avatar name={r.name} index={i} size={24} />} onPress={() => { selectionHaptic(); setPicked(r); }}>
                <RatLabel name={nick(r.name)} status={r.nickname ? r.name : 'On Tab Rat'} />
              </DropdownRow>
            ))}
          </View>
        </>
      )}
      {/* Inside the sheet, so it opens over it. */}
      <ConfirmModal visible={!!picked} onClose={() => setPicked(null)} onConfirm={() => picked && linkTo(picked)}
        title={`Link ${friend.name} to ${picked ? nick(picked.name) : ''}?`}
        body={`${friend.name}'s tabs and groups move to ${picked?.name ?? 'their'} account, and the two become one rat on your list.`}
        confirmLabel="Link" />
    </EditSheet>
  );
}

// -- Where you stand with each rat ---------------------------------------------

/** What's open between you and one rat, across every open trip, home and bill. Positive: they owe you. */
export interface RatBalance { net: number; currency: string; /** Everyone it's with, when all of it is their household's. */ household?: string[] }

/** One open debt between you and a rat, on one trip, home or bill. `amount` > 0: they owe you. */
export interface RatDebt { key: string; kind: 'trip' | 'home' | 'bill'; itemId: string; itemName: string; amount: number; currency: string; /** The other side: them, or everyone in their household. */ names: string[] }

/** Home's own list of your debts (useMyDebts), narrowed to the ones with `f`: what they owe you, what you owe them. */
function debtsWith(f: Person, { owedToMe, iOwe }: ReturnType<typeof useMyDebts>) {
  // Theirs too when it's their household's.
  const isThem = (userIds: string[], names: string[]) => (!!f.userId && userIds.includes(f.userId)) || names.some((n) => sameName(n, f.name));
  return { owedToMe: owedToMe.filter((d) => isThem(d.userIds, fromNames(d.debt))), iOwe: iOwe.filter((d) => isThem(d.userIds, toNames(d.debt))) };
}

/** Every debt open between you and `f`, signed: > 0 they owe you. */
function ratDebts(f: Person, debts: ReturnType<typeof useMyDebts>): RatDebt[] {
  const { owedToMe, iOwe } = debtsWith(f, debts);
  return [
    ...owedToMe.map((d) => ({ ...d, amount: d.debt.amount, names: fromNames(d.debt) })),
    ...iOwe.map((d) => ({ ...d, amount: -d.debt.amount, names: toNames(d.debt) })),
  ].map(({ key, kind, itemId, itemName, amount, currency, names }) => ({ key, kind, itemId, itemName, amount, currency, names }));
}

/** What `friend` owes you and what you owe them, as Home's Remind and Settle pop-ups take them. */
export function useDebtsWithRat(friend: Person) {
  return debtsWith(friend, useMyDebts(useMyBalances()));
}

/** The debts' total. One currency between you: shown in it. Several: summed under the default symbol, as Home's total is. */
function netOf(debts: RatDebt[], defaultCurrency: string): RatBalance {
  const currencies = new Set(debts.map((x) => x.currency));
  const together = (d: RatDebt) => [...d.names].sort().join('|');
  const household = debts[0]?.names.length > 1 && debts.every((d) => together(d) === together(debts[0])) ? debts[0].names : undefined;
  return { household, net: debts.reduce((sum, x) => sum + x.amount, 0), currency: currencies.size === 1 ? [...currencies][0] : defaultCurrency };
}

export function useRatBalances(friends: Person[]) {
  const debts = useMyDebts(useMyBalances());
  const defaultCurrency = useSplitStore((s) => s.defaultCurrency);
  return useMemo(
    () => {
      // A household's debt is one debt: counted on the first of its rats on your list, not again on each.
      const counted = new Set<string>();
      return Object.fromEntries(friends.map((f) => {
        const theirs = ratDebts(f, debts).filter((d) => !counted.has(d.key));
        theirs.forEach((d) => counted.add(d.key));
        return [f.id, netOf(theirs, defaultCurrency)];
      })) as Record<string, RatBalance>;
    },
    [friends, debts, defaultCurrency],
  );
}

/** A balance chip said from your side: "Owes you $5" / "You owe $5". */
export function StandingChip({ amount, currency }: { amount: number; currency: string }) {
  return <BalanceChip balance={amount} label={`${amount > 0 ? 'Owes you' : 'You owe'} ${fmt(Math.abs(amount), currency)}`} />;
}

// -- What's between you ---------------------------------------------------------

/** Where you stand with `friend` across everything open, and how much you've split together. */
export function useRatStanding(friend: Person) {
  const { history, trips, homes, defaultCurrency } = useSplitStore();
  const debts = ratDebts(friend, useMyDebts(useMyBalances()));
  const balance = netOf(debts, defaultCurrency);
  const isThem = (name: string, links?: Record<string, string>) => sameName(name, friend.name) || (!!friend.userId && links?.[name] === friend.userId);
  const tripsTogether = trips.filter((t) => (t.people ?? []).some((n) => isThem(n, t.personLinks)));
  const homesTogether = homes.filter((h) => h.members.some((n) => isThem(n, h.personLinks)));
  const billsTogether = history.filter((r) => !r.tripId && !r.homeId && r.people.some((n) => sameName(n, friend.name)));
  const groups = tripsTogether.length + homesTogether.length;
  const bills = billsTogether.length;
  const together = [bills > 0 && `${bills} tab${bills !== 1 ? 's' : ''}`, groups > 0 && `${groups} group${groups !== 1 ? 's' : ''}`].filter(Boolean).join(' · ');
  return { debts, balance, tripsTogether, homesTogether, billsTogether, together: together ? `${together} together` : 'Nothing split together yet' };
}

export const ratSettled = (b?: RatBalance) => !b || Math.abs(b.net) < 0.005;
/** "You owe" / "Owes you", or "Settled". */
export const standingWord = (b?: RatBalance) => ratSettled(b) ? 'Settled' : b!.net > 0 ? 'Owes you' : 'You owe';

const s = StyleSheet.create({
  input: {},
  // Under the field, as Edit profile's note under the username.
  nickNote: { ...Type.cardDesc, color: C.textSub, marginTop: 6 },
  linkHint: { ...Type.cardDesc, color: C.textSub },
});

/** Your rats as the Rats tab lists them (never you; by the name you see them by), so a rat keeps one colour everywhere. */
export function sortRats(friends: Person[], myName: string | null | undefined) {
  return friends
    .filter((f) => !(syncUserId && f.userId === syncUserId) && !(myName && sameName(f.name, myName)))
    .sort((a, b) => (a.nickname || a.name).localeCompare(b.nickname || b.name));
}

/** A rat's colour: their place in the Rats tab's list. */
export function useRatColorIndex(id: string) {
  const friends = useSplitStore((s) => s.friends);
  const myName = useMyName();
  return Math.max(0, sortRats(friends, myName).findIndex((f) => f.id === id));
}
