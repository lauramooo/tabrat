-- A home's cover photo, as 0013 did for trips: the file lives in the public `avatars` bucket under the
-- uploader's own folder (<user id>/homes/<home id>/…) and this holds its public URL. Null = no photo.
alter table public.homes add column if not exists photo_url text;
