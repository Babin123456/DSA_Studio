create table public.vercel_telemetry_snapshots (
    project_id text not null check (project_id ~ '^prj_[a-zA-Z0-9_-]+$'),
    dataset text not null check (dataset in (
        'vercel_account', 'vercel_projects', 'vercel_deployments', 'vercel_domains',
        'vercel_env_metadata', 'vercel_edge_configs', 'vercel_integrations',
        'vercel_analytics_countries', 'vercel_analytics_traffic', 'vercel_analytics_events'
    )),
    collected_at timestamptz not null,
    rows jsonb not null check (jsonb_typeof(rows) = 'array'),
    primary key (project_id, dataset)
);

alter table public.vercel_telemetry_snapshots enable row level security;
revoke all on public.vercel_telemetry_snapshots from public, anon, authenticated, service_role;
grant select, insert, update on public.vercel_telemetry_snapshots to service_role;

create function public.upsert_vercel_telemetry_snapshots(
    p_project_id text,
    p_collected_at timestamptz,
    p_snapshots jsonb
)
returns integer
language sql
security invoker
set search_path = ''
as $$
    with updated as (
        insert into public.vercel_telemetry_snapshots as current_snapshot
            (project_id, dataset, collected_at, rows)
        select p_project_id, snapshot.dataset, p_collected_at, snapshot.rows
        from pg_catalog.jsonb_to_recordset(p_snapshots) as snapshot(dataset text, rows jsonb)
        order by snapshot.dataset
        on conflict (project_id, dataset) do update
        set collected_at = excluded.collected_at, rows = excluded.rows
        where current_snapshot.collected_at < excluded.collected_at
        returning 1
    )
    select count(*)::integer from updated;
$$;

revoke all on function public.upsert_vercel_telemetry_snapshots(text, timestamptz, jsonb)
    from public, anon, authenticated, service_role;
grant execute on function public.upsert_vercel_telemetry_snapshots(text, timestamptz, jsonb)
    to service_role;

create view public.vercel_web_analytics with (security_invoker = true) as
select
    snapshot.project_id,
    snapshot.collected_at,
    metric.window_start,
    metric.window_end,
    metric.dimension,
    metric.value,
    case when metric.dimension = 'country' and metric.value ~ '^[A-Z]{2}$' then metric.value end as country_code,
    metric.pageviews,
    metric.visitors,
    metric.event_count
from public.vercel_telemetry_snapshots as snapshot
cross join lateral jsonb_to_recordset(
    case when snapshot.dataset in ('vercel_analytics_countries', 'vercel_analytics_traffic', 'vercel_analytics_events')
        then snapshot.rows
        else '[]'::jsonb
    end
) as metric(
    window_start timestamptz, window_end timestamptz, dimension text, value text,
    pageviews bigint, visitors bigint, event_count bigint
);

revoke all on public.vercel_web_analytics from public, anon, authenticated, service_role;
grant select on public.vercel_web_analytics to service_role;
