const ANALYTICS_COLUMNS = [
  "window_start",
  "window_end",
  "dimension",
  "value",
  "pageviews",
  "visitors",
  "event_count",
] as const;

export const TELEMETRY_DATASETS = {
  vercel_account: {
    source: "vercel",
    description: "Authenticated Vercel account and team summary metadata.",
    fileName: "vercel_account.csv",
    alwaysPrivate: true,
    columns: [
      "entity_type",
      "id",
      "name",
      "slug",
      "email_redacted",
      "default_team_id",
      "created_at",
    ],
  },
  vercel_projects: {
    source: "vercel",
    description: "Vercel projects configuration and linked Git repository metadata.",
    fileName: "vercel_projects.csv",
    alwaysPrivate: false,
    columns: [
      "id",
      "name",
      "framework",
      "node_version",
      "build_command",
      "output_directory",
      "root_directory",
      "live",
      "repo_type",
      "repo_name",
      "production_branch",
      "created_at",
      "updated_at",
    ],
  },
  vercel_deployments: {
    source: "vercel",
    description: "Recent Vercel deployments across accessible projects.",
    fileName: "vercel_deployments.csv",
    alwaysPrivate: false,
    columns: [
      "uid",
      "project_id",
      "project_name",
      "target",
      "state",
      "source",
      "url",
      "git_ref",
      "git_sha",
      "creator_username",
      "created_at",
      "ready_at",
      "build_duration_ms",
    ],
  },
  vercel_domains: {
    source: "vercel",
    description: "Vercel domains and production aliases.",
    fileName: "vercel_domains.csv",
    alwaysPrivate: false,
    columns: [
      "record_type",
      "name",
      "project_id",
      "verified",
      "service_type",
      "redirect",
      "deployment_id",
      "created_at",
      "updated_at",
    ],
  },
  vercel_env_metadata: {
    source: "vercel",
    description: "Vercel environment variable metadata including keys, types, and targets.",
    fileName: "vercel_env_metadata.csv",
    alwaysPrivate: true,
    columns: [
      "project_id",
      "project_name",
      "env_id",
      "key",
      "type",
      "targets",
      "git_branch",
      "configuration_id",
      "created_at",
      "updated_at",
    ],
  },
  vercel_edge_configs: {
    source: "vercel",
    description: "Vercel Edge Config stores metadata.",
    fileName: "vercel_edge_configs.csv",
    alwaysPrivate: false,
    columns: [
      "id",
      "slug",
      "owner_id",
      "digest",
      "size_in_bytes",
      "item_count",
      "created_at",
      "updated_at",
    ],
  },
  vercel_integrations: {
    source: "vercel",
    description: "Installed Vercel integration configurations metadata.",
    fileName: "vercel_integrations.csv",
    alwaysPrivate: true,
    columns: [
      "id",
      "integration_id",
      "slug",
      "owner_id",
      "installation_type",
      "source",
      "created_at",
      "updated_at",
    ],
  },
  vercel_analytics_countries: {
    source: "vercel",
    description: "Production page views and visitors by country in the latest reporting window.",
    fileName: "vercel_analytics_countries.csv",
    alwaysPrivate: true,
    columns: ANALYTICS_COLUMNS,
  },
  vercel_analytics_traffic: {
    source: "vercel",
    description: "Production traffic by day, route, referrer hostname, device, browser, and OS.",
    fileName: "vercel_analytics_traffic.csv",
    alwaysPrivate: true,
    columns: ANALYTICS_COLUMNS,
  },
  vercel_analytics_events: {
    source: "vercel",
    description: "Production custom event and visitor counts by event name.",
    fileName: "vercel_analytics_events.csv",
    alwaysPrivate: true,
    columns: ANALYTICS_COLUMNS,
  },
  vercel_speed_insights: {
    source: "vercel",
    description: "Daily p75 production Core Web Vitals, FCP, and TTFB from Speed Insights.",
    fileName: "vercel_speed_insights.csv",
    alwaysPrivate: true,
    columns: [
      "bucket_start",
      "window_start",
      "window_end",
      "metric",
      "aggregation",
      "value",
      "unit",
    ],
  },
  github_repo: {
    source: "github",
    description: "GitHub repository summary metrics.",
    fileName: "github_repo.csv",
    alwaysPrivate: false,
    columns: [
      "full_name",
      "default_branch",
      "visibility",
      "stars",
      "forks",
      "watchers",
      "open_issues",
      "size_kb",
      "language",
      "license",
      "pushed_at",
      "updated_at",
    ],
  },
  github_workflows: {
    source: "github",
    description: "Recent GitHub Actions workflow runs.",
    fileName: "github_workflows.csv",
    alwaysPrivate: false,
    columns: [
      "id",
      "name",
      "run_number",
      "event",
      "status",
      "conclusion",
      "head_branch",
      "head_sha",
      "actor",
      "html_url",
      "created_at",
      "updated_at",
      "duration_ms",
    ],
  },
  github_issues_prs: {
    source: "github",
    description: "Recent GitHub issues and pull requests metadata.",
    fileName: "github_issues_prs.csv",
    alwaysPrivate: false,
    columns: [
      "number",
      "kind",
      "state",
      "title",
      "author",
      "labels",
      "comments",
      "html_url",
      "created_at",
      "updated_at",
      "closed_at",
    ],
  },
  github_contributors: {
    source: "github",
    description: "GitHub repository contributor counts.",
    fileName: "github_contributors.csv",
    alwaysPrivate: false,
    columns: ["login", "type", "contributions", "html_url"],
  },
  github_releases: {
    source: "github",
    description: "GitHub releases metadata.",
    fileName: "github_releases.csv",
    alwaysPrivate: false,
    columns: [
      "id",
      "tag_name",
      "name",
      "draft",
      "prerelease",
      "author",
      "published_at",
      "html_url",
    ],
  },
  github_traffic_views: {
    source: "github",
    description: "GitHub repository views and unique visitors by UTC day.",
    fileName: "github_traffic_views.csv",
    alwaysPrivate: true,
    columns: ["day", "count", "uniques"],
  },
  github_traffic_clones: {
    source: "github",
    description: "GitHub repository full clones and unique cloners by UTC day.",
    fileName: "github_traffic_clones.csv",
    alwaysPrivate: true,
    columns: ["day", "count", "uniques"],
  },
  github_traffic_referrers: {
    source: "github",
    description: "GitHub top referring sources in the latest 14-day window.",
    fileName: "github_traffic_referrers.csv",
    alwaysPrivate: true,
    columns: ["referrer", "count", "uniques"],
  },
  github_traffic_paths: {
    source: "github",
    description: "GitHub most viewed repository paths in the latest 14-day window.",
    fileName: "github_traffic_paths.csv",
    alwaysPrivate: true,
    columns: ["path", "title", "count", "uniques"],
  },
  github_stargazers: {
    source: "github",
    description: "Current GitHub stargazers with timestamps.",
    fileName: "github_stargazers.csv",
    alwaysPrivate: true,
    columns: ["id", "login", "source_at"],
  },
  github_forks: {
    source: "github",
    description: "Current visible GitHub forks with owner and creation time.",
    fileName: "github_forks.csv",
    alwaysPrivate: true,
    columns: ["id", "login", "source_at", "full_name"],
  },
  github_subscribers: {
    source: "github",
    description: "Current GitHub repository subscribers.",
    fileName: "github_subscribers.csv",
    alwaysPrivate: true,
    columns: ["id", "login", "source_at"],
  },
  github_languages: {
    source: "github",
    description: "GitHub repository source bytes by language.",
    fileName: "github_languages.csv",
    alwaysPrivate: true,
    columns: ["language", "bytes"],
  },
  github_commit_activity: {
    source: "github",
    description: "GitHub weekly and daily commit activity for the last year.",
    fileName: "github_commit_activity.csv",
    alwaysPrivate: true,
    columns: ["week", "total", "sun", "mon", "tue", "wed", "thu", "fri", "sat"],
  },
  github_release_assets: {
    source: "github",
    description: "GitHub release asset download counts.",
    fileName: "github_release_assets.csv",
    alwaysPrivate: true,
    columns: ["id", "release_tag", "name", "downloads"],
  },
  supabase_aggregates: {
    source: "supabase",
    description:
      "Aggregate row counts for public Supabase tables (no personal data or row contents).",
    fileName: "supabase_aggregates.csv",
    alwaysPrivate: true,
    columns: ["table_name", "row_count", "status", "checked_at"],
  },
  catalog_topics: {
    source: "catalog",
    description: "DSA Studio topic catalog summary.",
    fileName: "catalog_topics.csv",
    alwaysPrivate: false,
    columns: ["id", "slug", "title", "category", "problem_count"],
  },
  catalog_problems: {
    source: "catalog",
    description: "DSA Studio curated problem catalog snapshot.",
    fileName: "catalog_problems.csv",
    alwaysPrivate: false,
    columns: ["id", "title", "difficulty", "platform", "topics", "url"],
  },
  manifest: {
    source: "system",
    description: "Snapshot manifest with collection timestamps, status, and row counts.",
    fileName: "manifest.csv",
    alwaysPrivate: false,
    columns: [
      "dataset",
      "source",
      "status",
      "row_count",
      "file_name",
      "bytes",
      "updated_at",
      "last_successful_at",
      "newest_source_date",
      "note",
    ],
  },
} as const;

