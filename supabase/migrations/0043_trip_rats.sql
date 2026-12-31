-- The rat picked for a trip's (or event's) picture, as homes.rat (0042). Any kind of group can now show any of them:
-- 1-3 couple, 4 martini, 5 armchair, 6 shower, 7 party, 8 shrug (GroupRatId in src/types). Null = its kind's own.
alter table public.trips add column if not exists rat smallint;
alter table public.trips drop constraint if exists trips_rat_check;
alter table public.trips add constraint trips_rat_check check (rat is null or rat >= 1);
