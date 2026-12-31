import { dayKey } from "../dates.ts";
import type { CollectedDataset, CollectorOptions } from "./collectors.ts";
import type { TelemetryDatasetName } from "./datasets.ts";

type Row = Record<string, unknown>;

function record(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected an object.");
  return value as Row;
}

function list(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error("Expected a list.");
  return value.map(record);
}

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new Error("Expected a non-negative whole number.");
  }
  return value;
}

function label(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("Expected a name.");
  return value;
}

function timestamp(value: unknown): string {
  return new Date(label(value)).toISOString();
}

export function githubRepository(env: Record<string, string | undefined>): string | undefined {
  const repository = env.GITHUB_REPOSITORY?.trim().toLowerCase();
  return repository && /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(repository) ? repository : undefined;
}

const API_VERSION = "2022-11-28";

class GithubMembershipAccessDenied extends Error {}

export async function collectGithubAnalytics(
  options: CollectorOptions = {},
): Promise<CollectedDataset[]> {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? fetch;
  const repository = githubRepository(env);
  const trafficToken = env.TRAFFIC_TOKEN?.trim();
  const workflowToken = env.GITHUB_TOKEN?.trim();

  async function request(path: string, query: string, token: string | undefined, accept: string) {
    const response = await fetchImpl(`https://api.github.com/repos/${repository}/${path}${query}`, {
      method: "GET",
      redirect: "error",
      headers: {
        Accept: accept,
        "User-Agent": "DSA-Studio-Telemetry/1.0",
        "X-GitHub-Api-Version": API_VERSION,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (
      response.status === 403 &&
      (path === "stargazers" || path === "subscribers") &&
      response.headers.get("x-ratelimit-remaining") !== "0" &&
      !response.headers.has("retry-after")
    ) {
      throw new GithubMembershipAccessDenied(
        `GitHub denied access to ${path} with the configured credential.`,
      );
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} from GitHub ${path}.`);
    if (response.status === 202) throw new Error(`GitHub is preparing ${path} statistics.`);
    return response;
  }

  async function read(
    path: string,
    { scoped = false, paged = false, stars = false, query = "" } = {},
  ) {
    const token = scoped ? (trafficToken ?? workflowToken) : workflowToken;
    const accept = stars ? "application/vnd.github.star+json" : "application/vnd.github+json";
    if (!paged) {
      return (await request(path, query, token, accept)).json() as Promise<unknown>;
    }

    const rows: Row[] = [];
    for (let page = 1; ; page++) {
      const response = await request(path, `?per_page=100&page=${page}`, token, accept);
      rows.push(...list(await response.json()));
      // Keep requests on the fixed endpoint. The Link header only signals another page.
      if (!/rel="next"/i.test(response.headers.get("link") ?? "")) return rows;
    }
  }

  async function collect(
    dataset: TelemetryDatasetName,
    load: () => Promise<Row[]>,
    requiresTrafficToken = false,
  ): Promise<CollectedDataset> {
    const item = { dataset, source: "github" as const };
    if (!repository || (requiresTrafficToken && !trafficToken)) {
      return {
        ...item,
        status: "skipped",
        rows: [],
        note: repository
          ? "Set TRAFFIC_TOKEN with repository Administration read access."
          : "GITHUB_REPOSITORY is not configured.",
      };
    }
    try {
      return { ...item, status: "ok", rows: await load(), note: "" };
    } catch (error) {
      if (error instanceof GithubMembershipAccessDenied) {
        return { ...item, status: "skipped", rows: [], note: error.message };
      }
      return {
        ...item,
        status: "error",
        rows: [],
        note: error instanceof Error ? error.message : "GitHub collection failed.",
      };
    }
  }

  async function daily(kind: "views" | "clones") {
    const response = record(await read(`traffic/${kind}`, { scoped: true, query: "?per=day" }));
    return list(response[kind]).map((item) => ({
      day: timestamp(item.timestamp).slice(0, 10),
      count: number(item.count),
      uniques: number(item.uniques),
    }));
  }

  function checkMembership(rows: Row[]) {
    if (new Set(rows.map((row) => row.id)).size !== rows.length) {
      throw new Error(
        "GitHub membership changed during pagination. The previous snapshot was retained.",
      );
    }
    return rows;
  }

  return Promise.all([
    collect("github_traffic_views", () => daily("views"), true),
    collect("github_traffic_clones", () => daily("clones"), true),
    collect(
      "github_traffic_referrers",
      async () =>
        list(await read("traffic/popular/referrers", { scoped: true })).map((row) => ({
          referrer: label(row.referrer),
          count: number(row.count),
          uniques: number(row.uniques),
        })),
      true,
    ),
    collect(
      "github_traffic_paths",
      async () =>
        list(await read("traffic/popular/paths", { scoped: true })).map((row) => ({
          path: label(row.path),
          title: typeof row.title === "string" ? row.title : "",
          count: number(row.count),
          uniques: number(row.uniques),
        })),
      true,
    ),
    collect("github_stargazers", async () =>
      checkMembership(
        list(await read("stargazers", { scoped: true, paged: true, stars: true })).map((row) => {
          const user = record(row.user);
          return {
            id: String(number(user.id)),
            login: label(user.login),
            source_at: timestamp(row.starred_at),
          };
        }),
      ),
    ),
    collect("github_forks", async () =>
      checkMembership(
        list(await read("forks", { paged: true })).map((row) => ({
          id: String(number(row.id)),
          login: label(record(row.owner).login),
          source_at: timestamp(row.created_at),
          full_name: label(row.full_name),
        })),
      ),
    ),
    collect("github_subscribers", async () =>
      checkMembership(
        list(await read("subscribers", { scoped: true, paged: true })).map((row) => ({
          id: String(number(row.id)),
          login: label(row.login),
          source_at: null,
        })),
      ),
    ),
    collect("github_languages", async () =>
      Object.entries(record(await read("languages"))).map(([language, bytes]) => ({
        language,
        bytes: number(bytes),
      })),
    ),
    collect("github_commit_activity", async () =>
      list(await read("stats/commit_activity")).map((row) => {
        if (!Array.isArray(row.days) || row.days.length !== 7)
          throw new Error("Invalid GitHub commit activity week.");
        const [sun, mon, tue, wed, thu, fri, sat] = row.days.map(number);
        return {
          week: dayKey(new Date(number(row.week) * 1000), "utc"),
          total: number(row.total),
          sun,
          mon,
          tue,
          wed,
          thu,
          fri,
          sat,
        };
      }),
    ),
    collect("github_release_assets", async () =>
      list(await read("releases", { paged: true })).flatMap((release) =>
        list(release.assets).map((asset) => ({
          id: String(number(asset.id)),
          release_tag: label(release.tag_name),
          name: label(asset.name),
          downloads: number(asset.download_count),
        })),
      ),
    ),
  ]);
}
