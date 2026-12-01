-- Settle-up payments the payer marks wait for the person being paid to confirm them.
-- Existing rows (and rows from app versions before this) count as confirmed.
alter table public.trip_payments add column if not exists recorded_by text;
alter table public.trip_payments add column if not exists confirmed boolean not null default true;
alter table public.home_payments add column if not exists recorded_by text;
alter table public.home_payments add column if not exists confirmed boolean not null default true;
