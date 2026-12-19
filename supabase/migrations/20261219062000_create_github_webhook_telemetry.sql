create table public.github_webhook_events (
    delivery_id uuid primary key,
    repository text not null,
    kind text not null check (kind in ('star', 'fork')),
    subject_id text not null,
    login text not null,
    action text not null check (action in ('created', 'deleted')),
    received_at timestamptz not null default now(),
    source_at timestamptz
);

create index github_webhook_events_repo_time_idx on public.github_webhook_events (repository, received_at);

alter table public.github_webhook_events enable row level security;
revoke all on public.github_webhook_events from public, anon, authenticated, service_role;
grant select, insert on public.github_webhook_events to service_role;

create function public.record_github_webhook_event(
    p_delivery_id uuid,
    p_repository text,
    p_kind text,
    p_subject_id text,
    p_login text,
    p_action text,
    p_source_at timestamptz
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
    with inserted as (
        insert into public.github_webhook_events
            (delivery_id, repository, kind, subject_id, login, action, source_at)
        values (p_delivery_id, p_repository, p_kind, p_subject_id, p_login, p_action, p_source_at)
        on conflict (delivery_id) do nothing
        returning 1
    )
    select exists (select 1 from inserted);
$$;

revoke all on function public.record_github_webhook_event(uuid, text, text, text, text, text, timestamptz)
    from public, anon, authenticated, service_role;
grant execute on function public.record_github_webhook_event(uuid, text, text, text, text, text, timestamptz)
    to service_role;
