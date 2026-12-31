begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(39);

-- Fixture: follower 1 has a profile; card owners 2 (published) and 4 (private)
-- have no profile row; card owner 3 has a profile; follower 5 has no profile
-- row; owner 7 has a profile and was intentionally unfollowed after the copy.
insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-4000-8000-000000000151', 'legacy-follower@example.test', '{}'::jsonb),
    (
        '00000000-0000-4000-8000-000000000152',
        'legacy-owner-no-profile@example.test',
        '{"user_name":"skippedowner","full_name":"Skipped Owner","avatar_url":"https://example.test/skipped.png"}'::jsonb
    ),
    ('00000000-0000-4000-8000-000000000153', 'legacy-owner-profile@example.test', '{}'::jsonb),
    (
        '00000000-0000-4000-8000-000000000154',
        'legacy-private-owner@example.test',
        '{"preferred_username":"privateowner","name":"Private Owner","picture":"https://example.test/private.png"}'::jsonb
    ),
    ('00000000-0000-4000-8000-000000000155', 'legacy-follower-no-profile@example.test', '{}'::jsonb),
    ('00000000-0000-4000-8000-000000000156', 'unrelated-account@example.test', '{}'::jsonb),
    ('00000000-0000-4000-8000-000000000157', 'legacy-owner-unfollowed@example.test', '{}'::jsonb);

-- Collision and fallback fixtures. Follower 8 has a profile and follows card
-- owners 9-13, none of whom has a profile yet: owners 9 and 10 share the
-- metadata username "dupowner", owner 11 has "CaseOwner" while existing profile
-- 14 already uses "caseowner", and owners 12 and 13 have a blank "user_name"
-- with a usable "preferred_username".
insert into auth.users (id, email, raw_user_meta_data) values
    ('00000000-0000-4000-8000-000000000258', 'collision-follower@example.test', '{}'::jsonb),
    ('00000000-0000-4000-8000-000000000259', 'duplicate-owner-one@example.test', '{"user_name":"dupowner"}'::jsonb),
    (
        '00000000-0000-4000-8000-000000000260',
        'duplicate-owner-two@example.test',
        '{"preferred_username":"dupowner"}'::jsonb
    ),
    ('00000000-0000-4000-8000-000000000261', 'case-owner@example.test', '{"user_name":"CaseOwner"}'::jsonb),
    ('00000000-0000-4000-8000-000000000262', 'existing-case-owner@example.test', '{}'::jsonb),
    (
        '00000000-0000-4000-8000-000000000263',
        'blank-username-owner@example.test',
        '{"user_name":"   ","preferred_username":"blankfallback"}'::jsonb
    ),
    (
        '00000000-0000-4000-8000-000000000264',
        'blank-duplicate-owner@example.test',
        '{"user_name":"","preferred_username":"dupowner"}'::jsonb
    );

insert into public.profiles (id, username, display_name) values
    ('00000000-0000-4000-8000-000000000258', 'collisionfollower', 'Collision Follower'),
    ('00000000-0000-4000-8000-000000000262', 'caseowner', 'Existing Case Owner');

-- Owner 15 has the metadata username "caseowner", exactly matching existing
-- profile 14, so the backfilled profile must leave its username null.
insert into auth.users (id, email, raw_user_meta_data) values
    (
        '00000000-0000-4000-8000-000000000265',
        'exact-collision-owner@example.test',
        '{"user_name":"caseowner","full_name":"Exact Collision Owner"}'::jsonb
    );

insert into public.studio_cards (owner_id, slug, published, snapshot) values
    ('00000000-0000-4000-8000-000000000265', '10000000-0000-4000-8000-000000000265', true, '{}');

insert into public.studio_follows (follower, target) values
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000265');

insert into public.studio_cards (owner_id, slug, published, snapshot) values
    ('00000000-0000-4000-8000-000000000259', '10000000-0000-4000-8000-000000000259', true, '{}'),
    ('00000000-0000-4000-8000-000000000260', '10000000-0000-4000-8000-000000000260', true, '{}'),
    ('00000000-0000-4000-8000-000000000261', '10000000-0000-4000-8000-000000000261', true, '{}'),
    ('00000000-0000-4000-8000-000000000263', '10000000-0000-4000-8000-000000000263', true, '{}'),
    ('00000000-0000-4000-8000-000000000264', '10000000-0000-4000-8000-000000000264', true, '{}');

insert into public.studio_follows (follower, target) values
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000259'),
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000260'),
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000261'),
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000263'),
    ('00000000-0000-4000-8000-000000000258', '10000000-0000-4000-8000-000000000264');

insert into public.profiles (id, username, display_name) values
    ('00000000-0000-4000-8000-000000000151', 'legacyfollower', 'Legacy Follower'),
    ('00000000-0000-4000-8000-000000000153', 'legacyowner', 'Legacy Owner'),
    ('00000000-0000-4000-8000-000000000157', 'unfollowedowner', 'Unfollowed Owner');

