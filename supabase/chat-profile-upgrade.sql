-- JK Connect chat + contact upgrade. Run after all existing migrations.
begin;

-- Private contact data is stored separately from discoverable public profiles.
create table if not exists public.profile_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone_number text,
  updated_at timestamptz not null default now(),
  constraint phone_number_reasonable_length check (phone_number is null or length(phone_number) between 7 and 24)
);
alter table public.profile_contacts enable row level security;
revoke all on public.profile_contacts from anon, public;
grant select, insert, update, delete on public.profile_contacts to authenticated;
drop policy if exists "contact owner manages own number" on public.profile_contacts;
drop policy if exists "accepted friends can view contact number" on public.profile_contacts;
create policy "contact owner manages own number" on public.profile_contacts
for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "accepted friends can view contact number" on public.profile_contacts
for select to authenticated using (
  exists (
    select 1 from public.friend_requests fr
    where fr.status = 'accepted'
      and ((fr.sender_id = auth.uid() and fr.receiver_id = user_id)
        or (fr.receiver_id = auth.uid() and fr.sender_id = user_id))
  )
);

-- Create the conversation and both participants atomically, without exposing table writes.
create or replace function public.start_direct_conversation(partner_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  new_conversation_id uuid;
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'You must be signed in.';
  end if;
  if partner_id is null or partner_id = current_user_id then
    raise exception 'Choose another member to chat with.';
  end if;
  if not exists (
    select 1 from public.friend_requests fr
    where fr.status = 'accepted'
      and ((fr.sender_id = current_user_id and fr.receiver_id = partner_id)
        or (fr.receiver_id = current_user_id and fr.sender_id = partner_id))
  ) then
    raise exception 'You can only chat with an accepted friend.';
  end if;

  select cm1.conversation_id into new_conversation_id
  from public.conversation_members cm1
  join public.conversation_members cm2
    on cm2.conversation_id = cm1.conversation_id
  where cm1.user_id = current_user_id and cm2.user_id = partner_id
  limit 1;

  if new_conversation_id is not null then
    return new_conversation_id;
  end if;

  insert into public.conversations(created_by)
  values (current_user_id)
  returning id into new_conversation_id;

  insert into public.conversation_members(conversation_id, user_id)
  values (new_conversation_id, current_user_id), (new_conversation_id, partner_id);

  return new_conversation_id;
end;
$$;
revoke all on function public.start_direct_conversation(uuid) from public, anon;
grant execute on function public.start_direct_conversation(uuid) to authenticated;

commit;
