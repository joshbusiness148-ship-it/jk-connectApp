-- JK Connect: My Day stories (photos/videos expire after 24 hours)
create table if not exists public.my_day_stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_url text not null,
  caption text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists my_day_stories_expiry_idx on public.my_day_stories(expires_at desc);
create index if not exists my_day_stories_user_idx on public.my_day_stories(user_id, created_at desc);
alter table public.my_day_stories enable row level security;
grant select, insert, delete on public.my_day_stories to authenticated;
drop policy if exists "View own and friends active My Day stories" on public.my_day_stories;
create policy "View own and friends active My Day stories" on public.my_day_stories
for select to authenticated using (
  expires_at > now() and (
    user_id = auth.uid() or exists (
      select 1 from public.friend_requests fr
      where fr.status = 'accepted'
      and ((fr.sender_id = auth.uid() and fr.receiver_id = my_day_stories.user_id)
        or (fr.receiver_id = auth.uid() and fr.sender_id = my_day_stories.user_id))
    )
  )
);
drop policy if exists "Create own My Day stories" on public.my_day_stories;
create policy "Create own My Day stories" on public.my_day_stories
for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Delete own My Day stories" on public.my_day_stories;
create policy "Delete own My Day stories" on public.my_day_stories
for delete to authenticated using (user_id = auth.uid());
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jk-my-day','jk-my-day',true,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = 52428800, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Upload own My Day media" on storage.objects;
create policy "Upload own My Day media" on storage.objects for insert to authenticated
with check (bucket_id = 'jk-my-day' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Delete own My Day media" on storage.objects;
create policy "Delete own My Day media" on storage.objects for delete to authenticated
using (bucket_id = 'jk-my-day' and (storage.foldername(name))[1] = auth.uid()::text);
