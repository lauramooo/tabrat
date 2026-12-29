# Tests

`./test/run.sh`

Not `npm test`: `packageJson:scripts` is a fingerprint input, so adding any npm script changes the
app's `runtimeVersion` and orphans OTA updates from every installed build. See `run.sh`.

Covers the code where being quietly wrong costs money:

- the sync layer (`outbox`, `pull`, `bootstrap`) — a bug there gives two people different numbers
  for the same shared bill
- a scanned line's add-ons and how a line splits into units (`items`) — a bug there charges one
  person for another's bacon
- the scan function's reading rules (`receipt`: `supabase/functions/read-receipt/receipt.ts`, the
  same file that's deployed) — what a line comes to, whether a receipt adds up, when two readings
  count as agreeing
- who owes who and how a total splits (`settlement`, `splits`), and the CSV export (`exportCsv`)

Everything else is still checked by hand. Whether the scanner reads real receipts right is a
different question, answered by `tools/scan-eval/` (it costs money to run, so it isn't part of this).

## No test framework

These run on Node's own test runner (`node:test`) with no new dependencies. Node 24 strips
TypeScript types natively, so the real `src/**/*.ts` modules load directly.

`resolve-hooks.mjs` makes that work:

- resolves the `@/` alias to `src/`, the way `tsconfig.json` does
- swaps the few React-Native-only modules for the fakes in `stubs/` — `react-native`,
  AsyncStorage, the Supabase client, `src/utils/profileStorage.ts` (the profile
  values kept on the phone), and the two fire-and-forget extras a pull triggers

Nothing else is stubbed. The outbox, the pull, and the Zustand store under test are the real ones.

Tests are `.mjs` on purpose: `tsconfig.json` includes `**/*.ts`, so writing them in TypeScript
would type-check the fakes against the real module signatures and fail.

## Files

| | |
|---|---|
| `outbox.test.mjs` | the queue in `src/lib/outbox.ts` — a write is queued until the server takes it, repeat edits collapse to the newest, one row's failure can't stall another, and a row still queued is never overwritten by a pull |
| `pull.test.mjs` | `pullRemoteStateAndReplace` against the real store — the server replaces local state, *except* for work this device hasn't uploaded yet |
| `settlement.test.mjs` | who owes who, simplified and pair by pair, an overpayment flipping the debt, and an "I paid" from the web link counting only once a member confirms it |
| `splits.test.mjs` | equal splits to the cent (odd cents to the payer first), percent and shares splits adding up to the total, and edit history (`src/utils/revisions.ts`), including catching an edit that reopens a settled balance |
| `exportCsv.test.mjs` | the CSV export: each person's share, only counted payments, and cells that a spreadsheet can't run as a formula |

## The stubs

`stubs/supabase.mjs` records every query built, so a test can assert what would have gone over the
wire, and `respondWith` decides what comes back — including failing, which is the case the real
client makes hard to provoke and the case that used to lose data.

`receiptLayout.test.mjs` covers the rows worked out from the phone's own text reading (`src/utils/receiptLayout.ts`), on a made-up receipt turned to several angles: every amount must land on its own line's row, and the tilt reported must be the one to take out.
