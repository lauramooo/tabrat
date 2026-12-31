-- Which of the couple rats a couple shows while it has no photo (1, 2, 3…; src/components/coupleRats.ts), so everyone
-- in it sees the same one. Null = picked by the group's id.
alter table public.homes add column if not exists rat smallint;
alter table public.homes drop constraint if exists homes_rat_check;
alter table public.homes add constraint homes_rat_check check (rat is null or rat >= 1);
