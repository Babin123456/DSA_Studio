create function public.count_public_profile_following(subject_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select count(*)
  from public.profile_follows f
  where f.follower = subject_id;
$$;

create function public.read_public_profile_connections(
  subject_id uuid,
  direction text,
  after_id uuid default null
)
returns table (profile_id uuid, username text, display_name text)
language sql stable security definer set search_path = ''
as $$
  with connections as (
    select f.follower as id
    from public.profile_follows f
    where direction = 'followers' and f.target = subject_id
      and (after_id is null or f.follower > after_id)
    union all
    select f.target as id
    from public.profile_follows f
    where direction = 'following' and f.follower = subject_id
      and (after_id is null or f.target > after_id)
  )
  select p.id, coalesce(h.handle, p.username), p.display_name
  from connections c
  join public.profiles p on p.id = c.id
  left join public.profile_handles h on h.profile_id = p.id and h.is_current
  order by c.id
  limit 26;
$$;

revoke all on function public.count_public_profile_following(uuid) from public;
grant execute on function public.count_public_profile_following(uuid) to anon, authenticated;
revoke all on function public.read_public_profile_connections(uuid, text, uuid) from public;
grant execute on function public.read_public_profile_connections(uuid, text, uuid)
  to anon, authenticated;
