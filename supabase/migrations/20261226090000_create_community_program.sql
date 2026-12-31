create table public.community_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  github_id bigint not null unique check (github_id > 0),
  github_login text not null check (github_login ~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$'),
  referral_code uuid not null unique default gen_random_uuid(),
  referred_by uuid references public.community_members(user_id) on delete set null,
  joined_at timestamptz not null default now(),
  check (referred_by is distinct from user_id)
);
create index community_members_referred_by_idx on public.community_members(referred_by);

create table public.community_applications (
  user_id uuid not null references public.community_members(user_id) on delete cascade,
  role text not null check (role in ('ambassador', 'contributor')),
  name text not null check (char_length(name) between 2 and 100),
  impact text not null check (char_length(impact) between 30 and 1800),
  accepted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.community_github_scores (
  github_id bigint primary key check (github_id > 0),
  merged_prs integer not null check (merged_prs >= 0),
  completed_issues integer not null check (completed_issues >= 0)
);

create table public.community_score_sync (
  singleton boolean primary key default true check (singleton),
  synced_at timestamptz not null
);

alter table public.community_members enable row level security;
alter table public.community_applications enable row level security;
alter table public.community_github_scores enable row level security;
alter table public.community_score_sync enable row level security;
revoke all on public.community_members, public.community_applications,
  public.community_github_scores, public.community_score_sync from public, anon, authenticated;

create function public.get_community_membership()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'verifiedGithubLogin', (
      select coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username')
      from auth.identities i
      where i.user_id = auth.uid() and i.provider = 'github'
        and i.provider_id ~ '^[1-9][0-9]{0,17}$'
      limit 1
    ),
    'referralCode', (select m.referral_code from public.community_members m where m.user_id = auth.uid()),
    'roles', coalesce((
      select jsonb_agg(jsonb_build_object('role', a.role, 'acceptedAt', a.accepted_at) order by a.role)
      from public.community_applications a where a.user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

create function public.apply_to_community(
  p_role text, p_name text, p_github_login text, p_impact text, p_referral uuid default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  applicant uuid := auth.uid();
  verified_id bigint;
  verified_login text;
  sponsor uuid;
begin
  if applicant is null then
    raise exception 'Sign in to apply' using errcode = '42501';
  end if;

  select i.provider_id::bigint, coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username')
  into verified_id, verified_login
  from auth.identities i
  where i.user_id = applicant and i.provider = 'github'
    and i.provider_id ~ '^[1-9][0-9]{0,17}$';

  if verified_id is null or verified_login is null
    or lower(verified_login) is distinct from lower(btrim(p_github_login)) then
    raise exception 'Use your verified GitHub username' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('ambassador', 'contributor')
    or p_name is null or char_length(btrim(p_name)) not between 2 and 100
    or p_impact is null or char_length(btrim(p_impact)) not between 30 and 1800 then
    raise exception 'Invalid application' using errcode = '22023';
  end if;
  if exists (select 1 from public.community_members m where m.user_id = applicant and m.github_id <> verified_id) then
    raise exception 'Sign in with the GitHub account enrolled in the program' using errcode = '42501';
  end if;

  select m.user_id into sponsor
  from public.community_members m
  where m.referral_code = p_referral and m.user_id <> applicant;

  insert into public.community_members as member (user_id, github_id, github_login, referred_by)
  values (applicant, verified_id, verified_login, sponsor)
  on conflict (user_id) do update set github_login = excluded.github_login
    where member.github_id = excluded.github_id;
  if not found then
    raise exception 'Sign in with the GitHub account enrolled in the program' using errcode = '42501';
  end if;

  insert into public.community_applications(user_id, role, name, impact)
  values (applicant, p_role, btrim(p_name), btrim(p_impact))
  on conflict (user_id, role) do nothing;

  return public.get_community_membership();
end;
$$;

create function public.get_community_leaderboard(p_role text, p_offset integer default 0)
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
      from public.community_applications group by user_id
    ), referrals as (
      select referred_by, count(*) as count
      from public.community_members where referred_by is not null
      group by referred_by
    ), points as (
      select m.user_id, m.github_login, m.joined_at, r.roles,
        coalesce(s.merged_prs, 0) as merged_prs,
        coalesce(s.completed_issues, 0) as completed_issues,
        coalesce(f.count, 0) as referrals,
        10::bigint * coalesce(s.merged_prs, 0) + 3::bigint * coalesce(s.completed_issues, 0)
          + 5 * coalesce(f.count, 0) as points
      from public.community_members m
      join roles r on r.user_id = m.user_id
      left join referrals f on f.referred_by = m.user_id
      left join public.community_github_scores s on s.github_id = m.github_id
    ), ranked as (
      select *, row_number() over (order by points desc, joined_at, user_id) as rank from points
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
          'isYou', user_id = auth.uid()
        ) order by rank) from page
      ), '[]'::jsonb)
    )
  );
end;
$$;

create function public.replace_community_github_scores(p_scores jsonb, p_collected_at timestamptz)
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
  insert into public.community_github_scores (github_id, merged_prs, completed_issues)
  select github_id, merged_prs, completed_issues
  from jsonb_to_recordset(p_scores) as s(github_id bigint, merged_prs integer, completed_issues integer);
  return true;
end;
$$;

revoke execute on function public.get_community_membership(),
  public.apply_to_community(text, text, text, text, uuid),
  public.get_community_leaderboard(text, integer),
  public.replace_community_github_scores(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.get_community_membership(),
  public.apply_to_community(text, text, text, text, uuid),
  public.get_community_leaderboard(text, integer) to authenticated;
grant execute on function public.replace_community_github_scores(jsonb, timestamptz) to service_role;
