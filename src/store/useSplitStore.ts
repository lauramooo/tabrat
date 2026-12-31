import { effectivePayers } from '@/utils/billPayments';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ActivityItem, DefaultSplit, ExtraCharge, GroupRatId, Home, OpenClosedStatus, ParsedReceipt, Payer, PaymentMethod, PaymentStatus, Person, ReceiptItem, SettlePayment, SplitRecord, Trip } from '@/types';
import { describeChanges, withRevision } from '@/utils/revisions';
import { applyGifts, calculateSplits, cardChargeName, chargesTotal, equalShares, fmt, setDisplayCurrency, splitWithGifts } from '@/utils/calculator';
import { fmtDate } from '@/utils/date';
import { cleanScannedItem, extrasTotal, joinUnits, splitIntoUnits, unitCount } from '@/utils/items';
import { generateJoinCode } from '@/utils/joinCode';
import { article, groupLook, homeKind, renameInSplit, tripKind } from '@/utils/groupKinds';
import { keepHouseholds, renameInHouseholds } from '@/utils/households';
import { sameName } from '@/utils/sortPeople';
import {
  syncDeleteFriend, syncDeleteHome, syncDeleteHomePaymentsFor, syncDeleteSplitRecord,
  syncDeleteTrip, syncDeleteTripPaymentsFor, syncProfileCategories, syncUpsertFriend,
  syncUpsertHome, syncUpsertHomePayment, syncUpsertSplitRecord, syncUpsertTrip, syncUpsertTripPayment, syncDeleteTripPaymentsById,
  syncConfirmTripPayment, syncConfirmHomePayment, syncUpdateTripPaymentAmount, syncUpdateHomePaymentAmount, syncDeleteHomePaymentsById,
  syncUserId, syncUserName,
} from '@/lib/sync';

const DEFAULT_EXPENSE_CATEGORIES = ['Hotel', 'Food & Drinks', 'Transport', 'Activities', 'Shopping', 'Other'];
const DEFAULT_HOME_EXPENSE_CATEGORIES = ['Rent', 'Electric', 'Gas', 'Water', 'Internet', 'Groceries', 'Cleaning', 'Subscriptions', 'Other'];

// Item-level categories for the Assign screen's drink/app/dessert filter.
export const DEFAULT_ITEM_CATEGORIES = ['Drinks', 'Apps', 'Dessert', 'Mains', 'Other'];

const DEFAULT_CURRENCY = 'USD';

interface SplitState {
  imageUri: string | null;
  // The uploaded copy of the open bill's receipt photo (see src/lib/receiptPhotos.ts) — what's
  // shown when this device has no copy of its own, e.g. on a bill somebody else scanned.
  imageUrl: string | null;
  imageBase64: string | null;
  restaurantName: string;
  scannedName: string;
  /** Why the last scan couldn't be fully trusted ('' when it could): shown on the bill until an item is changed. Not saved. */
  scanDoubt: string;
  receiptDate: string;
  items: ReceiptItem[];
  extraCharges: ExtraCharge[];
  // Whether the bill's cash-or-card question has been put to the user yet (only ever asked on a
  // receipt that printed both totals). Part of the bill being built, so it isn't persisted.
  paymentAsked: boolean;
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
  people: Person[];
  paidBy: string | null;
  payers: Payer[];          // multi-payer support; `paidBy` above stays as a single-payer convenience mirror
  coveredPeople: string[];  // gift: names being treated on this bill — they owe $0 …
  coveredBy: string[];      // … and these people split their shares
  currency: string;
  history: SplitRecord[];
  trips: Trip[];
  tripPayments: (SettlePayment & { tripId: string })[];
  homePayments: (SettlePayment & { homeId: string })[];
  activeTripId: string | null;
  activeHomeId: string | null;
  splitSaved: boolean;
  savedSplitId: string | null;
  expenseCategory: string | null;
  expenseCategories: string[];
  homeExpenseCategories: string[];
  itemCategories: string[];
  defaultCurrency: string;
  // The currency each multi-currency trip is being shown in (by trip id). Not saved.
  tripViewCurrency: Record<string, string>;
  setTripViewCurrency: (tripId: string, code: string) => void;
  // Trips/homes pinned to the top of Home on this device: id → when it was pinned (ms).
  pinned: Record<string, number>;
  // The Activity page's log (newest first, capped) and when it was last opened, which clears the bell's dot.
  activity: ActivityItem[];
  activitySeenAt: number;
  logActivity: (item: Omit<ActivityItem, 'id' | 'at'> & { id?: string }) => void;
  markActivitySeen: () => void;
  /** Takes a row off Activity (or, undone, puts it back). */
  setActivityHidden: (id: string, hidden: boolean) => void;
  /** Payments someone else recorded to you whose notice (Home's card, Activity) you've closed or answered. */
  dismissedPaymentNotices: string[];
  dismissPaymentNotices: (ids: string[]) => void;
  restorePaymentNotice: (id: string) => void;

  setImage: (uri: string | null, base64: string | null) => void;
  /** `doubt` is why the scan couldn't be fully trusted, if it couldn't — see `scanDoubt`. */
  setReceiptData: (data: ParsedReceipt, doubt?: string) => void;
  updateItem: (id: string, name: string, price: number, quantity: number, category?: string) => void;
  addItemWithDetails: (name: string, price: number, quantity?: number, category?: string, addOns?: { name: string; price: number }[], description?: string) => void;
  // Sets what an item is described as ("medium-well", empty for none) and what's added to it; the price follows the add-ons.
  setItemDetails: (id: string, description: string, extras: ReceiptItem[]) => void;
  setItemCategory: (id: string, category: string | undefined) => void;
  addItemCategory: (cat: string) => void;
  removeItem: (id: string) => void;
  // Folds one line item into another (e.g. a separately-printed "Grilled Corn" into the steak it
  // came with): the source moves into the target's `extras` and its price is added to the target's.
  combineItems: (sourceId: string, targetId: string) => void;
  // Reverses combineItems for one extra: back to its own line, right after the item it was in.
  separateExtra: (itemId: string, extraId: string) => void;
  setItemOrder: (ids: string[]) => void;
  splitItemQty: (id: string) => void;
  splitItemQtyAssigned: (id: string, assignees: string[][]) => void;
  // Undoes the two above: alike lines (the units of one) back into one line, in the first one's place and with its id.
  joinItemUnits: (ids: string[]) => void;
  setRestaurantName: (name: string) => void;
  setReceiptDate: (date: string) => void;
  setTax: (tax: number) => void;
  setTip: (tip: number) => void;
  addExtraCharge: () => void;
  addDiscount: () => void;
  addExtraChargeWithDetails: (name: string, amount: number, isDiscount?: boolean, target?: ChargeTarget) => void;
  updateExtraCharge: (id: string, name: string, amount: number, target?: ChargeTarget) => void;
  removeExtraCharge: (id: string) => void;
  // How this bill is being paid, on a receipt that printed a separate cash and card total:
  // 'card' counts the card surcharge, 'cash' leaves it out. No-op on a bill without one.
  setPaymentMethod: (method: 'cash' | 'card') => void;
  // The "how are you paying?" pop-up has had its answer (or been waved away, which keeps cash) —
  // so it's asked once per bill and not again on every tab that shows the choice.
  markPaymentAsked: () => void;
  addPerson: (name: string) => void;
  removePerson: (id: string) => void;
  toggleAssignment: (itemId: string, personId: string) => void;
  setItemAssignees: (itemId: string, personIds: string[]) => void;
  setPaidBy: (personId: string | null) => void;
  setGift: (coveredPeople: string[], coveredBy: string[]) => void;
  // Multi-payer support — operate on `payers`. `setPaidBy` above keeps working as a single-payer shortcut.
  addPayer: (personId: string, amount?: number) => void;
  removePayer: (personId: string) => void;
  setPayerAmount: (personId: string, amount: number) => void;
  setCurrency: (currency: string) => void;
  setDefaultCurrency: (currency: string) => void;
  togglePin: (id: string) => void;
  reset: () => void;
  saveSplit: () => void;
  clearHistory: () => void;
  deleteHistory: (id: string) => void;
  /** Puts back an expense or bill just deleted (the Undo chip). */
  restoreHistory: (record: SplitRecord) => void;
  /** "I didn't have this": `name` flags their share on an expense, with an optional note; resolving takes the flag off. */
  raiseDispute: (recordId: string, name: string, note?: string) => void;
  resolveDispute: (recordId: string, name: string) => void;
  /** A trip or home's "Simplify debts" switch. */
  /** A trip, home or bill's view-only web link token, once set_share_link has made (or removed) it. */
  setShareToken: (kind: 'trip' | 'home' | 'bill', id: string, token: string | null) => void;
  loadSplit: (record: SplitRecord, viewMode?: boolean) => void;
  // Open/closed status for saved tabs (settle-up state, not just "exists in history").
  updateRecord: (id: string, patch: { restaurantName?: string; receiptDate?: string; receiptEndDate?: string; expenseCategory?: string; imageUri?: string; imageUrl?: string; joinCode?: string }) => void;
  closeTab: (id: string) => void;
  reopenTab: (id: string) => void;
  // Per-person settle-up tracking on a saved tab ("mark as paid").
  setPersonPaid: (tabId: string, personId: string, paid: boolean, amountPaid?: number) => void;
  homes: Home[];
  addHome: (name: string, emoji: string, members: string[], currency?: string, extra?: Pick<Home, 'kind' | 'rat' | 'budget' | 'groupBudget' | 'defaultSplit' | 'households'>) => string;
  /** `defaultSplit`: null = split equally; left out, it stays as it is. */
  updateHome: (id: string, name: string, emoji: string, members: string[], startDate?: string, endDate?: string, households?: string[][], defaultSplit?: DefaultSplit | null) => void;
  deleteHome: (id: string) => void;
  closeHome: (id: string) => void;
  reopenHome: (id: string) => void;
  saveHomeExpenseDirectly: (params: {
    name: string;
    receiptDate: string;
    receiptEndDate?: string;
    category: string | null;
    amount: number;
    participants: string[];
    paidByName: string | null;
    homeId: string;
    /** Each person's exact share, in place of splitting `amount` equally between `participants`. */
    exactAmounts?: { name: string; amount: number }[];
    imageUri?: string;
    /** Editing: the expense being changed, which keeps its id, its history and who's paid. */
    editingId?: string;
  }) => void;
  friends: Person[];
  addFriend: (name: string) => void;
  // Picking a real account for a rat: links the rat of that name in your list (adding it if new).
  linkFriend: (name: string, userId: string) => void;
  // Links one of your rats to a real account. The rat takes the account's own name (`name`), and so
  // does everywhere they're on a trip/home/bill (see relinkPerson), so everyone sees who they really are.
  linkRat: (id: string, userId: string, name: string) => void;
  // "Which rat is you?" after joining a trip/home — links that name to the signed-in account and
  // renames it to your own profile name.
  claimPerson: (kind: 'trip' | 'home', id: string, name: string, userId: string) => void;
  // Links your own name on every trip/home/bill you're on to your account, where it isn't yet.
  linkSelfEverywhere: () => void;
  /** Linked rats go by the name their account set (userId → display name): a nickname typed before linking, or a later rename, gives way to it everywhere. */
  adoptAccountNames: (names: Record<string, string>) => void;
  // Uploaded profile photos of linked rats, by account id (see src/lib/accountPhotos.ts).
  accountPhotos: Record<string, string>;
  setAccountPhotos: (photos: Record<string, string>) => void;
  removeFriend: (id: string) => void;
  updateFriend: (id: string, name: string) => void;
  /** Your own name for a rat; blank clears it. Only you see it (utils/nicknames.tsx). */
  setFriendNickname: (id: string, nickname: string) => void;
  addTrip: (name: string, emoji: string, startDate: string, people?: string[], currency?: string, currencies?: string[], budget?: number, groupBudget?: number, extra?: Pick<Trip, 'kind' | 'rat' | 'endDate' | 'defaultSplit' | 'households'>) => string;
  updateTrip: (id: string, name: string, emoji: string, startDate: string, endDate?: string, people?: string[], currency?: string, currencies?: string[], budget?: number, groupBudget?: number, households?: string[][], defaultSplit?: DefaultSplit | null) => void;
  setTripPhoto: (id: string, photoUri: string | null) => void;
  setHomePhoto: (id: string, photoUri: string | null) => void;
  setGroupRat: (type: 'trip' | 'home', id: string, rat: GroupRatId) => void;
  deleteTrip: (id: string) => void;
  // `recordedBy` is the name of whoever is marking it — see newPayment below.
  addTripPayment: (tripId: string, from: string, to: string, amount: number, recordedBy: string, method?: PaymentMethod) => string;
  removeTripPaymentsFor: (tripId: string, from: string, to: string) => void;
  confirmTripPayment: (id: string) => void;
  updateTripPayment: (id: string, amount: number) => void;
  removeTripPayment: (id: string) => void;
  /** A removed payment put back as it was (Undo after "I wasn't paid"). */
  restoreTripPayment: (payment: SettlePayment & { tripId: string }) => void;
  addHomePayment: (homeId: string, from: string, to: string, amount: number, recordedBy: string, method?: PaymentMethod) => string;
  removeHomePaymentsFor: (homeId: string, from: string, to: string) => void;
  confirmHomePayment: (id: string) => void;
  updateHomePayment: (id: string, amount: number) => void;
  removeHomePayment: (id: string) => void;
  restoreHomePayment: (payment: SettlePayment & { homeId: string }) => void;
  closeTrip: (id: string) => void;
  reopenTrip: (id: string) => void;
  // `toTripCurrency` converts an amount in the bill's currency into the trip's — only needed when
  // they differ (the caller fetches rates; the store can't import the currency utils).
  linkTabToTrip: (tabId: string, tripId: string, toTripCurrency?: (amount: number) => number) => void;
  // Turns a trip's bill back into a standalone bill, taking the payments linking brought over with it.
  unlinkTabFromTrip: (tabId: string) => void;
  linkTabToHome: (tabId: string, homeId: string) => void;
  startHomeEntry: (homeId: string) => void;
  setActiveHomeId: (id: string | null) => void;
  setExpenseCategory: (cat: string | null) => void;
  addExpenseCategory: (cat: string) => void;
  updateExpenseCategory: (oldCat: string, newCat: string) => void;
  removeExpenseCategory: (cat: string) => void;
  addHomeExpenseCategory: (cat: string) => void;
  updateHomeExpenseCategory: (oldCat: string, newCat: string) => void;
  removeHomeExpenseCategory: (cat: string) => void;
  saveTripExpenseDirectly: (params: {
    name: string;
    receiptDate: string;
    receiptEndDate?: string;
    category: string | null;
    rawItems: Array<{ name: string; price: number; quantity: number }>;
    participants: string[];
    paidByName: string | null;
    tripId: string;
    currency?: string;
    imageUri?: string;
    coveredPeople?: string[];
    coveredBy?: string[];
    /** Each person's exact share, in place of splitting the total equally (no gifts then). */
    exactAmounts?: { name: string; amount: number }[];
    /** Editing: the expense being changed, which keeps its id, its history and who's paid. */
    editingId?: string;
  }) => void;
  startTripEntry: (tripId: string) => void;
  setActiveTripId: (id: string | null) => void;
}

