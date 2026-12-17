-- JK Connect: allow users to cancel their own pending outgoing friend requests.
-- Run this once in Supabase SQL Editor after schema.sql and social_features.sql.
drop policy if exists "sender cancels own pending request" on public.friend_requests;
create policy "sender cancels own pending request"
on public.friend_requests
for delete to authenticated
using (auth.uid() = sender_id and status = 'pending');
