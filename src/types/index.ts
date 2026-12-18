export interface ReceiptItem {
  id: string;
  name: string;
  price: number;    // total price (quantity × unit price), including any modifiers below
  quantity: number;
  assignedTo: string[];
  category?: string;   // e.g. 'Drinks' | 'Apps' | 'Dessert' — used to filter the Assign screen
  description?: string; // a note the user typed under the item ("medium-well"), shown in quotes under its name
  modifiers?: string[]; // sides/sauces/customizations printed under this item on the receipt
  // Separate line items the user folded into this one ("Add to another item"), kept whole so each
  // can be separated back out. Their prices are already included in `price` above.
  extras?: ReceiptItem[];
}

// One of possibly several people who paid the bill, with how much each paid.
export interface Payer {
  personId: string;
  amount: number;
}

// Per-person settle-up status for a saved tab.
export interface PaymentStatus {
  personId: string;
  paid: boolean;
  amountPaid: number;
  /** When they were marked settled (ISO), for the settled card's "binks paid laura Nov 3". */
  paidAt?: string;
}

// A settle-up payment recorded in a trip or home ("mark as paid"). One the payer records waits
// for the person being paid to confirm it; one the person being paid records is final.
export interface SettlePayment {
  id: string;
  from: string;
  to: string;
  amount: number;
  date: string;
  recordedBy?: string;   // name of who marked it; unset on payments from before confirmations
  confirmed?: boolean;   // false = waiting for `to` to confirm; unset counts as confirmed
}

// Shared open/closed status for tabs and trips.
export type OpenClosedStatus = 'open' | 'closed';

export interface Person {
  id: string;
  name: string;
  userId?: string;   // the real account this rat is; unset = guest
}

export interface ExtraCharge {
  id: string;
  name: string;
  amount: number;
  isDiscount?: boolean;
  // Some receipts print two totals — a lower one for cash and a higher one for card ("non-cash").
  // The difference between them becomes a charge marked `cardOnly`, which stays on the bill
  // whichever way they pay so the choice can be changed later. `skipped` means they're paying
  // cash, so it's left out of every total — always add charges up with `chargesTotal`, never by
  // reducing over `amount`, or a skipped charge gets billed anyway.
  cardOnly?: boolean;
  skipped?: boolean;
  // A discount that isn't shared out across the whole bill: `itemId` takes it off one item (so only
  // the people on that item feel it), `personIds` gives it to those people alone, split evenly — a
  // coupon, gift card or credit someone is using. Either way it's still part of `chargesTotal`; the
  // split in `calculateSplits` is what gives it to the right people.
  itemId?: string;
  personIds?: string[];
  // How a `personIds` discount is divided between them: by what each ordered, or the same amount each (the default).
  splitBy?: 'proportional' | 'equal';
  // Read off the receipt rather than added here: it's already in the bill's total, which is worth
  // saying where it's shown.
  onBill?: boolean;
}

export interface ParsedReceipt {
  restaurantName?: string;
  receiptDate?: string;
  items: { name: string; price: number; quantity: number; modifiers?: string[]; /** Modifiers with a price of their own; `price` already includes them. */ addOns?: { name: string; price: number }[] }[];
  subtotal: number;
  tax: number;
  tip: number;
  /** The words printed beside `tip`: tells a tip written in by the customer from a gratuity the restaurant already added. */
  tipLabel?: string | null;
  extraCharges?: { name: string; amount: number; isDiscount?: boolean }[];
  total: number;
  // Only set when the receipt prints a separate cash and card total. `total` is then the cash one
  // and the difference becomes a `cardOnly` extra charge named after `cardTotalLabel`.
  cashTotal?: number;
  cardTotal?: number;
  cardTotalLabel?: string;
}

export interface PersonSplit {
  person: Person;
  itemShares: { item: ReceiptItem; share: number }[];
  subtotal: number;
  taxShare: number;
  tipShare: number;
  extraShare: number;
  /** Discounts that went to this person alone (an item's, a coupon's), as negative amounts; already in `total`. */
  adjustments?: { id: string; label: string; amount: number }[];
  total: number;
}

