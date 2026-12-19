begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(13);

select ok(
    (select relrowsecurity from pg_class where oid = 'public.vercel_telemetry_snapshots'::regclass),
    'Vercel snapshots require RLS'
);
select ok(
    not has_table_privilege('anon', 'public.vercel_telemetry_snapshots', 'SELECT')
    and not has_table_privilege('authenticated', 'public.vercel_telemetry_snapshots', 'SELECT'),
    'App consumers cannot read Vercel metadata'
);
select ok(
    not has_table_privilege('anon', 'public.vercel_web_analytics', 'SELECT')
    and not has_table_privilege('authenticated', 'public.vercel_web_analytics', 'SELECT')
    and has_table_privilege('service_role', 'public.vercel_web_analytics', 'SELECT'),
    'Only the service role has API access to analytics'
);
select ok(
    not has_function_privilege('anon', 'public.upsert_vercel_telemetry_snapshots(text,timestamptz,jsonb)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.upsert_vercel_telemetry_snapshots(text,timestamptz,jsonb)', 'EXECUTE')
    and has_function_privilege('service_role', 'public.upsert_vercel_telemetry_snapshots(text,timestamptz,jsonb)', 'EXECUTE'),
    'Only the service role can call the sync function via the API'
);

select is(
    public.upsert_vercel_telemetry_snapshots('prj_fixture', '2026-12-19T06:00Z', '[
        {"dataset": "vercel_projects", "rows": [{"id": "prj_fixture"}]},
        {"dataset": "vercel_analytics_countries", "rows": [
            {"dimension": "country", "value": "IN", "visitors": 4, "pageviews": 6},
            {"dimension": "country", "value": "Others", "visitors": 2, "pageviews": 3}
        ]}
    ]'),
    2,
    'The sync writes both datasets as one batch'
);
select is(
    public.upsert_vercel_telemetry_snapshots('prj_fixture', '2026-12-19T06:00Z',
        '[{"dataset": "vercel_analytics_countries", "rows": []}]'),
    0,
    'A retry does not replace a stored snapshot'
);
select is(
    public.upsert_vercel_telemetry_snapshots('prj_fixture', '2026-12-19T00:00Z',
        '[{"dataset": "vercel_analytics_countries", "rows": []}]'),
    0,
    'An older run cannot overwrite fresher analytics'
);
select results_eq(
    $$select country_code, value, visitors, pageviews
      from public.vercel_web_analytics where project_id = 'prj_fixture' order by value$$,
    $$values ('IN'::text, 'IN'::text, 4::bigint, 6::bigint), (null::text, 'Others'::text, 2::bigint, 3::bigint)$$,
    'The analytics view preserves country and rollup totals'
);
select is(
    public.upsert_vercel_telemetry_snapshots('prj_fixture', '2026-12-19T12:00Z',
        '[{"dataset": "vercel_analytics_countries", "rows": []}]'),
    1,
    'A newer successful empty result replaces the earlier analytics'
);
select is(
    (select count(*) from public.vercel_telemetry_snapshots where project_id = 'prj_fixture'),
    2::bigint,
    'Replacing one dataset keeps the other snapshot'
);
select ok(
    not has_table_privilege('anon', 'public.vercel_speed_insights', 'SELECT')
    and not has_table_privilege('authenticated', 'public.vercel_speed_insights', 'SELECT')
    and has_table_privilege('service_role', 'public.vercel_speed_insights', 'SELECT'),
    'Speed Insights uses the same private access as Web Analytics'
);
select is(
    public.upsert_vercel_telemetry_snapshots('prj_fixture', '2026-12-19T12:00Z', '[
        {"dataset": "vercel_speed_insights", "rows": [{
            "bucket_start": "2026-12-19T00:00Z", "metric": "vercel.speed_insights.lcp_ms",
            "aggregation": "p75", "value": 1820.5, "unit": "ms"
        }]}
    ]'),
    1,
    'The scheduled upsert accepts Speed Insights'
);
select results_eq(
    $$select metric, aggregation, value, unit from public.vercel_speed_insights
      where project_id = 'prj_fixture'$$,
    $$values ('vercel.speed_insights.lcp_ms'::text, 'p75'::text, 1820.5::double precision, 'ms'::text)$$,
    'Speed Insights exposes named measures with their units'
);

select * from finish();
rollback;
