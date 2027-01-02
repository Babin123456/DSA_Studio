import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const competitionLabels = ["nsoc26", "wocs"];
const seasonLabel = "WoCS-S1";
const levels = [
  ["level 1", "level1"],
  ["level 2", "level2"],
  ["level 3", "level3"],
];
const levelLabels = new Set(levels.flat());
const colors = {
  nsoc26: "7057ff",
  wocs: "1d76db",
  [seasonLabel]: "1d76db",
  "level 1": "0e8a16",
  level1: "0e8a16",
  "level 2": "fbca04",
  level2: "fbca04",
  "level 3": "d93f0b",
  level3: "d93f0b",
};

const {
  GH_TOKEN: token,
  GITHUB_REPOSITORY: repository,
  GITHUB_API_URL: apiUrl = "https://api.github.com",
  GITHUB_GRAPHQL_URL: graphqlUrl = `${apiUrl}/graphql`,
  GITHUB_EVENT_NAME: event,
  GITHUB_EVENT_PATH: eventPath,
} = process.env;
const dryRun = process.argv.includes("--dry-run");
const backfill = event === "workflow_dispatch" || process.argv.includes("--backfill");

async function request(url, { method = "GET", body, allowMissing = false } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`);
  }
  if (response.status !== 204) return response.json();
}

let lastWrite = 0;
async function write(url, options) {
  if (dryRun) return;
  await delay(Math.max(0, lastWrite + 1000 - Date.now()));
  try {
    return await request(url, options);
  } finally {
    lastWrite = Date.now();
  }
}

const repoUrl = `${apiUrl}/repos/${repository}`;
async function ensureLabels(names) {
  for (const name of names) {
    const url = `${repoUrl}/labels/${encodeURIComponent(name)}`;
    if (await request(url, { allowMissing: true })) continue;
    try {
      await write(`${repoUrl}/labels`, { method: "POST", body: { name, color: colors[name] } });
    } catch (error) {
      // Another workflow run may have created the label after our lookup.
      if (await request(url, { allowMissing: true })) continue;
      throw error;
    }
    console.log(`${dryRun ? "Would create" : "Created"} label ${name}`);
  }
}

async function* listItems(isPullRequest) {
  const [owner, name] = repository.split("/");
  const collection = isPullRequest ? "pullRequests" : "issues";
  const states = isPullRequest ? "[OPEN, CLOSED, MERGED]" : "[OPEN, CLOSED]";
  const query = `query ($owner: String!, $name: String!, $after: String) {
    repository(owner: $owner, name: $name) {
      ${collection}(first: 50, after: $after, states: ${states}, orderBy: { field: CREATED_AT, direction: ASC }) {
        nodes {
          number
          ${isPullRequest ? "additions deletions merged" : ""}
          labels(first: 100) { nodes { name } }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`;

  let after = null;
  do {
    const { data, errors } = await request(graphqlUrl, {
      method: "POST",
      body: { query, variables: { owner, name, after } },
    });
    if (errors?.length) throw new Error(errors.map(({ message }) => message).join("\n"));

    const { nodes, pageInfo } = data.repository[collection];
    for (const { labels, ...item } of nodes) {
      yield { ...item, labels: labels.nodes };
    }
    after = pageInfo.hasNextPage ? pageInfo.endCursor : null;
  } while (after);
}

function desiredLabels(item, syncLevels) {
  if (!syncLevels || !item.merged) return competitionLabels;
  const changedLines = item.additions + item.deletions;
  const level = changedLines < 100 ? 1 : changedLines <= 350 ? 2 : 3;
  return [...competitionLabels, ...levels[level - 1]];
}

async function applyLabels(
  item,
  { isPullRequest = false, syncLevels = false, newlyOpened = false } = {},
) {
  const current = item.labels.map(({ name }) => name.toLowerCase());
  const desired = [...desiredLabels(item, syncLevels)];
  if (newlyOpened) desired.push(seasonLabel);
  const missing = desired.filter((name) => !current.includes(name.toLowerCase()));
  const stale = syncLevels
    ? current.filter((name) => levelLabels.has(name) && !desired.includes(name))
    : [];
  if (!missing.length && !stale.length) return 0;

  if (!backfill) await ensureLabels(missing);
  const url = `${repoUrl}/issues/${item.number}/labels`;
  for (const name of stale) {
    await write(`${url}/${encodeURIComponent(name)}`, { method: "DELETE", allowMissing: true });
  }
  if (missing.length) {
    await write(url, { method: "POST", body: { labels: missing } });
  }
  console.log(
    `${isPullRequest ? "PR" : "Issue"} #${item.number}: +[${missing.join(", ")}] -[${stale.join(", ")}]`,
  );
  return 1;
}

if (!token || !repository)
  throw new Error("Set GH_TOKEN and GITHUB_REPOSITORY to label the repository.");

if (backfill) {
  await ensureLabels([...competitionLabels, ...levelLabels]);
  for (const isPullRequest of [false, true]) {
    let checked = 0;
    let changed = 0;
    for await (let item of listItems(isPullRequest)) {
      checked++;
      // Refresh unmerged PRs before removing any level labels from the scan.
      if (
        !dryRun &&
        isPullRequest &&
        !item.merged &&
        item.labels.some(({ name }) => levelLabels.has(name.toLowerCase()))
      ) {
        item = await request(`${repoUrl}/pulls/${item.number}`, { allowMissing: true });
        if (!item) continue;
      }
      changed += await applyLabels(item, { isPullRequest, syncLevels: isPullRequest });
    }
    console.log(
      `${isPullRequest ? "Pull requests" : "Issues"}: ${checked} checked, ${changed} ${dryRun ? "would change" : "changed"}.`,
    );
  }
} else if (event === "issues") {
  const { action, issue } = JSON.parse(await readFile(eventPath, "utf8"));
  const newlyOpened = action === "opened";
  const current = await request(`${repoUrl}/issues/${issue.number}`, { allowMissing: true });
  if (current && !current.pull_request && (newlyOpened || current.state === "open")) {
    await applyLabels(current, { newlyOpened });
  }
} else if (event === "pull_request_target") {
  const {
    action,
    number,
    pull_request: pullRequest,
  } = JSON.parse(await readFile(eventPath, "utf8"));
  const newlyOpened = action === "opened";
  const mergeEvent = action === "closed" && pullRequest.merged;
  if (mergeEvent || newlyOpened || action === "reopened") {
    const current = await request(`${repoUrl}/pulls/${number}`, { allowMissing: true });
    if (current && (mergeEvent ? current.merged : newlyOpened || current.state === "open")) {
      await applyLabels(current, { isPullRequest: true, syncLevels: mergeEvent, newlyOpened });
    }
  }
} else {
  throw new Error("Use a GitHub issue or PR event, or pass --backfill for a one-time run.");
}
