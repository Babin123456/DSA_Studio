begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(16);

insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-000000000101', 'published-a@example.test'),
    ('00000000-0000-4000-8000-000000000102', 'published-b@example.test');
insert into public.profiles (id) values
    ('00000000-0000-4000-8000-000000000101'),
    ('00000000-0000-4000-8000-000000000102');
insert into public.sheets (id, owner_id, title, draft_content) values
    ('10000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000101',
     'Published title', '{"problemIds":["gfg-bfs"]}');

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000102';
select throws_ok(
    $$select public.publish_sheet_link('10000000-0000-4000-8000-000000000101', now(), repeat('f', 64))$$,
    'P0001', null, 'Another user cannot publish the sheet'
);

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000101';
select lives_ok(
    $$select public.publish_sheet_link('10000000-0000-4000-8000-000000000101', now(),
       encode(sha256(convert_to('first-' || repeat('a', 48), 'UTF8')), 'hex'))$$,
    'An owner can publish a snapshot'
);
update public.sheets set title = 'Private edited title' where id = '10000000-0000-4000-8000-000000000101';

set local role anon;
select is(public.read_shared_sheet('first-' || repeat('a', 48)) ->> 'title', 'Published title', 'A bearer sees only the published version');
select is(public.read_shared_sheet('first-' || repeat('b', 48)), null::jsonb, 'A different token cannot resolve the sheet');
select is(public.read_shared_sheet(encode(sha256(convert_to('first-' || repeat('a', 48), 'UTF8')), 'hex')), null::jsonb, 'A stored hash does not resolve the sheet');
select throws_ok($$select id from public.sheets$$, '42501', null, 'Anon cannot list sheets');

set local role authenticated;
select lives_ok(
    $$select public.publish_sheet_link('10000000-0000-4000-8000-000000000101', now(),
       encode(sha256(convert_to('second-' || repeat('b', 48), 'UTF8')), 'hex'))$$,
    'The owner can rotate the link'
);
set local role anon;
select is(public.read_shared_sheet('first-' || repeat('a', 48)), null::jsonb, 'Rotation invalidates the previous link');
select is(public.read_shared_sheet('second-' || repeat('b', 48)) ->> 'title', 'Private edited title', 'The new link sees the latest published draft');

set local role authenticated;
select public.revoke_sheet_link('10000000-0000-4000-8000-000000000101', now());
set local role anon;
select is(public.read_shared_sheet('second-' || repeat('b', 48)), null::jsonb, 'Revocation invalidates the published link');

-- Deleting a sheet removes its links, and only its owner can delete it.
set local role authenticated;
select public.publish_sheet_link('10000000-0000-4000-8000-000000000101', now(),
    encode(sha256(convert_to('third-' || repeat('c', 48), 'UTF8')), 'hex'));
insert into public.sheets (id, owner_id, title) values
    ('10000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000101', 'Unpublished');

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000102';
with deleted as (
    delete from public.sheets where id = '10000000-0000-4000-8000-000000000101' returning id
)
select is((select count(*) from deleted), 0::bigint, 'Another user cannot delete a published sheet');
set local role anon;
select is(public.read_shared_sheet('third-' || repeat('c', 48)) ->> 'title', 'Private edited title', 'A rejected deletion leaves the link working');

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000101';
with deleted as (
    delete from public.sheets where id = '10000000-0000-4000-8000-000000000102' returning id
)
select is((select count(*) from deleted), 1::bigint, 'The owner can delete a draft');
with deleted as (
    delete from public.sheets where id = '10000000-0000-4000-8000-000000000101' returning id
)
select is((select count(*) from deleted), 1::bigint, 'The owner can delete a published sheet');
set local role anon;
select is(public.read_shared_sheet('third-' || repeat('c', 48)), null::jsonb, 'Deleting a sheet invalidates its link');
reset role;
select is(
    (select count(*) from public.sheet_share_links where sheet_id = '10000000-0000-4000-8000-000000000101'),
    0::bigint, 'Deleting a sheet removes its stored links'
);
select * from finish();
rollback;