export interface Trip {
  id: string;
  name: string;
  emoji: string;
  startDate: string;
  endDate?: string;
  createdAt: string;
  people?: string[];
  status?: OpenClosedStatus;   // defaults to 'open' when created
  currency?: string;           // ISO code, e.g. 'USD', 'JPY' — primary currency
  currencies?: string[];       // all accepted currencies for international trips
  budget?: number;             // personal spending target for this trip
  groupBudget?: number;        // whole-group spending target for this trip
  joinCode?: string;           // lets someone else join as a full collaborator
  personLinks?: Record<string, string>; // person name → account id; names not in here are guests
  photoUri?: string | null;    // shown on the trip's card in place of the plane; null = removed
  ownerId?: string;            // account that created it (from the server); unset = made on this device
}

export interface Home {
  id: string;
  name: string;
  emoji: string;
  members: string[];   // names of housemates
  createdAt: string;
  endDate?: string;
  currency?: string;
  status?: 'open' | 'closed';
  joinCode?: string;           // lets someone else join as a full collaborator
  personLinks?: Record<string, string>; // member name → account id; names not in here are guests
  photoUri?: string | null;    // cover photo on its page; null = removed
  ownerId?: string;            // account that created it (from the server); unset = made on this device
}

export interface SplitRecord {
  id: string;
  date: string;
  restaurantName?: string;
  receiptDate?: string;
  receiptEndDate?: string;         // trip/home expense spanning several days; unset = single day
  total: number;
  people: string[];
  itemCount: number;
  // Full data stored for re-loading the split
  items?: ReceiptItem[];
  fullPeople?: Person[];
  extraCharges?: ExtraCharge[];
  tax?: number;
  tip?: number;
  // Where the receipt photo is. `imageUri` is this device's own copy (a file:// path, or a data:
  // URI on web) and is never synced — it means nothing anywhere else. `imageUrl` is the uploaded
  // copy in Storage, which is what everyone else on the bill sees, and what's left once this
  // device's copy is gone. Read them through `receiptPhotoUri`, never directly.
  imageUri?: string;
  imageUrl?: string;
  // Legacy single-payer fields — kept so existing UI (assign.tsx, summary.tsx) still compiles.
  // New code should prefer `payers` below, which supports more than one person paying.
  paidById?: string;
  paidByName?: string;
  // Trip / Home linkage
  tripId?: string;
  homeId?: string;
  personAmounts?: Array<{ name: string; amount: number }>;
  coveredPeople?: string[];        // trip expense: participants being treated — they owe $0 …
  coveredBy?: string[];            // … and these participants split their shares (see splitWithGifts)
  expenseCategory?: string;
  status?: OpenClosedStatus;       // defaults to 'open' on save; 'closed' once settled
  currency?: string;               // ISO code, defaults to 'USD' if unset
  payers?: Payer[];                // multi-payer support; first entry mirrors paidById/paidByName
  paymentStatuses?: PaymentStatus[]; // settle-up tracking per person, used by "mark as paid"
  source?: 'manual' | 'scan';       // 'manual' = entered by hand, 'scan' = from receipt photo
  // Only set for a standalone bill (no tripId/homeId) — lets someone else join as a full
  // collaborator. Trip/home expenses are shared via their trip's/home's own joinCode instead.
  joinCode?: string;
  ownerId?: string;                // account that created it (from the server); unset = made on this device
}

// One line in the Activity page (behind Home's bell). `involves` = somebody else did something
// that touches you (shows a dot on the bell); `self` = you did it (never shows on the bell). Things
// that need you to act, like a payment waiting for you to confirm, aren't stored: they're worked out
// live from payments so they clear themselves the moment you act on them.
export type ActivityKind = 'rat' | 'trip' | 'home' | 'bill' | 'payment' | 'expense';
export interface ActivityItem {
  id: string;
  at: number;                       // ms since epoch
  kind: ActivityKind;
  tier: 'involves' | 'self';
  text: string;
  target?: { type: 'trip' | 'home' | 'rats'; id?: string };
}
