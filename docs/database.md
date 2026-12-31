# Supabase Database Foundation

## Overview

DSA Studio uses Supabase PostgreSQL as the database foundation for user profiles, personal learning sheets, drafts, published snapshots, and sheet sharing metadata.

## Run the app with Docker

Run these commands from the repository root:

```sh
docker compose --env-file .env.example up --build -d
docker compose ps
```

Open http://localhost:3000. This starts the production-style TanStack app in guest mode, with practice and visualizations available immediately. The container serves client assets, server-rendered pages, and the app's API handlers. Use `docker compose logs -f app` to follow logs and `docker compose down` to stop it. For hot reload, run `npm ci` and `npm run dev` on the host.

### Connect a Supabase project

Copy `.env.example` to `.env.docker` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's public API values. Build with `docker compose --env-file .env.docker up --build -d`. The Vite variables are baked into the client build. Keep administrative database credentials and OAuth provider secrets in Supabase.

To use the local database stack, run the [local Supabase setup](#local-development) first. Use `http://127.0.0.1:54321` as `VITE_SUPABASE_URL` and its local publishable key. Set `SUPABASE_SERVER_URL=http://host.docker.internal:54321` on Docker Desktop so the container can reach the same stack. On Linux, use an address reachable from the container, or add `host.docker.internal:host-gateway` under `services.app.extra_hosts` in a local Compose override. Enable your OAuth provider in the chosen Supabase project to test sign-in. The app callback is `http://localhost:3000/auth/callback`. If you change `APP_PORT`, update the callback allowlist to match.

Google sign-in is implemented through Supabase Auth and is hidden by default. To enable it, configure the Google OAuth client credentials in Supabase Auth, add Supabase's provider callback URL in the Google Cloud Console, and allowlist the app callback URL in Supabase's redirect settings. Set `VITE_GOOGLE_AUTH_ENABLED=true` in `.env.docker` (or the build environment for your deployment), then rebuild the app. Keep the Google client secret in Supabase; it must not be added to a `VITE_` variable.

For deployment, use the existing full-stack app host with managed Supabase, or run the Node container on a container host. Keep the app and Supabase in nearby regions. The Node container exposes `GET /healthz` for liveness and can be replicated because persistent user data lives in Supabase. Application requests use Supabase Auth and its HTTP data API, so they share the project's Postgres and connection pool.

The database is managed through version-controlled SQL migrations. Existing guest learning features and local progress tracking remain independent of the database.

## Prerequisites

- Node.js and npm
- Docker Desktop or a compatible container runtime
- Supabase CLI v3.5.0

## Local Development

Start Docker and run the following commands from the repository root:

```bash
npx supabase@3.5.0 start
npx supabase@3.5.0 migration up
```

Supabase Studio is available at `http://127.0.0.1:54323` with the default local configuration.

View the local service configuration:

```bash
npx supabase@3.5.0 status
```

Stop the local development stack when it is no longer needed:

```bash
npx supabase@3.5.0 stop
```

## Database Architecture

The `user_progress` table keeps each user's completion, revision, bookmark,
notes, and problem-specific whiteboard data together. Whiteboards are saved
through the existing idempotent progress operation, which applies drawing and
progress changes together and preserves fields outside the patch.

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : has
    PROFILES ||--o{ SHEETS : owns
    SHEETS ||--o{ SHEET_SHARE_LINKS : contains
```

### Profiles

Stores user profile information.

| Column       | Type        | Description                        |
| ------------ | ----------- | ---------------------------------- |
| id           | UUID        | Primary key referencing auth.users |
| username     | TEXT        | Unique optional username           |
| display_name | TEXT        | User display name                  |
| avatar_url   | TEXT        | Avatar URL                         |
| bio          | TEXT        | Profile description                |
| github_url   | TEXT        | GitHub profile URL                 |
| created_at   | TIMESTAMPTZ | Creation timestamp                 |
| updated_at   | TIMESTAMPTZ | Last update timestamp              |

Profile metadata is nullable to support authentication providers that may not supply every field.

### Sheets

Stores personal learning sheets and their draft and published content.

| Column            | Type        | Description             |
| ----------------- | ----------- | ----------------------- |
| id                | UUID        | Primary key             |
| owner_id          | UUID        | References profiles.id  |
| title             | TEXT        | Required nonblank title |
| description       | TEXT        | Optional description    |
| tags              | TEXT[]      | Sheet tags              |
| draft_content     | JSONB       | Working draft           |
| published_content | JSONB       | Published snapshot      |
| status            | TEXT        | draft or published      |
| published_at      | TIMESTAMPTZ | Publication timestamp   |
| created_at        | TIMESTAMPTZ | Creation timestamp      |
| updated_at        | TIMESTAMPTZ | Last update timestamp   |
| copied_from_hash  | TEXT        | Copied share link hash  |

Published sheets must have a published snapshot and publication timestamp.

Published snapshots remain private until a dedicated publishing and sharing mechanism is implemented.

### Sheet Share Links

Stores share-link metadata without a dedicated raw-token column.

| Column     | Type        | Description                     |
| ---------- | ----------- | ------------------------------- |
| id         | UUID        | Primary key                     |
| sheet_id   | UUID        | References sheets.id            |
| token_hash | TEXT        | Unique SHA-256 hexadecimal hash |
| expires_at | TIMESTAMPTZ | Optional expiration             |
| revoked_at | TIMESTAMPTZ | Optional revocation timestamp   |
| created_at | TIMESTAMPTZ | Creation timestamp              |

Future sharing services must generate secure random tokens, hash them before insertion, and enforce expiration and revocation during token verification.

The database constraint validates hash format but cannot independently establish that a submitted value was generated by hashing a secure token.

## Relationships and Constraints

- Each authentication user can have one profile.
- Each profile can own multiple sheets.
- Each sheet can have multiple share links.
- Foreign keys enforce referential integrity.
- Cascading deletion removes dependent records.
- Usernames and token hashes have uniqueness constraints.
- Each owner can hold one copy per share link.
- Sheet titles cannot be blank.
- Sheet status must be draft or published.
- Profile and sheet update timestamps are maintained automatically.

Indexes are provided for sheet ownership and share-link relationship lookups.

## Row-Level Security

RLS is enabled on every application table. Ownership is verified using PostgreSQL's Supabase authentication context through `auth.uid()`.

### Profiles

Authenticated users may insert, select, and update their own profile. They cannot access or modify another user's profile.

Profile insertion supports the first-login initialization flow. Direct profile deletion is not granted to ordinary authenticated clients.

### Sheets

Authenticated users may create, read, update, and delete their own sheets.

Both USING and WITH CHECK conditions enforce ownership and prevent unauthorized ownership changes.

### Share Links

Authenticated users may manage links only when they own the associated sheet.

Other users cannot enumerate or modify those links.

### Permission Matrix

| Operation              | Owner   | Other user        | Anonymous visitor |
| ---------------------- | ------- | ----------------- | ----------------- |
| Read profile           | Allowed | Denied            | Denied            |
| Update profile         | Allowed | Denied            | Denied            |
| Read sheet             | Allowed | Denied            | Denied            |
| Create own sheet       | Allowed | Denied for others | Denied            |
| Update or delete sheet | Allowed | Denied            | Denied            |
| Manage share links     | Allowed | Denied            | Denied            |

No anonymous table privileges are granted for these three tables.

## Environment Variables

The planned application authentication integration uses:

```dotenv
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

Use the local Supabase URL and publishable key from the development stack.

These variables are intended for the application integration; the database migrations themselves do not require frontend credentials.

Never expose a service-role key, secret API key, database password, or private JWT signing key through VITE-prefixed variables or committed configuration.

## Database Migrations

All schema and security changes must be introduced through SQL migrations in `supabase/migrations/`.

Create a new migration:

```bash
npx supabase@3.5.0 migration new descriptive_name
```

Apply pending local migrations:

```bash
npx supabase@3.5.0 migration up
```

Inspect migration history:

```bash
npx supabase@3.5.0 migration list
```

Recreate a disposable local database:

```bash
npx supabase@3.5.0 db reset
```

**Warning:** Resetting discards local database data. Do not target production databases with development reset commands.

### Apply migrations to a hosted project

Use an account with permission to manage the project. From the repository root, set the project reference to the one in your `VITE_SUPABASE_URL`. For example, the reference in `https://example-ref.supabase.co` is `example-ref`.

```bash
dsa_supabase_project_ref='replace-with-your-project-ref'
npx supabase@3.5.0 login
npx supabase@3.5.0 db push --remote="$dsa_supabase_project_ref" --dry-run
```

Compare the preview with the SQL files in [`supabase/migrations/`](../supabase/migrations/). A new project should list every migration in the checkout in version order. An existing project should list only the versions missing from its remote migration history. Stop if the preview targets the wrong project or shows unexpected migrations.

```bash
npx supabase@3.5.0 db push --remote="$dsa_supabase_project_ref"
npx supabase@3.5.0 migration list --remote="$dsa_supabase_project_ref"
```

Before testing GitHub sign-in, confirm that all expected versions from the preview now appear in the remote migration history. For an existing project, review its migration history and take a backup before applying pending migrations.

See Supabase's [deployment guide](https://supabase.com/docs/guides/deployment/database-migrations).

## Database Security Testing

The database tests use pgTAP and execute real SQL operations under authenticated and anonymous database roles.

Run:

```bash
npx supabase@3.5.0 test db
```

| Test suite             | Assertions |
| ---------------------- | ---------: |
| Schema and constraints |         18 |
| Profile RLS            |         15 |
| User progress RLS      |         28 |
| Progress operations    |         27 |
| Sheet RLS              |         14 |
| Share-link RLS         |         14 |
| Sheet publication      |         16 |
| Studio cards           |          5 |
| Public profiles        |         25 |
| Public profile handles |         12 |
| Total                  |        174 |

The tests cover foreign keys, unique constraints, ownership restrictions, unauthorized writes, anonymous access, token hash validation, profile initialization compatibility, aggregate-only public progress, and cascading deletion.

Tests create temporary fixtures inside transactions and roll them back after execution.

Run database linting:

```bash
npx supabase@3.5.0 db lint --schema public --level warning --fail-on warning
```

## Authentication Compatibility

The profiles table supports idempotent profile initialization using an insert with conflict handling on the authentication user ID.

Database tests verify repeated initialization and preservation of existing customized profile information.

Live OAuth, browser session management, and provider integration are tested separately as part of the authentication implementation.

## Out of Scope

- GitHub OAuth and login interfaces
- Cloud migration of existing guest progress
- Sheet editing interfaces
- Publishing APIs
- Public sheet discovery
- Share-token generation and validation APIs
- Frontend profile management

### Unlisted sheet publishing

Apply `supabase/migrations/20261208120000_add_sheet_publication.sql` to the Supabase project used by the deployment. It adds the RPCs that publish, resolve, and revoke links.

Publishing replaces the previous link and copies the saved title, description, and ordered catalog problem IDs into a separate snapshot. People who receive the full URL can open that snapshot without signing in. Guests cannot query a list of sheets or links. The database stores only a hash of the URL token. Copy the URL when it is issued. Publishing another URL disables the previous one. Deleting a sheet also deletes its links, so any active URL stops working.

Signed-in viewers can copy a snapshot into a private draft of their own. The copy keeps the title, description, and problem order, leaves out problems that are no longer in the catalog, and does not change when the source sheet is edited, republished, or revoked. Each copy stores a hash of the URL token, which is unique per owner, so copying the same link twice does not create a duplicate and one account cannot block another. Apply `supabase/migrations/20261227090000_deduplicate_sheet_copies.sql` before deploying this feature.

### Public profiles, profile cards and Google sign-up

Apply the migrations in order, including `supabase/migrations/20261212180000_profile_page_and_follows.sql`, before deploying public profiles. The app uses the existing Supabase publishable key. The card and follow tables require row-level security.

If the production profile shows totals but daily activity is unavailable, check the `read_profile_page` RPC. A `PGRST202` response can indicate that the profile schema was omitted from the hosted deployment. For DSA Studio production, run **Deploy public profile schema** from `main` in GitHub Actions. It uses the repository's `SUPABASE_DB_URL` and applies only the three existing profile-page, handle, and follow-list migrations. Then open a public profile with recent solves while signed out and check that the Activity heatmap appears.

Configure [Google in Supabase Auth](https://supabase.com/docs/guides/auth/social-login/auth-google) with the OAuth client ID and secret. Register the Supabase provider callback in Google and allow the app's `/auth/callback` URL in Supabase. Keep the provider secret in Supabase. The default login screen offers Google and GitHub. Set `VITE_GOOGLE_AUTH_ENABLED=false` at build time for installations without Google.

The public URL uses `/profile/<handle>` when a handle is available and the profile UUID otherwise. The `20261213113000_public_profile_handles.sql` migration starts with available provider usernames. Owners can choose a handle in Edit profile. Previous handles, profile UUIDs and published card links redirect to the current URL. The page shows identity, aggregate practice stats and any published card. The activity heatmap and following profiles without a published card require the profile-page migration. The `20261213120000_public_profile_follow_lists.sql` migration adds public follower and following counts and lists containing profile IDs, usernames and display names.

Owners edit profile details and cards from the public page. Visitors see the same practice totals, UTC activity heatmap and published card. The profile refreshes Studio totals while open. Published card stats from linked platforms refresh automatically with a five-minute provider cache. The card keeps the last available values when a provider is temporarily unavailable.

Only aggregate progress is exposed by the public-profile RPC. Individual problem rows, notes and bookmarks remain private; the RPC does not return them. A private card save stores a separate snapshot. Publishing exposes that snapshot to anyone with the profile link, and making the card private hides it while preserving the basic profile and aggregate progress.

The owner chooses which handles, photo and stats to include on the optional card. Fetch stats sends the selected public IDs to the server. CodeChef uses the third-party codechef-api.vercel.app endpoint. Other platforms use their own public endpoints. Results are cached for five minutes. Rate limits and unrated accounts can leave a link without stats. GitHub star totals are omitted above 1,000 public repositories. Linked handles are not proof of account ownership.

For a smoke check, sign in without creating a card and open the canonical profile URL in a signed-out browser. Confirm that identity and aggregate progress appear but individual progress records do not. Then publish a card and verify it appears at the same URL. A second account should be able to follow and unfollow the profile before or after its owner publishes a card. Making the card private hides the card and keeps the public profile, aggregate progress and followers visible.