/** Who a discount is for, when it isn't the whole bill: one item, or some of the people. Both unset = everyone. */
export type ChargeTarget = { itemId?: string; personIds?: string[]; splitBy?: 'proportional' | 'equal' };

// The parts of a saved bill derived from what's being edited — shared by saveSplit (a new
// record) and the subscription at the bottom of this file (keeping an already-saved bill in step).
type BillSource = Pick<SplitState, 'items' | 'people' | 'tax' | 'tip' | 'extraCharges' | 'restaurantName' | 'receiptDate' | 'imageUri' | 'imageUrl' | 'paidBy' | 'payers' | 'currency' | 'coveredPeople' | 'coveredBy'>;
function billContent(s: BillSource) {
  const { items, people, tax, tip, extraCharges, paidBy, payers } = s;
  const subtotal = items.reduce((sum, i) => sum + i.price, 0);
  const extraTotal = chargesTotal(extraCharges);
  const total = subtotal + tax + tip + extraTotal;

  // Per-person totals for trip settlement: the same split the screens show.
  const names = people.map((p) => p.name);
  // Gift picks for people no longer on the bill are dropped.
  const coveredPeople = s.coveredPeople.filter((n) => names.includes(n));
  const coveredBy = s.coveredBy.filter((n) => names.includes(n) && !coveredPeople.includes(n));
  const splits = calculateSplits(items, people, tax, tip, extraCharges);
  const anyAssigned = splits.some((sp) => sp.subtotal > 0);
  const personAmounts = applyGifts(splits.map((sp) => ({
    name: sp.person.name,
    // Nothing assigned yet: the bill is shared evenly, as it always was.
    amount: anyAssigned ? sp.total : total / (people.length || 1),
  })), coveredPeople, coveredBy);

  return {
    restaurantName: s.restaurantName || undefined,
    receiptDate: s.receiptDate || undefined,
    total,
    people: people.map((p) => p.name),
    itemCount: items.length,
    items: items.map((i) => ({ ...i })),
    fullPeople: people.map((p) => ({ ...p })),
    extraCharges: extraCharges.map((c) => ({ ...c })),
    tax,
    tip,
    imageUri: s.imageUri ?? undefined,
    imageUrl: s.imageUrl ?? undefined,
    paidById: paidBy ?? undefined,
    paidByName: paidBy ? (people.find((p) => p.id === paidBy)?.name) : undefined,
    personAmounts,
    // Always set (empty when there's no gift) so taking a gift off a bill clears it remotely too.
    coveredPeople: coveredPeople.length && coveredBy.length ? coveredPeople : [],
    coveredBy: coveredPeople.length && coveredBy.length ? coveredBy : [],
    currency: s.currency,
    // Always adds up to the bill as it is now: a single payer covers all of it, and several keep their
    // proportions, so an edited total can't leave a stale amount behind.
    payers: (() => { const ps = effectivePayers(payers, paidBy, total); return ps.length ? ps : undefined; })(),
  };
}

// Id prefix for the trip payments linkTabToTrip creates from a bill's "already paid" marks.
// A payment the payer marks waits for the person being paid to confirm it; one marked by the
// person being paid (or by someone else keeping track for the group) is final straight away.
const friendUserId = (friends: Person[], name: string) =>
  friends.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())?.userId;

// Your own name on a trip/home/bill → your account, so you're always recognized as you.
const selfUserId = (name: string) =>
  syncUserId && syncUserName && sameName(name, syncUserName) ? syncUserId : undefined;

// A trip's/home's name → account links after its people change: links of people still on it are
// kept, and anyone newly added who's you or a linked rat in your list gets linked too.
function linksFor(names: string[], existing: Record<string, string> | undefined, friends: Person[]) {
  const links: Record<string, string> = {};
  const meLinked = !!syncUserId && Object.values(existing ?? {}).includes(syncUserId);
  for (const name of names) {
    const userId = existing?.[name] ?? (meLinked ? undefined : selfUserId(name)) ?? friendUserId(friends, name);
    if (userId) links[name] = userId;
  }
  return links;
}

// Made by this account (or on this device, before syncing). Linking one of your rats only renames
// them on these — plus anywhere they're already linked — so a guest "Sam" on someone else's trip is
// never mistaken for your Sam.
const isMine = (x: { ownerId?: string }) => !x.ownerId || x.ownerId === syncUserId;

// One person on a saved bill renamed everywhere the bill stores their name, and linked to `userId`
// on its people list. Returns the same record when they're not on it.
function renameOnRecord(r: SplitRecord, from: string, to: string, userId: string): SplitRecord {
  const on = r.people.some((p) => sameName(p, from)) || !!r.fullPeople?.some((p) => sameName(p.name, from));
  if (!on) return r;
  const swap = (n: string) => (sameName(n, from) ? to : n);
  return {
    ...r,
    people: r.people.map(swap),
    fullPeople: r.fullPeople?.map((p) => (sameName(p.name, from) ? { ...p, name: to, userId } : p)),
    paidByName: r.paidByName && swap(r.paidByName),
    personAmounts: r.personAmounts?.map((a) => ({ ...a, name: swap(a.name) })),
    coveredPeople: r.coveredPeople?.map(swap),
    coveredBy: r.coveredBy?.map(swap),
    items: r.items?.map((i) => ({ ...i, assignedTo: i.assignedTo.map(swap) })),
  };
}

