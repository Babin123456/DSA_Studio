# Standalone analytics handoff — issue #200

**Status:** Phase 0 source/contract inventory; **not** a production analytics deployment or completion of issue #200.

## Architectural boundary (non-negotiable)

The standalone analytics worker, its scheduler, compute, storage, credentials, and data exports must live in a **separate private repository and deployment**. This public Studio repository must not execute the worker, publish analytics artifacts, receive its credentials, or run the worker in the existing telemetry workflow. No Studio code, migrations, auth, routes, or scheduled workflows change in this PR.

```text
Existing Studio telemetry collectors (unchanged)
  -> approved private Supabase telemetry exports / independent snapshots
  -> independently supplied, sanitized files [offline review / transfer boundary]
  -> PRIVATE analytics repository: import -> validate -> checkpoint
       -> isolated analytics DB -> CLI / CSV / JSON / Parquet / digest
```

**Never:** connect to the Studio production primary, use a Studio service-role key, call Studio app endpoints, reuse Studio's job scheduler, query browser-local data, or fall back to production when exports fail. A working link to a Supabase project alone does **not** demonstrate a safe read replica.

## Existing source inventory — implementation review, not proof of stored rows

The canonical dataset definitions are in [`src/lib/telemetry/datasets.ts`](../../src/lib/telemetry/datasets.ts). The current collection workflow is [`.github/workflows/telemetry-sync.yml`](../../.github/workflows/telemetry-sync.yml), which syncs telemetry into Supabase and may use a service-role credential **inside the existing Studio workflow**. That credential must never be copied to the analytics worker. Current storage uses a `latest` object prefix by default; latest-only copies do **not** establish historical completeness.

| Existing named dataset | Known schema grain | Initial allowed analysis | Approval / coverage caveat |
| --- | --- | --- | --- |
| `vercel_analytics_traffic` | window start/end, dimension, value, pageviews, visitors, events | Traffic by original provider grain, route/referrer/device trend | All fields private; confirm production-only filter, timezone, unique-visitor scope, retained periods |
| `vercel_analytics_countries` | Same aggregate schema | Country split | Do not sum country uniques into site uniques |
| `vercel_analytics_events` | Same aggregate schema | Supported named events | Event semantics and actual history unverified |
| `vercel_speed_insights` | bucket, window, metric, aggregation, value, unit | Daily p75 trends | Window and sample coverage unverified; do not average percentiles |
| `github_traffic_views` / `github_traffic_clones` | UTC day, count, uniques | Repository daily counts | Provider lookback limits require preserving each dated export |
| `github_traffic_referrers` / `github_traffic_paths` | Latest 14-day aggregate | Snapshot-level rankings | No daily series or additive historical rollup implied |
| `github_repo`, `github_issues_prs`, `github_workflows` | Current summary / event timestamps | Community / workflow snapshots | State changes need dated snapshots; no invented historic statuses |
| `catalog_topics` / `catalog_problems` | Topic/problem reference rows | Join-safe catalog reference | No student progress evidence in catalog alone |
| `supabase_aggregates` | Table name, count, status, checked_at | Availability inventory | Counts are not user activity events |
| `manifest` / `manifest.json` | Source, status, row counts, timestamp, note | Feed health and freshness | `ok`, `skipped`, `error` are not interchangeable with true zero |

The source list above confirms **schemas exist in code**, not that access, historical rows, retention, or permissions are approved. Additional signup, referral, progress, public-profile and catalog-projection feeds require their own scoped review and explicit schema approval; never export raw auth tables as a shortcut.

## Approved private-transfer contract (proposal, v1)

Each transfer must have an immutable batch ID, source dataset, project, provider window, collection UTC timestamp, provider timezone/grain, row count, checksum, and a `status` of `ok`, `partial`, `skipped`, or `error`. Include a signed-off allowlist of columns and dimension semantics. Transfer only completed days for daily reporting.

The worker should normalize additive daily counts to a composite key:

