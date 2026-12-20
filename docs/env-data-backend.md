# Telemetry sync

GitHub Actions collects Vercel project metadata and aggregate Web Analytics for DSA Studio and writes the latest successful snapshots to Supabase Postgres. The job also publishes private CSVs for Vercel, GitHub, Supabase table counts, and the DSA catalog to Supabase Storage or Vercel Blob. The telemetry API serves the CSV snapshots.

```mermaid
flowchart LR
    GHA["GitHub Actions<br/>(telemetry-sync.yml, twice hourly)"] -->|"Read-only API calls"| Sources["Vercel REST API · GitHub API ·<br/>Supabase counts · src/data catalog"]
    Sources -->|"CSV + manifest.json<br/>(secret values stripped)"| Storage["Private Storage<br/>Supabase bucket: telemetry-csvs<br/>(or Vercel Blob)"]
    Sources -->|"Vercel and GitHub analytics"| Postgres["Supabase Postgres"]
    Client["Admin / Script / Dashboard"] -->|"Authorization: Bearer TELEMETRY_API_KEY"| API["TanStack Start API<br/>/api/telemetry & /api/telemetry/:dataset"]
    API -->|"Server-side fetch"| Storage
```

## Security Guarantees

- Environment variable snapshots contain keys, types, targets, branches, IDs, and timestamps. The sync uses Vercel's list endpoint and does not request decryption or copy value fields.
- Account email addresses are masked (`k***@domain.com`). Visitor analytics use aggregated counts, with country-level geography. The sync excludes visitor identifiers, IP addresses, raw event payloads, and application table contents. Counts for application tables come from `HEAD` requests with `Prefer: count=exact`.
- The telemetry table, write function, and analytics view are restricted to the Supabase service role. The `telemetry-csvs` bucket is private. API routes require `Authorization: Bearer <TELEMETRY_API_KEY>` or `X-Telemetry-Key` by default.
- **CSV injection protection & token redaction.** String cells beginning with formula characters (`=`, `+`, `-`, `@`, tab, CR) are neutralized, and known token patterns (`vcp_...`, `ghp_...`, `sb_secret_...`, JWTs) are redacted from status notes and logs.
- **Never use `VITE_*` prefixes** for `VERCEL_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, `BLOB_READ_WRITE_TOKEN`, or `TELEMETRY_API_KEY`.

## Collected Datasets

| Dataset | Source | Default Privacy | Description |
| --- | --- | --- | --- |
| `vercel_account` | Vercel | Always private | Authenticated user (masked email) and teams |
| `vercel_projects` | Vercel | API key required | Projects, framework, Node version, repo links |
| `vercel_deployments` | Vercel | API key required | Recent deployments, states, URLs, build durations |
| `vercel_domains` | Vercel | API key required | Domains and deployment aliases |
| `vercel_env_metadata` | Vercel | Always private | Env var keys, types, targets, branches (never values) |
| `vercel_edge_configs` | Vercel | API key required | Edge Config store metadata |
| `vercel_integrations` | Vercel | Always private | Installed integration configurations metadata |
| `vercel_analytics_countries` | Vercel | Always private | Visitors and page views by country |
| `vercel_analytics_traffic` | Vercel | Always private | Visitors and page views by day, route, referrer hostname, device type, browser, and OS |
| `vercel_analytics_events` | Vercel | Always private | Custom event and visitor counts by event name, where supported by the Vercel plan |
| `vercel_speed_insights` | Vercel | Always private | Daily p75 LCP, INP, CLS, FCP, and TTFB for production |
| `github_repo` | GitHub | API key required | Stars, forks, watchers, open issues, license |
| `github_workflows` | GitHub | API key required | Recent GitHub Actions workflow runs |
| `github_issues_prs` | GitHub | API key required | Recent issues and pull requests |
| `github_contributors` | GitHub | API key required | Contributor logins and counts |
| `github_releases` | GitHub | API key required | Releases metadata |
| `supabase_aggregates` | Supabase | Always private | Exact row counts for core tables (no row contents) |
| `catalog_topics` | Local catalog | API key required | Topic list and unique problem counts |
| `catalog_problems` | Local catalog | API key required | Full curated problem catalog snapshot |
| `manifest` | System | API key required | Run timestamp, status, row counts, and notes |

## Setup

### 1. Configure GitHub Actions Secrets

Add the following under **GitHub → Settings → Secrets and variables → Actions**.

- `VERCEL_TOKEN` — your Vercel personal/team access token (`vcp_...`)
- `VERCEL_TEAM_ID` — set the owning team ID for a team-owned project
- `VERCEL_PROJECT_ID` — set DSA Studio's project ID to enable Web Analytics collection and Postgres writes
- `SUPABASE_URL` — your Supabase project URL (`https://<project>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — server-only Supabase secret key or legacy service role key for database writes and private CSVs
- `SUPABASE_DB_URL` — the same project's Session pooler connection string from the Supabase **Connect** panel. Replace the password placeholder with the database password and percent-encode any special characters in the password.
- `TRAFFIC_TOKEN` — a fine-grained GitHub token scoped to DSA Studio with **Administration: Read** for traffic. It also authenticates the stargazer and subscriber lists, which GitHub restricts to repository admins and collaborators. GitHub Actions supplies `GITHUB_TOKEN` for the other datasets. [GitHub stargazer access](https://docs.github.com/en/rest/activity/starring#list-stargazers) · [GitHub subscriber access](https://docs.github.com/en/rest/activity/watching#list-watchers)

To store CSVs in **Vercel Blob**, create a private Blob store. Set the repository variable `TELEMETRY_STORAGE_PROVIDER=vercel-blob` and add the store's `BLOB_READ_WRITE_TOKEN` as an Actions secret. Postgres writes still use the Supabase credentials. [Vercel Blob private storage](https://vercel.com/docs/vercel-blob/private-storage)

Enable [Vercel Web Analytics](https://vercel.com/docs/analytics/quickstart) and [Speed Insights](https://vercel.com/docs/speed-insights/quickstart) for the DSA Studio project. The app already includes both client components. On Hobby, Speed Insights is available for one project and the sync uses its seven-day reporting window. If an Insights query fails, the previous performance snapshot is preserved.

The Hobby collector uses project metadata, aggregate Web Analytics, and Speed Insights. The full Usage dashboard is outside this sync. The Vercel CLI's CDN and compute metrics require Observability Plus, while the Hobby Usage dashboard provides its own project filter for viewing totals. [Vercel metrics feature access](https://vercel.com/docs/cli/metrics#feature-access) · [Usage dashboard](https://vercel.com/docs/pricing/manage-and-optimize-usage)

### 2. Deploy the schema and backfill telemetry

Run **Sync Telemetry CSVs** with **Apply pending Supabase telemetry migrations before syncing** selected. The workflow uses `SUPABASE_DB_URL` to apply the versioned telemetry migrations, then collects and writes the available data. Changes to telemetry migrations merged into `main` trigger the same sequence. The CLI records each applied migration in Supabase's migration history. [Supabase migration deployment](https://supabase.com/docs/guides/deployment/database-migrations)

Scheduled runs use the API credentials to refresh the Postgres datasets and publish CSVs. The sync creates the default private `telemetry-csvs` bucket if it is missing. If you configure a custom Supabase bucket, create it as private before running the workflow.

### 3. Configure Vercel Server Environment Variables

In **Vercel → Project → Settings → Environment Variables** (server-side; no `VITE_` prefix):

- `TELEMETRY_API_KEY` — strong random secret used to authenticate calls to `/api/telemetry*`
- For Supabase Storage, set `SUPABASE_SERVER_URL`, `SUPABASE_URL`, or `VITE_SUPABASE_URL` to the project URL and set `SUPABASE_SERVICE_ROLE_KEY`. If the workflow uses a custom bucket, set the same `TELEMETRY_SUPABASE_BUCKET` on the server.
- For Vercel Blob, set `TELEMETRY_STORAGE_PROVIDER=vercel-blob` and `BLOB_READ_WRITE_TOKEN` for the same private store used by Actions.
- If you customize `TELEMETRY_STORAGE_PREFIX`, use the same value in Actions and in the Vercel server environment. Both default to `latest`.
- `TELEMETRY_PUBLIC_DATASETS` *(optional)* — comma-separated allowlist of non-sensitive datasets (e.g. `catalog_topics,catalog_problems,github_repo`). Datasets marked **Always private** cannot be exposed publicly.

### 4. Trigger or Test Locally

Preview locally without uploading anything:

```bash
node --experimental-strip-types scripts/sync-telemetry.mjs --dry-run --out-dir ./tmp-telemetry
```

Run **Sync Telemetry CSVs** manually from the GitHub **Actions** tab. Scheduled runs start at minutes 17 and 47 of each hour (UTC). GitHub schedules can run late under load. [GitHub Actions schedule behavior](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows#scheduled-workflow-runs-are-delayed-or-dropped)

## Query Vercel data in Supabase

`public.vercel_telemetry_snapshots` stores one JSONB snapshot per project and dataset. Project settings, deployments, domains, aliases, and environment variable metadata are scoped to the selected project. Account, Edge Config, and integration metadata describe its owning account or team. The sync follows deployment, domain, and alias pagination. Failed collections preserve their previous successful snapshots. The `collected_at` column shows when each dataset was last refreshed.

`public.vercel_web_analytics` exposes the aggregate snapshots as queryable rows. The sync requests production traffic over the latest 28 UTC calendar days, including the current partial day, subject to Vercel's reporting window. Vercel can group lower-ranked values under `Others` at the 100-group limit. Country codes are available on named country rows, while `value` preserves the other buckets.

```sql
select country_code, value as country_bucket, visitors, pageviews, window_start, window_end
from public.vercel_web_analytics
where project_id = 'prj_your_dsa_studio_project'
  and dimension = 'country'
order by visitors desc;
```

`public.vercel_speed_insights` returns daily production p75 measurements with a UTC bucket timestamp, named metric, and unit. LCP, INP, FCP, and TTFB are in milliseconds. CLS is a unitless score.

## GitHub traffic and engagement

- `public.github_traffic_daily` retains repository page views, full clones, and per-day unique counts. The GitHub API returns the latest 14 days, and each sync updates dates already stored while keeping older rows. Per-day uniques can include the same visitor across days. [GitHub traffic API](https://docs.github.com/en/rest/metrics/traffic)
- `public.github_telemetry_snapshots` keeps the latest successful repository, workflow, issues and pull requests, contributors, releases, referrers, popular paths, stargazers, visible forks, subscribers, languages, commit activity, and release asset downloads. Referrers and paths describe traffic to the repository on GitHub.
- If GitHub denies access to the stargazer or subscriber list, the manifest marks the dataset as skipped and the previous snapshot remains available. Check that `TRAFFIC_TOKEN` can read those lists to populate them on future runs.
- `public.github_engagement_events` records the first membership snapshot and later observed additions and removals of stars, visible forks, and subscriptions. A fork removal means it disappeared from the list. Snapshot changes can only show what was visible at each run.
- `public.github_webhook_events` records exact delivered star creations and deletions and fork creations. For live events, add a GitHub repository webhook with JSON payloads, the **Stars** and **Forks** events, and the production URL ending with `/api/telemetry/github-webhook`. Set `GITHUB_TELEMETRY_REPOSITORY` and `GITHUB_TELEMETRY_WEBHOOK_SECRET` in the production server environment. Use the same secret in GitHub's webhook settings. Webhook events and observed snapshot changes can describe the same activity. [GitHub webhook events](https://docs.github.com/en/webhooks/webhook-events-and-payloads)

## Website referrals and sign-ups

Signed-in users can choose **Copy referral link** on their own profile. The link opens DSA Studio and records a unique browser per link. If that browser opens several links, the latest link gets credit for a new account created within 30 days of its recorded visit. Returning accounts and duplicate callbacks do not count as sign-ups. Set the server-side `SUPABASE_SERVICE_ROLE_KEY` on the website deployment so it can record visits and conversions.

`public.referral_analytics` reports each link owner's browser and signup counts. `public.site_signup_daily` reports daily sign-ups and referred sign-ups from accounts present in Supabase Auth. Both views are restricted to the service role. Use reviewed aggregate exports when sharing analytics externally.

## API Endpoints

All private requests require either `Authorization: Bearer <TELEMETRY_API_KEY>` or `X-Telemetry-Key: <TELEMETRY_API_KEY>`.

```bash
# List datasets and latest manifest metadata
curl -H "Authorization: Bearer $TELEMETRY_API_KEY" \
  https://your-app.vercel.app/api/telemetry

# Fetch every available dataset in one JSON bundle
curl -H "Authorization: Bearer $TELEMETRY_API_KEY" \
  https://your-app.vercel.app/api/telemetry/all

# Fetch one dataset as JSON (default)
curl -H "Authorization: Bearer $TELEMETRY_API_KEY" \
  https://your-app.vercel.app/api/telemetry/vercel_deployments

# Download one dataset as raw CSV
curl -H "Authorization: Bearer $TELEMETRY_API_KEY" \
  "https://your-app.vercel.app/api/telemetry/vercel_env_metadata?format=csv&download=1"
```
