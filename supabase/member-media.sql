-- Run once in Supabase SQL Editor after the existing schema.sql and social_features.sql.
-- Enables a member directory, profile photos and image attachments in private chats.
alter table public.profiles add column if not exists avatar_url text;
alter table public.messages add column if not exists image_url text;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('jk-avatars','jk-avatars',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('jk-chat-media','jk-chat-media',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

drop policy if exists "Authenticated users upload own avatar" on storage.objects;
create policy "Authenticated users upload own avatar" on storage.objects for insert to authenticated
with check (bucket_id='jk-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users update own avatar" on storage.objects;
create policy "Users update own avatar" on storage.objects for update to authenticated
using (bucket_id='jk-avatars' and (storage.foldername(name))[1]=auth.uid()::text)
with check (bucket_id='jk-avatars' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Authenticated users upload chat images" on storage.objects;
create policy "Authenticated users upload chat images" on storage.objects for insert to authenticated
with check (bucket_id='jk-chat-media' and (storage.foldername(name))[2]=auth.uid()::text);
