-- A trip's photo, shown on its card in place of the plane icon. Everyone on the trip sees the same
-- one: the file lives in the public `avatars` bucket under the uploader's own folder
-- (<user id>/trips/<trip id>/…, covered by 0012's per-account storage policies) and this holds its
-- public URL. Null = no photo.
alter table public.trips add column if not exists photo_url text;
