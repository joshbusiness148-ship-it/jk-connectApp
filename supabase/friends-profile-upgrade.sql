-- JK Connect: allow users to cancel their own pending outgoing friend requests.
-- Run this once in Supabase SQL Editor after schema.sql and social_features.sql.
drop policy if exists "sender cancels own pending request" on public.friend_requests;
create policy "sender cancels own pending request"
on public.friend_requests
for delete to authenticated
using (auth.uid() = sender_id and status = 'pending');

-- Ensure the signed-in Supabase role has SQL privileges.
-- Row Level Security policies above still decide which rows each user can access.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.friend_requests to authenticated;
