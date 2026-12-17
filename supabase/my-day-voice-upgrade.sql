-- JK Connect: My Day editing/music and private-chat voice notes
alter table public.my_day_stories add column if not exists music_url text;
alter table public.messages add column if not exists audio_url text;

grant select, insert, update, delete on public.my_day_stories to authenticated;
grant select, insert on public.messages to authenticated;

-- Owners can edit their own My Day captions; they can delete their own posts.
drop policy if exists "Update own My Day stories" on public.my_day_stories;
create policy "Update own My Day stories" on public.my_day_stories
for update to authenticated using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Add audio formats to the existing My Day bucket and chat-media bucket.
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg','image/png','image/webp','image/gif',
  'video/mp4','video/webm','video/quicktime',
  'audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm','audio/wav','audio/x-wav'
], file_size_limit = 52428800
where id = 'jk-my-day';

update storage.buckets
set allowed_mime_types = array[
  'image/jpeg','image/png','image/webp','image/gif',
  'audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm','audio/wav','audio/x-wav'
], file_size_limit = 10485760
where id = 'jk-chat-media';

-- Existing own-upload storage policies remain in force. Ensure audio can be uploaded
-- to the same per-user folder path used by the chat attachment uploader.
