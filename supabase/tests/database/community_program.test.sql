begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(16);

insert into auth.users (id, email) values
  ('90000000-0000-4000-8000-000000000001', 'community-one@example.test'),
  ('90000000-0000-4000-8000-000000000002', 'community-two@example.test');
insert into auth.identities (provider_id, user_id, identity_data, provider) values
  ('101', '90000000-0000-4000-8000-000000000001', '{"sub":"101","user_name":"community-one"}', 'github'),
  ('102', '90000000-0000-4000-8000-000000000002', '{"sub":"102","user_name":"community-two"}', 'github');

select ok(not has_table_privilege('authenticated', 'public.community_applications', 'SELECT'),
  'application answers cannot be fetched through the authenticated API');
select ok(not has_function_privilege('anon', 'public.get_community_leaderboard(text,integer)', 'EXECUTE'),
  'guest cannot call the leaderboard');
select ok(not has_function_privilege('authenticated', 'public.replace_community_github_scores(jsonb,timestamptz)', 'EXECUTE'),
  'a member cannot publish a GitHub score snapshot');

set local role authenticated;
set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000001';
select is(public.get_community_membership()->>'verifiedGithubLogin', 'community-one',
  'membership resolves the linked provider identity');
select is((public.get_community_leaderboard('all')->>'eligible')::boolean, false,
  'signed-in user must join to see scores');
select throws_ok(
  $$select public.apply_to_community('ambassador','One','community-two','I will run a weekly practice group for beginners.')$$,
  '42501', 'Use your verified GitHub username', 'an applicant cannot impersonate a GitHub account');
select is(public.apply_to_community('ambassador','One','Community-One','I will run a weekly practice group for beginners.')->'roles'->0->>'role',
  'ambassador', 'accepted application immediately grants a badge');
select set_config('community.test_referral', public.get_community_membership()->>'referralCode', true);
select is(public.apply_to_community('ambassador','One','community-one','I will run a weekly practice group for beginners.', current_setting('community.test_referral')::uuid)->>'referralCode',
  current_setting('community.test_referral'), 'resubmission preserves the referral code and cannot self-credit');

set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000002';
select is(public.apply_to_community('contributor','Two','community-two','I will improve library filters and issue reports.', current_setting('community.test_referral')::uuid)->'roles'->0->>'role',
  'contributor', 'the referred member can join the contributor track');
select is(jsonb_array_length(public.apply_to_community('ambassador','Two','community-two','I will onboard more students through my campus club.', current_setting('community.test_referral')::uuid)->'roles'),
  2, 'a second role adds a badge to the same membership');
select is((public.get_community_leaderboard('contributor')->>'total')::integer, 1,
  'the contributor filter includes members with both roles once');
select is((public.get_community_leaderboard('all')->>'total')::integer, 2,
  'both roles share one row per GitHub account');

reset role;
set local role service_role;
select is(public.replace_community_github_scores('[{"github_id":101,"merged_prs":1,"completed_issues":1}]', '2026-12-26T10:00:00Z'),
  true, 'the sync can publish a complete snapshot');
select is(public.replace_community_github_scores('[]', '2026-12-26T09:00:00Z'),
  false, 'an older snapshot cannot overwrite current scores');
reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000001';
select is((public.get_community_leaderboard('all')->'viewer'->>'referrals')::integer, 1,
  'only the first enrollment earns a referral');
select is((public.get_community_leaderboard('all')->'entries'->0->>'points')::integer, 18,
  'merged PRs, completed issues and referrals produce the correct score');
reset role;

select * from finish();
rollback;
