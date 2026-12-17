-- JK Connect fix for: permission denied for table friend_requests
-- Run this in Supabase Dashboard > SQL Editor.
-- RLS policies still restrict each user to requests they send or receive.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.friend_requests to authenticated;

-- Recreate the core participant policies safely in case they were not applied.
alter table public.friend_requests enable row level security;
drop policy if exists "friend request participants read" on public.friend_requests;
create policy "friend request participants read"
  on public.friend_requests for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);
drop policy if exists "send friend request" on public.friend_requests;
create policy "send friend request"
  on public.friend_requests for insert to authenticated
  with check (auth.uid() = sender_id and sender_id <> receiver_id);
drop policy if exists "receiver updates request" on public.friend_requests;
create policy "receiver updates request"
  on public.friend_requests for update to authenticated
  using (auth.uid() = receiver_id)
  with check (auth.uid() = receiver_id);
drop policy if exists "sender cancels own pending request" on public.friend_requests;
create policy "sender cancels own pending request"
  on public.friend_requests for delete to authenticated
  using (auth.uid() = sender_id and status = 'pending');