insert into public.studio_cards (owner_id, slug, published, snapshot) values
    ('00000000-0000-4000-8000-000000000152', '10000000-0000-4000-8000-000000000152', true, '{}'),
    ('00000000-0000-4000-8000-000000000153', '10000000-0000-4000-8000-000000000153', true, '{}'),
    ('00000000-0000-4000-8000-000000000154', '10000000-0000-4000-8000-000000000154', false, '{}'),
    ('00000000-0000-4000-8000-000000000157', '10000000-0000-4000-8000-000000000157', true, '{}');

insert into public.studio_follows (follower, target) values
    ('00000000-0000-4000-8000-000000000151', '10000000-0000-4000-8000-000000000152'),
    ('00000000-0000-4000-8000-000000000151', '10000000-0000-4000-8000-000000000153'),
    ('00000000-0000-4000-8000-000000000151', '10000000-0000-4000-8000-000000000154'),
    ('00000000-0000-4000-8000-000000000155', '10000000-0000-4000-8000-000000000153'),
    ('00000000-0000-4000-8000-000000000151', '10000000-0000-4000-8000-000000000157');

-- Reproduce the state left behind by the original copy: only follows whose
-- target owner already had a profile row reached profile_follows.
insert into public.profile_follows (follower, target)
select f.follower, p.id
from public.studio_follows f
join public.studio_cards c on c.slug = f.target
join public.profiles p on p.id = c.owner_id;

-- An intentional unfollow after the original migration deletes only the
-- profile edge. The legacy studio_follows row remains.
delete from public.profile_follows
where follower = '00000000-0000-4000-8000-000000000151'
  and target = '00000000-0000-4000-8000-000000000157';

select is(
    (
        select count(*)
        from public.studio_follows f
        where f.follower::text like '00000000-0000-4000-8000-00000000015%'
    ),
    5::bigint,
    'The fixture has five legacy subscriptions'
);
select is(
    (
        select count(*)
        from public.profile_follows
        where follower::text like '00000000-0000-4000-8000-00000000015%'
    ),
    2::bigint,
    'The original copy keeps follows whose card owner already had a profile'
);
select ok(
    not exists (
        select from public.profiles
        where id = '00000000-0000-4000-8000-000000000152'
    ),
    'A followed published-card owner can still lack a profile before the repair'
);
select ok(
    not exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000151'
          and target = '00000000-0000-4000-8000-000000000157'
    ),
    'An intentional unfollow is absent from profile_follows before the repair'
);

-- Apply the actual repair migration, then apply it a second time.
-- supabase test db runs pg_prove in a container that only has the tests
-- directory, so the migration file cannot be included with \ir. The CLI
-- records each applied migration's SQL in
-- supabase_migrations.schema_migrations, so rerun that recorded SQL instead.
create function pg_temp.rerun_legacy_profile_follow_repair() returns void
language plpgsql as $rerun$
declare
    recorded text[];
    statement text;
begin
    select m.statements into recorded
    from supabase_migrations.schema_migrations m
    where m.name = 'restore_legacy_profile_follows';

    if recorded is null or cardinality(recorded) = 0 then
        raise exception 'The recorded legacy profile follow repair migration was not found';
    end if;

    foreach statement in array recorded loop
        execute statement;
    end loop;
end
$rerun$;

select pg_temp.rerun_legacy_profile_follow_repair();
select pg_temp.rerun_legacy_profile_follow_repair();