function renameOnPayment<P extends SettlePayment>(p: P, from: string, to: string): P {
  if (![p.from, p.to, p.recordedBy ?? ''].some((n) => sameName(n, from))) return p;
  const swap = (n: string) => (sameName(n, from) ? to : n);
  return { ...p, from: swap(p.from), to: swap(p.to), ...(p.recordedBy && { recordedBy: swap(p.recordedBy) }) };
}

// The name to rename someone to on a list of names: `to`, unless someone else on it already goes by
// that — then they keep their current name (and are just linked), so two people never merge.
const freeName = (names: string[], from: string, to: string) =>
  names.some((n) => sameName(n, to) && !sameName(n, from)) ? from : to;

// Links the person called `from` on a trip/home to account `userId`, renaming them to `to` on it,
// on every bill on it and in its payments. Anyone else linked to that account there is unlinked.
function relinkPerson(kind: 'trip' | 'home', id: string, from: string, to: string, userId: string) {
  const s = useSplitStore.getState();
  const group = kind === 'trip' ? s.trips.find((t) => t.id === id) : s.homes.find((h) => h.id === id);
  if (!group) return;
  const names = 'members' in group ? group.members : group.people ?? [];
  const current = names.find((n) => sameName(n, from));
  if (!current) return;
  const name = freeName(names, current, to);
  const swap = (n: string) => (sameName(n, current) ? name : n);
  const personLinks = {
    ...Object.fromEntries(Object.entries(group.personLinks ?? {}).filter(([n, u]) => !sameName(n, current) && u !== userId)),
    [name]: userId,
  };
  const inGroup = (r: SplitRecord) => (kind === 'trip' ? r.tripId : r.homeId) === id;
  const records = s.history.filter(inGroup).map((r) => [r, renameOnRecord(r, current, name, userId)] as const).filter(([a, b]) => a !== b).map(([, b]) => b);
  const byId = new Map(records.map((r) => [r.id, r]));
  const history = s.history.map((r) => byId.get(r.id) ?? r);

  if (kind === 'trip') {
    const trip = { ...(group as Trip), people: names.map(swap), personLinks, defaultSplit: renameInSplit(group.defaultSplit, current, name), households: renameInHouseholds(group.households, current, name) };
    const payments = s.tripPayments.filter((p) => p.tripId === id).map((p) => [p, renameOnPayment(p, current, name)] as const).filter(([a, b]) => a !== b).map(([, b]) => b);
    const paid = new Map(payments.map((p) => [p.id, p]));
    useSplitStore.setState({ trips: s.trips.map((t) => (t.id === id ? trip : t)), history, tripPayments: s.tripPayments.map((p) => paid.get(p.id) ?? p) });
    syncUpsertTrip(trip);
    payments.forEach(syncUpsertTripPayment);
  } else {
    const home = { ...(group as Home), members: names.map(swap), personLinks, defaultSplit: renameInSplit(group.defaultSplit, current, name), households: renameInHouseholds(group.households, current, name) };
    const payments = (s.homePayments ?? []).filter((p) => p.homeId === id).map((p) => [p, renameOnPayment(p, current, name)] as const).filter(([a, b]) => a !== b).map(([, b]) => b);
    const paid = new Map(payments.map((p) => [p.id, p]));
    useSplitStore.setState({ homes: s.homes.map((h) => (h.id === id ? home : h)), history, homePayments: (s.homePayments ?? []).map((p) => paid.get(p.id) ?? p) });
    syncUpsertHome(home);
    payments.forEach(syncUpsertHomePayment);
  }
  records.forEach(syncUpsertSplitRecord);
}

// The same for a standalone bill (one not on a trip/home).
function relinkOnBill(recordId: string, from: string, to: string, userId: string) {
  const s = useSplitStore.getState();
  const r = s.history.find((x) => x.id === recordId);
  if (!r) return;
  const current = r.people.find((n) => sameName(n, from)) ?? from;
  const updated = renameOnRecord(r, current, freeName(r.people, current, to), userId);
  if (updated === r) return;
  useSplitStore.setState({ history: s.history.map((x) => (x.id === recordId ? updated : x)) });
  syncUpsertSplitRecord(updated);
}

// Everywhere the person called `from` should become account `userId` (named `to`): your own
// trips/homes/bills where that name isn't linked to anyone else yet, and any already linked to them.
function relinkEverywhere(from: string, to: string, userId: string) {
  const { trips, homes, history } = useSplitStore.getState();
  const fits = (x: { ownerId?: string }, linked: string | undefined) => linked === userId || (!linked && isMine(x));
  const linkOf = (links: Record<string, string> | undefined) =>
    Object.entries(links ?? {}).find(([n]) => sameName(n, from))?.[1];
  for (const t of trips) {
    if ((t.people ?? []).some((n) => sameName(n, from)) && fits(t, linkOf(t.personLinks))) relinkPerson('trip', t.id, from, to, userId);
  }
  for (const h of homes) {
    if (h.members.some((n) => sameName(n, from)) && fits(h, linkOf(h.personLinks))) relinkPerson('home', h.id, from, to, userId);
  }
  for (const r of history) {
    if (r.tripId || r.homeId || !r.people.some((n) => sameName(n, from))) continue;
    if (fits(r, r.fullPeople?.find((p) => sameName(p.name, from))?.userId)) relinkOnBill(r.id, from, to, userId);
  }
}

function newPayment(from: string, to: string, amount: number, recordedBy: string, method?: PaymentMethod): SettlePayment {
  // Recording a payment settles it: nobody has to confirm it.
  return { id: uid(), from, to, amount, date: new Date().toISOString(), ...(recordedBy && { recordedBy }), confirmed: true, ...(method && { method }) };
}

/** How a recorded payment reads on Activity: paid, paid in cash, sorted another way, or let go. */
function paymentWords(from: string, to: string, method?: PaymentMethod) {
  if (method === 'forgiven') return { title: `${to} let ${from} off`, sub: 'Let go' };
  return { title: `${from} paid ${to}`, sub: method === 'cash' ? 'Paid in cash' : method === 'other' ? 'Sorted outside the app' : 'Settled' };
}

/**
 * An edited trip/home expense, rebuilt by the form as a new record, put back in the old one's place: the same id
 * (so its history, flags and link carry on), when it was first saved, and who's already paid — kept as the amount
 * they handed over, so a bigger share reopens the difference instead of being marked paid. The change goes into
 * its history.
 */
function asEditOf(prev: SplitRecord, next: SplitRecord): SplitRecord {
  const oldStatus = new Map((prev.paymentStatuses ?? []).flatMap((st) => {
    const name = prev.fullPeople?.find((p) => p.id === st.personId)?.name;
    if (!name) return [];
    const oldShare = prev.personAmounts?.find((a) => a.name === name)?.amount ?? 0;
    return [[name, { ...st, handed: st.paid ? (st.amountPaid || oldShare) : st.amountPaid }] as const];
  }));
  const paymentStatuses = (next.fullPeople ?? []).map((p, i) => {
    const old = oldStatus.get(p.name);
    const fresh = next.paymentStatuses?.[i] ?? { personId: p.id, paid: false, amountPaid: 0 };
    if (!old || old.handed < 0.005) return fresh;
    const share = next.personAmounts?.find((a) => a.name === p.name)?.amount ?? 0;
    return { personId: p.id, paid: fresh.paid || old.handed >= share - 0.005, amountPaid: old.handed, ...(old.paidAt && { paidAt: old.paidAt }) };
  });
  const merged: SplitRecord = {
    ...next,
    id: prev.id, date: prev.date, ownerId: prev.ownerId, joinCode: prev.joinCode, shareToken: prev.shareToken,
    // The uploaded photo stays while it's still the same picture.
    imageUrl: next.imageUri && next.imageUri !== prev.imageUri ? undefined : prev.imageUrl,
    imageUri: next.imageUri,
    revisions: prev.revisions, disputes: prev.disputes,
    paymentStatuses,
  };
  return withRevision(merged, describeChanges(prev, merged), syncUserName ?? '');
}

type HomeExpenseParams = Parameters<SplitState['saveHomeExpenseDirectly']>[0];
type TripExpenseParams = Parameters<SplitState['saveTripExpenseDirectly']>[0];

// A home expense the form describes, as the record it saves.
function buildHomeExpense({ name, receiptDate, receiptEndDate, category, amount, participants, paidByName, homeId, exactAmounts, imageUri }: HomeExpenseParams): SplitRecord {
  const personIds = participants.map(() => uid());
  const personAmounts = exactAmounts
    ? participants.map((pName) => ({ name: pName, amount: exactAmounts.find((e) => e.name === pName)?.amount ?? 0 }))
    : equalShares(amount, participants, paidByName);
  const record: SplitRecord = {
    id: uid(),
    date: new Date().toISOString(),
    restaurantName: name || undefined,
    receiptDate: receiptDate ? (fmtDate(receiptDate) || receiptDate) : undefined,
    receiptEndDate: receiptEndDate || undefined,
    total: amount,
    people: participants,
    itemCount: 1,
    items: [{ id: uid(), name, price: amount, quantity: 1, assignedTo: personIds }],
    fullPeople: participants.map((pName, i) => ({ id: personIds[i], name: pName })),
    extraCharges: [],
    tax: 0,
    tip: 0,
    imageUri,
    paidByName: paidByName || undefined,
    homeId,
    personAmounts,
    expenseCategory: category || undefined,
    status: 'open',
    currency: useSplitStore.getState().homes.find((h) => h.id === homeId)?.currency ?? 'USD',
    paymentStatuses: participants.map((_, i) => ({ personId: personIds[i], paid: false, amountPaid: 0 })),
    source: 'manual',
  };

  return record;
}

