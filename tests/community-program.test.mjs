import { deepEqual, rejects } from "node:assert/strict";
import { test } from "node:test";
import { importTrafficFixture } from "../scripts/import-analytics-fixture.mjs";
import { collectCommunityScores } from "../scripts/sync-community-leaderboard.mjs";

test("community sync reads every page and credits only merged PRs and completed issues", async () => {
  const author = { id: 101, login: "past-contributor", type: "User" };
  const pages = {
    "/pulls:1": [
      { number: 1, state: "closed", merged_at: "2026-12-23T00:00:00Z", user: author },
      { number: 2, state: "closed", merged_at: null, user: author },
    ],
    "/pulls:2": [
      { number: 1, state: "closed", merged_at: "2026-12-23T00:00:00Z", user: author },
      {
        number: 3,
        state: "closed",
        merged_at: "2026-12-23T00:00:00Z",
        user: { id: 102, type: "Bot" },
      },
    ],
    "/issues:1": [
      { number: 1, state: "closed", state_reason: "completed", user: author, pull_request: {} },
      { number: 4, state: "closed", state_reason: "completed", user: author },
      { number: 5, state: "closed", state_reason: "not_planned", user: author },
      { number: 6, state: "open", state_reason: "reopened", user: author },
    ],
  };
  const fetchPage = async (input) => {
    const url = new URL(input);
    const resource = url.pathname.slice(url.pathname.lastIndexOf("/"));
    const page = url.searchParams.get("page");
    const headers = resource === "/pulls" && page === "1" ? { Link: '<next>; rel="next"' } : {};
    return Response.json(pages[`${resource}:${page}`], { headers });
  };
  deepEqual(await collectCommunityScores("test", fetchPage), [
    { github_id: 101, github_login: "past-contributor", merged_prs: 1, completed_issues: 1 },
  ]);
});

test("an incomplete GitHub sync rejects the entire score collection", async () => {
  await rejects(
    collectCommunityScores("test", async (input) =>
      input.includes("/issues?") ? new Response(null, { status: 429 }) : Response.json([]),
    ),
    /GitHub issues page 1 returned HTTP 429/,
  );
});

test("a fork can import the synthetic dataset and detect a mismatched data file", async () => {
  const manifest = new URL(
    "../docs/analytics/fixtures/vercel-traffic.manifest.json",
    import.meta.url,
  );
  const data = new URL("../docs/analytics/fixtures/vercel-traffic.json", import.meta.url);
  const result = await importTrafficFixture(manifest, data);
  deepEqual(
    result.rows.map((row) => row.pageviews),
    [20, 26, 22],
  );
  await rejects(importTrafficFixture(manifest, manifest), /checksum does not match/);
});
