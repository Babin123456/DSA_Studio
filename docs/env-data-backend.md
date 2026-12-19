# Env Data CSV Backend

DSA Studio includes a scheduled telemetry pipeline that collects **all safe, non-secret metadata** from configured environment tokens (Vercel, GitHub, Supabase row counts, and the DSA catalog), stores snapshots as **private CSV files** in Supabase Storage (or Vercel Blob), and serves them through server-side API routes.

```mermaid
flowchart LR
    GHA["GitHub Actions<br/>(telemetry-sync.yml, every 6h)"] -->|"Read-only API calls"| Sources["Vercel REST API · GitHub API ·<br/>Supabase counts · src/data catalog"]
    Sources -->|"CSV + manifest.json<br/>(secret values stripped)"| Storage["Private Storage<br/>Supabase bucket: telemetry-csvs<br/>(or Vercel Blob)"]
    Client["Admin / Script / Dashboard"] -->|"Authorization: Bearer TELEMETRY_API_KEY"| API["TanStack Start API<br/>/api/telemetry & /api/telemetry/:dataset"]
    API -->|"Server-side fetch"| Storage
```

## Security Guarantees

- **No secret values are ever fetched or stored.** For Vercel env vars (`/v9/projects/{id}/env`), only metadata (`key`, `type`, `target`, `gitBranch`, timestamps) is saved — `decrypt=true` is never called and `value` is never read.
- **No personal user data is exported.** Account email addresses are masked (`k***@domain.com`). Supabase collection runs `HEAD` requests with `Prefer: count=exact` to retrieve table row counts only.
- **Private by default.** The `telemetry-csvs` Supabase Storage bucket has `public = false` and no anon/authenticated policies. API routes require `Authorization: Bearer <TELEMETRY_API_KEY>` (or `X-Telemetry-Key`) and return `503` if unconfigured.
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

### 1. Apply the Supabase Storage Migration

Run the migration in [`supabase/migrations/20261219043000_create_telemetry_storage.sql`](../supabase/migrations/20261219043000_create_telemetry_storage.sql) against your hosted Supabase project to create the private `telemetry-csvs` bucket.

### 2. Configure GitHub Actions Secrets

In **GitHub → Settings → Secrets and variables → Actions**, add:

- `VERCEL_TOKEN` — your Vercel personal/team access token (`vcp_...`)
- `VERCEL_TEAM_ID` *(optional)* — restrict Vercel API calls to a specific team
- `VERCEL_PROJECT_ID` *(optional)* — filter projects/deployments to one project
- `SUPABASE_URL` — your Supabase project URL (`https://<project>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — service role key for uploading to the private bucket

To store CSVs in **Vercel Blob** instead of Supabase Storage, set the repository variable `TELEMETRY_STORAGE_PROVIDER=vercel-blob` and add secret `BLOB_READ_WRITE_TOKEN`.

`GITHUB_TOKEN` is supplied automatically by GitHub Actions.

### 3. Configure Vercel Server Environment Variables

In **Vercel → Project → Settings → Environment Variables** (server-side; no `VITE_` prefix):

- `TELEMETRY_API_KEY` — strong random secret used to authenticate calls to `/api/telemetry*`
- `SUPABASE_SERVER_URL` or `VITE_SUPABASE_URL` — your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY` — service role key for reading private CSV snapshots
- `TELEMETRY_PUBLIC_DATASETS` *(optional)* — comma-separated allowlist of non-sensitive datasets (e.g. `catalog_topics,catalog_problems,github_repo`). Datasets marked **Always private** cannot be exposed publicly.

### 4. Trigger or Test Locally

Preview locally without uploading anything:

```bash
node --experimental-strip-types scripts/sync-telemetry.mjs --dry-run --out-dir ./tmp-telemetry
```

Or run the **Sync Telemetry CSVs** workflow manually from the GitHub **Actions** tab. By default it runs every 6 hours (`0 */6 * * *`).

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
