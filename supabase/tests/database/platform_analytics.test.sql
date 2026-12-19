begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(13);

select is(public.upsert_github_telemetry('example/dsa', '2026-12-19T06:00Z', '[
  {"dataset":"github_traffic_views","rows":[{"day":"2026-12-05","count":9,"uniques":4}]},
  {"dataset":"github_stargazers","rows":[{"id":"1","login":"alice","source_at":"2026-12-05T00:00Z"}]},
  {"dataset":"github_forks","rows":[{"id":"2","login":"bob","source_at":"2026-12-05T00:00Z"}]}
]'), 3, 'GitHub traffic and membership are stored');
select is(public.upsert_github_telemetry('example/dsa', '2026-12-19T06:30Z', '[
  {"dataset":"github_traffic_views","rows":[{"day":"2026-12-19","count":5,"uniques":3}]},
  {"dataset":"github_stargazers","rows":[]},
  {"dataset":"github_forks","rows":[]}
]'), 3, 'A newer complete snapshot replaces membership and adds traffic');
select is(public.upsert_github_telemetry('example/dsa', '2026-12-19T06:00Z', '[
  {"dataset":"github_stargazers","rows":[{"id":"1","login":"alice","source_at":"2026-12-05T00:00Z"}]}
]'), 0, 'Outdated syncs do not create phantom changes');
select is((select sum(count) from public.github_traffic_daily where repository = 'example/dsa'),
    14::numeric, 'A rolling window leaves older days in storage');
select results_eq(
    $$select kind, login from public.github_engagement_events
      where repository = 'example/dsa' and action = 'removed' order by kind$$,
    $$values ('fork'::text, 'bob'::text), ('star'::text, 'alice'::text)$$,
    'Removals include the last observed actor'
);

select ok(public.record_github_webhook_event('00000000-0000-4000-8000-000000000010',
    'example/dsa', 'star', '1', 'alice', 'deleted', null), 'A star deletion delivery is recorded');
select ok(not public.record_github_webhook_event('00000000-0000-4000-8000-000000000010',
    'example/dsa', 'star', '1', 'alice', 'deleted', null), 'GitHub redelivery is idempotent');
select ok(
    not has_table_privilege('anon', 'public.github_engagement_events', 'SELECT') and
    not has_table_privilege('authenticated', 'public.site_signup_daily', 'SELECT'),
    'Engagement identities and signup metrics are private'
);

insert into auth.users (id, email, created_at) values
    ('00000000-0000-4000-8000-000000000021', 'owner-telemetry@example.test', now() - interval '7 days'),
    ('00000000-0000-4000-8000-000000000022', 'existing-telemetry@example.test', now() - interval '2 days'),
    ('00000000-0000-4000-8000-000000000023', 'new-telemetry@example.test', now());
insert into public.referral_links (code, owner_id) values
    ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000021');
insert into public.referral_visits (code, browser_id, visited_at) values
    ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000042', now() - interval '1 day');

select ok(public.record_referral_visit('00000000-0000-4000-8000-000000000031',
    '00000000-0000-4000-8000-000000000042'), 'Repeated opens accept the existing browser visit');
select ok(not public.record_referred_signup('00000000-0000-4000-8000-000000000031',
    '00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000022'),
    'Existing users signing in are excluded');
select ok(public.record_referred_signup('00000000-0000-4000-8000-000000000031',
    '00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000023'),
    'A new user can be attributed to a recorded referral');
select ok(not public.record_referred_signup('00000000-0000-4000-8000-000000000031',
    '00000000-0000-4000-8000-000000000042', '00000000-0000-4000-8000-000000000023'),
    'A second callback does not count a second signup');
select results_eq(
    $$select unique_browsers, signups from public.referral_analytics
      where code = '00000000-0000-4000-8000-000000000031'$$,
    $$values (1::bigint, 1::bigint)$$,
    'A referral reports one unique browser and one new signup'
);

select * from finish();
rollback;
