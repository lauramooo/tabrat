-- Receipt photos that outlive the phone that took them.
--
-- Until now a bill's receipt photo never left the device: split_records.image_uri held a local
-- path (file:///var/mobile/.../receipts/abc.jpg on iOS, a data: URI on web, which wasn't sent at
-- all). That path means nothing on anyone else's device, so a housemate opening a shared bill —
-- or the same person on another device, or after deleting the photo from their camera roll — saw
-- "This receipt photo isn't saved on this device."
--
-- Now the file goes into the public `receipts` bucket under the uploader's own folder
-- (<user id>/<record id>/<timestamp>.jpg) and image_url holds its public URL. image_uri stays, but
-- as a device-local cache only — it is no longer sent to the server (see src/lib/sync.ts), so a
-- stale path from one device can never be handed to another.
--
-- Access: the bucket is public, exactly like `avatars` (0012) and its trip/home photos (0013,
-- 0015), so a receipt is readable by anyone holding its URL. The URL itself is only ever stored on
-- the split_records row, which RLS already restricts to that bill's own people, and the path
-- carries a random account id and record id, so it isn't guessable. Writes are still locked to the
-- uploader's own folder by the policies below. If receipts later need to be readable strictly by a
-- bill's members, this bucket is the thing to make private — the client reads image_url through a
-- single helper (src/lib/receiptPhotos.ts), so swapping public URLs for signed ones is contained.

alter table public.split_records add column if not exists image_url text;

insert into storage.buckets (id, name, public) values ('receipts', 'receipts', true)
  on conflict (id) do nothing;

-- Same per-account shape as 0012's avatars policies: anyone may read, only the owner of the
-- folder may write to it, so one account can't overwrite or delete another's receipt.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'receipts: publicly readable') then
    create policy "receipts: publicly readable" on storage.objects for select
      using (bucket_id = 'receipts');
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'receipts: upload own') then
    create policy "receipts: upload own" on storage.objects for insert to authenticated
      with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'receipts: update own') then
    create policy "receipts: update own" on storage.objects for update to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'receipts: delete own') then
    create policy "receipts: delete own" on storage.objects for delete to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;
