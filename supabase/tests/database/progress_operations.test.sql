
begin;

create extension if not exists pgtap
with schema extensions;

set local search_path = public, extensions;

select plan(33);

insert into auth.users (id, email)
values
(
    '00000000-0000-4000-8000-000000000064',
    'operations-a@example.com'
),
(
    '00000000-0000-4000-8000-000000000065',
    'operations-b@example.com'
);

-- Test 1: Operation ledger exists.

select has_table(
    'public',
    'user_progress_operations',
    'Operation ledger exists'
);

-- Test 2: Ledger has RLS enabled.

select ok(
    (
        select rowsecurity
        from pg_tables
        where schemaname = 'public'
          and tablename = 'user_progress_operations'
    ),
    'Operation ledger has RLS enabled'
);

set local role authenticated;

set local "request.jwt.claim.sub" =
    '00000000-0000-4000-8000-000000000064';

-- Test 3: Initial patch.

select is(
    public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000001',
        'patch',
        'two-sum',
        '{"notes":"Original note"}'::jsonb
    )->>'notes',
    'Original note'::text,
    'Initial progress operation succeeds'
);

-- Test 4: Independent field update.

select lives_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000002',
        'patch',
        'two-sum',
        '{"completed":true}'
    )
    $$,
    'Independent field update succeeds'
);

-- Test 5: Existing notes remain unchanged after independent field update.

select ok(
    (
        select
            completed = true
            and notes = 'Original note'
        from public.user_progress
        where problem_id = 'two-sum'
    ),
    'Partial updates preserve unrelated fields: completed=true and notes intact'
);
-- Reject whitespace-only IDs at the RPC boundary.

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '20000000-0000-4000-8000-000000000001',
        'patch',
        E'\t\n',
        '{"completed":true}'::jsonb
    )
    $$,
    '22023',
    'Invalid problem ID',
    'RPC rejects ASCII whitespace problem IDs'
);

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '20000000-0000-4000-8000-000000000002',
        'patch',
        U&'\00A0\FEFF',
        '{"bookmarked":true}'::jsonb
    )
    $$,
    '22023',
    'Invalid problem ID',
    'RPC rejects Unicode whitespace problem IDs'
);
-- Test 6: Save a newer note.

select is(
    public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000003',
        'patch',
        'two-sum',
        '{"notes":"Newer note"}'::jsonb
    )->>'notes',
    'Newer note'::text,
    'Newer note is saved'
);

-- Test 7: Replay original operation.

select is(
    public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000001',
        'patch',
        'two-sum',
        '{"notes":"Original note"}'::jsonb
    )->>'notes',
    'Newer note'::text,
    'Duplicate operation does not overwrite newer notes'
);

-- Test 8: Reject operation ID reuse.

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000001',
        'patch',
        'two-sum',
        '{"notes":"Different payload"}'
    )
    $$,
    '22023',
    null::text,
    'Same operation ID with different payload is rejected'
);

-- Test 9: Reset progress.

select lives_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000004',
        'reset',
        null,
        null
    )
    $$,
    'Initial reset succeeds'
);

-- Test 10: Create new progress after reset.

select lives_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000005',
        'patch',
        'linked-list',
        '{"completed":true}'
    )
    $$,
    'New progress can be created after reset'
);

-- Replay the earlier reset.

do $$
begin
    perform public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000004',
        'reset',
        null,
        null
    );
end;
$$;

-- Test 11: Duplicate reset preserves newer progress.

select is(
    (
        select completed
        from public.user_progress
        where problem_id = 'linked-list'
    ),
    true,
    'Duplicate reset does not delete newer progress'
);

-- Test 12: Old patch cannot recreate reset data.

select ok(
    public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000001',
        'patch',
        'two-sum',
        '{"notes":"Original note"}'::jsonb
    ) is null,
    'Duplicate patch does not recreate deleted progress'
);

-- Test 13: A failed mutation is not acknowledged.

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000006',
        'patch',
        'binary-search',
        '{"completed_at":"not-a-date"}'
    )
    $$,
    '22007',
    null::text,
    'Invalid timestamp causes the transaction to fail'
);

-- Test 14: Failed operation registration rolls back.

select is(
    (
        select count(*)
        from public.user_progress_operations
        where operation_id =
            '10000000-0000-4000-8000-000000000006'
    ),
    0::bigint,
    'Failed mutation leaves no operation ledger entry'
);

-- Test 15: Prevent forged session identity.

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000065',
        '10000000-0000-4000-8000-000000000007',
        'reset',
        null,
        null
    )
    $$,
    '42501',
    null::text,
    'User A cannot reset User B progress'
);

-- Switch to User B.

set local "request.jwt.claim.sub" =
    '00000000-0000-4000-8000-000000000065';

-- Test 16: Other accounts cannot enumerate operations.

select is(
    (
        select count(*)
        from public.user_progress_operations
    ),
    0::bigint,
    'User B cannot read User A operation ledger'
);

-- Test 17: Prevent cross-account ledger insertion.

select throws_ok(
    $$
    insert into public.user_progress_operations (
        user_id,
        operation_id,
        request_hash
    )
    values (
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000008',
        decode('abcd', 'hex')
    )
    $$,
    '42501',
    null::text,
    'User B cannot forge User A operations'
);

-- Test anonymous access.