export type TelemetryDatasetName = keyof typeof TELEMETRY_DATASETS;

export const TELEMETRY_DATASET_NAMES = Object.keys(TELEMETRY_DATASETS) as TelemetryDatasetName[];

export function isValidDatasetName(name: string): name is TelemetryDatasetName {
  return Object.prototype.hasOwnProperty.call(TELEMETRY_DATASETS, name);
}

const KNOWN_TOKEN_PATTERNS: readonly RegExp[] = [
  /vcp_[A-Za-z0-9_-]{16,}/g,
  /ghp_[A-Za-z0-9]{16,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /gho_[A-Za-z0-9]{16,}/g,
  /sbp_[A-Za-z0-9]{16,}/g,
  /sb_secret_[A-Za-z0-9_-]{12,}/g,
  /vercel_blob_rw_[A-Za-z0-9_-]{16,}/g,
  /Bearer\s+[A-Za-z0-9._-]{16,}/gi,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];

export function redactSecrets(
  input: string,
  extraSecrets: readonly (string | undefined)[] = [],
): string {
  let output = input;
  for (const secret of extraSecrets) {
    if (secret && secret.length >= 6) {
      output = output.split(secret).join("[REDACTED]");
    }
  }
  for (const pattern of KNOWN_TOKEN_PATTERNS) {
    output = output.replace(pattern, "[REDACTED]");
  }
  return output;
}

export interface TelemetryManifest {
  generatedAt: string;
  storageProvider: string;
  datasets: {
    dataset: TelemetryDatasetName;
    source: string;
    status: "ok" | "skipped" | "error" | "missing";
    rowCount: number;
    fileName: string;
    bytes: number;
    updatedAt: string | null;
    lastSuccessfulAt: string | null;
    newestSourceDate: string | null;
    note: string;
  }[];
}
