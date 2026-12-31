begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-000000000201', 'copy-a@example.test'),
    ('00000000-0000-4000-8000-000000000202', 'copy-b@example.test');
insert into public.profiles (id) values
    ('00000000-0000-4000-8000-000000000201'),
    ('00000000-0000-4000-8000-000000000202');
insert into public.sheets (id, owner_id, title, draft_content) values
    ('10000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000201',
     'Source', '{"problemIds":["gfg-bfs","gfg-dfs"]}');

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000201';
select public.publish_sheet_link('10000000-0000-4000-8000-000000000201', now(),
    encode(sha256(convert_to('copy-' || repeat('a', 48), 'UTF8')), 'hex'));

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000202';
select lives_ok(
    $$insert into public.sheets (id, owner_id, title, draft_content, copied_from_hash)
      select '10000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000202',
             content ->> 'title', jsonb_build_object('problemIds', content -> 'problemIds'),
             encode(sha256(convert_to('copy-' || repeat('a', 48), 'UTF8')), 'hex')
      from public.read_shared_sheet('copy-' || repeat('a', 48)) as content$$,
    'A signed-in viewer can save a snapshot as their own draft'
);
with repeated as (
    insert into public.sheets (owner_id, title, copied_from_hash)
    values ('00000000-0000-4000-8000-000000000202', 'Again',
            encode(sha256(convert_to('copy-' || repeat('a', 48), 'UTF8')), 'hex'))
    on conflict (owner_id, copied_from_hash) do nothing returning id
)
select is((select count(*) from repeated), 0::bigint, 'A repeated copy of one link is skipped');
select lives_ok(
    $$insert into public.sheets (owner_id, title) values
      ('00000000-0000-4000-8000-000000000202', 'Own sheet'),
      ('00000000-0000-4000-8000-000000000202', 'Another own sheet')$$,
    'Sheets that are not copies are not limited'
);
select throws_ok(
    $$insert into public.sheets (owner_id, title, copied_from_hash)
      values ('00000000-0000-4000-8000-000000000202', 'Raw token', 'copy-token')$$,
    '23514', null, 'Only a SHA-256 hash can be stored as the copy source'
);

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000201';
select is(
    (select count(*) from public.sheets where id = '10000000-0000-4000-8000-000000000202'),
    0::bigint, 'The source owner cannot see the copy'
);
with copied as (
    insert into public.sheets (owner_id, title, copied_from_hash)
    values ('00000000-0000-4000-8000-000000000201', 'Same link',
            encode(sha256(convert_to('copy-' || repeat('a', 48), 'UTF8')), 'hex'))
    on conflict (owner_id, copied_from_hash) do nothing returning id
)
select is((select count(*) from copied), 1::bigint,
    'Another owner''s copy of the same link does not block this one');
select throws_ok(
    $$insert into public.sheets (owner_id, title, copied_from_hash)
      values ('00000000-0000-4000-8000-000000000202', 'Planted', repeat('b', 64))$$,
    '42501', null, 'An account cannot plant a copy under another owner'
);
select public.revoke_sheet_link('10000000-0000-4000-8000-000000000201', now());
update public.sheets set title = 'Changed source', draft_content = '{"problemIds":[]}'
where id = '10000000-0000-4000-8000-000000000201';

set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000202';
select is(
    (select title || (draft_content ->> 'problemIds') || status from public.sheets
     where id = '10000000-0000-4000-8000-000000000202'),
    'Source["gfg-bfs", "gfg-dfs"]draft', 'The copy keeps its content after the source changes'
);
with changed as (
    update public.sheets set title = 'My version'
    where id = '10000000-0000-4000-8000-000000000202' returning id
)
select is((select count(*) from changed), 1::bigint, 'The copied draft stays editable');
reset role;
select * from finish();
rollback;