reset role;

set local role anon;

set local "request.jwt.claim.sub" = '';

-- Test 18: Anonymous RPC execution is denied.

select throws_ok(
    $$
    select public.apply_user_progress_operation(
        '00000000-0000-4000-8000-000000000064',
        '10000000-0000-4000-8000-000000000009',
        'reset',
        null,
        null
    )
    $$,
    '42501',
    null::text,
    'Anonymous users cannot execute progress mutations'
);

-- Additional regression tests for whitespace IDs, infinity timestamps,
-- NULL timestamps, and finite timestamps (Task 4D).

set local role authenticated;

set local "request.jwt.claim.sub" =
    '00000000-0000-4000-8000-000000000064';

-- Table rejects plain whitespace problem IDs.

select throws_ok(
    $$insert into public.user_progress(user_id, problem_id)
      values('00000000-0000-4000-8000-000000000064', '   ')$$,
    '23514', null::text,
    'Table check rejects space-only problem ID'
);

-- Table rejects Unicode whitespace problem IDs.

select throws_ok(
    $$insert into public.user_progress(user_id, problem_id)
      values('00000000-0000-4000-8000-000000000064', U&'\00A0\FEFF')$$,
    '23514', null::text,
    'Table check rejects Unicode whitespace problem ID'
);

-- Table rejects infinity completed_at.

select throws_ok(
    $$insert into public.user_progress(user_id, problem_id, completed_at)
      values('00000000-0000-4000-8000-000000000064', 'inf-test',
             'infinity'::timestamptz)$$,
    '23514', null::text,
    'Table check rejects infinity completed_at'
);

-- Table rejects -infinity last_revised_at.

select throws_ok(
    $$insert into public.user_progress(user_id, problem_id, last_revised_at)
      values('00000000-0000-4000-8000-000000000064', 'inf-test2',
             '-infinity'::timestamptz)$$,
    '23514', null::text,
    'Table check rejects -infinity last_revised_at'
);

-- RPC rejects infinity completed_at.

select throws_ok(
    $$select public.apply_user_progress_operation(
          '00000000-0000-4000-8000-000000000064',
          '30000000-0000-4000-8000-000000000001',
          'patch', 'rpc-inf-test',
          '{"completed_at":"infinity"}'::jsonb
      )$$,
    '22023', null::text,
    'RPC rejects infinity completed_at'
);

-- NULL timestamps must be accepted.

select lives_ok(
    $$insert into public.user_progress(user_id, problem_id, completed_at, last_revised_at)
      values('00000000-0000-4000-8000-000000000064', 'null-ts-test', null, null)$$,
    'NULL timestamps are accepted'
);

-- Finite timestamps must be accepted.

select lives_ok(
    $$insert into public.user_progress(user_id, problem_id, completed_at)
      values('00000000-0000-4000-8000-000000000064', 'finite-ts-test',
             '2024-01-01T00:00:00Z')$$,
    'Finite timestamps are accepted'
);

reset role;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-4000-8000-000000000064';

select is(public.apply_user_progress_operation(
    '00000000-0000-4000-8000-000000000064',
    '30000000-0000-4000-8000-000000000001',
    'patch', 'whiteboard-fixture',
    '{"whiteboard":"[{\"tool\":\"pen\",\"color\":\"#1d4ed8\",\"size\":3,\"points\":[[100,200]]}]","notes":"Keep this note"}'::jsonb
)->>'notes', 'Keep this note', 'A drawing and a note are applied together');

select is(public.apply_user_progress_operation(
    '00000000-0000-4000-8000-000000000064',
    '30000000-0000-4000-8000-000000000002',
    'patch', 'whiteboard-fixture', '{"whiteboard":""}'::jsonb
)->>'whiteboard', '', 'A newer operation clears the drawing');

select is(public.apply_user_progress_operation(
    '00000000-0000-4000-8000-000000000064',
    '30000000-0000-4000-8000-000000000001',
    'patch', 'whiteboard-fixture',
    '{"whiteboard":"[{\"tool\":\"pen\",\"color\":\"#1d4ed8\",\"size\":3,\"points\":[[100,200]]}]","notes":"Keep this note"}'::jsonb
)->>'whiteboard', '', 'Retrying the older operation cannot restore the cleared drawing');

select is(public.apply_user_progress_operation(
    auth.uid(), '40000000-0000-4000-8000-000000000001',
    'patch', 'review-fixture',
    '{"needs_revision":true,"next_review_at":"2027-01-03","review_interval":3,"ease_factor":2.35}'::jsonb
)->>'next_review_at', '2027-01-03', 'Reviews use a calendar date');

select ok(public.apply_user_progress_operation(
    auth.uid(), '40000000-0000-4000-8000-000000000002',
    'patch', 'review-fixture', '{"bookmarked":true}'::jsonb
) @> '{"review_interval":3,"ease_factor":2.35,"next_review_at":"2027-01-03"}'::jsonb,
    'Unrelated patches preserve the schedule');

select is(public.apply_user_progress_operation(
    auth.uid(), '40000000-0000-4000-8000-000000000003',
    'patch', 'review-fixture', '{"needs_revision":false,"next_review_at":null}'::jsonb
)->>'next_review_at', null::text, 'Unflagging clears the review date');

reset role;

select * from finish();

rollback;
