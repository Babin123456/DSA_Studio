import {
  redactSecrets,
  TELEMETRY_DATASETS,
  TELEMETRY_DATASET_NAMES,
  type TelemetryDatasetName,
} from "./datasets.ts";
import { getTelemetrySupabaseConfig, getTelemetrySupabaseHeaders } from "./supabase.ts";
import { collectVercelSpeedInsights } from "./vercel-speed-insights.ts";

export interface CollectedDataset {
  dataset: TelemetryDatasetName;
  source: "vercel" | "github" | "supabase" | "catalog";
  status: "ok" | "skipped" | "error";
  rows: Record<string, unknown>[];
  note: string;
}

export interface CollectorOptions {
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  catalog?: {
    topics: readonly {
      slug: string;
      name: string;
      levels?: readonly { problems: readonly { id: string }[] }[];
      parts?: readonly { levels: readonly { problems: readonly { id: string }[] }[] }[];
    }[];
    problems: readonly {
      id: string;
      title: string;
      difficulty: string;
      platform: string;
      url: string;
    }[];
    placements: readonly { problemId: string; topicSlug: string }[];
  };
}

const REQUEST_TIMEOUT_MS = 15_000;
const SUPABASE_AGGREGATE_TABLES = [
  "profiles",
  "user_progress",
  "sheets",
  "sheet_share_links",
] as const;

function toIsoTimestamp(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString();
  }
  if (typeof value === "string") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
  }
  return "";
}

