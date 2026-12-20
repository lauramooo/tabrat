-- Telling someone their receipt has been read, when they left the app while it was reading.
--
-- A scan already finishes on the server after the app is left (0022). This lets the app leave word on
-- its way out: it writes the phone's push address onto the scan's row when it goes to the background,
-- and clears it again on coming back. If the address is there when the read finishes, the
-- `read-receipt` function sends one notification to it. No address, no notification — so nothing is
-- ever sent to someone who is looking at the scan.
--
-- The address is only as private as the row, which only its owner can read (0022's policies), and it
-- goes when the row does, a day later at most.

alter table public.scan_jobs add column if not exists push_token text;
