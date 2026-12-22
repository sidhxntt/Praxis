-- Migration: 20261221000400_object_storage
--
-- What: the private `uploads` bucket (10 MiB per object, an allow-list of
--   content types) and storage.objects policies that let a signed-in user read,
--   write and delete only under their own folder: uploads/<user id>/...
--
-- Why: the object-storage capability on Supabase Storage (patterns 1.3:
--   buckets are created in migrations, with a size cap, a MIME allow-list and
--   owner-folder policies). Downloads go through signed URLs or the user's session.
--
-- Reversible: yes: a new migration that drops the four policies and deletes the
--   bucket (`delete from storage.buckets where id = 'uploads';`) once it is empty.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'uploads',
  'uploads',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'application/json']
)
on conflict (id) do nothing;

-- The first path segment is the owner's id: uploads/<auth.uid()>/<file>.
create policy "uploads: owners read their folder" on storage.objects for select to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "uploads: owners write their folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "uploads: owners replace their files" on storage.objects for update to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "uploads: owners delete their files" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
