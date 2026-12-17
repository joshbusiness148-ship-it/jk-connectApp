-- JK Connect: allow a sender to remove their own messages for everyone.
-- Row Level Security remains enabled; recipients cannot delete another user's message.
grant select, insert, delete on public.messages to authenticated;
alter table public.messages enable row level security;
drop policy if exists "Senders delete own messages" on public.messages;
create policy "Senders delete own messages" on public.messages
for delete to authenticated
using (
  sender_id = auth.uid()
  and exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = messages.conversation_id
      and cm.user_id = auth.uid()
  )
);

-- Group membership duplicate inserts should be handled by the app as already joined.
-- Keep the unique constraint: it prevents duplicate memberships.
grant select, insert, delete on public.group_members to authenticated;
alter table public.group_members enable row level security;
alter table public.messages add column if not exists video_url text;
