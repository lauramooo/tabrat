# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Critical: Expo docs

**Always read the versioned docs at https://docs.expo.dev/versions/v57.0.0/ (the SDK in `package.json`) before writing any code that touches Expo APIs.** The SDK has changed significantly — do not rely on training data for Expo API shapes.

Breaking changes since v56 to keep in mind:
- `expo-file-system` uses a new class-based API (`new File(uri).base64()`) — the old string-based methods are deprecated
- `expo-router` no longer supports importing from `@react-navigation/*` — all navigation imports must come from `expo-router`

## Commands

```bash
npx expo start          # start dev server (scan QR with Expo Go or press w for web)
npx expo start --web    # start web only
npm run android         # Android emulator
npm run ios             # iOS simulator (macOS only)
npm run lint            # expo lint
npx tsc --noEmit        # type-check — must come back clean; any error is a real regression
./test/run.sh           # sync-layer tests — must stay green
```

**Never add an entry to `package.json`'s `scripts`.** `packageJson:scripts` is one of the inputs to
the `fingerprint` runtimeVersion policy, so adding even an unrelated script changes the runtime hash
— and an `eas update` published under a new hash silently reaches **none** of the installed builds,
forcing a new build and a new App Store review. That's why the test runner is `./test/run.sh` rather
than `npm test`. Check with `npx expo-updates fingerprint:generate --platform ios` before shipping
an update; it must match the runtime of the builds you're updating (`eas update:list`).

`./test/run.sh` covers the places where a bug quietly leaves someone with the wrong number: the sync
layer (`src/lib/outbox.ts` and the pull in `src/lib/authSync.ts`), a scanned line's add-ons and how a
line splits into units (`src/utils/items.ts`), the scan function's own reading rules
(`supabase/functions/read-receipt/receipt.ts`), and how the phone's text reading becomes a receipt's
rows (`src/utils/receiptLayout.ts`). It runs on Node's own test runner with no extra
dependencies; `test/resolve-hooks.mjs` resolves the `@/` alias and stubs the React-Native-only
modules, so what's under test is the real code. See `test/README.md`. Everything else is still
checked by hand.

### Shipping

```bash
npx eas-cli build --platform ios --profile production --auto-submit   # new build → TestFlight (needed for native changes)
npx eas-cli update --channel production --environment production --message "…"  # JS-only fix → installed builds, no review
```

`modules/` holds the app's own native code (autolinked; a change there is a native change). `runtimeVersion` uses the `fingerprint` policy, so an update only reaches builds whose native code matches; anything touching native config (app.json ios/android settings, new native packages) needs a build. External TestFlight testers ("family and friends") only get a new build after it's added to that group in App Store Connect.

## Architecture

This is a receipt-splitting app with three parallel expense contexts, all sharing the same underlying split/calculation engine:

