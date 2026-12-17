-- JK Connect group invitations (secure link-based joining)
-- Run AFTER schema.sql and social_features.sql.
create extension if not exists pgcrypto;

create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  invite_code text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);

alter table public.group_invites enable row level security;
-- No direct table access. Invite creation and redemption are handled by checked RPCs.
revoke all on public.group_invites from anon, authenticated;

create or replace function public.create_group_invite(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if not exists (
    select 1 from public.groups g
    left join public.group_members gm on gm.group_id = g.id and gm.user_id = auth.uid()
    where g.id = p_group_id and (g.created_by = auth.uid() or gm.role = 'owner')
  ) then raise exception 'Only a group owner can create an invitation link.'; end if;
  v_code := encode(gen_random_bytes(24), 'hex');
  insert into public.group_invites(group_id, invite_code, created_by)
  values (p_group_id, v_code, auth.uid());
  return v_code;
end;
$$;

create or replace function public.join_group_by_invite(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
begin
  if auth.uid() is null then raise exception 'Please sign in to join this group.'; end if;
  select group_id into v_group_id
  from public.group_invites
  where invite_code = p_code and revoked_at is null
    and (expires_at is null or expires_at > now())
  limit 1;
  if v_group_id is null then raise exception 'This invitation link is invalid or has expired.'; end if;
  insert into public.group_members(group_id, user_id, role)
  values (v_group_id, auth.uid(), 'member')
  on conflict (group_id, user_id) do nothing;
  return jsonb_build_object('group_id', v_group_id, 'joined', true);
end;
$$;

revoke all on function public.create_group_invite(uuid) from public;
revoke all on function public.join_group_by_invite(text) from public;
grant execute on function public.create_group_invite(uuid) to authenticated;
grant execute on function public.join_group_by_invite(text) to authenticated;
