create table public.profile_follows (
  follower uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  primary key (follower, target),
  check (follower <> target)
);

create index profile_follows_target on public.profile_follows(target);
alter table public.profile_follows enable row level security;

revoke all on public.profile_follows from public, anon, authenticated;
grant select, insert(target), delete on public.profile_follows to authenticated;

create policy read_own_profile_follows on public.profile_follows
  for select to authenticated using (follower = auth.uid());
create policy add_own_profile_follows on public.profile_follows
  for insert to authenticated with check (follower = auth.uid());
create policy remove_own_profile_follows on public.profile_follows
  for delete to authenticated using (follower = auth.uid());

-- Carry over subscriptions to cards, including cards that have since gone private.
insert into public.profile_follows (follower, target)
select f.follower, p.id
from public.studio_follows f
join public.studio_cards c on c.slug = f.target
join public.profiles p on p.id = c.owner_id;

create function public.followed_profiles()
returns table (profile_id uuid, username text, display_name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.username, coalesce(p.display_name, p.username, 'DSA Learner')
  from public.profile_follows f
  join public.profiles p on p.id = f.target
  where f.follower = auth.uid()
  order by 3, p.id;
$$;

revoke all on function public.followed_profiles() from public;
grant execute on function public.followed_profiles() to authenticated;

create function public.read_profile_page(identifier text)
returns table (
  profile_id uuid,
  username text,
  display_name text,
  avatar_url text,
  created_at timestamptz,
  snapshot jsonb,
  saved_at timestamptz,
  followers bigint,
  following boolean,
  mine boolean,
  solved bigint,
  active_days bigint,
  current_streak bigint,
  longest_streak bigint,
  activity jsonb
)
language sql stable security definer set search_path = ''
as $$
  select p.profile_id, p.username, p.display_name, p.avatar_url, u.created_at,
         p.snapshot, p.saved_at,
         (select count(*) from public.profile_follows f where f.target = p.profile_id),
         exists(select from public.profile_follows f
                where f.target = p.profile_id and f.follower = auth.uid()),
         p.mine, p.solved, p.active_days, p.current_streak, p.longest_streak,
         coalesce((
           select jsonb_object_agg(d.day, d.solves)
           from (
             select (up.completed_at at time zone 'UTC')::date as day, count(*) as solves
             from public.user_progress up
             where up.user_id = p.profile_id and up.completed
               and up.completed_at >= now() - interval '53 weeks'
             group by 1
           ) d
         ), '{}'::jsonb)
  from public.read_public_profile_by_identifier(identifier) p
  join public.profiles u on u.id = p.profile_id;
$$;

revoke all on function public.read_profile_page(text) from public;
grant execute on function public.read_profile_page(text) to anon, authenticated;