select ok(
    exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000151'
          and target = '00000000-0000-4000-8000-000000000152'
    ),
    'A demonstrably skipped follow of a published card is restored'
);
select ok(
    not exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000151'
          and target = '00000000-0000-4000-8000-000000000154'
    ),
    'A skipped follow of a private-only card owner is left unrestored'
);
select ok(
    exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000151'
          and target = '00000000-0000-4000-8000-000000000153'
    ),
    'A follow copied by the original migration stays in place'
);
select ok(
    not exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000151'
          and target = '00000000-0000-4000-8000-000000000157'
    ),
    'An intentional unfollow stays removed after the repair'
);
select is(
    (
        select count(*)
        from public.profile_follows
        where follower::text like '00000000-0000-4000-8000-00000000015%'
    ),
    3::bigint,
    'Running the repair twice restores skipped follows without duplicating rows'
);
select is(
    (
        select username || ',' || display_name || ',' || avatar_url
        from public.profiles
        where id = '00000000-0000-4000-8000-000000000152'
    ),
    'skippedowner,Skipped Owner,https://example.test/skipped.png',
    'A backfilled owner profile copies login metadata instead of an id-only row'
);
select is(
    (select count(*) from public.profiles where id = '00000000-0000-4000-8000-000000000154'),
    0::bigint,
    'A private-only legacy card owner does not receive a public profile'
);
select is(
    (select count(*) from public.profile_handles where profile_id = '00000000-0000-4000-8000-000000000154'),
    0::bigint,
    'A private-only legacy card owner does not receive a public handle'
);
select is(
    (select display_name from public.profiles where id = '00000000-0000-4000-8000-000000000153'),
    'Legacy Owner',
    'Existing profile rows are left unchanged'
);
select is(
    (select count(*) from public.profiles where id = '00000000-0000-4000-8000-000000000155'),
    0::bigint,
    'A legacy follower without a profile does not receive a public profile'
);
select is(
    (select count(*) from public.profiles where id = '00000000-0000-4000-8000-000000000156'),
    0::bigint,
    'Accounts unrelated to skipped follows do not get a profile row'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000151';
select is(
    (select count(*) from public.followed_profiles()
     where profile_id in (
        '00000000-0000-4000-8000-000000000152',
        '00000000-0000-4000-8000-000000000153',
        '00000000-0000-4000-8000-000000000154')),
    2::bigint,
    'The follower sees restored and previously copied profiles in followed_profiles()'
);
select ok(
    not exists (
        select from public.followed_profiles()
        where profile_id = '00000000-0000-4000-8000-000000000157'
    ),
    'The follower does not see the intentionally unfollowed profile'
);

reset role;

select is(
    (select count(*) from public.profile_follows where follower = '00000000-0000-4000-8000-000000000258'),
    6::bigint,
    'Skipped follows of owners with colliding, exactly colliding, or blank metadata usernames are restored'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000259'),
    null::text,
    'A skipped owner whose username is also claimed by another skipped owner gets a null username'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000260'),
    null::text,
    'The other skipped owner sharing that username also gets a null username'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000264'),
    null::text,
    'A blank user_name falls back to preferred_username before the duplicate check'
);
select is(
    (select count(*) from public.profiles where username = 'dupowner'),
    0::bigint,
    'No profile receives a username claimed by more than one skipped owner'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000261'),
    'CaseOwner',
    'A skipped owner whose username differs from an existing profile only by case keeps that username'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000262'),
    'caseowner',
    'The existing profile with the lowercase username is left unchanged'
);
select is(
    (select count(*) from public.profile_handles where profile_id = '00000000-0000-4000-8000-000000000261'),
    0::bigint,
    'The case-only collision does not take the public handle of the existing profile'
);
select is(
    (
        select username || ',' || display_name
        from public.profiles
        where id = '00000000-0000-4000-8000-000000000263'
    ),
    'blankfallback,blankfallback',
    'A blank user_name falls back to preferred_username for the username and display name'
);

select ok(
    exists (
        select from public.profile_follows
        where follower = '00000000-0000-4000-8000-000000000258'
          and target = '00000000-0000-4000-8000-000000000265'
    ),
    'A skipped follow of an owner whose username exactly matches an existing profile is restored'
);
select ok(
    exists (
        select from public.profiles
        where id = '00000000-0000-4000-8000-000000000265'
          and username is null
    ),
    'A skipped owner whose username exactly matches an existing profile gets a null username'
);
select is(
    (select username from public.profiles where id = '00000000-0000-4000-8000-000000000262'),
    'caseowner',
    'The existing profile keeps its username after an exact collision'
);

-- Signed-out visibility: the anonymous profile route and the public card
-- reader must not expose a private-only legacy owner, while a backfilled
-- published-card owner stays reachable.
reset role;
set local role anon;

select is(
    (select count(*) from public.resolve_public_profile_route('00000000-0000-4000-8000-000000000154')),
    0::bigint,
    'Anonymous visitors cannot resolve a private-only legacy owner by UUID'
);
select is(
    (select count(*) from public.resolve_public_profile_route('privateowner')),
    0::bigint,
    'Anonymous visitors cannot resolve a private-only legacy owner by username'
);
select is(
    (select count(*) from public.resolve_public_profile_route('10000000-0000-4000-8000-000000000154')),
    0::bigint,
    'Anonymous visitors cannot resolve a private-only legacy owner by card slug'
);
select is(
    (select count(*) from public.read_profile_page('00000000-0000-4000-8000-000000000154')),
    0::bigint,
    'Anonymous visitors cannot read the profile page of a private-only legacy owner'
);
select is(
    (select count(*) from public.read_studio_card('10000000-0000-4000-8000-000000000154')),
    0::bigint,
    'Anonymous visitors cannot read the private legacy card'
);
select is(
    (select count(*) from public.read_studio_card_by_identifier('10000000-0000-4000-8000-000000000154')),
    0::bigint,
    'Anonymous visitors cannot read the private legacy card by identifier'
);
select is(
    (select profile_id from public.resolve_public_profile_route('00000000-0000-4000-8000-000000000152')),
    '00000000-0000-4000-8000-000000000152'::uuid,
    'Anonymous visitors can resolve a backfilled published-card owner by UUID'
);
select is(
    (select profile_id from public.resolve_public_profile_route('skippedowner')),
    '00000000-0000-4000-8000-000000000152'::uuid,
    'Anonymous visitors can resolve a backfilled published-card owner by username'
);
select is(
    (select display_name from public.read_profile_page('00000000-0000-4000-8000-000000000152')),
    'Skipped Owner',
    'Anonymous visitors can read the profile page of a backfilled published-card owner'
);
select is(
    (select slug::text from public.read_studio_card_by_identifier('10000000-0000-4000-8000-000000000152')),
    '10000000-0000-4000-8000-000000000152',
    'Anonymous visitors can read the published legacy card'
);

reset role;

select * from finish();
rollback;
