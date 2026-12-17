-- JK Connect group invite links. Run AFTER social_features.sql.
-- Each group receives a unique, unguessable invite code. Anyone with the link
-- who has a JK Connect account and is signed in can join that group.
create extension if not exists pgcrypto;
alter table public.groups add column if not exists invite_code text;
update public.groups set invite_code=gen_random_uuid()::text where invite_code is null;
alter table public.groups alter column invite_code set default gen_random_uuid()::text;
alter table public.groups alter column invite_code set not null;
create unique index if not exists groups_invite_code_unique on public.groups(invite_code);
