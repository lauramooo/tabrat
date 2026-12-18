-- A reminder is either "you owe me" (the default) or "tell me how you like to be paid": the same row,
-- the same delivery, a different line on the other person's Activity page.
alter table public.reminders
  add column about text not null default 'settle' check (about in ('settle', 'pay_info'));
