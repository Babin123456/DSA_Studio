alter table public.user_progress
    add column whiteboard text not null default '';

create or replace function public.save_user_progress_whiteboard(
    p_expected_user_id uuid,
    p_problem_id text,
    p_whiteboard text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    v_user_id uuid := auth.uid();
    v_board jsonb;
    v_record public.user_progress%rowtype;
begin
    if v_user_id is null
       or v_user_id is distinct from p_expected_user_id
    then
        raise exception 'Authentication session mismatch'
            using errcode = '42501';
    end if;

    if p_problem_id is null or p_problem_id !~ '\S' then
        raise exception 'Invalid problem ID'
            using errcode = '22023';
    end if;

    if p_whiteboard is null
       or octet_length(convert_to(p_whiteboard, 'UTF8')) > 1000000
    then
        raise exception 'Invalid whiteboard size'
            using errcode = '22023';
    end if;

    if p_whiteboard <> '' then
        v_board := p_whiteboard::jsonb;
        if jsonb_typeof(v_board) <> 'array' then
            raise exception 'Invalid whiteboard data'
                using errcode = '22023';
        end if;
    end if;

    insert into public.user_progress as existing (
        user_id,
        problem_id,
        whiteboard
    )
    values (
        v_user_id,
        p_problem_id,
        p_whiteboard
    )
    on conflict (user_id, problem_id)
    do update set whiteboard = excluded.whiteboard
    returning existing.* into v_record;

    return to_jsonb(v_record)
        - 'user_id'
        - 'created_at'
        - 'updated_at';
end;
$$;

revoke all on function
public.save_user_progress_whiteboard(uuid, text, text)
from public, anon, authenticated;

grant execute on function
public.save_user_progress_whiteboard(uuid, text, text)
to authenticated;
