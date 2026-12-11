-- Messages sent from the Account tab's "Contact us" box (ideas, bug reports, questions). Written
-- only by the `contact` Edge Function, which also emails each one to the app owner — this table is
-- the copy that's kept even if that email fails. Private: no client policies at all, so no account
-- can read anyone's messages (not even its own) or write here directly; the function's service
-- role is the only way in.

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(message) between 1 and 5000),
  emailed boolean not null default false,
  created_at timestamptz not null default now()
);

create index on public.support_messages (user_id);

alter table public.support_messages enable row level security;

grant select, insert, update on public.support_messages to service_role;
