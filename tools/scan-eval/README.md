# Scan test set

Real receipts with their right answers written down, and a runner that scores the scanner against
them. Run it before changing anything about how a receipt is read — the prompt, the checks, the
models, the photo size. Editing the prompt by feel fixes the receipt in front of you and breaks one
you aren't looking at; this says which.

```bash
ANTHROPIC_API_KEY=… node tools/scan-eval/run.mjs --variant new --set mine --trials 2
```

Every run costs real money: about a cent a read for `new` (two cheap reads, and now and then a
dearer third), so roughly 50 cents for the line above. Use a key of your own, never the app's.

## What's here

- `truth/*.json` — the right answer for each receipt: every charged line with its amount and add-ons,
  the tax, the tip, the total. Each was checked by adding its lines up to the printed subtotal.
  `mine` is 21 of our own receipts (Toast, kiosks, a VAT receipt, one photographed sideways, one
  with prices a row off the names); `pilot` is 12 found online, low resolution.
- `receipts/` — the photos.

**Neither `truth/` nor `receipts/` is in git** (`.git/info/exclude`): this repository is public, and
between them they show names, card digits, and what was ordered where. They live only on the machine
that has them, so keep a copy somewhere safe — without them the runner has nothing to read or score.
- `run.mjs` — the runner and the scoring. A read is right when every dish is there at its own
  amount with nothing extra charged, the add-on amounts match, and the tax and tip match.
- `variants.mjs` — the ways of reading to compare:
  - `new` — what the app does now: `supabase/functions/read-receipt/receipt.ts` itself (imported,
    not copied), the photo at 2576px, the tilt asked alongside.
  - `new-rows` — the same with the text and row positions an on-device text reader would supply.
    This is the case for a native build: see `ocr.swift`.
  - `baseline` — the previous scanner (`scan-receipt`), for comparison. `no-tilt`, `sharper`, `ocr`,
    `ocr-text` change one thing each against it.
- `ocr.swift`, `prep.swift` — small Mac programs (compile with `swiftc -O x.swift -o work/x`): Apple's
  text reader standing in for what an iPhone would do on the device, and the app's resize.
- `tilt-study.mjs` — asks the model for each photo's tilt six times and sets it beside the exact tilt
  from the text reader. This is where the app's 3.5° threshold comes from.
- `results/`, `work/` — run output and scratch copies. Not in git.

## Reading a result

Each line is one read: `dishes add-ons sum tax tip`, the seconds it took and what it cost, then how
the answer was reached (`agreed` — two reads matched; `retry` — the stronger model settled it;
`retry-unsettled` — nothing added up, and the app will say so). The misses are listed under the
receipt with what was read and what's right. Times include this machine's connection, so compare
runs, not seconds. `--only m12,m16` reads just those; `--pool 2` goes easier on a rate limit.

## Adding a receipt

Put the photo under `receipts/`, add its answer to a truth file, and check the answer adds up to the
printed subtotal before trusting it — a wrong answer key is worse than none. Where two readings are
both right, say so: `optional` on a comped dish, `addOnsAlt` for other acceptable add-on amounts,
`addOnsSkip` and `tipAny` on the receipt.
