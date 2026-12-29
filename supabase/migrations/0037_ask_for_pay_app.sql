-- "Ask for pay app" on a rat's page: a notification on their Activity page, not a text to send. It isn't about
-- a trip, home or bill, so it's a reminder of its own kind, 'rat' (item_id is the sender's account, item_name a
-- label older builds can show), with no amount. Only to an account on your own rat list, and once a day each.
-- No push: push_nudge only buzzes for 'settle' and 'auto'.

alter table public.reminders drop constraint if exists reminders_kind_check;
alter table public.reminders add constraint reminders_kind_check check (kind in ('trip', 'home', 'bill', 'rat'));

alter table public.reminders drop constraint if exists reminders_amount_check;
alter table public.reminders add constraint reminders_amount_check check (amount > 0 or about = 'invite' or kind = 'rat');

drop policy if exists "reminders: ask a rat for their pay app" on public.reminders;
create policy "reminders: ask a rat for their pay app" on public.reminders for insert to authenticated
  with check (
    from_user = auth.uid() and kind = 'rat' and about = 'pay_info' and item_id = auth.uid()::text
    and to_user <> auth.uid()
    and exists (select 1 from public.friends f where f.user_id = auth.uid() and f.linked_user_id = to_user)
    and not exists (select 1 from public.reminders r where r.from_user = auth.uid() and r.to_user = reminders.to_user
      and r.kind = 'rat' and r.created_at > now() - interval '20 hours')
  );