function maskEmail(email: unknown): string {
  if (typeof email !== "string" || !email.includes("@")) return "";
  const [local, domain] = email.split("@");
  if (!local || !domain) return "";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

async function fetchJson(
  url: string,
  headers: Record<string, string>,
  fetchImpl: typeof fetch,
  secrets: readonly (string | undefined)[],
  body?: Record<string, unknown>,
): Promise<
  | { ok: true; data: Record<string, unknown> | unknown[] }
  | { ok: false; status: number; message: string }
> {
  try {
    const response = await fetchImpl(url, {
      method: body ? "POST" : "GET",
      headers: body ? { ...headers, "Content-Type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: redactSecrets(`HTTP ${response.status} from ${new URL(url).pathname}`, secrets),
      };
    }
    const data = (await response.json()) as Record<string, unknown> | unknown[];
    return { ok: true, data };
  } catch (err) {
    const raw = err instanceof Error ? err.message : "Request failed";
    return {
      ok: false,
      status: 0,
      message: redactSecrets(raw, secrets),
    };
  }
}

function asArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === "object",
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function withTeamId(path: string, teamId: string | undefined, baseQuery = ""): string {
  const params = new URLSearchParams(baseQuery);
  if (teamId) params.set("teamId", teamId);
  const query = params.toString();
  return `https://api.vercel.com${path}${query ? `?${query}` : ""}`;
}

type VercelGet = (path: string, query?: string) => ReturnType<typeof fetchJson>;
type VercelRows =
  { rows: Record<string, unknown>[]; error?: never } | { rows?: never; error: string };

function readVercelRows(value: unknown): Record<string, unknown>[] | undefined {
  return Array.isArray(value) && value.every((row) => asRecord(row) !== null)
    ? (value as Record<string, unknown>[])
    : undefined;
}

async function listVercelRows(
  get: VercelGet,
  path: string,
  field: string,
  query: string,
  paginate: boolean,
): Promise<VercelRows> {
  const params = new URLSearchParams(query);
  const rows: Record<string, unknown>[] = [];
  const seen = new Set<number>();

  while (true) {
    const response = await get(path, params.toString());
    if (!response.ok) return { error: response.message };
    const body = asRecord(response.data);
    const page = readVercelRows(body?.[field]);
    if (!page) return { error: `Invalid ${field} response from ${path}.` };
    rows.push(...page);

    const next = asRecord(body?.pagination)?.next;
    if (!paginate || next === null || next === undefined) return { rows };
    if (typeof next !== "number" || !Number.isSafeInteger(next) || seen.has(next)) {
      return { error: `Invalid pagination cursor from ${path}.` };
    }
    seen.add(next);
    params.set("until", String(next));
  }
}

const VERCEL_DATASETS = TELEMETRY_DATASET_NAMES.filter(
  (name) => TELEMETRY_DATASETS[name].source === "vercel",
);
const VERCEL_ANALYTICS_REPORTS = [
  { dataset: "vercel_analytics_countries", dimensions: ["country"] },
  {
    dataset: "vercel_analytics_traffic",
    dimensions: ["day", "route", "referrerHostname", "deviceType", "browserName", "osName"],
  },
  { dataset: "vercel_analytics_events", dimensions: ["eventName"] },
] as const;

function isAnalyticsCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

async function collectVercelAnalytics(
  get: VercelGet,
  projectId: string | undefined,
  now: Date,
): Promise<CollectedDataset[]> {
  const since = new Date(now);
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - 27);
  const windowStart = since.toISOString();
  const windowEnd = now.toISOString();

  return Promise.all(
    VERCEL_ANALYTICS_REPORTS.map(async ({ dataset, dimensions }): Promise<CollectedDataset> => {
      const base = { dataset, source: "vercel" as const };
      if (!projectId) {
        return {
          ...base,
          status: "skipped",
          rows: [],
          note: "Set VERCEL_PROJECT_ID to collect Web Analytics.",
        };
      }

      const reports = await Promise.all(
        dimensions.map(async (dimension): Promise<VercelRows> => {
          const events = dimension === "eventName";
          const response = await get(
            `/v1/query/web-analytics/${events ? "events" : "visits"}/aggregate`,
            new URLSearchParams({
              projectId,
              since: windowStart,
              until: windowEnd,
              by: dimension,
              limit: "100",
            }).toString(),
          );
          if (!response.ok) return { error: `${dimension}: ${response.message}` };
          const data = readVercelRows(asRecord(response.data)?.data);
          if (!data) return { error: `Invalid Web Analytics data for ${dimension}.` };

          const rows: Record<string, unknown>[] = [];
          for (const item of data) {
            const value = item[dimension === "day" ? "timestamp" : dimension];
            const count = events ? item.count : item.pageviews;
            if (
              !isAnalyticsCount(item.visitors) ||
              !isAnalyticsCount(count) ||
              (value !== null && value !== undefined && typeof value !== "string") ||
              (dimension === "day" &&
                (typeof value !== "string" || !Number.isFinite(Date.parse(value))))
            ) {
              return { error: `Invalid Web Analytics row for ${dimension}.` };
            }
            rows.push({
              window_start: windowStart,
              window_end: windowEnd,
              dimension,
              value: value || null,
              pageviews: events ? null : count,
              visitors: item.visitors,
              event_count: events ? count : null,
            });
          }
          return { rows };
        }),
      );

      const errors = reports.flatMap((report) => (report.error ? [report.error] : []));
      return errors.length
        ? { ...base, status: "error", rows: [], note: errors.join("; ") }
        : { ...base, status: "ok", rows: reports.flatMap((report) => report.rows ?? []), note: "" };
    }),
  );
}

export async function collectVercelDatasets(
  options: CollectorOptions = {},
): Promise<CollectedDataset[]> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const token = env.VERCEL_TOKEN?.trim();
  const teamId = env.VERCEL_TEAM_ID?.trim() || undefined;
  const projectFilter = env.VERCEL_PROJECT_ID?.trim() || undefined;

  if (!token) {
    return VERCEL_DATASETS.map((dataset) => ({
      dataset,
      source: "vercel",
      status: "skipped",
      rows: [],
      note: "VERCEL_TOKEN is not configured.",
    }));
  }

  const secrets = [token];
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  const get: VercelGet = (path, query) =>
    fetchJson(withTeamId(path, teamId, query), headers, fetchImpl, secrets);
  const results: CollectedDataset[] = [];

  // 1. Account & teams
  const accountRows: Record<string, unknown>[] = [];
  const accountNotes: string[] = [];
  const userRes = await fetchJson("https://api.vercel.com/v2/user", headers, fetchImpl, secrets);
  if (userRes.ok) {
    const userObj = asRecord(asRecord(userRes.data)?.user);
    if (userObj) {
      accountRows.push({
        entity_type: "user",
        id: userObj.id ?? userObj.uid ?? "",
        name: userObj.name ?? userObj.username ?? "",
        slug: userObj.username ?? "",
        email_redacted: maskEmail(userObj.email),
        default_team_id: userObj.defaultTeamId ?? "",
        created_at: toIsoTimestamp(userObj.createdAt),
      });
    } else {
      accountNotes.push("Invalid Vercel user response.");
    }
  } else {
    accountNotes.push(`user: ${userRes.message}`);
  }

  if (!projectFilter || teamId) {
    const teamsRes = await listVercelRows(
      get,
      "/v2/teams",
      "teams",
      "limit=50",
      Boolean(projectFilter),
    );
    if (teamsRes.rows) {
      for (const team of teamsRes.rows) {
        if (projectFilter && team.id !== teamId) continue;
        accountRows.push({
          entity_type: "team",
          id: team.id ?? "",
          name: team.name ?? "",
          slug: team.slug ?? "",
          email_redacted: "",
          default_team_id: "",
          created_at: toIsoTimestamp(team.createdAt),
        });
      }
    } else {
      accountNotes.push(`teams: ${teamsRes.error}`);
    }
  }

  results.push({
    dataset: "vercel_account",
    source: "vercel",
    status: accountNotes.length === 0 ? "ok" : "error",
    rows: accountRows,
    note: accountNotes.join("; "),
  });

  // 2. Projects
  const projectList: { id: string; name: string }[] = [];
  const projectRows: Record<string, unknown>[] = [];
  let projectsRes: VercelRows;
  let projectOwnerId = teamId;
  if (projectFilter) {
    const response = await get(`/v9/projects/${encodeURIComponent(projectFilter)}`);
    const project = response.ok ? asRecord(response.data) : null;
    if (
      !project ||
      typeof project.id !== "string" ||
      !project.id.startsWith("prj_") ||
      (project.id !== projectFilter && project.name !== projectFilter)
    ) {
      const note = response.ok ? "Vercel returned an unexpected project." : response.message;
      return VERCEL_DATASETS.map((dataset) => ({
        dataset,
        source: "vercel",
        status: "error",
        rows: [],
        note,
      }));
    }
    projectsRes = { rows: [project] };
    if (typeof project.accountId === "string") projectOwnerId = project.accountId;
  } else {
    projectsRes = await listVercelRows(get, "/v9/projects", "projects", "limit=100", false);
  }
  if (projectsRes.rows) {
    for (const proj of projectsRes.rows) {
      const id = String(proj.id ?? "");
      const name = String(proj.name ?? "");
      const link = asRecord(proj.link);
      projectList.push({ id, name });
      projectRows.push({
        id,
        name,
        framework: proj.framework ?? "",
        node_version: proj.nodeVersion ?? "",
        build_command: proj.buildCommand ?? "",
        output_directory: proj.outputDirectory ?? "",
        root_directory: proj.rootDirectory ?? "",
        live: proj.live ?? "",
        repo_type: link?.type ?? "",
        repo_name: link?.repo ?? "",
        production_branch: link?.productionBranch ?? "",
        created_at: toIsoTimestamp(proj.createdAt),
        updated_at: toIsoTimestamp(proj.updatedAt),
      });
    }
    results.push({
      dataset: "vercel_projects",
      source: "vercel",
      status: "ok",
      rows: projectRows,
      note: "",
    });
  } else {
    results.push({
      dataset: "vercel_projects",
      source: "vercel",
      status: "error",
      rows: [],
      note: projectsRes.error,
    });
  }

  const projectId = projectFilter ? projectList[0]?.id : undefined;
  const projectParams = new URLSearchParams({ limit: "100" });
  if (projectId) projectParams.set("projectId", projectId);
  const projectQuery = projectParams.toString();
  const now = options.now?.() ?? new Date();
  const analytics = collectVercelAnalytics(get, projectId, now);
  const speedInsights = collectVercelSpeedInsights({
    projectId,
    ownerId: projectOwnerId,
    now,
    query: (body) =>
      fetchJson(withTeamId("/v2/observability/query", teamId), headers, fetchImpl, secrets, body),
  });

  // 3. Deployments
  const deployRes = await listVercelRows(
    get,
    "/v6/deployments",
    "deployments",
    projectQuery,
    Boolean(projectId),
  );
  if (deployRes.rows) {
    const deployRows = deployRes.rows.map((d) => {
      const meta = asRecord(d.meta);
      const creator = asRecord(d.creator);
      const created =
        typeof d.created === "number"
          ? d.created
          : typeof d.createdAt === "number"
            ? d.createdAt
            : null;
      const ready = typeof d.ready === "number" ? d.ready : null;
      const durationMs =
        created !== null && ready !== null && ready >= created ? ready - created : "";
      return {
        uid: d.uid ?? d.id ?? "",
        project_id: d.projectId ?? projectId ?? "",
        project_name: d.name ?? "",
        target: d.target ?? "preview",
        state: d.readyState ?? d.state ?? "",
        source: d.source ?? "",
        url: d.url ? `https://${String(d.url).replace(/^https?:\/\//, "")}` : "",
        git_ref: meta?.githubCommitRef ?? meta?.gitlabCommitRef ?? "",
        git_sha: meta?.githubCommitSha ?? meta?.gitlabCommitSha ?? "",
        creator_username: creator?.username ?? "",
        created_at: toIsoTimestamp(created),
        ready_at: toIsoTimestamp(ready),
        build_duration_ms: durationMs,
      };
    });
    results.push({
      dataset: "vercel_deployments",
      source: "vercel",
      status: "ok",
      rows: deployRows,
      note: "",
    });
  } else {
    results.push({
      dataset: "vercel_deployments",
      source: "vercel",
      status: "error",
      rows: [],
      note: deployRes.error,
    });
  }

  // 4. Domains & aliases
  const domainRows: Record<string, unknown>[] = [];
  const domainNotes: string[] = [];
  const domainsRes = await listVercelRows(
    get,
    projectId ? `/v9/projects/${encodeURIComponent(projectId)}/domains` : "/v5/domains",
    "domains",
    "limit=100",
    Boolean(projectId),
  );
  if (domainsRes.rows) {
    for (const domain of domainsRes.rows) {
      domainRows.push({
        record_type: "domain",
        name: domain.name ?? "",
        project_id: projectId ?? "",
        verified: domain.verified ?? "",
        service_type: domain.serviceType ?? "",
        redirect: domain.redirect ?? "",
        deployment_id: "",
        created_at: toIsoTimestamp(domain.createdAt),
        updated_at: toIsoTimestamp(domain.updatedAt),
      });
    }
  } else {
    domainNotes.push(`domains: ${domainsRes.error}`);
  }

  const aliasesRes = await listVercelRows(
    get,
    "/v4/aliases",
    "aliases",
    projectQuery,
    Boolean(projectId),
  );
  if (aliasesRes.rows) {
    for (const alias of aliasesRes.rows) {
      domainRows.push({
        record_type: "alias",
        name: alias.alias ?? "",
        project_id: alias.projectId ?? projectId ?? "",
        verified: true,
        service_type: "",
        redirect: alias.redirect ?? "",
        deployment_id: alias.deploymentId ?? "",
        created_at: toIsoTimestamp(alias.createdAt),
        updated_at: toIsoTimestamp(alias.updatedAt),
      });
    }
  } else {
    domainNotes.push(`aliases: ${aliasesRes.error}`);
  }

  results.push({
    dataset: "vercel_domains",
    source: "vercel",
    status: domainNotes.length === 0 ? "ok" : "error",
    rows: domainRows,
    note: domainNotes.join("; "),
  });

  // 5. Env var metadata ONLY (keys, targets, types — NEVER values or decrypt=true)
  const envRows: Record<string, unknown>[] = [];
  const envNotes: string[] = [];
  const projectsToInspect = projectList.slice(0, 25);
  for (const project of projectsToInspect) {
    if (!project.id) continue;
    const envRes = await listVercelRows(
      get,
      `/v9/projects/${encodeURIComponent(project.id)}/env`,
      "envs",
      "",
      false,
    );
    if (!envRes.rows) {
      envNotes.push(`${project.name || project.id}: ${envRes.error}`);
      continue;
    }
    for (const item of envRes.rows) {
      envRows.push({
        project_id: project.id,
        project_name: project.name,
        env_id: item.id ?? "",
        key: item.key ?? "",
        type: item.type ?? "",
        targets: Array.isArray(item.target) ? item.target.join(";") : "",
        git_branch: item.gitBranch ?? "",
        configuration_id: item.configurationId ?? "",
        created_at: toIsoTimestamp(item.createdAt),
        updated_at: toIsoTimestamp(item.updatedAt),
      });
    }
  }
  results.push({
    dataset: "vercel_env_metadata",
    source: "vercel",
    status: projectsRes.error || envNotes.length > 0 ? "error" : "ok",
    rows: envRows,
    note:
      projectList.length > 25
        ? `Inspected first 25 of ${projectList.length} projects. ${envNotes.join("; ")}`.trim()
        : (projectsRes.error ?? envNotes.join("; ")),
  });

  // 6. Edge Configs metadata
  const edgeRes = await get("/v1/edge-config");
  const configs = edgeRes.ok ? readVercelRows(edgeRes.data) : undefined;
  if (configs) {
    const edgeRows = configs.map((cfg) => ({
      id: cfg.id ?? "",
      slug: cfg.slug ?? "",
      owner_id: cfg.ownerId ?? "",
      digest: cfg.digest ?? "",
      size_in_bytes: cfg.sizeInBytes ?? "",
      item_count: cfg.itemCount ?? "",
      created_at: toIsoTimestamp(cfg.createdAt),
      updated_at: toIsoTimestamp(cfg.updatedAt),
    }));
    results.push({
      dataset: "vercel_edge_configs",
      source: "vercel",
      status: "ok",
      rows: edgeRows,
      note: "",
    });
  } else {
    results.push({
      dataset: "vercel_edge_configs",
      source: "vercel",
      status: "error",
      rows: [],
      note: edgeRes.ok ? "Invalid Edge Config response." : edgeRes.message,
    });
  }

  // 7. Integrations metadata
  const intRes = await get("/v1/integrations/configurations", "view=account");
  const integrations = intRes.ok ? readVercelRows(intRes.data) : undefined;
  if (integrations) {
    const intRows = integrations.map((cfg) => ({
      id: cfg.id ?? "",
      integration_id: cfg.integrationId ?? "",
      slug: cfg.slug ?? "",
      owner_id: cfg.ownerId ?? "",
      installation_type: cfg.installationType ?? "",
      source: cfg.source ?? "",
      created_at: toIsoTimestamp(cfg.createdAt),
      updated_at: toIsoTimestamp(cfg.updatedAt),
    }));
    results.push({
      dataset: "vercel_integrations",
      source: "vercel",
      status: "ok",
      rows: intRows,
      note: "",
    });
  } else {
    results.push({
      dataset: "vercel_integrations",
      source: "vercel",
      status: "error",
      rows: [],
      note: intRes.ok ? "Invalid integrations response." : intRes.message,
    });
  }

  return [...results, ...(await analytics), await speedInsights];
}

