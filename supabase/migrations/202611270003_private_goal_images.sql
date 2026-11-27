-- Apply after 202611270002. Supabase Storage must be enabled (default).
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('goal-images','goal-images',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy zorval_goal_images_read on storage.objects for select to authenticated
using(bucket_id='goal-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy zorval_goal_images_insert on storage.objects for insert to authenticated
with check(bucket_id='goal-images' and (storage.foldername(name))[1]=(select auth.uid())::text);
-- No overwrite/delete policy: existing referenced images cannot be accidentally replaced.
-- Unreferenced uploads may be cleaned up by an administrator after a retention period.
commit;