// A trip expense the form describes, as the record it saves (none without a line).
function buildTripExpense({ name, receiptDate, receiptEndDate, category, rawItems, participants, paidByName, tripId, currency: expCurrency, imageUri, coveredPeople, coveredBy, exactAmounts }: TripExpenseParams): SplitRecord | null {
  if (rawItems.length === 0) return null;
  const total = rawItems.reduce((s, i) => s + i.price, 0);
  const personIds = participants.map(() => uid());
  const gifted = !exactAmounts && coveredPeople?.length && coveredBy?.length ? { coveredPeople, coveredBy } : undefined;
  const personAmounts = exactAmounts
    ? participants.map((pName) => ({ name: pName, amount: exactAmounts.find((e) => e.name === pName)?.amount ?? 0 }))
    : gifted ? splitWithGifts(total, participants, gifted.coveredPeople, gifted.coveredBy) : equalShares(total, participants, paidByName);
  const record: SplitRecord = {
    id: uid(),
    date: new Date().toISOString(),
    restaurantName: name || undefined,
    receiptDate: receiptDate ? (fmtDate(receiptDate) || receiptDate) : undefined,
    receiptEndDate: receiptEndDate || undefined,
    total,
    people: participants,
    itemCount: rawItems.length,
    items: rawItems.map((i) => ({ id: uid(), ...i, assignedTo: personIds })),
    fullPeople: participants.map((pName, i) => ({ id: personIds[i], name: pName })),
    extraCharges: [],
    tax: 0,
    tip: 0,
    imageUri,
    paidByName: paidByName || undefined,
    tripId,
    personAmounts,
    ...gifted,
    expenseCategory: category || undefined,
    status: 'open',
    currency: expCurrency ?? useSplitStore.getState().trips.find((t) => t.id === tripId)?.currency ?? 'USD',
    payers: paidByName
      ? [{ personId: personIds[participants.indexOf(paidByName)] ?? personIds[0], amount: total }]
      : undefined,
    // People treated as a gift owe nothing, so they start settled — otherwise the expense
    // could never close, since nobody would ever mark them paid.
    paymentStatuses: participants.map((pName, i) => ({ personId: personIds[i], paid: !!gifted?.coveredPeople.includes(pName), amountPaid: 0 })),
    source: 'manual',
  };

  return record;
}

/** What saving the form would make of the expense it's editing — without saving — so a change to a settled balance can be warned about first. */
export function previewExpenseEdit(params: { home: HomeExpenseParams } | { trip: TripExpenseParams }): SplitRecord | null {
  const editingId = 'home' in params ? params.home.editingId : params.trip.editingId;
  const prev = editingId ? useSplitStore.getState().history.find((r) => r.id === editingId) : undefined;
  const next = 'home' in params ? buildHomeExpense(params.home) : buildTripExpense(params.trip);
  return prev && next ? asEditOf(prev, next) : next;
}

/** Saves a trip/home expense the form built: a new one goes on top; an edit replaces the one it was. */
function saveFormExpense(record: SplitRecord, editingId?: string) {
  const s = useSplitStore.getState();
  const prev = editingId ? s.history.find((r) => r.id === editingId) : undefined;
  if (!prev) {
    useSplitStore.setState({ history: [record, ...s.history].slice(0, 50) });
    syncUpsertSplitRecord(record);
    logSavedExpense(record);
    return;
  }
  const edited = asEditOf(prev, record);
  useSplitStore.setState({ history: s.history.map((r) => (r.id === prev.id ? edited : r)) });
  syncUpsertSplitRecord(edited);
  const changes = edited.revisions?.at(-1);
  if (edited.revisions !== prev.revisions && changes) {
    const name = edited.restaurantName || 'an expense';
    s.logActivity({
      kind: 'expense', tier: 'self', text: `You edited ${name}: ${changes.changes.join(', ')}`,
      title: name, sub: `You edited it · ${changes.changes[0]}`, amount: edited.total, currency: edited.currency,
      target: edited.tripId ? { type: 'trip', id: edited.tripId } : edited.homeId ? { type: 'home', id: edited.homeId } : undefined,
    });
  }
}

const linkedPaymentPrefix = (billId: string) => `bill:${billId}:`;

const ACTIVITY_LIMIT = 200;

// Logs a bill or trip/home expense the device user just saved, so it shows on the Activity page.
function logSavedExpense(r: SplitRecord) {
  const { trips, homes, logActivity } = useSplitStore.getState();
  const trip = r.tripId ? trips.find((t) => t.id === r.tripId) : undefined;
  const home = r.homeId ? homes.find((h) => h.id === r.homeId) : undefined;
  const group = trip ?? home;
  if (!group) {
    logActivity({
      id: `exp:${r.id}`, kind: 'bill', tier: 'self', text: r.restaurantName ? `You added the tab ${r.restaurantName}` : 'You added a tab',
      title: r.restaurantName || 'A tab', sub: 'You added a tab', amount: r.total, currency: r.currency,
    });
    return;
  }
  const name = r.restaurantName || r.items?.[0]?.name || 'an expense';
  logActivity({
    id: `exp:${r.id}`, kind: 'expense', tier: 'self',
    text: `You added ${name}, ${fmt(r.total, r.currency)}, to ${group.name}`,
    title: name, sub: group.name, amount: r.total, currency: r.currency ?? group.currency,
    target: trip ? { type: 'trip', id: trip.id } : { type: 'home', id: group.id },
  });
}

let idSeq = 0;
const uid = () => `${Date.now().toString(36)}-${(++idSeq).toString(36)}`;

const initial = {
  imageUri: null as string | null,
  imageUrl: null as string | null,
  imageBase64: null as string | null,
  restaurantName: '',
  /** The name the last scan gave this bill, so the next scan can tell it from one that was typed. Not saved. */
  scannedName: '',
  scanDoubt: '',
  receiptDate: fmtDate(new Date()),
  items: [] as ReceiptItem[],
  extraCharges: [] as ExtraCharge[],
  paymentAsked: false,
  subtotal: 0,
  tax: 0,
  tip: 0,
  total: 0,
  people: [] as Person[],
  paidBy: null as string | null,
  payers: [] as Payer[],
  coveredPeople: [] as string[],
  coveredBy: [] as string[],
  currency: DEFAULT_CURRENCY,
  splitSaved: false,
  savedSplitId: null as string | null,
  expenseCategory: null as string | null,
};

