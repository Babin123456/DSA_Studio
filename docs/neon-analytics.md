# Neon Free Aggregate Product Analytics

## Architecture
- **Supabase** remains the authoritative store for authentication, profiles, progress, sheets, and billing entitlements.
- **Neon Postgres (Free tier)** stores only derived, rebuildable daily aggregate rollups (`utc_date`, funnel counts, and topic totals). No `account_id`, email, or user notes are ever written to Neon.

## Quota & Failure Isolation
- All Neon writes go through `publishRollupSafely()`, which catches sleep/quota/network errors so checkout, sign-in, lessons, and progress remain 100% available.
- Rollups are idempotent by `utc_date` and can be backfilled or rebuilt from Supabase event logs at any time.
