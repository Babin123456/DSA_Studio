create table public.github_telemetry_snapshots (
    repository text not null,
    dataset text not null check (dataset in (
        'github_repo', 'github_workflows', 'github_issues_prs', 'github_contributors', 'github_releases',
        'github_traffic_views', 'github_traffic_clones', 'github_traffic_referrers', 'github_traffic_paths',
        'github_stargazers', 'github_forks', 'github_subscribers', 'github_languages',
        'github_commit_activity', 'github_release_assets'
    )),
    collected_at timestamptz not null,
    rows jsonb not null check (jsonb_typeof(rows) = 'array'),
    primary key (repository, dataset)
);

create table public.github_traffic_daily (
    repository text not null,
    metric text not null check (metric in ('views', 'clones')),
    day date not null,
    count bigint not null check (count >= 0),
    uniques bigint not null check (uniques between 0 and count),
    collected_at timestamptz not null,
    primary key (repository, metric, day)
);

create table public.github_engagement_events (
    repository text not null,
    kind text not null check (kind in ('star', 'fork', 'subscription')),
    subject_id text not null,
    login text not null,
    action text not null check (action in ('baseline', 'added', 'removed')),
    observed_at timestamptz not null,
    source_at timestamptz,
    primary key (repository, kind, subject_id, observed_at)
);

alter table public.github_telemetry_snapshots enable row level security;
alter table public.github_traffic_daily enable row level security;
alter table public.github_engagement_events enable row level security;
revoke all on public.github_telemetry_snapshots, public.github_traffic_daily, public.github_engagement_events
    from public, anon, authenticated, service_role;
grant select, insert, update on public.github_telemetry_snapshots, public.github_traffic_daily to service_role;
grant select, insert on public.github_engagement_events to service_role;

create function public.upsert_github_telemetry(
    p_repository text,
    p_collected_at timestamptz,
    p_snapshots jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    incoming record;
    previous public.github_telemetry_snapshots%rowtype;
    engagement_kind text;
    updated integer := 0;
begin
    if p_repository !~ '^[a-z0-9_.-]+/[a-z0-9_.-]+$' then
        raise exception 'Invalid GitHub repository name';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_repository, 0));

    for incoming in
        select * from pg_catalog.jsonb_to_recordset(p_snapshots) as item(dataset text, rows jsonb)
        order by dataset
    loop
        select * into previous from public.github_telemetry_snapshots
        where repository = p_repository and dataset = incoming.dataset;
        if previous.collected_at >= p_collected_at then
            continue;
        end if;

        if incoming.dataset in ('github_traffic_views', 'github_traffic_clones') then
            insert into public.github_traffic_daily (repository, metric, day, count, uniques, collected_at)
            select p_repository, replace(incoming.dataset, 'github_traffic_', ''),
                traffic.day, traffic.count, traffic.uniques, p_collected_at
            from pg_catalog.jsonb_to_recordset(incoming.rows) as traffic(day date, count bigint, uniques bigint)
            on conflict (repository, metric, day) do update set
                count = excluded.count, uniques = excluded.uniques, collected_at = excluded.collected_at;
        end if;

        engagement_kind := case incoming.dataset
            when 'github_stargazers' then 'star'
            when 'github_forks' then 'fork'
            when 'github_subscribers' then 'subscription'
        end;
        if engagement_kind is not null then
            insert into public.github_engagement_events
                (repository, kind, subject_id, login, action, observed_at, source_at)
            select
                p_repository, engagement_kind, coalesce(current_member.id, prior_member.id),
                coalesce(current_member.login, prior_member.login),
                case
                    when previous.collected_at is null then 'baseline'
                    when current_member.id is null then 'removed'
                    else 'added'
                end,
                p_collected_at,
                current_member.source_at
            from pg_catalog.jsonb_to_recordset(incoming.rows)
                as current_member(id text, login text, source_at timestamptz)
            full join pg_catalog.jsonb_to_recordset(coalesce(previous.rows, '[]'::jsonb))
                as prior_member(id text, login text, source_at timestamptz) using (id)
            where current_member.id is null or prior_member.id is null
                or current_member.source_at is distinct from prior_member.source_at;
        end if;

        insert into public.github_telemetry_snapshots (repository, dataset, collected_at, rows)
        values (p_repository, incoming.dataset, p_collected_at, incoming.rows)
        on conflict (repository, dataset) do update set
            collected_at = excluded.collected_at, rows = excluded.rows;
        updated := updated + 1;
    end loop;
    return updated;
end;
$$;

revoke all on function public.upsert_github_telemetry(text, timestamptz, jsonb)
    from public, anon, authenticated, service_role;
grant execute on function public.upsert_github_telemetry(text, timestamptz, jsonb) to service_role;
