begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(5);

insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-000000000121', 'card-owner@example.test'),
    ('00000000-0000-4000-8000-000000000122', 'card-follower@example.test');
insert into public.profiles (id, username, display_name) values
    ('00000000-0000-4000-8000-000000000121', 'myuserid', 'Card Owner'),
    ('00000000-0000-4000-8000-000000000122', 'follower', 'Follower');
insert into public.studio_cards (owner_id, slug, published, snapshot) values
    (
        '00000000-0000-4000-8000-000000000121',
        '10000000-0000-4000-8000-000000000121',
        true,
        '{"name":"Card Owner","stats":{"solved":12},"links":[]}'
    ),
    (
        '00000000-0000-4000-8000-000000000122',
        '10000000-0000-4000-8000-000000000122',
        false,
        '{"name":"Private Card","stats":{"solved":0},"links":[]}'
    );

set local role anon;
select is(
    (select slug::text from public.read_studio_card_by_identifier('myuserid')),
    '10000000-0000-4000-8000-000000000121',
    'A published card resolves by profile username'
);
select is(
    (select slug::text from public.read_studio_card_by_identifier('10000000-0000-4000-8000-000000000121')),
    '10000000-0000-4000-8000-000000000121',
    'Existing UUID links still resolve'
);
select is(
    (select count(*) from public.read_studio_card_by_identifier('follower')),
    0::bigint,
    'Private cards do not resolve by username'
);
select throws_ok(
    $$select * from public.studio_cards$$,
    '42501', null,
    'Anonymous visitors cannot list cards'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000122';
insert into public.studio_follows (target)
values ('10000000-0000-4000-8000-000000000121');
select is(
    (select username from public.followed_studio_cards()
     where slug='10000000-0000-4000-8000-000000000121'),
    'myuserid',
    'Following links include the published profile username'
);

reset role;
select * from finish();
rollback;
