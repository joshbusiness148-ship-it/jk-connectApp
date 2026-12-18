-- JK Connect app-to-app voice/video calling setup
-- Run this complete file once in Supabase Dashboard > SQL Editor.

create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  caller_id uuid not null references auth.users(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  room_name text not null unique,
  call_type text not null check (call_type in ('audio','video')),
  status text not null default 'ringing' check (status in ('ringing','accepted','rejected','ended','missed')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  constraint call_sessions_not_self check (caller_id <> callee_id)
);

create index if not exists call_sessions_caller_created_idx on public.call_sessions(caller_id, created_at desc);
create index if not exists call_sessions_callee_created_idx on public.call_sessions(callee_id, created_at desc);

alter table public.call_sessions enable row level security;
grant select, insert, update on public.call_sessions to authenticated;

drop policy if exists "call participants can view calls" on public.call_sessions;
create policy "call participants can view calls" on public.call_sessions
  for select to authenticated using (auth.uid() = caller_id or auth.uid() = callee_id);

drop policy if exists "caller can create call invitation" on public.call_sessions;
create policy "caller can create call invitation" on public.call_sessions
  for insert to authenticated with check (
    auth.uid() = caller_id and caller_id <> callee_id
    and status = 'ringing' and accepted_at is null and ended_at is null
    and exists (
      select 1 from public.friend_requests fr
      where fr.status = 'accepted'
        and ((fr.sender_id = caller_id and fr.receiver_id = callee_id)
          or (fr.sender_id = callee_id and fr.receiver_id = caller_id))
    )
  );

drop policy if exists "participants can update call status" on public.call_sessions;
create policy "participants can update call status" on public.call_sessions
  for update to authenticated
  using (auth.uid() = caller_id or auth.uid() = callee_id)
  with check (
    (auth.uid() = caller_id or auth.uid() = callee_id)
    and caller_id <> callee_id
    and status in ('ringing','accepted','rejected','ended','missed')
  );

-- Enable realtime notifications for incoming calls and status changes.
do $$
begin
  alter publication supabase_realtime add table public.call_sessions;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- Protect call participants and room details from being changed after creation.
create or replace function public.protect_call_session_fields()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if new.id <> old.id or new.caller_id <> old.caller_id or new.callee_id <> old.callee_id
     or new.room_name <> old.room_name or new.call_type <> old.call_type
     or new.created_at <> old.created_at then
    raise exception 'Call participants and room details cannot be changed.';
  end if;
  if not (
    (old.status = 'ringing' and new.status in ('accepted','rejected','ended','missed'))
    or (old.status = 'accepted' and new.status = 'ended')
  ) then
    raise exception 'Invalid call status transition.';
  end if;
  if new.status in ('accepted','rejected') and auth.uid() <> old.callee_id then
    raise exception 'Only the invited participant can answer or decline this call.';
  end if;
  if new.status = 'ended' and auth.uid() not in (old.caller_id, old.callee_id) then
    raise exception 'Only call participants can end this call.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_call_session_fields_trigger on public.call_sessions;
create trigger protect_call_session_fields_trigger
before update on public.call_sessions
for each row execute function public.protect_call_session_fields();
