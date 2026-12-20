begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(25);

insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-000000000131', 'public-profile-a@example.test'),
    ('00000000-0000-4000-8000-000000000132', 'public-profile-b@example.test');
insert into public.profiles (id, username, display_name) values
    ('00000000-0000-4000-8000-000000000131', 'myuserid', 'Public User'),
    ('00000000-0000-4000-8000-000000000132', 'cardowner', 'Card Owner');
insert into public.user_progress (
    user_id, problem_id, completed, notes, completed_at
) values
    (
        '00000000-0000-4000-8000-000000000131',
        'arrays-problem-one',
        true,
        'private note',
        ((now() at time zone 'UTC')::date - 1)::timestamp at time zone 'UTC'
    ),
    (
        '00000000-0000-4000-8000-000000000131',
        'arrays-problem-two',
        true,
        '',
        (now() at time zone 'UTC')::date::timestamp at time zone 'UTC'
    ),
    (
        '00000000-0000-4000-8000-000000000131',
        'arrays-problem-three',
        false,
        'another private note',
        null
    );
insert into public.studio_cards (owner_id, slug, published, snapshot) values
    (
        '00000000-0000-4000-8000-000000000132',
        '10000000-0000-4000-8000-000000000132',
        true,
        '{"name":"Card Owner","tagline":"","photo":"","palette":"Studio","links":[],"stats":{"solved":0,"total":1,"currentStreak":0,"longestStreak":0,"activeDays":0}}'
    );

set local role anon;
select is(
    (select activity ->> (now() at time zone 'UTC')::date::text
     from public.read_profile_page('myuserid')),
    '1',
    'Visitors can read daily activity without a published card or session'
);
select is(
    (select profile_id::text from public.read_public_profile_by_identifier('myuserid')),
    '00000000-0000-4000-8000-000000000131',
    'A profile resolves by username before a card exists'
);
select is(
    (select profile_id::text from public.read_public_profile_by_identifier('00000000-0000-4000-8000-000000000131')),
    '00000000-0000-4000-8000-000000000131',
    'A profile resolves by its UUID'
);
select is(
    (select profile_id::text from public.read_public_profile_by_identifier('10000000-0000-4000-8000-000000000132')),
    '00000000-0000-4000-8000-000000000132',
    'Existing published card UUID links still resolve'
);
select is(
    (select snapshot from public.read_public_profile_by_identifier('myuserid')),
    null::jsonb,
    'A profile URL does not require a published card'
);
select is(
    (select solved from public.read_public_profile_by_identifier('myuserid')),
    2::bigint,
    'Public solved totals count completed problems only'
);
select is(
    (select active_days from public.read_public_profile_by_identifier('myuserid')),
    2::bigint,
    'Public active days count completed dates'
);
select is(
    (select current_streak from public.read_public_profile_by_identifier('myuserid')),
    2::bigint,
    'The public current streak is aggregated'
);
select is(
    (select longest_streak from public.read_public_profile_by_identifier('myuserid')),
    2::bigint,
    'The public longest streak is aggregated'
);
select is(
    (select to_jsonb(p)->>'notes'
     from public.read_public_profile_by_identifier('myuserid') as p),
    null::text,
    'Progress notes are not returned'
);
select throws_ok(
    $$select * from public.user_progress$$,
    '42501', null,
    'Anonymous visitors cannot read individual progress rows'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000131';
insert into public.studio_follows (target)
values ('10000000-0000-4000-8000-000000000132');
select is(
    (select owner_id::text from public.followed_studio_cards()
     where slug='10000000-0000-4000-8000-000000000132'),
    '00000000-0000-4000-8000-000000000132',
    'Followed cards return the owner ID for canonical profile links'
);

select is(
    (select activity ->> (now() at time zone 'UTC')::date::text
     from public.read_profile_page('myuserid')),
    '1',
    'The activity calendar exposes a daily total'
);
select is(
    (select to_jsonb(p)->>'problem_id' from public.read_profile_page('myuserid') p),
    null::text,
    'The activity calendar does not expose individual problem IDs'
);

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000132';
insert into public.profile_follows (target) values ('00000000-0000-4000-8000-000000000131');
select is(
    (select username from public.followed_profiles()),
    'myuserid',
    'Profiles without a published card appear in the following list'
);
select ok(
    (select following from public.read_profile_page('myuserid')),
    'The signed-in visitor sees their follow state'
);
select is(
    (select followers from public.read_profile_page('myuserid')),
    1::bigint,
    'The public follower count includes follows of profiles without cards'
);
select throws_ok(
    $$insert into public.profile_follows (target) values ('00000000-0000-4000-8000-000000000132')$$,
    '23514', null,
    'Users cannot follow themselves'
);
delete from public.profile_follows where target = '00000000-0000-4000-8000-000000000131';
select is(
    (select followers from public.read_profile_page('myuserid')),
    0::bigint,
    'Unfollowing removes the relationship and updates the public count'
);

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000131';
insert into public.profile_follows (target) values ('00000000-0000-4000-8000-000000000132');

set local role anon;
set local "request.jwt.claim.sub" = '';
select is(
    public.count_public_profile_following('00000000-0000-4000-8000-000000000131'),
    1::bigint,
    'Guests can see how many profiles someone follows'
);
select is(
    (select username from public.read_public_profile_connections(
        '00000000-0000-4000-8000-000000000131', 'following')),
    'cardowner',
    'Guests can find followed usernames'
);
select is(
    (select username from public.read_public_profile_connections(
        '00000000-0000-4000-8000-000000000132', 'followers')),
    'myuserid',
    'Guests can find followers even when they have no published card'
);
select is_empty(
    $$select * from public.read_public_profile_connections(
        '00000000-0000-4000-8000-000000000131', 'following',
        '00000000-0000-4000-8000-000000000132')$$,
    'The cursor excludes profiles already listed'
);
select is(
    (select to_jsonb(c) from public.read_public_profile_connections(
        '00000000-0000-4000-8000-000000000132', 'followers') c),
    '{"profile_id":"00000000-0000-4000-8000-000000000131","username":"myuserid","display_name":"Public User"}'::jsonb,
    'The list exposes only public profile fields'
);
select throws_ok(
    $$insert into public.profile_follows (target) values ('00000000-0000-4000-8000-000000000132')$$,
    '42501', null,
    'Guests cannot follow without signing in'
);

reset role;
select * from finish();
rollback;
