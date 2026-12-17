-- JK Connect social features migration. Run once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.friend_requests (
 id uuid primary key default gen_random_uuid(), sender_id uuid not null references auth.users(id) on delete cascade,
 receiver_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check (status in ('pending','accepted','declined')),
 created_at timestamptz not null default now(), unique(sender_id,receiver_id), check(sender_id <> receiver_id)
);
create table if not exists public.conversations (
 id uuid primary key default gen_random_uuid(), created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
 conversation_id uuid not null references public.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 joined_at timestamptz not null default now(), primary key(conversation_id,user_id)
);
create table if not exists public.messages (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.conversations(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade, body text not null check(length(body) between 1 and 5000),
 created_at timestamptz not null default now()
);
create table if not exists public.anonymous_messages (
 id uuid primary key default gen_random_uuid(), recipient_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 2000), created_at timestamptz not null default now()
);
create table if not exists public.groups (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 2 and 60),
 description text not null default '', created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
create table if not exists public.group_members (
 group_id uuid not null references public.groups(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'member' check(role in ('owner','member')),
 joined_at timestamptz not null default now(), primary key(group_id,user_id)
);
create table if not exists public.group_messages (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(length(body) between 1 and 5000), created_at timestamptz not null default now()
);

alter table public.friend_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.anonymous_messages enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;

create or replace function public.is_conversation_member(cid uuid)
returns boolean language sql security definer set search_path=public
as $$ select exists(select 1 from public.conversation_members where conversation_id=cid and user_id=auth.uid()) $$;
create or replace function public.is_conversation_creator(cid uuid)
returns boolean language sql security definer set search_path=public
as $$ select exists(select 1 from public.conversations where id=cid and created_by=auth.uid()) $$;
create or replace function public.is_group_member(gid uuid)
returns boolean language sql security definer set search_path=public
as $$ select exists(select 1 from public.group_members where group_id=gid and user_id=auth.uid()) $$;

drop policy if exists "friend request participants read" on public.friend_requests;
create policy "friend request participants read" on public.friend_requests for select to authenticated using(auth.uid()=sender_id or auth.uid()=receiver_id);
drop policy if exists "send friend request" on public.friend_requests;
create policy "send friend request" on public.friend_requests for insert to authenticated with check(auth.uid()=sender_id and sender_id<>receiver_id);
drop policy if exists "receiver updates request" on public.friend_requests;
create policy "receiver updates request" on public.friend_requests for update to authenticated using(auth.uid()=receiver_id) with check(auth.uid()=receiver_id);

drop policy if exists "members read conversations" on public.conversations;
create policy "members read conversations" on public.conversations for select to authenticated using(public.is_conversation_member(id));
drop policy if exists "create conversation" on public.conversations;
create policy "create conversation" on public.conversations for insert to authenticated with check(auth.uid()=created_by);
drop policy if exists "members read membership" on public.conversation_members;
create policy "members read membership" on public.conversation_members for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "add members to own conversations" on public.conversation_members;
create policy "add members to own conversations" on public.conversation_members for insert to authenticated with check(public.is_conversation_creator(conversation_id) or user_id=auth.uid());
drop policy if exists "conversation members read messages" on public.messages;
create policy "conversation members read messages" on public.messages for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "members send messages" on public.messages;
create policy "members send messages" on public.messages for insert to authenticated with check(auth.uid()=sender_id and public.is_conversation_member(conversation_id));

drop policy if exists "send anonymous note" on public.anonymous_messages;
create policy "send anonymous note" on public.anonymous_messages for insert to authenticated with check(true);
drop policy if exists "recipient reads anonymous notes" on public.anonymous_messages;
create policy "recipient reads anonymous notes" on public.anonymous_messages for select to authenticated using(auth.uid()=recipient_id);

drop policy if exists "authenticated users read groups" on public.groups;
create policy "authenticated users read groups" on public.groups for select to authenticated using(true);
drop policy if exists "create groups" on public.groups;
create policy "create groups" on public.groups for insert to authenticated with check(auth.uid()=created_by);
drop policy if exists "members read group memberships" on public.group_members;
create policy "members read group memberships" on public.group_members for select to authenticated using(true);
drop policy if exists "join groups" on public.group_members;
create policy "join groups" on public.group_members for insert to authenticated with check(auth.uid()=user_id);
drop policy if exists "leave own group" on public.group_members;
create policy "leave own group" on public.group_members for delete to authenticated using(auth.uid()=user_id);
drop policy if exists "group members read group messages" on public.group_messages;
create policy "group members read group messages" on public.group_messages for select to authenticated using(public.is_group_member(group_id));
drop policy if exists "group members send messages" on public.group_messages;
create policy "group members send messages" on public.group_messages for insert to authenticated with check(auth.uid()=sender_id and public.is_group_member(group_id));

create index if not exists messages_conversation_created_idx on public.messages(conversation_id,created_at);
create index if not exists group_messages_group_created_idx on public.group_messages(group_id,created_at);
create index if not exists anonymous_recipient_created_idx on public.anonymous_messages(recipient_id,created_at desc);

-- Games: lightweight asynchronous match invitations.
create table if not exists public.game_challenges (
 id uuid primary key default gen_random_uuid(),
 challenger_id uuid not null references auth.users(id) on delete cascade,
 opponent_id uuid not null references auth.users(id) on delete cascade,
 game_type text not null default 'cyber-quiz' check (game_type in ('cyber-quiz','word-scramble')),
 status text not null default 'pending' check (status in ('pending','accepted','declined','completed')),
 challenger_score integer,
 opponent_score integer,
 created_at timestamptz not null default now(),
 check(challenger_id <> opponent_id)
);
alter table public.game_challenges enable row level security;
drop policy if exists "participants read game challenges" on public.game_challenges;
create policy "participants read game challenges" on public.game_challenges for select to authenticated
 using(auth.uid()=challenger_id or auth.uid()=opponent_id);
drop policy if exists "users create own game challenges" on public.game_challenges;
create policy "users create own game challenges" on public.game_challenges for insert to authenticated
 with check(auth.uid()=challenger_id and challenger_id<>opponent_id);
drop policy if exists "opponent responds to game challenge" on public.game_challenges;
create policy "opponent responds to game challenge" on public.game_challenges for update to authenticated
 using(auth.uid()=opponent_id) with check(auth.uid()=opponent_id);
create index if not exists game_challenges_participants_created_idx
 on public.game_challenges(challenger_id,opponent_id,created_at desc);