```text
(source, project, UTC_day, metric, dimension, dimension_value)
```

- Upsert by the complete key; record batch checksums and latest accepted source version. **Do not** let an older partial batch overwrite newer validated data.
- Preserve original provider uniqueness grain. Summing daily visitor uniques means **visitor-days**, not weekly unique people. Do not sum route, device or country uniques into global unique visitors.
- Store source timestamps separately from event timestamps and report max event day as `data_through`; a successful ingestion on Tuesday does not imply Tuesday's data are complete.
- Record per-source bounds, known missing days, incomplete windows, duplicate/conflict counts, last successful collection and schema version. Missing/failed/skipped/partial must remain distinct from zero traffic.
- Deny unapproved columns (rather than silently storing them). Do not ingest notes, whiteboard or private sheet contents, email addresses, referral browser IDs, arbitrary free text, payment payloads or secrets.
- Restricted account joins require a separately approved stable pseudonymous key, a defined rotation/deletion policy, and a private output boundary. No account-level public exports; suppress small groups.

## Metric readiness matrix

| Metric | Prerequisites | Honest outcome before verification |
| --- | --- | --- |
| Daily visitors/pageviews and route/referrer trends | Approved production Vercel exports; complete daily windows | `unavailable` or `provisional` with reason |
| Signup-to-activation by tracked referral | Dated signup, referral, first completion, eligible denominators | `unavailable` until validated source and 7-day window |
| D1/D7/D30 retention | Append-only meaningful learning actions; complete observation windows | `unavailable` (progress snapshots alone are insufficient) |
| Top topics/sheets and public profile growth | Approved progress metadata/catalog, timestamped profiles, min-volume | Provisional only; suppress small cohorts |
| p75 web vitals, GitHub flows | Dated provider snapshots and supported aggregation | No averaging p75 values or inventing event timestamps |
| 7/28-day traffic forecast | Verified complete daily history and rolling-origin backtests | No forecast until baseline evaluated |
| Learner inactivity risk | Consented history, 28-day complete outcomes, time-split evaluation | No per-user scores or outreach until approved |
| Billing churn | Provider-verified billing source (#108/#109) | Unsupported |

For each report/export include `metric_version`, `source`, `data_through`, `filters`, `sample_size`, `coverage_status`, and a human-readable explanation of gaps. For the weekly digest, compare equivalent periods and publish counts/denominators, not only percentage changes.

## Required validation before using real data

1. Provision a **private** analytics repo, separate database/storage, own scheduler, least-privilege private-export reader, budget limits and retention/deletion policy.
2. Confirm the worker identity cannot query or mutate Studio primary and has no Studio service-role secret or production endpoint. Save proof from the infrastructure owner.
3. Approve source-by-source access, permitted fields, timezone, privacy classification, freshness, history and allowed export destinations.
4. Test duplicate/overlapping/late snapshots, failed feeds, partial days, replay and rollback. An interrupted source must mark only affected analytics stale without changing Studio.
5. Disable analytics scheduler; verify Studio collection/deployment/auth/workflows are unaffected. Repeat with feed interruption and a backfill replay.
6. Run local unit/integration tests, then verify private deployment access, encryption, logging redaction, storage retention and shared small-group suppression before publishing results.

## External prototype handoff

A separate **offline Python/SQLite prototype** exists outside this GitHub repo. It supports validated aggregate traffic snapshots, source coverage and catalog, daily/weekly growth, CSV/JSON exports, and provisional content/profile reports. Its synthetic-data tests were run separately; no production isolation or real-feed test has been performed. Its current product activation and retention reports are deliberately unavailable until complete approved observation windows exist. It is **not bundled here** to avoid placing the standalone worker in Studio's public app repository.

**Review disposition:** This PR can be merged as a Phase 0 documentation milestone. It must not be labeled as implementing/closing the full #200 roadmap; the code, deployment, permissions, historical feeds, digest and ML milestones belong to the separate private analytics project.
