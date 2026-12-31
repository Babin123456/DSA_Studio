create or replace function public.get_community_leaderboard(p_role text, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_role is null or p_role not in ('all', 'ambassador', 'contributor') then
    raise exception 'Invalid role filter' using errcode = '22023';
  end if;

  return (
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
        case when s.github_id is not null and not ('contributor' = any(coalesce(r.roles, array[]::text[])))
          then array_append(coalesce(r.roles, array[]::text[]), 'contributor')
          else r.roles end as roles,
        coalesce(s.merged_prs, 0) as merged_prs, coalesce(s.completed_issues, 0) as completed_issues,
        coalesce(f.count, 0) as referrals
      from public.community_members m
      full join contributors s on s.github_id = m.github_id
      left join roles r on r.user_id = m.user_id
      left join referrals f on f.referred_by = m.user_id
      where m.user_id is not null or s.github_login is not null
    ), points as (
      select *, 10::bigint * merged_prs + 3::bigint * completed_issues + 5 * referrals as points
      from participants
    ), ranked as (
      select *, row_number() over (order by points desc, github_id) as rank from points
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
        ) from points where user_id = auth.uid()
      ),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'rank', rank, 'githubLogin', github_login, 'roles', roles, 'mergedPrs', merged_prs,
          'completedIssues', completed_issues, 'referrals', referrals, 'points', points,
          'isYou', coalesce(user_id = auth.uid(), false)
        ) order by rank) from page
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- This function exposes GitHub handles, roles and aggregate scores. Personal application
-- rows, referral codes and account IDs remain accessible only to the existing private RPCs.
grant execute on function public.get_community_leaderboard(text, integer) to anon;
