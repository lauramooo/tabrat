-- Nicknames: what you call one of your rats, shown in place of their name on your own screens only.
-- It lives on your own rat-list row (friends is "own rows" only), so no one else — the rat included —
-- can read it; bills, groups and everything shared keep the real name.
alter table public.friends add column if not exists nickname text;
