-- JK Connect My Day / Stories. Run this in Supabase SQL Editor after the existing migrations.
create table if not exists public.stories (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 media_url text not null,
 media_type text not null check (media_type in ('image','video')),
 caption text not null default '' check (length(caption) <= 300),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now() + interval '24 hours')
);
create table if not exists public.story_likes (
 id uuid primary key default gen_random_uuid(),
 story_id uuid not null references public.stories(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(story_id,user_id)
);
create table if not exists public.story_replies (
 id uuid primary key default gen_random_uuid(),
 story_id uuid not null references public.stories(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 500),
 created_at timestamptz not null default now()
);
alter table public.stories enable row level security;
alter table public.story_likes enable row level security;
alter table public.story_replies enable row level security;
drop policy if exists "Members view active stories" on public.stories;
create policy "Members view active stories" on public.stories for select to authenticated using(expires_at > now());
drop policy if exists "Members post own stories" on public.stories;
create policy "Members post own stories" on public.stories for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists "Owners delete own stories" on public.stories;
create policy "Owners delete own stories" on public.stories for delete to authenticated using(auth.uid()=user_id);
drop policy if exists "Members view story likes" on public.story_likes;
create policy "Members view story likes" on public.story_likes for select to authenticated using(true);
drop policy if exists "Members like stories" on public.story_likes;
create policy "Members like stories" on public.story_likes for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists "Members remove own likes" on public.story_likes;
create policy "Members remove own likes" on public.story_likes for delete to authenticated using(auth.uid()=user_id);
drop policy if exists "Members read story replies" on public.story_replies;
create policy "Members read story replies" on public.story_replies for select to authenticated using(true);
drop policy if exists "Members reply to stories" on public.story_replies;
create policy "Members reply to stories" on public.story_replies for insert to authenticated with check(auth.uid()=user_id);
create index if not exists stories_expiry_created_idx on public.stories(expires_at,created_at desc);
create index if not exists story_replies_story_created_idx on public.story_replies(story_id,created_at);

-- Public media URLs are used for straightforward story playback. Do not upload private/sensitive media.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('jk-stories','jk-stories',true,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do nothing;
drop policy if exists "Authenticated users upload own stories" on storage.objects;
create policy "Authenticated users upload own stories" on storage.objects for insert to authenticated
with check(bucket_id='jk-stories' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users delete own story media" on storage.objects;
create policy "Users delete own story media" on storage.objects for delete to authenticated
using(bucket_id='jk-stories' and (storage.foldername(name))[1]=auth.uid()::text);
