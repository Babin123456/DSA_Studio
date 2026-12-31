begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);

insert into auth.users (id, email) values
  ('90000000-0000-4000-8000-000000000011', 'historical-ambassador@example.test'),
  ('90000000-0000-4000-8000-000000000012', 'historical-contributor@example.test'),
  ('90000000-0000-4000-8000-000000000013', 'historical-reused-name@example.test');
insert into auth.identities (provider_id, user_id, identity_data, provider) values
  ('201', '90000000-0000-4000-8000-000000000011', '{"sub":"201","user_name":"current-ambassador"}', 'github'),
  ('202', '90000000-0000-4000-8000-000000000012', '{"sub":"202","user_name":"renamed-contributor"}', 'github'),
  ('203', '90000000-0000-4000-8000-000000000013', '{"sub":"203","user_name":"previous-handle"}', 'github');

insert into public.profiles (id, username)
values ('90000000-0000-4000-8000-000000000012', 'historical-studio-profile');

select ok(not has_table_privilege('anon', 'public.community_public_scores', 'SELECT'),
  'the view containing Studio user IDs is private');
select ok(not has_function_privilege('anon', 'public.claim_community_contributor()', 'EXECUTE'),
  'only an authenticated user can claim a profile');
set local role service_role;
select is(public.replace_community_github_scores(
  '[{"github_id":202,"github_login":"previous-handle","merged_prs":2,"completed_issues":1},
    {"github_id":204,"github_login":"never-signed-in","merged_prs":1,"completed_issues":0},
    {"github_id":181569773,"github_login":"renamed-maintainer","merged_prs":100,"completed_issues":0}]',
  '2026-12-26T10:00:00Z'
), true, 'the backfill can store historical scores and public usernames');
reset role;
select is((select count(*) from public.community_members), 0::bigint,
  'backfilling scores does not provision Studio memberships');

set local role anon;
select is(public.get_community_leaderboard('contributor')->'entries'->0->>'githubLogin',
  'previous-handle', 'guests can read ranked public GitHub handles');
select is(public.get_community_leaderboard('contributor')->'entries'->0->>'githubId',
  '202', 'rankings use the stable public GitHub ID for the avatar and badge');
select is(public.get_community_leaderboard('all')->'entries'->0->>'rank',
  '1', 'the highest-ranked participant takes first place');
select is(public.get_community_leaderboard('all')->>'total',
  '2', 'the maintainer is excluded from the total regardless of GitHub login');
select is(public.get_community_leaderboard('contributor', 1)->'entries'->0->>'githubId',
  '204', 'pagination counts only ranked contributors');
select is(public.get_community_public_profile(null, 181569773)->>'points', '1000',
  'public badges retain the maintainer contribution score');
select is(public.get_community_public_profile(null, 202)->'roles'->>0, 'contributor',
  'the public badge is verifiable before the historical member signs in');
select is(public.get_community_public_profile(null, 202)->>'profileSlug', null::text,
  'an unclaimed GitHub identity is not associated with a Studio profile');
select is(public.get_community_leaderboard('contributor')->>'viewer', null::text,
  'there is no personalized score for a guest');
select ok(not has_table_privilege('anon', 'public.community_applications', 'SELECT'),
  'public rankings do not grant access to application data');
reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000011';
select is(public.apply_to_community('ambassador', 'Ambassador', 'current-ambassador',
  'I will help learners in my community organize practice sessions.')->'roles'->0->>'role',
  'ambassador', 'new ambassadors can still apply');
select set_config('community.test_historical_referral', public.get_community_membership()->>'referralCode', true);
select is((public.get_community_leaderboard('contributor')->>'total')::integer, 2,
  'both historical contributors are ranked before claiming');
select is((public.get_community_leaderboard('contributor')->'entries'->0->>'points')::integer, 23,
  'historical PRs and issues already count toward points');
select is((public.get_community_leaderboard('contributor')->'entries'->0->>'isYou')::boolean, false,
  'an unclaimed row is never marked as the viewer');

set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000013';
select is(public.claim_community_contributor()->>'referralCode', null::text,
  'a different GitHub ID cannot claim a past owner’s username');

set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000012';
select is(public.claim_community_contributor(current_setting('community.test_historical_referral')::uuid)->'roles'->0->>'role',
  'contributor', 'matching the stable GitHub ID grants a badge even after a rename');
select is(public.get_community_membership()->>'verifiedGithubLogin', 'renamed-contributor',
  'the claimed profile has the current verified login');
select ok(public.get_community_membership()->>'referralCode' is not null,
  'claiming creates the same personal referral link as an application');
select is(public.claim_community_contributor()->>'referralCode', public.get_community_membership()->>'referralCode',
  'repeat claims return the same referral link');
select is((public.get_community_leaderboard('contributor')->>'total')::integer, 2,
  'claiming does not add a duplicate row');
select is((public.get_community_leaderboard('contributor')->'viewer'->>'points')::integer, 23,
  'the contributor sees their historical points immediately');

set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000011';
select is((public.get_community_leaderboard('all')->'viewer'->>'points')::integer, 5,
  'claiming through an invite credits the sponsor exactly once');

reset role;
set local role service_role;
select is(public.replace_community_github_scores(
  '[{"github_id":202,"github_login":"renamed-contributor","merged_prs":1,"completed_issues":0}]',
  '2026-12-26T10:30:00Z'
), true, 'a newer complete snapshot replaces the historical snapshot');
reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = '90000000-0000-4000-8000-000000000012';
select is((public.get_community_leaderboard('contributor')->>'total')::integer, 1,
  'the newer snapshot removes absent unclaimed contributors');
select is((public.get_community_leaderboard('all')->'viewer'->>'points')::integer, 10,
  'the claimed account keeps its badge and shows the updated score');

reset role;
set local role anon;
select is(public.get_community_public_profile('90000000-0000-4000-8000-000000000012', null),
  public.get_community_public_profile(null, 202),
  'Studio profiles and public badge links return the same contribution totals');
select is(public.get_community_public_profile(null, 202)->>'profileSlug',
  'historical-studio-profile', 'a claimed badge links to the current Studio profile handle');
select ok(not (public.get_community_public_profile(null, 202) ?| array['referralCode', 'userId', 'name', 'impact']),
  'public badge records do not expose account IDs, application fields, or referral codes');

reset role;
select * from finish();
rollback;
