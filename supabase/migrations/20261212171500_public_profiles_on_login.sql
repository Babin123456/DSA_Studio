drop function if exists public.followed_studio_cards();

create function public.followed_studio_cards()
returns table(slug uuid, owner_id uuid, username text, display_name text)
language sql stable security definer set search_path=''
as $$
 select c.slug,c.owner_id,p.username,left(c.snapshot->>'name',50)
 from public.studio_cards c
 join public.studio_follows f on f.target=c.slug
 left join public.profiles p on p.id=c.owner_id
 where f.follower=auth.uid() and c.published
 order by c.saved_at desc;
$$;
revoke all on function public.followed_studio_cards() from public;
grant execute on function public.followed_studio_cards() to authenticated;

create function public.read_public_profile_by_identifier(identifier text)
returns table(
 profile_id uuid,
 username text,
 display_name text,
 avatar_url text,
 card_slug uuid,
 snapshot jsonb,
 saved_at timestamptz,
 followers bigint,
 following boolean,
 mine boolean,
 solved bigint,
 active_days bigint,
 current_streak bigint,
 longest_streak bigint
)
language sql stable security definer set search_path=''
as $$
with matched_profiles as (
 select p.id as profile_id,p.username,p.display_name,p.avatar_url
 from public.profiles p
 left join public.studio_cards c on c.owner_id=p.id and c.published
 where (
   identifier ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and (p.id::text=lower(identifier) or c.slug::text=lower(identifier))
 ) or (
   identifier !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and p.username ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$'
   and p.username=identifier
 )
 order by case when p.id::text=lower(identifier) then 0 else 1 end
 limit 1
),
activity_days as (
 select up.user_id,(up.completed_at at time zone 'UTC')::date as activity_day
 from public.user_progress up
 join matched_profiles p on p.profile_id=up.user_id
 where up.completed and up.completed_at is not null
 group by up.user_id,(up.completed_at at time zone 'UTC')::date
),
ordered_days as (
 select d.user_id,d.activity_day,
        d.activity_day-(row_number() over(partition by d.user_id order by d.activity_day))::integer as streak_group
 from activity_days d
),
streaks as (
 select d.user_id,d.streak_group,count(*)::bigint as days,max(d.activity_day) as last_day
 from ordered_days d
 group by d.user_id,d.streak_group
),
progress_stats as (
 select p.profile_id,
   (select count(*)::bigint from public.user_progress up
    where up.user_id=p.profile_id and up.completed) as solved,
   (select count(*)::bigint from activity_days d
    where d.user_id=p.profile_id) as active_days,
   coalesce((select max(s.days) from streaks s
    where s.user_id=p.profile_id
      and s.last_day between (now() at time zone 'UTC')::date-1
                          and (now() at time zone 'UTC')::date),0)::bigint as current_streak,
   coalesce((select max(s.days) from streaks s
    where s.user_id=p.profile_id),0)::bigint as longest_streak
 from matched_profiles p
)
select p.profile_id,p.username,p.display_name,p.avatar_url,
 c.slug,c.snapshot,c.saved_at,
 coalesce((select count(*) from public.studio_follows f where f.target=c.slug),0)::bigint,
 coalesce(exists(
   select from public.studio_follows f where f.target=c.slug and f.follower=auth.uid()
 ),false),
 coalesce(p.profile_id=auth.uid(),false),
 s.solved,s.active_days,s.current_streak,s.longest_streak
from matched_profiles p
join progress_stats s on s.profile_id=p.profile_id
left join public.studio_cards c on c.owner_id=p.profile_id and c.published;
$$;
revoke all on function public.read_public_profile_by_identifier(text) from public;
grant execute on function public.read_public_profile_by_identifier(text) to anon,authenticated;
