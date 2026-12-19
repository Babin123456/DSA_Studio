begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000141', 'handle-one@example.test'),
  ('00000000-0000-4000-8000-000000000142', 'handle-two@example.test');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-4000-8000-000000000141', 'AdaGitHub', 'Ada'),
  ('00000000-0000-4000-8000-000000000142', null, 'Sam');

set local role anon;
select is(
  (select public_handle from public.resolve_public_profile_route('AdaGitHub')),
  'adagithub',
  'A provider username gets a case-insensitive public handle'
);
select is(
  (select public_handle from public.resolve_public_profile_route('00000000-0000-4000-8000-000000000142')),
  null::text,
  'An account without a username resolves by UUID'
);
select throws_ok(
  $$select public.update_my_public_profile('Unauthenticated', '', 'new-name')$$,
  '42501', null,
  'Only signed-in users can update a profile'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000141';
select lives_ok(
  $$select public.update_my_public_profile('Ada Updated', 'Learning DSA', 'AdaCodes')$$,
  'An owner can rename their handle and edit their profile'
);
select is(
  (select public_handle from public.resolve_public_profile_route('adagithub')),
  'adacodes',
  'The previous handle resolves to the new canonical handle'
);
select is(
  (select public_handle from public.resolve_public_profile_route('00000000-0000-4000-8000-000000000141')),
  'adacodes',
  'The original UUID resolves to the new canonical handle'
);

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000142';
select throws_ok(
  $$select public.update_my_public_profile('Wrong Name', '', 'ADACODES')$$,
  '23505', 'That profile handle is already taken.',
  'Handles are unique across accounts regardless of case'
);
select throws_ok(
  $$select public.update_my_public_profile('Wrong Name', '', 'adagithub')$$,
  '23505', 'That profile handle is already taken.',
  'Previous handles stay reserved for the owner'
);
select throws_ok(
  $$select public.update_my_public_profile('Wrong Name', '', '00000000-0000-4000-8000-000000000141')$$,
  '22023', 'Choose a valid profile handle.',
  'Accounts cannot claim a UUID as a handle'
);
select is(
  (select display_name from public.profiles where id = auth.uid()),
  'Sam',
  'A rejected handle change leaves profile details unchanged'
);
select lives_ok(
  $$select public.update_my_public_profile('Sam', '', 'sam-codes')$$,
  'An account without a provider username can choose a handle'
);

set local role anon;
select is(
  (select profile_id::text from public.resolve_public_profile_route('sam-codes')),
  '00000000-0000-4000-8000-000000000142',
  'Anonymous visitors can resolve the chosen public handle'
);

reset role;
select * from finish();
rollback;