export async function collectGithubDatasets(
  options: CollectorOptions = {},
): Promise<CollectedDataset[]> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const repo = env.GITHUB_REPOSITORY?.trim();
  const token = env.GITHUB_TOKEN?.trim() || undefined;

  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    const names: TelemetryDatasetName[] = [
      "github_repo",
      "github_workflows",
      "github_issues_prs",
      "github_contributors",
      "github_releases",
    ];
    return names.map((dataset) => ({
      dataset,
      source: "github",
      status: "skipped",
      rows: [],
      note: "GITHUB_REPOSITORY is not configured.",
    }));
  }

  const secrets = [token];
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "DSA-Studio-Telemetry/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const [owner, repoName] = repo.split("/");
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;
  const results: CollectedDataset[] = [];

  // Repo summary
  const repoRes = await fetchJson(base, headers, fetchImpl, secrets);
  if (repoRes.ok) {
    const r = asRecord(repoRes.data) ?? {};
    const license = asRecord(r.license);
    results.push({
      dataset: "github_repo",
      source: "github",
      status: "ok",
      rows: [
        {
          full_name: r.full_name ?? repo,
          default_branch: r.default_branch ?? "",
          visibility: r.visibility ?? (r.private ? "private" : "public"),
          stars: r.stargazers_count ?? 0,
          forks: r.forks_count ?? 0,
          watchers: r.subscribers_count ?? r.watchers_count ?? 0,
          open_issues: r.open_issues_count ?? 0,
          size_kb: r.size ?? 0,
          language: r.language ?? "",
          license: license?.spdx_id ?? license?.name ?? "",
          pushed_at: toIsoTimestamp(r.pushed_at),
          updated_at: toIsoTimestamp(r.updated_at),
        },
      ],
      note: "",
    });
  } else {
    results.push({
      dataset: "github_repo",
      source: "github",
      status: "error",
      rows: [],
      note: repoRes.message,
    });
  }

  // Workflow runs
  const runsRes = await fetchJson(`${base}/actions/runs?per_page=100`, headers, fetchImpl, secrets);
  if (runsRes.ok) {
    const rows = asArray(asRecord(runsRes.data)?.workflow_runs).map((run) => {
      const actor = asRecord(run.actor);
      const start = run.run_started_at ?? run.created_at;
      const end = run.updated_at;
      const startMs = typeof start === "string" ? Date.parse(start) : NaN;
      const endMs = typeof end === "string" ? Date.parse(end) : NaN;
      const durationMs =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
          ? endMs - startMs
          : "";
      return {
        id: run.id ?? "",
        name: run.name ?? "",
        run_number: run.run_number ?? "",
        event: run.event ?? "",
        status: run.status ?? "",
        conclusion: run.conclusion ?? "",
        head_branch: run.head_branch ?? "",
        head_sha: typeof run.head_sha === "string" ? run.head_sha.slice(0, 12) : "",
        actor: actor?.login ?? "",
        html_url: run.html_url ?? "",
        created_at: toIsoTimestamp(run.created_at),
        updated_at: toIsoTimestamp(run.updated_at),
        duration_ms: durationMs,
      };
    });
    results.push({ dataset: "github_workflows", source: "github", status: "ok", rows, note: "" });
  } else {
    results.push({
      dataset: "github_workflows",
      source: "github",
      status: "error",
      rows: [],
      note: runsRes.message,
    });
  }

  // Issues & PRs
  const issuesRes = await fetchJson(
    `${base}/issues?state=all&per_page=100&sort=updated`,
    headers,
    fetchImpl,
    secrets,
  );
  if (issuesRes.ok) {
    const rows = asArray(issuesRes.data).map((item) => {
      const user = asRecord(item.user);
      const labels = asArray(item.labels)
        .map((l) => String(l.name ?? ""))
        .filter(Boolean);
      return {
        number: item.number ?? "",
        kind: item.pull_request ? "pr" : "issue",
        state: item.state ?? "",
        title: item.title ?? "",
        author: user?.login ?? "",
        labels: labels.join(";"),
        comments: item.comments ?? 0,
        html_url: item.html_url ?? "",
        created_at: toIsoTimestamp(item.created_at),
        updated_at: toIsoTimestamp(item.updated_at),
        closed_at: toIsoTimestamp(item.closed_at),
      };
    });
    results.push({ dataset: "github_issues_prs", source: "github", status: "ok", rows, note: "" });
  } else {
    results.push({
      dataset: "github_issues_prs",
      source: "github",
      status: "error",
      rows: [],
      note: issuesRes.message,
    });
  }

  // Contributors
  const contribRes = await fetchJson(
    `${base}/contributors?per_page=100`,
    headers,
    fetchImpl,
    secrets,
  );
  if (contribRes.ok) {
    const rows = asArray(contribRes.data).map((c) => ({
      login: c.login ?? "",
      type: c.type ?? "",
      contributions: c.contributions ?? 0,
      html_url: c.html_url ?? "",
    }));
    results.push({
      dataset: "github_contributors",
      source: "github",
      status: "ok",
      rows,
      note: "",
    });
  } else {
    results.push({
      dataset: "github_contributors",
      source: "github",
      status: "error",
      rows: [],
      note: contribRes.message,
    });
  }

  // Releases
  const releasesRes = await fetchJson(`${base}/releases?per_page=100`, headers, fetchImpl, secrets);
  if (releasesRes.ok) {
    const rows = asArray(releasesRes.data).map((rel) => {
      const author = asRecord(rel.author);
      return {
        id: rel.id ?? "",
        tag_name: rel.tag_name ?? "",
        name: rel.name ?? "",
        draft: Boolean(rel.draft),
        prerelease: Boolean(rel.prerelease),
        author: author?.login ?? "",
        published_at: toIsoTimestamp(rel.published_at),
        html_url: rel.html_url ?? "",
      };
    });
    results.push({ dataset: "github_releases", source: "github", status: "ok", rows, note: "" });
  } else {
    results.push({
      dataset: "github_releases",
      source: "github",
      status: "error",
      rows: [],
      note: releasesRes.message,
    });
  }

  return results;
}

