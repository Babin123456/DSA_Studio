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

  -- The Data API requires a WHERE clause on DELETE. Every stored ID is positive.
  delete from public.community_github_scores where github_id > 0;
  insert into public.community_github_scores (github_id, github_login, merged_prs, completed_issues)
  select github_id, github_login, merged_prs, completed_issues
  from jsonb_to_recordset(p_scores) as s(github_id bigint, github_login text, merged_prs integer, completed_issues integer);
  return true;
end;
$$;

create function public.claim_community_contributor(p_referral uuid)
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
    raise exception 'Sign in to view your program membership' using errcode = '42501';
  end if;

  select github_id, github_login into verified_id, verified_login
  from public.community_verified_github_identity();

  if exists (
    select 1 from public.community_github_scores
    where github_id = verified_id and (merged_prs > 0 or completed_issues > 0)
  ) then
    select user_id into sponsor from public.community_members
    where referral_code = p_referral and user_id <> applicant;

    insert into public.community_members (user_id, github_id, github_login, contributor_earned_at, referred_by)
    values (applicant, verified_id, verified_login, now(), sponsor)
    on conflict do nothing;

    update public.community_members
    set contributor_earned_at = coalesce(contributor_earned_at, now()), github_login = verified_login
    where user_id = applicant and github_id = verified_id
      and (contributor_earned_at is null or github_login is distinct from verified_login);
  end if;

  return public.get_community_membership();
end;
$$;
revoke execute on function public.claim_community_contributor(uuid) from public, anon, authenticated;
grant execute on function public.claim_community_contributor(uuid) to authenticated;

-- Older clients can continue to claim without a referral.
create or replace function public.claim_community_contributor()
returns jsonb
language sql security definer set search_path = ''
as $$
  select public.claim_community_contributor(null::uuid);
$$;

create or replace function public.apply_to_community(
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

  select github_id, github_login into verified_id, verified_login
  from public.community_verified_github_identity();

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
