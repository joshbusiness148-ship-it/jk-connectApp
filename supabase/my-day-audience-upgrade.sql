begin;
-- Optional additive audience migration; apply in the existing Supabase SQL editor.
-- Existing stories keep the friends audience. This protects feed rows, not existing public file URLs.
alter table public.my_day_stories add column if not exists audience text not null default 'friends';
alter table public.my_day_stories add column if not exists audience_ids uuid[] not null default '{}';
alter table public.my_day_stories drop constraint if exists jk_story_audience_valid;
alter table public.my_day_stories add constraint jk_story_audience_valid
 check (audience in ('friends','selected','except','only_me') and cardinality(audience_ids)<=100);
drop policy if exists "View own and friends active My Day stories" on public.my_day_stories;
create policy "View own and friends active My Day stories" on public.my_day_stories for select to authenticated using (
 expires_at>now() and (
 user_id=auth.uid() or (
 exists(select 1 from public.friend_requests fr where fr.status='accepted' and
 ((fr.sender_id=auth.uid() and fr.receiver_id=my_day_stories.user_id) or
 (fr.receiver_id=auth.uid() and fr.sender_id=my_day_stories.user_id)))
 and (audience='friends' or (audience='selected' and auth.uid()=any(audience_ids)) or
 (audience='except' and not(auth.uid()=any(audience_ids))))
 )));

-- The UI enables the controls only after this transaction succeeds.
create or replace function public.jk_story_audience_ready() returns boolean language sql stable security invoker set search_path='' as $$ select true $$;
revoke all on function public.jk_story_audience_ready() from public;
grant execute on function public.jk_story_audience_ready() to authenticated;
commit;