export async function collectSupabaseAggregates(
  options: CollectorOptions = {},
): Promise<CollectedDataset> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? (() => new Date());
  const config = getTelemetrySupabaseConfig(env);
  if (!config) {
    return {
      dataset: "supabase_aggregates",
      source: "supabase",
      status: "skipped",
      rows: [],
      note: "SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not configured.",
    };
  }

  const secrets = [config.key];
  const checkedAt = now().toISOString();
  const rows: Record<string, unknown>[] = [];
  let okCount = 0;

  for (const table of SUPABASE_AGGREGATE_TABLES) {
    try {
      const response = await fetchImpl(`${config.url}/rest/v1/${table}?select=*`, {
        method: "HEAD",
        headers: {
          ...getTelemetrySupabaseHeaders(config.key),
          Prefer: "count=exact",
          Range: "0-0",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok && response.status !== 206) {
        rows.push({
          table_name: table,
          row_count: "",
          status: `http_${response.status}`,
          checked_at: checkedAt,
        });
        continue;
      }
      const rangeHeader = response.headers.get("content-range") ?? "";
      const match = /\/(\d+)$/.exec(rangeHeader);
      rows.push({
        table_name: table,
        row_count: match ? Number(match[1]) : 0,
        status: "ok",
        checked_at: checkedAt,
      });
      okCount++;
    } catch (err) {
      const msg = redactSecrets(err instanceof Error ? err.message : "error", secrets);
      rows.push({
        table_name: table,
        row_count: "",
        status: msg.slice(0, 64),
        checked_at: checkedAt,
      });
    }
  }

  return {
    dataset: "supabase_aggregates",
    source: "supabase",
    status: okCount > 0 ? "ok" : "error",
    rows,
    note:
      okCount === SUPABASE_AGGREGATE_TABLES.length
        ? ""
        : `${okCount}/${SUPABASE_AGGREGATE_TABLES.length} tables reachable`,
  };
}

export function collectCatalogDatasets(options: CollectorOptions = {}): CollectedDataset[] {
  const catalog = options.catalog;
  if (!catalog) {
    return [
      {
        dataset: "catalog_topics",
        source: "catalog",
        status: "skipped",
        rows: [],
        note: "Catalog input not provided.",
      },
      {
        dataset: "catalog_problems",
        source: "catalog",
        status: "skipped",
        rows: [],
        note: "Catalog input not provided.",
      },
    ];
  }

  const topicsByProblem = new Map<string, Set<string>>();
  for (const placement of catalog.placements) {
    let set = topicsByProblem.get(placement.problemId);
    if (!set) {
      set = new Set();
      topicsByProblem.set(placement.problemId, set);
    }
    set.add(placement.topicSlug);
  }

  const topicRows = catalog.topics.map((topic) => {
    const directIds = (topic.levels ?? []).flatMap((l) => l.problems.map((p) => p.id));
    const partIds = (topic.parts ?? []).flatMap((part) =>
      part.levels.flatMap((l) => l.problems.map((p) => p.id)),
    );
    const uniqueCount = new Set([...directIds, ...partIds]).size;
    return {
      id: topic.slug,
      slug: topic.slug,
      title: topic.name,
      category: topic.parts && topic.parts.length > 0 ? "multi-part" : "standard",
      problem_count: uniqueCount,
    };
  });

  const problemRows = catalog.problems.map((problem) => ({
    id: problem.id,
    title: problem.title,
    difficulty: problem.difficulty,
    platform: problem.platform,
    topics: Array.from(topicsByProblem.get(problem.id) ?? [])
      .sort()
      .join(";"),
    url: problem.url,
  }));

  return [
    {
      dataset: "catalog_topics",
      source: "catalog",
      status: "ok",
      rows: topicRows,
      note: "",
    },
    {
      dataset: "catalog_problems",
      source: "catalog",
      status: "ok",
      rows: problemRows,
      note: "",
    },
  ];
}