- **Tabs** — a one-off bill split (`review.tsx` → `assign.tsx` → `summary.tsx`; the Items tab opens on a scan-the-receipt card (`ScanCard`, which shrinks in place into a row when items are added by hand), scanning runs in `ReceiptScanner`, and the scanned photo flies to a receipt button beside the bill's name; rats are added on Assign via `AddRats`), optionally scanned via AI OCR
- **Trips** — a short-term, day-by-day group of expenses (`trip/new.tsx`, `trip/[id].tsx`, `trip/balance.tsx`; an expense's form is `src/components/ExpenseForm.tsx` (`useExpenseForm`), shared with Homes: adding it is `AddExpenseMenu`, editing it `group-expense.tsx`)
- **Homes** — a recurring, monthly-cycle group of expenses for housemates (`home/new.tsx`, `home/[id].tsx`, `home/balance.tsx`)

A trip or a home is **two tabs over one shared top** (`src/components/GroupPageTop.tsx` — cover, `GroupTabs`, and a compact `BalanceCard` under them (what you owe or are owed — the same card as Home's, shorter — shown only when something is; tapping it opens settle up or the reminder). A multi-currency trip's `CurrencyDropdown` sits beside the total on Expenses, rendered by both tab screens so the top stays put when switching:

- **Expenses** is the base route (`trip/[id].tsx`, `home/[id].tsx`) and the landing tab: the total in view + the `RatDropdown` filter, the `SpendingPie` donut, the budget (trips), then the expense list by date. It owns adding (the Add expense button opens `AddExpenseMenu`: an Add expense sheet rising from the bottom that saves an equal split, with itemize a bill (the receipt scan) and link a bill (`group-expense` on its bill list) just above it; its Show more grows that same sheet upward, nothing remounted, to just under the status bar, pushing those two off the top while the rest of the form fades in under the amount, name and category (`ExpenseBasics`), and Show less shrinks it back; editing an expense opens `group-expense`, a `FullModal` over the group page), the group's edit form and `ClaimRatModal`.
- **Balance** (`trip/balance.tsx`, `home/balance.tsx`) is pushed on top of it, with `animation: 'none'`: `MissingPayerNotice`, `WhoOwesWho` (settle / part-settle, with PAID SO FAR under it) and `EveryoneRows` — the RATS section, a large bubble per rat with an owes / is owed / settled chip; tapping one opens their `PayModal` sheet (settle, or the statement — their receipt, shared as shown by the button under it).

Tapping Expenses from Balance is `router.back()`, not a push — so a group is never more than two pages deep, and anything that leaves the group from Balance uses `router.dismiss(2)`. Because the edit form lives on the base route, Balance's ⋮ → Edit calls `requestGroupEdit(id)` then `router.back()` (`src/utils/pendingGroupEdit.ts`), and the Expenses tab opens it on focus. Scroll position is kept across the two tabs by `src/utils/useGroupScroll.ts`.

**Trips and Homes are intentionally different temporal models** — trips are day-view/date-range based, homes are recurring-monthly-cycle based. Don't conflate or merge them; a feature built for one doesn't automatically belong on the other.

The bottom tab bar (`app/(tabs)/_layout.tsx`) has four tabs — Home (`index.tsx`), Tabs (`tabs.tsx` — bills and groups, filterable), Rats (`rats.tsx`), Account (`me.tsx`) — plus a center FAB that opens a sheet to start a new tab/trip/home. `settings.tsx` is pushed from the Account tab; `activity.tsx` from the bell on Home.

**State** lives in a single Zustand store (`src/store/useSplitStore.ts`, ~700 lines) — no prop drilling. It holds the in-progress tab-being-built (items, people, tax/tip, extra charges) *and* the persisted collections (`history`, `trips`, `homes`, `friends`, category lists, `defaultCurrency`). Persistence is via `zustand/middleware`'s `persist` + AsyncStorage under the key `split-history`, with an explicit `partialize` allow-list — new persisted fields must be added there or they won't survive a reload. `reset()` clears the in-progress-tab state (called on "Done" / "New Split"); it does not touch the persisted collections.

**Sync** is local-first but confirmed, never fire-and-forget. The store writes local state first, then calls a `syncX()` in `src/lib/sync.ts`, which describes the write declaratively and queues it in the **outbox** (`src/lib/outbox.ts`, persisted separately under `split-outbox`) — retried with backoff until the server acknowledges it, then marked failed after the attempt cap. Until a write lands it shows as pending (or failed) wherever the row appears: `useRowSyncStatus` on the row, `SyncNotice` above the figures on both balance screens. Repeat edits to one row collapse onto one entry, newest payload winning, and a row's own failure holds back only later writes to that same row.

The pull (`pullRemoteStateAndReplace` in `src/lib/authSync.ts`) flushes the outbox first, then replaces local state with the server's — **except** rows the outbox still has queued, which `keepPending` protects (a queued write keeps the local copy; a queued delete stays deleted). Without that, remote-wins deletes work that simply hasn't uploaded yet. Pulls happen on auth change, on app foreground, on focus of the four group screens (`useServerRefresh`), and on a Supabase Realtime event (migration 0017) — all through one throttled `refreshFromServer`. **Any new `syncX()` must go through `queue()`, and anything that writes a new table must be added to the realtime publication** or other members won't see it live.

**Types** (`src/types/index.ts`) define `Trip`, `Home`, `Person`, `SplitRecord` (a saved tab/trip-expense/home-expense — the one record shape all three contexts save into `history`), plus `Payer`/`PaymentStatus` for multi-payer and settle-up tracking. `SplitRecord.tripId`/`homeId` link an expense back to its trip or home; unset means it's a standalone tab.

**Receipt scanning** is the `read-receipt` Edge Function (`supabase/functions/read-receipt/`); the app only sends the photo and shows what comes back (`src/utils/receiptParser.ts`, `ReceiptScanner`). The prompt, the models and every check live in the function's `receipt.ts`, so how a receipt is read changes with a function deploy, not an app update:

- The model **copies** what's printed — each line's own amount, the notes and add-ons under it — and **code does the arithmetic** (`settle`): what a line comes to with its add-ons, whether the lines account for the printed subtotal to the cent, whether the totals reconcile. Never ask the model to add.
- Every photo is read **twice at once** on `claude-haiku-5-5` (`readTwice`). Two reads that both add up and agree about the money are the answer. Anything else goes to `claude-sonnet-5-5`; a read that still can't be settled is handed over with `ok: false`, and the bill says to check it (`scanDoubt`).
- The app starts the read at once and asks for the photo's tilt alongside it; a photo measured 3.5° or more off is read again turned level (`MIN_STRAIGHTEN_DEG`). Photos from the document scanner are already flat and skip this.
- Each scan has an id (`scan_jobs`, migration 0022): the read finishes on the server even if the app is left, and coming back collects the answer (`collectScan`) rather than reading again.
- In a build that has it, the phone reads the print itself first (`modules/receipt-text`, Apple's Vision, iOS only; `readReceiptRows`): `src/utils/receiptLayout.ts` turns the pieces into the receipt's rows and its exact tilt, the photo is turned level by that before it's sent, and the rows go with it (`rows` → `ROWS_NOTE`). The tilt question above is then skipped. Everything that uses the reader has a path without it (Expo Go, web, Android, older builds).
- Leaving the app mid-scan writes the phone's push address onto the scan's row and coming back clears it (`src/utils/scanNotice.ts`, migration 0023); if it's there when the read finishes, the function sends one "Your receipt is ready" notification. iOS only until Android push is set up.
- `receipt.ts` has no Deno or network code on purpose: `./test/run.sh` and the scan test set import that very file.

**Before changing the prompt or the checks, run the scan test set** (`tools/scan-eval/`, see its README): real receipts with their right answers written down, scored per receipt. A prompt change that fixes one receipt and breaks another is the usual outcome of editing it by feel. `scan-receipt` is the previous function, still deployed for app versions that call it; don't edit it.

Raw `fetch` to the Anthropic Messages API, no SDK. Scanned lines are cleaned once on arrival (`cleanScannedItem`) — amounts to numbers, blank notes dropped, an add-on dearer than its line added on — so no screen has to defend against a bad scan.

**Split calculation** (`src/utils/calculator.ts`): items can be assigned to multiple people and are split equally among assignees. Tax and tip are distributed proportionally by each person's share of the pre-tax subtotal.

**Receipt scanning key**: during the TestFlight/friends-and-family phase every account scans via the `read-receipt` Supabase Edge Function, which holds the owner's Anthropic key as a server secret (`profiles.uses_shared_key` defaults to true — migration 0008). The bring-your-own-key and invite-code UI was removed for now; it's planned to come back alongside a paid subscription. `src/app/settings.tsx` still exports generic `getStorageItem`/`setStorageItem` (profile username/photo, reused by `(tabs)/me.tsx`). The first scan shows a one-time consent prompt (App Store guideline 5.1.2(i)).

**Currency**: `fmt(n, currency)` in `calculator.ts` only prefixes a symbol. A trip with expenses in several currencies converts them with exchange rates (`utils/currency.ts`, `useTripSettleUp`), and its `CurrencyDropdown` picks which one both tabs are shown in (`tripViewCurrency`, not saved); payments and budgets stay stored in the trip's own currency.

### Shared design system (`src/components/design/`)

The app converged this design language from the Tabs tab outward; new screens should build on these rather than styling ad hoc. Barrel-exported from `src/components/design/index.ts`:

- `Card` — plain `View` unless given `onPress` (then a gesture-handler `RectButton`); pass `pressBorderColor` to get a colored stroke on press (use the category/person's light "bg" palette token). This press-highlight-stroke card is the standard shape for every list row app-wide.
- `IconBadge` — circular colored badge wrapping an icon, default size from `Badge.size`.
- The **"list-card" pattern**: each row is its own `<Card onPress pressBorderColor>` containing an `IconBadge` (colored from `AVATAR_PALETTE[index]`) + a bold title / muted subtitle text stack — not one bordered card with divider-separated rows.
- A row that starts something (the + menu's Split a bill / Create a group, a group's Itemize / Link a bill) is an `ItemCard` with an `ItemCaption`, like Home's bills.
- `Chevron`, `CloseButton`, `CheckMark`, `PlusButton` (always medium) and `XMark` (plain X, always the small size) (`design/CircleButtons.tsx`) — the only circle controls in the app, in three sizes (`ChevronSize`): **big 30** = a page's back button (`<Chevron direction="left" size="big" onPress>`) and every modal's close; **medium 20** = anything inside a button, input or dropdown (Next / Get started via `onDark`, dropdown toggles, the clear X in a search field, option ticks); **small 15** = beside muted text ("Show more details", the currency next to an amount). Black stroke, yellow fill on press. Never draw a chevron, back arrow, close X or selection tick any other way.
- `CenteredModal` / `ConfirmModal` / `DateRangeCalendarModal` — modals are always centered with `animationType="fade"`, **never a bottom sheet** — the one exception is the Add expense sheet (`AddExpenseMenu`). `FullModal` is the same card as tall as the screen, for a whole route presented as a `transparentModal` (`group-expense`).
- Every date field uses the app's own calendar: `DateRangeField` (add `single` for one date) or `DateRangeCalendarModal` — never the native date picker or a web `<input type="date">`.
- `Button`, `Input`, `Dropdown`/`DropdownRow`, `EditableTitle`, `SectionLabel`/`FieldLabel`, `Divider`.
- Dropdowns have no lines between rows: rows sit inset in the card, and the chosen one is `DropdownRow selected` (pale yellow `C.yellowSoft` fill, the yellow `DropdownCheck`). A searchable list opens with its search bar focused, so typing needs no extra tap (the category list, currency); a new entry is created by the + inside the search field, never a row under the list.
- `WhoOwesWho`, `EveryoneRows`, `PayModal`, `Statement`, `SpendingPie`, `ExpenseRowText`, `RatDropdown` — shared between the trip and home screens so the chart, expense rows, "who owes who" and settle-up UI stay identical across both contexts; a style change to one applies to both automatically. Each takes a `heading` render-prop where it needs a section heading, so it draws the one its own screen uses rather than inventing a new one.

Design tokens: `src/constants/colors.ts` (`C`, `AVATAR_PALETTE`, `CHIP_PALETTE`, `PERSON_PALETTE`), `src/constants/spacing.ts` (`Spacing`, `Radius`, `Badge`, `InputMetrics`), `src/constants/typography.ts` (`Type`, semantic names). `src/constants/theme.ts` is an unused Expo-template leftover — don't extend it.

**Icons**: `src/components/FigmaIcons.tsx` is the single source of truth for every hand-exported Figma SVG icon (`sizeFor(w,h,size)` scales proportionally). No icon's raw SVG path data should exist duplicated anywhere else — every usage app-wide (including tab bar icons) renders the shared component, so changing an icon in one place updates it everywhere. Every icon the user sees must be one of these hand-picked icons — never `@expo/vector-icons`, SF Symbols, Paper's built-in icons (its `icon` setting renders nothing on purpose), or emoji. If a spot needs an icon that doesn't exist here yet, ask for one instead of reaching for a stock set.

The reading rat (`src/components/ReadingRat.tsx`, on the scan card and the scanning screen) isn't an icon: it's vector shapes (`ratVector.ts`) traced from the user's three drawings by `tools/rat-frames/vgen.py` — a fixed back, an arm swung about the shoulder, and glasses traced per frame. To change it, regenerate (see that folder's README); don't edit `ratVector.ts` by hand.

**Person avatars**: `Avatar` (`src/components/Avatar.tsx`) is the shared per-person colored-initials circle (colored via `AVATAR_PALETTE[index]`); it auto-detects when `name` matches the device user's own stored name and swaps in their photo if they've set one (via `useMyName()`/`useMyPhoto()` in `src/utils/sortPeople.ts`, reading AsyncStorage/localStorage directly). `ProfileAvatar` (`src/components/ProfileAvatar.tsx`) is the distinct account-page-only avatar — the user's own photo or a neutral gray placeholder, deliberately not palette-colored since there's no trip/home ordering context there. Both fall back to a placeholder on `onError`, since a stale `blob:` URI from `expo-image-picker` (web) goes invalid after reload.

### Header conventions

The root `Stack` (`src/app/_layout.tsx`) defaults every screen to a fully transparent floating header with a big `Chevron` back button. Screens with real form/card content override this per-screen via their own `<Stack.Screen options={{ headerTransparent: false, headerStyle: { backgroundColor: C.bg } }} />` — do this for any new screen that isn't a thin overlay on scrolling content.

### Headers always line up with their buttons

A page or pop-up header's title (and the bar itself) stays level with its buttons — back, close, ⋮ more actions — and the bar stays the same height, **whatever else is added to it** (a receipt photo, a chip, a date). Extras are laid over the bar's edge or tucked under the title (`TitleBar`'s `left` is absolutely positioned and the name and date step in to clear it); they never make the row taller or push the buttons off the title's line.

## Key conventions

- Import `Text` and `TextInput` from `@/components/design/Text`, never from `react-native-paper` / `react-native` directly — those wrappers cap how far text grows with the system text-size setting (`MAX_FONT_SCALE`), which layouts sized for default text depend on
- Keyboard handling is shared, never per-screen: any scroll area containing text fields is a `KeyboardAwareScrollView` (pass `revealBelow={DROPDOWN_REVEAL}` when a field opens a suggestions list below it), and every pop-up's backdrop is `ModalBackdrop` (built into `CenteredModal`), which lifts the card above the keyboard — don't add `KeyboardAvoidingView` or `automaticallyAdjustKeyboardInsets`
- Every screen's left/right margin is `Spacing.screen` (16) — use the token, never a literal, for any screen-edge inset. Sign in/up and profile set-up keep their fields narrower with `InputMetrics.formWidth`, not a wider margin
- All colors come from `src/constants/colors.ts` (`C.bg`, `C.primary`, etc.) — never hardcode hex values
- Path alias `@/` maps to `src/` (configured in `tsconfig.json`)
- `SafeAreaView` from `react-native-safe-area-context` with `edges={['bottom']}` on every screen — the Stack header handles top safe area
- All UI text (titles, alerts, labels) is sentence case, not Title Case
- Grep for an existing style/component/pattern before writing a new one; consolidate near-duplicates you find along the way