export const useSplitStore = create<SplitState>()(
  persist(
    (set, get) => ({
      ...initial,
      history: [],
      trips: [],
      tripPayments: [] as (SettlePayment & { tripId: string })[],
      homePayments: [] as (SettlePayment & { homeId: string })[],
      homes: [],
      friends: [],
      accountPhotos: {},
      activeTripId: null as string | null,
      activeHomeId: null as string | null,
      expenseCategories: DEFAULT_EXPENSE_CATEGORIES,
      homeExpenseCategories: DEFAULT_HOME_EXPENSE_CATEGORIES,
      itemCategories: DEFAULT_ITEM_CATEGORIES,
      defaultCurrency: DEFAULT_CURRENCY,
      tripViewCurrency: {},
      setTripViewCurrency: (tripId, code) => set((s) => ({ tripViewCurrency: { ...s.tripViewCurrency, [tripId]: code } })),
      pinned: {},
      activity: [],
      activitySeenAt: 0,
      dismissedPaymentNotices: [],
      // The newest 200 are plenty: a notice only shows for a payment from the last few weeks.
      dismissPaymentNotices: (ids) => set((s) => ({ dismissedPaymentNotices: [...new Set([...ids, ...(s.dismissedPaymentNotices ?? [])])].slice(0, 200) })),
      restorePaymentNotice: (id) => set((s) => ({ dismissedPaymentNotices: (s.dismissedPaymentNotices ?? []).filter((x) => x !== id) })),

      logActivity: (item) => set((s) => {
        const id = item.id ?? uid();
        if ((s.activity ?? []).some((a) => a.id === id)) return {};
        return { activity: [{ ...item, id, at: Date.now() }, ...(s.activity ?? [])].slice(0, ACTIVITY_LIMIT) };
      }),
      markActivitySeen: () => set({ activitySeenAt: Date.now() }),
      setActivityHidden: (id, hidden) => set((s) => ({ activity: (s.activity ?? []).map((a) => (a.id === id ? { ...a, hidden } : a)) })),

      setImage: (uri, base64) => {
        // A new photo makes any previously uploaded one stale, so the URL is cleared here and the
        // next upload pass puts the new photo up in its place.
        set({ imageUri: uri, imageUrl: null, imageBase64: base64 });
        // An already-saved bill keeps its receipt photo on the record, so rescanning or removing it
        // from an existing bill sticks.
        const { savedSplitId, updateRecord } = get();
        if (savedSplitId) updateRecord(savedSplitId, { imageUri: uri ?? undefined, imageUrl: undefined });
      },

      setReceiptData: (data, doubt = '') => {
        // Cleaned here as well as where the scan is read, so nothing reaches the bill unchecked whichever way it came.
        const items: ReceiptItem[] = data.items.map(cleanScannedItem).map((i) => ({
          id: uid(),
          name: i.name,
          price: i.price,
          quantity: i.quantity,
          assignedTo: [],
          // What the receipt printed under it stays as printed (plain, never in quotes: those mark a note the user typed).
          ...(i.modifiers?.length ? { modifiers: i.modifiers } : {}),
          // What was printed with a price of its own ("Extra Egg 2.50") is an add-on: `price` already includes it,
          // and it's shown as the chip under the item's own amount.
          ...(i.addOns?.length ? { extras: i.addOns.map((a) => ({ id: uid(), name: a.name, price: a.price, quantity: 1, assignedTo: [] as string[] })) } : {}),
        }));
        const extraCharges: ExtraCharge[] = (data.extraCharges ?? []).map((c) => ({
          id: uid(),
          name: c.name,
          amount: c.amount,
          onBill: true,
          ...(c.isDiscount ? { isDiscount: true } : {}),
        }));
        // A receipt printing both a cash and a card total: the gap between them becomes a charge
        // that's on the bill but not counted, until the user says they're paying by card. It's
        // kept (rather than added on demand) so the choice can be changed at any point.
        if (data.cashTotal != null && data.cardTotal != null && data.cardTotal > data.cashTotal) {
          extraCharges.push({
            id: uid(),
            name: cardChargeName(data.cardTotalLabel),
            amount: Math.round((data.cardTotal - data.cashTotal) * 100) / 100,
            cardOnly: true,
            onBill: true,
            skipped: true,
          });
        }
        const scannedName = data.restaurantName?.trim() ?? '';
        const takeName = !!scannedName && (!get().restaurantName.trim() || get().restaurantName === get().scannedName);
        set({
          items,
          extraCharges,
          // The name printed on the receipt becomes the bill's; none printed leaves the bill's own.
          // …unless the bill has a name someone typed: a rescan mustn't rename it. (A name that itself came off
          // the last scan is fair to replace.)
          restaurantName: takeName ? scannedName : get().restaurantName,
          scannedName: takeName ? scannedName : get().scannedName,
          scanDoubt: doubt,
          receiptDate: data.receiptDate ? (fmtDate(data.receiptDate) || data.receiptDate) : '',
          subtotal: data.subtotal,
          tax: data.tax,
          tip: data.tip,
          total: data.total,
        });
      },

      updateItem: (id, name, price, quantity, category) =>
        set((s) => ({
          scanDoubt: '',
          items: s.items.map((item) =>
            item.id === id ? { ...item, name, price, quantity, ...(category !== undefined ? { category } : {}) } : item,
          ),
        })),

      addItemWithDetails: (name, price, quantity = 1, category, addOns = [], description) =>
        set((s) => ({
          items: [...s.items, {
            id: uid(), name: name.trim(), price: Math.round((price + addOns.reduce((n, a) => n + a.price, 0)) * 100) / 100, quantity, assignedTo: [], category,
            ...(description?.trim() ? { description: description.trim() } : {}),
            ...(addOns.length ? { extras: addOns.map((a) => ({ id: uid(), name: a.name.trim(), price: a.price, quantity: 1, assignedTo: [] })) } : {}),
          }],
        })),

      setItemDetails: (id, description, extras) =>
        set((s) => ({
          items: s.items.map((i) => {
            if (i.id !== id) return i;
            const base = i.price - extrasTotal(i);
            return {
              ...i,
              price: Math.round((base + extrasTotal({ extras } as ReceiptItem)) * 100) / 100,
              // The description holds whatever the receipt printed under the item too, so those notes go.
              description: description.trim() || undefined,
              modifiers: undefined,
              extras: extras.length ? extras : undefined,
            };
          }),
        })),

      setItemCategory: (id, category) =>
        set((s) => ({
          items: s.items.map((item) => (item.id === id ? { ...item, category } : item)),
        })),

      addItemCategory: (cat) => {
        set((s) => ({
          itemCategories: s.itemCategories.includes(cat) ? s.itemCategories : [...s.itemCategories, cat],
        }));
        syncProfileCategories({ itemCategories: get().itemCategories });
      },

      removeItem: (id) => set((s) => ({ scanDoubt: '', items: s.items.filter((i) => i.id !== id) })),

      combineItems: (sourceId, targetId) =>
        set((s) => {
          const source = s.items.find((i) => i.id === sourceId);
          if (!source || sourceId === targetId) return {};
          // Flatten: anything already added to the source comes along as its own extra, so every
          // extra stays separable on its own and extras never nest.
          const { extras: sourceExtras = [], ...sourceBase } = source;
          const sourceBasePrice = Math.round((source.price - extrasTotal(source)) * 100) / 100;
          return {
            items: s.items
              .filter((i) => i.id !== sourceId)
              .map((i) => i.id === targetId
                ? {
                    ...i,
                    price: Math.round((i.price + source.price) * 100) / 100,
                    extras: [...(i.extras ?? []), { ...sourceBase, price: sourceBasePrice }, ...sourceExtras],
                  }
                : i),
          };
        }),

      separateExtra: (itemId, extraId) =>
        set((s) => {
          const index = s.items.findIndex((i) => i.id === itemId);
          const item = s.items[index];
          const extra = item?.extras?.find((e) => e.id === extraId);
          if (!item || !extra) return {};
          const updated = {
            ...item,
            price: Math.round((item.price - extra.price) * 100) / 100,
            extras: item.extras!.filter((e) => e.id !== extraId),
          };
          const items = [...s.items];
          items.splice(index, 1, updated, extra);
          return { items };
        }),

      setItemOrder: (ids) =>
        set((s) => {
          const map = new Map(s.items.map((i) => [i.id, i]));
          return { items: ids.map((id) => map.get(id)!).filter(Boolean) };
        }),

      splitItemQty: (id) =>
        set((s) => {
          const idx = s.items.findIndex((i) => i.id === id);
          const item = s.items[idx];
          if (!item || unitCount(item) === 1) return s;
          const copies = splitIntoUnits(item, () => uid());
          return { items: [...s.items.slice(0, idx), ...copies, ...s.items.slice(idx + 1)] };
        }),

      splitItemQtyAssigned: (id, assignees) =>
        set((s) => {
          const idx = s.items.findIndex((i) => i.id === id);
          const item = s.items[idx];
          if (!item || unitCount(item) === 1) return s;
          const copies = splitIntoUnits(item, () => uid()).map((unit, u) => ({ ...unit, assignedTo: assignees[u] ?? [] }));
          return { items: [...s.items.slice(0, idx), ...copies, ...s.items.slice(idx + 1)] };
        }),

      joinItemUnits: (ids) =>
        set((s) => {
          const lines = s.items.filter((i) => ids.includes(i.id));
          if (lines.length < 2) return s;
          const joined = joinUnits(lines);
          return { items: s.items.flatMap((i) => (i.id === joined.id ? [joined] : ids.includes(i.id) ? [] : [i])) };
        }),

      setRestaurantName: (name) => {
        const { savedSplitId } = get();
        set((s) => ({
          restaurantName: name,
          history: savedSplitId
            ? s.history.map((r) => r.id === savedSplitId ? { ...r, restaurantName: name || undefined } : r)
            : s.history,
        }));
      },
      setReceiptDate: (date) => {
        const normalized = date ? (fmtDate(date) || date) : date;
        const { savedSplitId } = get();
        set((s) => ({
          receiptDate: normalized,
          history: savedSplitId
            ? s.history.map((r) => r.id === savedSplitId ? { ...r, receiptDate: normalized || undefined } : r)
            : s.history,
        }));
      },
      setTax: (tax) => set({ tax }),
      setTip: (tip) => set({ tip }),

      addExtraCharge: () =>
        set((s) => ({
          extraCharges: [...s.extraCharges, { id: uid(), name: '', amount: 0, onBill: false }],
        })),

      addDiscount: () =>
        set((s) => ({
          extraCharges: [...s.extraCharges, { id: uid(), name: 'Discount', amount: 0, isDiscount: true, onBill: false }],
        })),

      addExtraChargeWithDetails: (name, amount, isDiscount, target) =>
        set((s) => ({
          extraCharges: [...s.extraCharges, { id: uid(), name: name.trim(), amount, isDiscount, onBill: false, ...target }],
        })),

      updateExtraCharge: (id, name, amount, target) =>
        set((s) => ({
          extraCharges: s.extraCharges.map((c) => (c.id === id ? { ...c, name, amount, ...(target ? { itemId: target.itemId, personIds: target.personIds, splitBy: target.splitBy } : {}) } : c)),
        })),

      removeExtraCharge: (id) =>
        set((s) => ({ extraCharges: s.extraCharges.filter((c) => c.id !== id) })),

      setPaymentMethod: (method) =>
        set((s) => ({
          extraCharges: s.extraCharges.map((c) => (c.cardOnly ? { ...c, skipped: method === 'cash' } : c)),
          paymentAsked: true,
        })),

      markPaymentAsked: () => set({ paymentAsked: true }),

      addPerson: (name) =>
        set((s) => ({ people: [...s.people, { id: uid(), name: name.trim(), userId: selfUserId(name) ?? friendUserId(s.friends, name) }] })),

      removePerson: (personId) =>
        set((s) => ({
          people: s.people.filter((p) => p.id !== personId),
          items: s.items.map((item) => ({
            ...item,
            assignedTo: item.assignedTo.filter((id) => id !== personId),
          })),
        })),

      toggleAssignment: (itemId, personId) =>
        set((s) => ({
          items: s.items.map((item) => {
            if (item.id !== itemId) return item;
            const has = item.assignedTo.includes(personId);
            return {
              ...item,
              assignedTo: has
                ? item.assignedTo.filter((id) => id !== personId)
                : [...item.assignedTo, personId],
            };
          }),
        })),

      setItemAssignees: (itemId, personIds) =>
        set((s) => ({
          items: s.items.map((item) =>
            item.id === itemId ? { ...item, assignedTo: personIds } : item,
          ),
        })),

      setGift: (coveredPeople, coveredBy) => set({ coveredPeople, coveredBy }),

      setPaidBy: (personId) => {
        const { savedSplitId, people } = get();
        const paidByName = personId ? people.find((p) => p.id === personId)?.name : undefined;
        set((s) => ({
          paidBy: personId,
          history: savedSplitId
            ? s.history.map((r) => r.id === savedSplitId ? { ...r, paidById: personId ?? undefined, paidByName } : r)
            : s.history,
        }));
      },

      addPayer: (personId, amount = 0) =>
        set((s) => ({
          payers: s.payers.some((p) => p.personId === personId)
            ? s.payers
            : [...s.payers, { personId, amount }],
          // keep the legacy single-payer field pointed at the first payer for old UI/back-compat
          paidBy: s.paidBy ?? personId,
        })),

      removePayer: (personId) =>
        set((s) => ({
          payers: s.payers.filter((p) => p.personId !== personId),
          paidBy: s.paidBy === personId ? (s.payers.find((p) => p.personId !== personId)?.personId ?? null) : s.paidBy,
        })),

      setPayerAmount: (personId, amount) =>
        set((s) => ({
          payers: s.payers.map((p) => (p.personId === personId ? { ...p, amount } : p)),
        })),

      setCurrency: (currency) => set({ currency }),
      setDefaultCurrency: (currency) => {
        set({ defaultCurrency: currency });
        syncProfileCategories({ defaultCurrency: currency });
      },
      togglePin: (id) => set((s) => {
        const { [id]: was, ...rest } = s.pinned ?? {};
        return { pinned: was ? rest : { ...rest, [id]: Date.now() } };
      }),

      // Also leaves whichever trip or home was open: a new standalone bill must not be saved into it.
      reset: () => set({ ...initial, activeTripId: null, activeHomeId: null, currency: get().defaultCurrency ?? DEFAULT_CURRENCY, receiptDate: fmtDate(new Date()) }),

      saveSplit: () => {
        const state = get();
        const { people, splitSaved, savedSplitId, items, activeTripId, activeHomeId, expenseCategory } = state;
        // A bill opened from history is already saved and kept up to date as it's edited.
        if (splitSaved || savedSplitId || (items.length === 0 && people.length === 0)) return;

        const record: SplitRecord = {
          ...billContent(state),
          id: uid(),
          date: new Date().toISOString(),
          tripId: activeTripId ?? undefined,
          homeId: activeHomeId ?? undefined,
          expenseCategory: expenseCategory ?? undefined,
          status: 'open',
          paymentStatuses: people.map((p) => ({ personId: p.id, paid: false, amountPaid: 0 })),
          source: 'scan',
        };
        set((s) => ({ history: [record, ...s.history].slice(0, 50), splitSaved: true, savedSplitId: record.id }));
        syncUpsertSplitRecord(record);
        logSavedExpense(record);
      },

      clearHistory: () => set({ history: [] }),

      deleteHistory: (id) => {
        set((s) => ({ history: s.history.filter((r) => r.id !== id) }));
        syncDeleteSplitRecord(id);
      },

      restoreHistory: (record) => {
        if (get().history.some((r) => r.id === record.id)) return;
        // Back where it sat, by when it was saved (the list is newest first).
        set((s) => {
          const at = s.history.findIndex((r) => r.date < record.date);
          const history = [...s.history];
          history.splice(at < 0 ? history.length : at, 0, record);
          return { history };
        });
        syncUpsertSplitRecord(record);
      },

      raiseDispute: (recordId, name, note) => {
        const r = get().history.find((x) => x.id === recordId);
        if (!r) return;
        const dispute = { name, at: new Date().toISOString(), ...(note?.trim() && { note: note.trim().slice(0, 280) }) };
        const updated: SplitRecord = { ...r, disputes: [...(r.disputes ?? []).filter((d) => !sameName(d.name, name)), dispute] };
        set((s) => ({ history: s.history.map((x) => (x.id === recordId ? updated : x)) }));
        syncUpsertSplitRecord(updated);
        get().logActivity({
          kind: 'expense', tier: 'self', text: `You flagged ${r.restaurantName || 'an expense'}: "I didn't have this"${dispute.note ? ` — ${dispute.note}` : ''}`,
          title: r.restaurantName || 'An expense', sub: 'You flagged your share', amount: r.total, currency: r.currency,
          target: r.tripId ? { type: 'trip', id: r.tripId } : r.homeId ? { type: 'home', id: r.homeId } : undefined,
        });
      },

      resolveDispute: (recordId, name) => {
        const r = get().history.find((x) => x.id === recordId);
        if (!r?.disputes?.some((d) => sameName(d.name, name))) return;
        // An empty list, not undefined, so taking the last flag off reaches everyone.
        const updated: SplitRecord = { ...r, disputes: r.disputes.filter((d) => !sameName(d.name, name)) };
        set((s) => ({ history: s.history.map((x) => (x.id === recordId ? updated : x)) }));
        syncUpsertSplitRecord(updated);
      },

      setShareToken: (kind, id, token) => {
        const shareToken = token ?? undefined;
        if (kind === 'trip') set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, shareToken } : t)) }));
        else if (kind === 'home') set((s) => ({ homes: s.homes.map((h) => (h.id === id ? { ...h, shareToken } : h)) }));
        else set((s) => ({ history: s.history.map((r) => (r.id === id ? { ...r, shareToken } : r)) }));
      },

      updateRecord: (id, patch) => {
        const normalizedPatch = patch.receiptDate
          ? { ...patch, receiptDate: fmtDate(patch.receiptDate) || patch.receiptDate }
          : patch;
        set((s) => ({
          history: s.history.map((r) => {
            if (r.id !== id) return r;
            const next = { ...r, ...normalizedPatch };
            // Name, dates and category go into its history; photos and codes don't.
            return withRevision(next, describeChanges(r, next), syncUserName ?? '');
          }),
        }));
        const updated = get().history.find((r) => r.id === id);
        if (updated) syncUpsertSplitRecord(updated);
      },

      closeTab: (id) => {
        set((s) => ({ history: s.history.map((r) => (r.id === id ? { ...r, status: 'closed' } : r)) }));
        const updated = get().history.find((r) => r.id === id);
        if (updated) syncUpsertSplitRecord(updated);
      },

      reopenTab: (id) => {
        set((s) => ({ history: s.history.map((r) => (r.id === id ? { ...r, status: 'open' } : r)) }));
        const updated = get().history.find((r) => r.id === id);
        if (updated) syncUpsertSplitRecord(updated);
      },

      setPersonPaid: (tabId, personId, paid, amountPaid = 0) => {
        set((s) => ({
          history: s.history.map((r) => {
            if (r.id !== tabId) return r;
            const existing = r.paymentStatuses ?? [];
            const has = existing.some((ps) => ps.personId === personId);
            const paymentStatuses = has
              ? existing.map((ps) => (ps.personId === personId ? { ...ps, paid, amountPaid, paidAt: paid ? (ps.paid && ps.paidAt ? ps.paidAt : new Date().toISOString()) : undefined } : ps))
              : [...existing, { personId, paid, amountPaid, paidAt: paid ? new Date().toISOString() : undefined }];
            const nonPayerStatuses = r.paidById
              ? paymentStatuses.filter((ps) => ps.personId !== r.paidById)
              : paymentStatuses;
            const allPaid = nonPayerStatuses.length > 0 && nonPayerStatuses.every((ps) => ps.paid);
            return { ...r, paymentStatuses, status: allPaid ? 'closed' : r.status };
          }),
        }));
        const updated = get().history.find((r) => r.id === tabId);
        if (updated) syncUpsertSplitRecord(updated);
      },

      addHome: (name, emoji, members, currency = DEFAULT_CURRENCY, extra) => {
        const id = uid();
        const home: Home = { id, name, emoji, members, createdAt: new Date().toISOString(), currency, joinCode: generateJoinCode(), personLinks: linksFor(members, undefined, get().friends), ...extra };
        set((s) => ({ homes: [home, ...s.homes] }));
        syncUpsertHome(home);
        const { noun } = groupLook(homeKind(home));
        get().logActivity({ kind: 'home', tier: 'self', text: `You created the ${noun} ${name}`, title: name, sub: `You created ${article(noun)} ${noun}`, target: { type: 'home', id } });
        return id;
      },

      updateHome: (id, name, emoji, members, startDate, endDate, households, defaultSplit) => {
        set((s) => ({
          homes: s.homes.map((h) => h.id === id
            ? { ...h, name, emoji, members, ...(startDate !== undefined && { createdAt: startDate }), endDate, households: keepHouseholds(households ?? h.households, members), ...(defaultSplit !== undefined && { defaultSplit: defaultSplit ?? undefined }), personLinks: linksFor(members, h.personLinks, s.friends) }
            : h),
        }));
        const updated = get().homes.find((h) => h.id === id);
        if (updated) syncUpsertHome(updated);
      },

      deleteHome: (id) => {
        const removedRecordIds = get().history.filter((r) => r.homeId === id).map((r) => r.id);
        set((s) => ({
          homes: s.homes.filter((h) => h.id !== id),
          history: s.history.filter((r) => r.homeId !== id),
          homePayments: (s.homePayments ?? []).filter((p) => p.homeId !== id),
        }));
        syncDeleteHome(id);
        removedRecordIds.forEach(syncDeleteSplitRecord);
        syncDeleteHomePaymentsFor(id);
      },

      closeHome: (id) => {
        set((s) => ({ homes: s.homes.map((h) => (h.id === id ? { ...h, status: 'closed' } : h)) }));
        const updated = get().homes.find((h) => h.id === id);
        if (updated) syncUpsertHome(updated);
      },
      reopenHome: (id) => {
        set((s) => ({ homes: s.homes.map((h) => (h.id === id ? { ...h, status: 'open' } : h)) }));
        const updated = get().homes.find((h) => h.id === id);
        if (updated) syncUpsertHome(updated);
      },

      saveHomeExpenseDirectly: (params) => {
        saveFormExpense(buildHomeExpense(params), params.editingId);
      },

      addFriend: (name) => {
        const friend: Person = { id: uid(), name: name.trim() };
        set((s) => ({ friends: [...s.friends, friend] }));
        syncUpsertFriend(friend);
        get().logActivity({ kind: 'rat', tier: 'self', text: `You added ${friend.name} as a rat`, title: friend.name, sub: 'You added a rat', target: { type: 'rats' } });
      },

      linkFriend: (name, userId) => {
        const existing = get().friends.find((f) => sameName(f.name, name));
        if (existing) { get().linkRat(existing.id, userId, name); return; }
        const friend: Person = { id: uid(), name: name.trim(), userId };
        set((s) => ({ friends: [...s.friends, friend] }));
        syncUpsertFriend(friend);
        get().logActivity({ kind: 'rat', tier: 'self', text: `You added ${friend.name} as a rat`, title: friend.name, sub: 'You added a rat', target: { type: 'rats' } });
        relinkEverywhere(friend.name, friend.name, userId);
      },

      linkRat: (id, userId, name) => {
        const rat = get().friends.find((f) => f.id === id);
        if (!rat) return;
        const newName = freeName(get().friends.map((f) => f.name), rat.name, name.trim());
        const friend: Person = { ...rat, name: newName, userId };
        set((s) => ({
          friends: s.friends.map((f) => (f.id === id ? friend : f)),
        }));
        syncUpsertFriend(friend);
        relinkEverywhere(rat.name, newName, userId);
      },

      // One name per account: claiming a different name replaces any earlier claim on this trip/home.
      claimPerson: (kind, id, name, userId) => relinkPerson(kind, id, name, syncUserName ?? name, userId),

      linkSelfEverywhere: () => {
        const me = syncUserId;
        const myName = syncUserName;
        if (!me || !myName) return;
        const { trips, homes, history } = get();
        const unlinkedMe = (names: string[], links: Record<string, string> | undefined) =>
          Object.values(links ?? {}).includes(me) ? undefined : names.find((n) => sameName(n, myName) && !links?.[n]);
        for (const t of trips) {
          const name = unlinkedMe(t.people ?? [], t.personLinks);
          if (name) relinkPerson('trip', t.id, name, name, me);
        }
        for (const h of homes) {
          const name = unlinkedMe(h.members, h.personLinks);
          if (name) relinkPerson('home', h.id, name, name, me);
        }
        for (const r of history) {
          if (r.tripId || r.homeId || !r.fullPeople || r.fullPeople.some((p) => p.userId === me)) continue;
          const mine = r.fullPeople.find((p) => sameName(p.name, myName) && !p.userId);
          if (mine) relinkOnBill(r.id, mine.name, mine.name, me);
        }
      },

      adoptAccountNames: (names) => {
        const own = (n: string | undefined, to: string | undefined) => !!n && !!to && !sameName(n, to);
        for (const t of get().trips) {
          for (const [name, userId] of Object.entries(t.personLinks ?? {})) {
            if (own(name, names[userId])) relinkPerson('trip', t.id, name, names[userId], userId);
          }
        }
        for (const h of get().homes) {
          for (const [name, userId] of Object.entries(h.personLinks ?? {})) {
            if (own(name, names[userId])) relinkPerson('home', h.id, name, names[userId], userId);
          }
        }
        for (const r of get().history) {
          if (r.tripId || r.homeId) continue;
          for (const p of r.fullPeople ?? []) {
            if (p.userId && own(p.name, names[p.userId])) relinkOnBill(r.id, p.name, names[p.userId], p.userId);
          }
        }
        for (const f of get().friends) {
          if (f.userId && own(f.name, names[f.userId])) get().linkRat(f.id, f.userId, names[f.userId]);
        }
      },

      setAccountPhotos: (photos) => set((s) => ({ accountPhotos: { ...s.accountPhotos, ...photos } })),

      removeFriend: (id) => {
        set((s) => ({ friends: s.friends.filter((f) => f.id !== id) }));
        syncDeleteFriend(id);
      },

      updateFriend: (id, name) => {
        set((s) => ({ friends: s.friends.map((f) => f.id === id ? { ...f, name: name.trim() } : f) }));
        const updated = get().friends.find((f) => f.id === id);
        if (updated) syncUpsertFriend(updated);
      },

      setFriendNickname: (id, nickname) => {
        const nick = nickname.trim() || undefined;
        set((s) => ({ friends: s.friends.map((f) => f.id === id ? { ...f, nickname: nick } : f) }));
        const updated = get().friends.find((f) => f.id === id);
        if (updated) syncUpsertFriend(updated);
      },

      addTrip: (name, emoji, startDate, people, currency = DEFAULT_CURRENCY, currencies, budget, groupBudget, extra) => {
        const id = uid();
        const currList = currencies && currencies.length > 0 ? currencies : [currency];
        const trip: Trip = { id, name, emoji, startDate, createdAt: new Date().toISOString(), people, status: 'open', currency: currList[0], currencies: currList, budget, groupBudget, joinCode: generateJoinCode(), personLinks: linksFor(people ?? [], undefined, get().friends), ...extra };
        set((s) => ({ trips: [trip, ...s.trips] }));
        syncUpsertTrip(trip);
        const { noun } = groupLook(tripKind(trip));
        get().logActivity({ kind: 'trip', tier: 'self', text: `You created the ${noun} ${name}`, title: name, sub: `You created ${article(noun)} ${noun}`, target: { type: 'trip', id } });
        return id;
      },

      updateTrip: (id, name, emoji, startDate, endDate, people, currency, currencies, budget, groupBudget, households, defaultSplit) => {
        set((s) => ({
          trips: s.trips.map((t) => {
            if (t.id !== id) return t;
            const currList = currencies && currencies.length > 0 ? currencies : (currency ? [currency] : t.currencies ?? [t.currency ?? 'USD']);
            return { ...t, name, emoji, startDate, endDate, people, currency: currList[0], currencies: currList, budget, groupBudget, households: keepHouseholds(households ?? t.households, people ?? []), ...(defaultSplit !== undefined && { defaultSplit: defaultSplit ?? undefined }), personLinks: linksFor(people ?? [], t.personLinks, s.friends) };
          }),
        }));
        const updated = get().trips.find((t) => t.id === id);
        if (updated) syncUpsertTrip(updated);
      },

      setTripPhoto: (id, photoUri) => {
        set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, photoUri } : t)) }));
        const updated = get().trips.find((t) => t.id === id);
        if (updated) syncUpsertTrip(updated);
      },

      setGroupRat: (type, id, rat) => {
        if (type === 'trip') {
          set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, rat } : t)) }));
          const trip = get().trips.find((t) => t.id === id);
          if (trip) syncUpsertTrip(trip);
          return;
        }
        set((s) => ({ homes: s.homes.map((h) => (h.id === id ? { ...h, rat } : h)) }));
        const updated = get().homes.find((h) => h.id === id);
        if (updated) syncUpsertHome(updated);
      },

      setHomePhoto: (id, photoUri) => {
        set((s) => ({ homes: s.homes.map((h) => (h.id === id ? { ...h, photoUri } : h)) }));
        const updated = get().homes.find((h) => h.id === id);
        if (updated) syncUpsertHome(updated);
      },

      deleteTrip: (id) => {
        const removedRecordIds = get().history.filter((r) => r.tripId === id).map((r) => r.id);
        set((s) => ({
          trips: s.trips.filter((t) => t.id !== id),
          history: s.history.filter((r) => r.tripId !== id),
          tripPayments: s.tripPayments.filter((p) => p.tripId !== id),
        }));
        syncDeleteTrip(id);
        removedRecordIds.forEach(syncDeleteSplitRecord);
        syncDeleteTripPaymentsFor(id);
      },

      addTripPayment: (tripId, from, to, amount, recordedBy, method) => {
        const payment = { ...newPayment(from, to, amount, recordedBy, method), tripId };
        set((s) => ({ tripPayments: [...s.tripPayments, payment] }));
        syncUpsertTripPayment(payment);
        const currency = get().trips.find((t) => t.id === tripId)?.currency;
        get().logActivity({ kind: 'payment', tier: 'self', text: method === 'forgiven' ? `You let ${from} off ${fmt(amount, currency)}` : `You marked ${fmt(amount, currency)} settled from ${from} to ${to}`, ...paymentWords(from, to, method), amount, currency, target: { type: 'trip', id: tripId } });
        return payment.id;
      },

      confirmTripPayment: (id) => {
        set((s) => ({ tripPayments: s.tripPayments.map((p) => (p.id === id ? { ...p, confirmed: true } : p)) }));
        syncConfirmTripPayment(id);
      },

      updateTripPayment: (id, amount) => {
        set((s) => ({ tripPayments: s.tripPayments.map((p) => (p.id === id ? { ...p, amount } : p)) }));
        syncUpdateTripPaymentAmount(id, amount);
      },

      restoreTripPayment: (payment) => {
        set((s) => ({ tripPayments: [...s.tripPayments.filter((p) => p.id !== payment.id), payment] }));
        syncUpsertTripPayment(payment);
      },

      removeTripPayment: (id) => {
        // A payment standing in for a bill's own paid mark: undoing it reopens that rat on the bill.
        const st = id.match(/^billstatus:([^:]+):([^:]+)/);
        if (st) { get().setPersonPaid(st[1], st[2], false, 0); return; }
        set((s) => ({ tripPayments: s.tripPayments.filter((p) => p.id !== id) }));
        syncDeleteTripPaymentsById([id]);
      },

      removeTripPaymentsFor: (tripId, from, to) => {
        set((s) => ({
          tripPayments: s.tripPayments.filter((p) => !(p.tripId === tripId && p.from === from && p.to === to)),
        }));
        syncDeleteTripPaymentsFor(tripId, from, to);
      },

      addHomePayment: (homeId, from, to, amount, recordedBy, method) => {
        const payment = { ...newPayment(from, to, amount, recordedBy, method), homeId };
        set((s) => ({ homePayments: [...(s.homePayments ?? []), payment] }));
        syncUpsertHomePayment(payment);
        const currency = get().homes.find((h) => h.id === homeId)?.currency;
        get().logActivity({ kind: 'payment', tier: 'self', text: method === 'forgiven' ? `You let ${from} off ${fmt(amount, currency)}` : `You marked ${fmt(amount, currency)} settled from ${from} to ${to}`, ...paymentWords(from, to, method), amount, currency, target: { type: 'home', id: homeId } });
        return payment.id;
      },

      confirmHomePayment: (id) => {
        set((s) => ({ homePayments: (s.homePayments ?? []).map((p) => (p.id === id ? { ...p, confirmed: true } : p)) }));
        syncConfirmHomePayment(id);
      },

      updateHomePayment: (id, amount) => {
        set((s) => ({ homePayments: (s.homePayments ?? []).map((p) => (p.id === id ? { ...p, amount } : p)) }));
        syncUpdateHomePaymentAmount(id, amount);
      },

      restoreHomePayment: (payment) => {
        set((s) => ({ homePayments: [...(s.homePayments ?? []).filter((p) => p.id !== payment.id), payment] }));
        syncUpsertHomePayment(payment);
      },

      removeHomePayment: (id) => {
        const st = id.match(/^billstatus:([^:]+):([^:]+)/);
        if (st) { get().setPersonPaid(st[1], st[2], false, 0); return; }
        set((s) => ({ homePayments: (s.homePayments ?? []).filter((p) => p.id !== id) }));
        syncDeleteHomePaymentsById([id]);
      },

      removeHomePaymentsFor: (homeId, from, to) => {
        set((s) => ({
          homePayments: (s.homePayments ?? []).filter((p) => !(p.homeId === homeId && p.from === from && p.to === to)),
        }));
        syncDeleteHomePaymentsFor(homeId, from, to);
      },

      closeTrip: (id) => {
        set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, status: 'closed' } : t)) }));
        const updated = get().trips.find((t) => t.id === id);
        if (updated) syncUpsertTrip(updated);
      },

      reopenTrip: (id) => {
        set((s) => ({ trips: s.trips.map((t) => (t.id === id ? { ...t, status: 'open' } : t)) }));
        const updated = get().trips.find((t) => t.id === id);
        if (updated) syncUpsertTrip(updated);
      },

      linkTabToTrip: (tabId, tripId, toTripCurrency = (amount) => amount) => {
        const trip = get().trips.find((t) => t.id === tripId);
        const bill = get().history.find((r) => r.id === tabId);
        if (!trip || !bill) return;
        // Use the trip's spelling of each name, so who owes who adds this bill to the same people
        // rather than to a "cj" next to the trip's "CJ".
        const tripName = (n: string) => (trip.people ?? []).find((p) => sameName(p, n)) ?? n;
        const fullPeople = bill.fullPeople?.map((p) => ({ ...p, name: tripName(p.name) }));
        const linked: SplitRecord = {
          ...bill,
          tripId,
          people: bill.people.map(tripName),
          fullPeople,
          personAmounts: bill.personAmounts?.map((a) => ({ ...a, name: tripName(a.name) })),
          paidByName: bill.paidByName ? tripName(bill.paidByName) : undefined,
        };
        set((s) => ({ history: s.history.map((r) => r.id === tabId ? linked : r) }));
        syncUpsertSplitRecord(linked);

        // Who's already paid on the bill carries over by itself: the group counts a bill's own paid marks (statusPayments).
      },

      unlinkTabFromTrip: (tabId) => {
        const bill = get().history.find((r) => r.id === tabId);
        if (!bill?.tripId) return;
        const unlinked: SplitRecord = { ...bill, tripId: undefined };
        const carried = get().tripPayments
          .filter((p) => p.tripId === bill.tripId && p.id.startsWith(linkedPaymentPrefix(tabId)))
          .map((p) => p.id);
        set((s) => ({
          history: s.history.map((r) => (r.id === tabId ? unlinked : r)),
          tripPayments: s.tripPayments.filter((p) => !carried.includes(p.id)),
        }));
        syncUpsertSplitRecord(unlinked);
        syncDeleteTripPaymentsById(carried);
      },

      linkTabToHome: (tabId, homeId) => {
        set((s) => ({
          history: s.history.map((r) => r.id === tabId ? { ...r, homeId } : r),
        }));
        const updated = get().history.find((r) => r.id === tabId);
        if (updated) syncUpsertSplitRecord(updated);
      },

      startHomeEntry: (homeId) => {
        const home = get().homes.find((h) => h.id === homeId);
        set({
          ...initial,
          activeTripId: null,
          activeHomeId: homeId,
          people: (home?.members ?? []).map((name) => ({ id: uid(), name })),
          currency: home?.currency ?? DEFAULT_CURRENCY,
        });
      },

      setActiveHomeId: (id) => set({ activeHomeId: id }),

      setExpenseCategory: (cat) => set({ expenseCategory: cat }),

      addExpenseCategory: (cat) => {
        set((s) => ({
          expenseCategories: s.expenseCategories.includes(cat)
            ? s.expenseCategories
            : [...s.expenseCategories, cat],
        }));
        syncProfileCategories({ expenseCategories: get().expenseCategories });
      },

      updateExpenseCategory: (oldCat, newCat) => {
        set((s) => ({
          expenseCategories: s.expenseCategories.map((c) => c === oldCat ? newCat.trim() : c),
          history: s.history.map((r) => r.expenseCategory === oldCat ? { ...r, expenseCategory: newCat.trim() } : r),
        }));
        syncProfileCategories({ expenseCategories: get().expenseCategories });
      },

      removeExpenseCategory: (cat) => {
        set((s) => ({
          expenseCategories: s.expenseCategories.filter((c) => c !== cat),
        }));
        syncProfileCategories({ expenseCategories: get().expenseCategories });
      },

      addHomeExpenseCategory: (cat) => {
        set((s) => ({
          homeExpenseCategories: s.homeExpenseCategories.includes(cat)
            ? s.homeExpenseCategories
            : [...s.homeExpenseCategories, cat],
        }));
        syncProfileCategories({ homeExpenseCategories: get().homeExpenseCategories });
      },

      updateHomeExpenseCategory: (oldCat, newCat) => {
        set((s) => ({
          homeExpenseCategories: s.homeExpenseCategories.map((c) => c === oldCat ? newCat.trim() : c),
          history: s.history.map((r) => r.expenseCategory === oldCat ? { ...r, expenseCategory: newCat.trim() } : r),
        }));
        syncProfileCategories({ homeExpenseCategories: get().homeExpenseCategories });
      },

      removeHomeExpenseCategory: (cat) => {
        set((s) => ({
          homeExpenseCategories: s.homeExpenseCategories.filter((c) => c !== cat),
        }));
        syncProfileCategories({ homeExpenseCategories: get().homeExpenseCategories });
      },

      saveTripExpenseDirectly: (params) => {
        const record = buildTripExpense(params);
        if (record) saveFormExpense(record, params.editingId);
      },

      startTripEntry: (tripId) => {
        const trip = get().trips.find((t) => t.id === tripId);
        set({
          ...initial,
          activeHomeId: null,
          activeTripId: tripId,
          people: (trip?.people ?? []).map((name) => ({ id: uid(), name })),
          currency: trip?.currency ?? DEFAULT_CURRENCY,
        });
      },

      setActiveTripId: (id) => set({ activeTripId: id }),

      loadSplit: (record, viewMode = false) => {
        if (!record.items || !record.fullPeople) return;
        set({
          ...initial,
          imageUri: record.imageUri ?? null,
          imageUrl: record.imageUrl ?? null,
          restaurantName: record.restaurantName ?? '',
          receiptDate: record.receiptDate ? (fmtDate(record.receiptDate) || record.receiptDate) : '',
          items: record.items.map((i) => ({ ...i })),
          people: record.fullPeople.map((p) => ({ ...p })),
          extraCharges: (record.extraCharges ?? []).map((c) => ({ ...c })),
          // A saved bill's cash-or-card choice was made when it was built — don't ask again.
          paymentAsked: true,
          tax: record.tax ?? 0,
          tip: record.tip ?? 0,
          paidBy: record.paidById ?? null,
          payers: record.payers ? record.payers.map((p) => ({ ...p })) : [],
          coveredPeople: record.coveredPeople ?? [],
          coveredBy: record.coveredBy ?? [],
          currency: record.currency ?? DEFAULT_CURRENCY,
          splitSaved: viewMode,
          savedSplitId: record.id,
          // The bill's own trip/home (not whatever was open last), so Done goes back to the trip.
          activeTripId: record.tripId ?? null,
          activeHomeId: record.homeId ?? null,
        });
      },
    }),
    {
      name: 'split-history',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ history: state.history, trips: state.trips, tripPayments: state.tripPayments, homePayments: state.homePayments, homes: state.homes, friends: state.friends, accountPhotos: state.accountPhotos, expenseCategories: state.expenseCategories, homeExpenseCategories: state.homeExpenseCategories, itemCategories: state.itemCategories, defaultCurrency: state.defaultCurrency, pinned: state.pinned, activity: state.activity, activitySeenAt: state.activitySeenAt, dismissedPaymentNotices: state.dismissedPaymentNotices, imageUri: state.imageUri, imageUrl: state.imageUrl, imageBase64: state.imageBase64 }),
    },
  ),
);

