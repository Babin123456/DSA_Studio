-- A null date keeps pre-existing revision flags immediately due.
alter table public.user_progress
    add column next_review_at date check (next_review_at between date '0001-01-01' and date '9999-12-31'),
    add column review_interval integer not null default 1 check (review_interval between 1 and 3650),
    add column ease_factor numeric not null default 2.5 check (ease_factor between 1.3 and 3);

-- Extend the existing idempotent patch RPC without changing its signature or grants.
create or replace function public.apply_user_progress_operation(
    p_expected_user_id uuid,
    p_operation_id uuid,
    p_kind text,
    p_problem_id text,
    p_patch jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_request_hash bytea;
    v_existing_hash bytea;
    v_patch public.user_progress%rowtype;
    v_result jsonb;
begin
    -- Verify identity independently of the client.

    if v_user_id is null
       or v_user_id is distinct from p_expected_user_id
    then
        raise exception 'Authentication session mismatch'
            using errcode = '42501';
    end if;

    if p_operation_id is null then
        raise exception 'Operation ID is required'
            using errcode = '22023';
    end if;

    -- Validate operation type.

    if p_kind is null
       or p_kind not in ('patch', 'reset')
    then
        raise exception 'Invalid operation kind'
            using errcode = '22023';
    end if;

    -- Validate reset input.

    if p_kind = 'reset' then
        if p_problem_id is not null
           or p_patch is not null
        then
            raise exception 'Invalid reset payload'
                using errcode = '22023';
        end if;
    else
        -- Match the table check and JavaScript String.trim().
        if p_problem_id is null
           or btrim(p_problem_id, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') = ''

        then
            raise exception 'Invalid problem ID'
                using errcode = '22023';
        end if;

        -- Validate patch structure.

        if p_patch is null
           or jsonb_typeof(p_patch) <> 'object'
           or p_patch = '{}'::jsonb
        then
            raise exception 'Invalid progress patch'
                using errcode = '22023';
        end if;

        -- Reject unexpected fields.

        if exists (
            select 1
            from jsonb_object_keys(p_patch) as field(key)
            where field.key not in (
                'completed',
                'bookmarked',
                'needs_revision',
                'notes',
                'whiteboard',
                'completed_at',
                'last_revised_at',
                'next_review_at',
                'review_interval',
                'ease_factor'
            )
        ) then
            raise exception 'Unexpected progress field'
                using errcode = '22023';
        end if;

        -- Validate field types.

        if exists (
            select 1
            from jsonb_each(p_patch) as field(key, value)
            where (
                field.key in (
                    'completed',
                    'bookmarked',
                    'needs_revision'
                )
                and jsonb_typeof(field.value) <> 'boolean'
            )
            or (
                field.key = 'next_review_at'
                and field.value <> 'null'::jsonb
                and (jsonb_typeof(field.value) <> 'string'
                     or (field.value #>> '{}') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
            )
            or (
                field.key in ('review_interval', 'ease_factor')
                and jsonb_typeof(field.value) <> 'number'
            )
            or (
                field.key in ('notes', 'whiteboard')
                and jsonb_typeof(field.value) <> 'string'
            )
            or (
                field.key in (
                    'completed_at',
                    'last_revised_at'
                )
                and jsonb_typeof(field.value)
                    not in ('string', 'null')
            )
            or (
                field.key in ('completed_at', 'last_revised_at')
                and jsonb_typeof(field.value) = 'string'
                and (
                    (field.value #>> '{}')::timestamptz
                        in ('infinity'::timestamptz, '-infinity'::timestamptz)
                )
            )
        ) then
            raise exception 'Invalid progress field type'
                using errcode = '22023';
        end if;

        if p_patch ? 'whiteboard' and p_patch ->> 'whiteboard' <> '' then
            if length(p_patch ->> 'whiteboard') > 250000
               or jsonb_typeof((p_patch ->> 'whiteboard')::jsonb) <> 'array'
            then
                raise exception 'Invalid whiteboard data'
                    using errcode = '22023';
            end if;
        end if;
    end if;

    -- Fingerprint the request so an operation ID cannot
    -- accidentally be reused with a different payload.

    v_request_hash := sha256(
        convert_to(
            jsonb_build_array(
                p_kind,
                p_problem_id,
                p_patch
            )::text,
            'UTF8'
        )
    );

    -- Serialize RPC mutations for the same account.
    -- The lock is released automatically at transaction end.

    perform pg_advisory_xact_lock(
        hashtextextended(
            'dsa-progress:' || v_user_id::text,
            0
        )
    );

    -- Attempt to register this operation.

    insert into public.user_progress_operations (
        user_id,
        operation_id,
        request_hash
    )
    values (
        v_user_id,
        p_operation_id,
        v_request_hash
    )
    on conflict (user_id, operation_id)
    do nothing;

    if found then
        -- First execution of this operation.

        if p_kind = 'reset' then
            delete from public.user_progress
            where user_id = v_user_id;
        else
            v_patch := jsonb_populate_record(
                null::public.user_progress,
                p_patch
            );

            -- Insert defaults for new records.
            -- Update only supplied fields for existing records.

            insert into public.user_progress as existing (
                user_id,
                problem_id,
                completed,
                bookmarked,
                needs_revision,
                notes,
                whiteboard,
                completed_at,
                last_revised_at,
                next_review_at, review_interval, ease_factor
            )
            values (
                v_user_id,
                p_problem_id,
                coalesce(v_patch.completed, false),
                coalesce(v_patch.bookmarked, false),
                coalesce(v_patch.needs_revision, false),
                coalesce(v_patch.notes, ''),
                coalesce(v_patch.whiteboard, ''),
                v_patch.completed_at,
                v_patch.last_revised_at,
                v_patch.next_review_at,
                coalesce(v_patch.review_interval, 1),
                coalesce(v_patch.ease_factor, 2.5)
            )
            on conflict (user_id, problem_id)
            do update set
                completed = case
                    when p_patch ? 'completed'
                    then excluded.completed
                    else existing.completed
                end,

                bookmarked = case
                    when p_patch ? 'bookmarked'
                    then excluded.bookmarked
                    else existing.bookmarked
                end,

                needs_revision = case
                    when p_patch ? 'needs_revision'
                    then excluded.needs_revision
                    else existing.needs_revision
                end,

                notes = case
                    when p_patch ? 'notes'
                    then excluded.notes
                    else existing.notes
                end,

                whiteboard = case
                    when p_patch ? 'whiteboard'
                    then excluded.whiteboard
                    else existing.whiteboard
                end,

                completed_at = case
                    when p_patch ? 'completed_at'
                    then excluded.completed_at
                    else existing.completed_at
                end,

                next_review_at = case when p_patch ? 'next_review_at'
                    then excluded.next_review_at else existing.next_review_at end,
                review_interval = case when p_patch ? 'review_interval'
                    then excluded.review_interval else existing.review_interval end,
                ease_factor = case when p_patch ? 'ease_factor'
                    then excluded.ease_factor else existing.ease_factor end,
                last_revised_at = case
                    when p_patch ? 'last_revised_at'
                    then excluded.last_revised_at
                    else existing.last_revised_at
                end;
        end if;

    else
        -- Existing operation: verify the payload matches.

        select request_hash
        into v_existing_hash
        from public.user_progress_operations
        where user_id = v_user_id
          and operation_id = p_operation_id;

        if v_existing_hash is distinct from v_request_hash
        then
            raise exception
                'Operation ID reused with a different payload'
                using errcode = '22023';
        end if;

        -- Do not execute the mutation again.
    end if;

    if p_kind = 'reset' then
        return null;
    end if;

    -- Return the current record, not a historical snapshot.
    -- A later reset may already have removed this record.

    select
        to_jsonb(progress)
        - 'user_id'
        - 'created_at'
        - 'updated_at'
    into v_result
    from public.user_progress as progress
    where progress.user_id = v_user_id
      and progress.problem_id = p_problem_id;

    return v_result;
end;
$$;

-- Restrict function execution.

revoke all on function
public.apply_user_progress_operation(
    uuid, uuid, text, text, jsonb
)
from public, anon, authenticated;

grant execute on function
public.apply_user_progress_operation(
    uuid, uuid, text, text, jsonb
)
to authenticated;
