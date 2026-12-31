import { pathToFileURL } from "node:url";
import { callTelemetryRpc } from "../src/lib/telemetry/supabase.ts";

const repository = "KanishJebaMathewM/DSA_Studio";

async function fetchRepositoryItems(resource, token, fetchImpl) {
  const items = new Map();
  for (let page = 1; ; page++) {
    const query = new URLSearchParams({
      state: "all",
      sort: "created",
      direction: "asc",
      per_page: "100",
      page: String(page),
    });
    const response = await fetchImpl(
      `https://api.github.com/repos/${repository}/${resource}?${query}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        signal: AbortSignal.timeout(20_000),
      },
    );
    if (!response.ok)
      throw new Error(`GitHub ${resource} page ${page} returned HTTP ${response.status}.`);
    const batch = await response.json();
    if (
      !Array.isArray(batch) ||
      batch.some((item) => !Number.isSafeInteger(item?.number) || item.number < 1)
    ) {
      throw new Error(`Unexpected GitHub ${resource} data on page ${page}.`);
    }
    for (const item of batch) items.set(item.number, item);
    if (!response.headers.get("link")?.includes('rel="next"')) return items.values();
    if (page >= 500 || batch.length === 0)
      throw new Error(`Incomplete GitHub ${resource} pagination.`);
  }
}

export async function collectCommunityScores(token, fetchImpl = fetch) {
  const [pulls, issues] = await Promise.all([
    fetchRepositoryItems("pulls", token, fetchImpl),
    fetchRepositoryItems("issues", token, fetchImpl),
  ]);
  const scores = new Map();
  function credit(item, field) {
    const id = item.user?.id;
    if (!Number.isSafeInteger(id) || id < 1 || item.user.type !== "User") return;
    const login = item.user.login;
    if (typeof login !== "string" || !/^[a-z\d][a-z\d-]{0,38}$/i.test(login)) {
      throw new Error("GitHub activity omitted a valid author username.");
    }
    const score = scores.get(id) ?? {
      github_id: id,
      github_login: login,
      merged_prs: 0,
      completed_issues: 0,
    };
    score[field]++;
    scores.set(id, score);
  }

  for (const pull of pulls) {
    if (!Object.hasOwn(pull, "merged_at"))
      throw new Error("GitHub pull request data omitted merge status.");
    if (pull.state === "closed" && pull.merged_at) credit(pull, "merged_prs");
  }
  for (const issue of issues) {
    if (!issue.pull_request && issue.state === "closed" && issue.state_reason === "completed") {
      credit(issue, "completed_issues");
    }
  }
  return [...scores.values()];
}

async function main() {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repositoryName } = process.env;
  if (repositoryName !== repository || !token) {
    throw new Error(
      "Run this sync in the upstream DSA Studio repository with its GitHub Actions token.",
    );
  }

  const collectedAt = new Date().toISOString();
  const scores = await collectCommunityScores(token);
  const published = await callTelemetryRpc(
    "replace_community_github_scores",
    {
      p_scores: scores,
      p_collected_at: collectedAt,
    },
    undefined,
    undefined,
    20_000,
  );
  if (typeof published !== "boolean") {
    throw new Error("Unexpected response from the Supabase community score update.");
  }
  console.log(
    published
      ? `Published GitHub activity for ${scores.length} contributors.`
      : "A newer snapshot is already stored.",
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Community leaderboard sync failed.");
    process.exitCode = 1;
  });
}
