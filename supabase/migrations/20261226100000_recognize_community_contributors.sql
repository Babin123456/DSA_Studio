alter table public.community_github_scores
  add column github_login text check (github_login ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$');
alter table public.community_members add column contributor_earned_at timestamptz;

create view public.community_member_roles with (security_invoker = true) as
select user_id, role, min(accepted_at) as accepted_at
from (
  select user_id, role, accepted_at from public.community_applications
  union all
  select user_id, 'contributor', contributor_earned_at
  from public.community_members where contributor_earned_at is not null
) roles
group by user_id, role;
revoke all on public.community_member_roles from public, anon, authenticated;

create function public.community_verified_github_identity()
returns table (github_id bigint, github_login text)
language sql stable set search_path = ''
as $$
  select i.provider_id::bigint, coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username')
  from auth.identities i
  left join public.community_members m on m.user_id = i.user_id
  where i.user_id = auth.uid() and i.provider = 'github'
    and i.provider_id ~ '^[1-9][0-9]{0,17}$'
    and coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username')
      ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$'
    and (m.user_id is null or m.github_id::text = i.provider_id)
  order by i.provider_id
  limit 1;
$$;
revoke execute on function public.community_verified_github_identity() from public, anon, authenticated;

create or replace function public.get_community_membership()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'verifiedGithubLogin', (select github_login from public.community_verified_github_identity()),
    'referralCode', (select referral_code from public.community_members where user_id = auth.uid()),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object('role', role, 'acceptedAt', accepted_at) order by role)
      from public.community_member_roles where user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

create function public.claim_community_contributor()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  applicant uuid := auth.uid();
  verified_id bigint;
  verified_login text;
begin
  if applicant is null then
    raise exception 'Sign in to view your program membership' using errcode = '42501';
  end if;

  select github_id, github_login into verified_id, verified_login
  from public.community_verified_github_identity();

  if exists (
    select 1 from public.community_github_scores
    where github_id = verified_id and (merged_prs > 0 or completed_issues > 0)
  ) then
    insert into public.community_members (user_id, github_id, github_login, contributor_earned_at)
    values (applicant, verified_id, verified_login, now())
    on conflict do nothing;

    update public.community_members
    set contributor_earned_at = coalesce(contributor_earned_at, now()), github_login = verified_login
    where user_id = applicant and github_id = verified_id
      and (contributor_earned_at is null or github_login is distinct from verified_login);
  end if;

  return public.get_community_membership();
end;
$$;
revoke execute on function public.claim_community_contributor() from public, anon, authenticated;
grant execute on function public.claim_community_contributor() to authenticated;

create or replace function public.get_community_leaderboard(p_role text, p_offset integer default 0)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.community_members where user_id = auth.uid()) then
    return jsonb_build_object('eligible', false, 'entries', '[]'::jsonb, 'total', 0, 'syncedAt', null, 'viewer', null);
  end if;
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

create or replace function public.replace_community_github_scores(p_scores jsonb, p_collected_at timestamptz)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' or p_collected_at is null then
    raise exception 'Invalid score snapshot' using errcode = '22023';
  end if;

  insert into public.community_score_sync as existing (singleton, synced_at)
  values (true, p_collected_at)
  on conflict (singleton) do update set synced_at = excluded.synced_at
    where existing.synced_at < excluded.synced_at;
  if not found then
    return false;
  end if;

  delete from public.community_github_scores;
  insert into public.community_github_scores (github_id, github_login, merged_prs, completed_issues)
  select github_id, github_login, merged_prs, completed_issues
  from jsonb_to_recordset(p_scores) as s(github_id bigint, github_login text, merged_prs integer, completed_issues integer);
  return true;
end;
$$;
