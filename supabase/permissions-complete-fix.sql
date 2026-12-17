-- JK Connect: complete authenticated-role grants and RLS policies.
-- Run AFTER schema.sql, social_features.sql and member-media.sql.
-- This script does not disable RLS and does not expose service-role credentials.

begin;

grant usage on schema public to authenticated;

-- Table privileges: PostgreSQL GRANTs are required in addition to RLS policies.
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.friend_requests to authenticated;
grant select, insert on table public.conversations to authenticated;
grant select, insert, delete on table public.conversation_members to authenticated;
grant select, insert on table public.messages to authenticated;
grant select, insert on table public.anonymous_messages to authenticated;
grant select, insert, update on table public.groups to authenticated;
grant select, insert, delete on table public.group_members to authenticated;
grant select, insert on table public.group_messages to authenticated;
grant select, insert, update on table public.game_challenges to authenticated;

-- Profiles: members can discover public profile fields; each user edits only their own row.
alter table public.profiles enable row level security;
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
drop policy if exists "jk profiles read" on public.profiles;
drop policy if exists "jk profiles insert own" on public.profiles;
drop policy if exists "jk profiles update own" on public.profiles;
create policy "jk profiles read" on public.profiles for select to authenticated using (true);
create policy "jk profiles insert own" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "jk profiles update own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Backfill profile rows for accounts created before the profile trigger was installed.
insert into public.profiles (id, full_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', '')
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- Friend requests: only sender and receiver can read; receiver accepts/declines; sender cancels.
alter table public.friend_requests enable row level security;
drop policy if exists "friend request participants read" on public.friend_requests;
drop policy if exists "send friend request" on public.friend_requests;
drop policy if exists "receiver updates request" on public.friend_requests;
drop policy if exists "sender cancels own pending request" on public.friend_requests;
create policy "friend request participants read" on public.friend_requests for select to authenticated
 using (auth.uid() = sender_id or auth.uid() = receiver_id);
create policy "send friend request" on public.friend_requests for insert to authenticated
 with check (auth.uid() = sender_id and sender_id <> receiver_id);
create policy "receiver updates request" on public.friend_requests for update to authenticated
 using (auth.uid() = receiver_id) with check (auth.uid() = receiver_id);
create policy "sender cancels own pending request" on public.friend_requests for delete to authenticated
 using (auth.uid() = sender_id and status = 'pending');

-- Private conversations and messages.
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
drop policy if exists "members read conversations" on public.conversations;
drop policy if exists "create conversation" on public.conversations;
drop policy if exists "members read membership" on public.conversation_members;
drop policy if exists "add members to own conversations" on public.conversation_members;
drop policy if exists "conversation members read messages" on public.messages;
drop policy if exists "members send messages" on public.messages;
create policy "members read conversations" on public.conversations for select to authenticated
 using (public.is_conversation_member(id));
create policy "create conversation" on public.conversations for insert to authenticated
 with check (auth.uid() = created_by);
create policy "members read membership" on public.conversation_members for select to authenticated
 using (public.is_conversation_member(conversation_id));
create policy "add members to own conversations" on public.conversation_members for insert to authenticated
 with check (public.is_conversation_creator(conversation_id) or user_id = auth.uid());
create policy "conversation members read messages" on public.messages for select to authenticated
 using (public.is_conversation_member(conversation_id));
create policy "members send messages" on public.messages for insert to authenticated
 with check (auth.uid() = sender_id and public.is_conversation_member(conversation_id));

-- Anonymous inbox: authenticated users can send; only recipient can read.
alter table public.anonymous_messages enable row level security;
drop policy if exists "send anonymous note" on public.anonymous_messages;
drop policy if exists "recipient reads anonymous notes" on public.anonymous_messages;
create policy "send anonymous note" on public.anonymous_messages for insert to authenticated
 with check (auth.uid() is not null);
create policy "recipient reads anonymous notes" on public.anonymous_messages for select to authenticated
 using (auth.uid() = recipient_id);

-- Groups: signed-in users can discover groups and join; messages are limited to members.
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
drop policy if exists "authenticated users read groups" on public.groups;
drop policy if exists "create groups" on public.groups;
drop policy if exists "members read group memberships" on public.group_members;
drop policy if exists "join groups" on public.group_members;
drop policy if exists "leave own group" on public.group_members;
drop policy if exists "group members read group messages" on public.group_messages;
drop policy if exists "group members send group messages" on public.group_messages;
drop policy if exists "group members send messages" on public.group_messages;
create policy "authenticated users read groups" on public.groups for select to authenticated using (true);
create policy "create groups" on public.groups for insert to authenticated with check (auth.uid() = created_by);
create policy "members read group memberships" on public.group_members for select to authenticated using (true);
create policy "join groups" on public.group_members for insert to authenticated with check (auth.uid() = user_id);
create policy "leave own group" on public.group_members for delete to authenticated using (auth.uid() = user_id);
create policy "group members read group messages" on public.group_messages for select to authenticated
 using (public.is_group_member(group_id));
create policy "group members send group messages" on public.group_messages for insert to authenticated
 with check (auth.uid() = sender_id and public.is_group_member(group_id));

-- Game invitations: only the two participants can read; challenger creates; opponent responds.
alter table public.game_challenges enable row level security;
drop policy if exists "participants read game challenges" on public.game_challenges;
drop policy if exists "users create own game challenges" on public.game_challenges;
drop policy if exists "opponent responds to game challenge" on public.game_challenges;
create policy "participants read game challenges" on public.game_challenges for select to authenticated
 using (auth.uid() = challenger_id or auth.uid() = opponent_id);
create policy "users create own game challenges" on public.game_challenges for insert to authenticated
 with check (auth.uid() = challenger_id and challenger_id <> opponent_id);
create policy "opponent responds to game challenge" on public.game_challenges for update to authenticated
 using (auth.uid() = opponent_id) with check (auth.uid() = opponent_id);

commit;
