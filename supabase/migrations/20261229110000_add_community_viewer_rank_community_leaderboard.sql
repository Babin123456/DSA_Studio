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
      where github_id is distinct from 181569773
        and (p_role = 'all' or p_role = any(roles))
    ), page as (
      select * from ranked order by rank offset greatest(p_offset, 0) limit 25
    ), viewer as (
      select * from public.community_public_scores
      where user_id = auth.uid()
    )
    select jsonb_build_object(
      'eligible', true,
      'syncedAt', (select synced_at from public.community_score_sync where singleton),
      'total', (select count(*) from ranked),
      'viewer', (
        select jsonb_build_object(
          'points', points,
          'mergedPrs', merged_prs,
          'completedIssues', completed_issues,
          'referrals', referrals
        ) from viewer
      ),
      'viewerRank', (
        select rank from ranked
        where user_id = auth.uid()
      ),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
          'rank', rank,
          'githubId', github_id::text,
          'githubLogin', github_login,
          'profileSlug', profile_slug,
          'roles', roles,
          'mergedPrs', merged_prs,
          'completedIssues', completed_issues,
          'referrals', referrals,
          'points', points,
          'isYou', coalesce(user_id = auth.uid(), false)
        ) order by rank) from page
      ), '[]'::jsonb)
    )
  );
end;
$$;
