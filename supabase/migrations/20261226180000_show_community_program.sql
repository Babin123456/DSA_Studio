-- Reuse the same public score calculation across rankings, profiles, and badge pages.
-- Keep account IDs and the underlying tables behind the public RPCs.
create view public.community_public_scores with (security_invoker = true) as
with roles as (
  select user_id, array_agg(role order by role) as roles
  from public.community_member_roles group by user_id
), referrals as (
  select referred_by, count(*) as count
  from public.community_members where referred_by is not null group by referred_by
), contributors as (
  select github_id, github_login, merged_prs, completed_issues
  from public.community_github_scores where merged_prs > 0 or completed_issues > 0
), participants as (
  select m.user_id, coalesce(m.github_id, s.github_id) as github_id,
    coalesce(s.github_login, m.github_login) as github_login,
    case when p.id is not null then coalesce(h.handle, p.id::text) end as profile_slug,
    case when s.github_id is not null and not ('contributor' = any(coalesce(r.roles, array[]::text[])))
      then array_append(coalesce(r.roles, array[]::text[]), 'contributor')
      else r.roles end as roles,
    coalesce(s.merged_prs, 0) as merged_prs, coalesce(s.completed_issues, 0) as completed_issues,
    coalesce(f.count, 0) as referrals
  from public.community_members m
  full join contributors s on s.github_id = m.github_id
  left join roles r on r.user_id = m.user_id
  left join referrals f on f.referred_by = m.user_id
  left join public.profiles p on p.id = m.user_id
  left join public.profile_handles h on h.profile_id = p.id and h.is_current
  where m.user_id is not null or s.github_login is not null
), points as (
  select *, 10::bigint * merged_prs + 3::bigint * completed_issues + 5 * referrals as points
  from participants
)
select * from points;

revoke all on public.community_public_scores from public, anon, authenticated;

create or replace function public.get_community_leaderboard(p_role text, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_role is null or p_role not in ('all', 'ambassador', 'contributor') then
    raise exception 'Invalid role filter' using errcode = '22023';
  end if;

  return (
    with ranked as (
      select *, row_number() over (order by points desc, github_id) as rank
      from public.community_public_scores
      where p_role = 'all' or p_role = any(roles)
    ), page as (
      select * from ranked order by rank offset greatest(p_offset, 0) limit 25
    )
    select jsonb_build_object(
      'eligible', true,
      'syncedAt', (select synced_at from public.community_score_sync where singleton),
      'total', (select count(*) from ranked),
      'viewer', (
        select jsonb_build_object(
          'points', points, 'mergedPrs', merged_prs, 'completedIssues', completed_issues, 'referrals', referrals
        ) from public.community_public_scores where user_id = auth.uid()
      ),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'rank', rank, 'githubId', github_id::text, 'githubLogin', github_login, 'profileSlug', profile_slug, 'roles', roles, 'mergedPrs', merged_prs,
          'completedIssues', completed_issues, 'referrals', referrals, 'points', points,
          'isYou', coalesce(user_id = auth.uid(), false)
        ) order by rank) from page
      ), '[]'::jsonb)
    )
  );
end;
$$;

create function public.get_community_public_profile(p_profile_id uuid, p_github_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'githubId', github_id::text, 'githubLogin', github_login, 'profileSlug', profile_slug,
    'roles', roles, 'mergedPrs', merged_prs, 'completedIssues', completed_issues,
    'referrals', referrals, 'points', points
  )
  from public.community_public_scores
  where (p_profile_id is not null and p_github_id is null and user_id = p_profile_id)
     or (p_profile_id is null and p_github_id is not null and github_id = p_github_id);
$$;
revoke all on function public.get_community_public_profile(uuid, bigint) from public;
grant execute on function public.get_community_public_profile(uuid, bigint) to anon, authenticated;

create or replace function public.get_community_membership()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'verifiedGithubLogin', (select github_login from public.community_verified_github_identity()),
    'githubId', (select github_id::text from public.community_members where user_id = auth.uid()),
    'referralCode', (select referral_code from public.community_members where user_id = auth.uid()),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object('role', role, 'acceptedAt', accepted_at) order by role)
      from public.community_member_roles where user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;
