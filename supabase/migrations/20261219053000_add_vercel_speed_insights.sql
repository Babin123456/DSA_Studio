alter table public.vercel_telemetry_snapshots
    drop constraint vercel_telemetry_snapshots_dataset_check,
    add constraint vercel_telemetry_snapshots_dataset_check check (dataset in (
        'vercel_account', 'vercel_projects', 'vercel_deployments', 'vercel_domains',
        'vercel_env_metadata', 'vercel_edge_configs', 'vercel_integrations',
        'vercel_analytics_countries', 'vercel_analytics_traffic', 'vercel_analytics_events',
        'vercel_speed_insights'
    ));

create view public.vercel_speed_insights with (security_invoker = true) as
select
    snapshot.project_id,
    snapshot.collected_at,
    metric.bucket_start,
    metric.window_start,
    metric.window_end,
    metric.metric,
    metric.aggregation,
    metric.value,
    metric.unit
from public.vercel_telemetry_snapshots as snapshot
cross join lateral jsonb_to_recordset(
    case when snapshot.dataset = 'vercel_speed_insights' then snapshot.rows else '[]'::jsonb end
) as metric(
    bucket_start timestamptz, window_start timestamptz, window_end timestamptz,
    metric text, aggregation text, value double precision, unit text
);

revoke all on public.vercel_speed_insights from public, anon, authenticated, service_role;
grant select on public.vercel_speed_insights to service_role;