// The account's currency is what amounts show in unless a trip, home or bill says otherwise, and what a
// new bill starts in. Followed as it loads from storage or the server, and when it's changed.
setDisplayCurrency(useSplitStore.getState().defaultCurrency);
useSplitStore.subscribe((s, prev) => {
  if (s.defaultCurrency === prev.defaultCurrency) return;
  setDisplayCurrency(s.defaultCurrency);
  if (!s.savedSplitId && s.items.length === 0) useSplitStore.setState({ currency: s.defaultCurrency });
});

// Keeps a bill that's already in history in step with edits made after opening it (items, people,
// tax/tip, payer…) — before this, those edits only lived in the in-progress state and were lost.
// Payment statuses carry over for people still on the bill; anyone newly added starts unpaid.
let billSyncTimer: ReturnType<typeof setTimeout> | null = null;
useSplitStore.subscribe((s, prev) => {
  // A new bill is saved the moment it has items (a scan lands, or the first one is typed in), so
  // backing out of the flow or jumping to another tab can't lose it — from then on the edits below
  // keep it current, and it can be reopened from the Tabs page.
  if (!s.savedSplitId && !prev.savedSplitId && prev.items.length === 0 && s.items.length > 0) {
    s.saveSplit();
    return;
  }
  const id = s.savedSplitId;
  if (!id || id !== prev.savedSplitId) return; // nothing open, or the bill was just loaded
  if (s.items === prev.items && s.people === prev.people && s.tax === prev.tax && s.tip === prev.tip
    && s.extraCharges === prev.extraCharges && s.paidBy === prev.paidBy && s.payers === prev.payers
    && s.currency === prev.currency && s.restaurantName === prev.restaurantName
    && s.receiptDate === prev.receiptDate && s.imageUri === prev.imageUri
    && s.coveredPeople === prev.coveredPeople && s.coveredBy === prev.coveredBy) return;

  const content = billContent(s);
  useSplitStore.setState((st) => ({
    history: st.history.map((r) => {
      if (r.id !== id) return r;
      const statuses = r.paymentStatuses ?? [];
      const paymentStatuses = s.people.map((p) => statuses.find((ps) => ps.personId === p.id) ?? { personId: p.id, paid: false, amountPaid: 0 });
      return { ...r, ...content, paymentStatuses };
    }),
  }));
  // Typing a price fires an update per keystroke — only the last one needs to reach the server.
  if (billSyncTimer) clearTimeout(billSyncTimer);
  billSyncTimer = setTimeout(() => {
    const updated = useSplitStore.getState().history.find((r) => r.id === id);
    if (updated) syncUpsertSplitRecord(updated);
  }, 800);
});
