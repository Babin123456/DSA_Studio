import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";

import { serializeCsv, parseCsv } from "../src/lib/telemetry/csv.ts";
import { isValidDatasetName, redactSecrets } from "../src/lib/telemetry/datasets.ts";
import {
  authorizeTelemetryRequest,
  getPublicTelemetryDatasets,
} from "../src/lib/telemetry/auth.ts";
import {
  ensureTelemetryStorageBucket,
  getTelemetryStorageConfig,
  readTelemetryObject,
  resolveDatasetObjectKey,
  writeTelemetryObject,
} from "../src/lib/telemetry/storage.ts";
import {
  collectCatalogDatasets,
  collectSupabaseAggregates,
  collectVercelDatasets,
} from "../src/lib/telemetry/collectors.ts";
import { syncGithubSnapshots, syncVercelSnapshots } from "../src/lib/telemetry/supabase.ts";
import { collectGithubAnalytics } from "../src/lib/telemetry/github-analytics.ts";
import { handleGithubTelemetryWebhook } from "../src/lib/telemetry/github-webhook.ts";
import { collectVercelSpeedInsights } from "../src/lib/telemetry/vercel-speed-insights.ts";
import {
  FRESHNESS_LIMIT_MS,
  getFreshness,
  getNewestSourceDate,
  getRequiredDatasets,
  publishDatasetSnapshot,
} from "../src/lib/telemetry/freshness.ts";

test("CSV serializer escapes quotes/commas, neutralizes formulas, and preserves negative numbers", () => {
  const csv = serializeCsv(
    ["name", "formula", "delta", "note"],
    [
      {
        name: 'Alpha, "One"',
        formula: "=cmd|' /C calc'!A0",
        delta: -42,
        note: "line1\nline2",
      },
    ],
  );

  const parsed = parseCsv(csv);

  assert.deepEqual(parsed.columns, ["name", "formula", "delta", "note"]);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].name, 'Alpha, "One"');
  assert.equal(parsed.rows[0].formula, "'=cmd|' /C calc'!A0");
  assert.equal(parsed.rows[0].delta, "-42");
  assert.equal(parsed.rows[0].note, "line1\nline2");
});

test("redactSecrets strips known token formats and explicit secret values", () => {
  const fakeVercel = "vcp_1234567890abcdefghijklmnop";
  const fakeCustom = "my-super-secret-value";
  const raw = `Error with ${fakeVercel} and ${fakeCustom} and Bearer abcdefghijklmnopqrstuvwxyz`;
  const redacted = redactSecrets(raw, [fakeCustom]);

  assert.equal(redacted.includes(fakeVercel), false);
  assert.equal(redacted.includes(fakeCustom), false);
  assert.equal(redacted.includes("abcdefghijklmnopqrstuvwxyz"), false);
  assert.match(redacted, /\[REDACTED\]/);
});

test("auth enforces TELEMETRY_API_KEY and blocks always-private datasets from public exposure", async () => {
  const env = {
    TELEMETRY_API_KEY: "test-api-key-12345",
    TELEMETRY_PUBLIC_DATASETS:
      "catalog_topics,vercel_env_metadata,vercel_analytics_countries,vercel_speed_insights,unknown_set",
  };

  const publicSet = getPublicTelemetryDatasets(env);

  assert.equal(publicSet.has("catalog_topics"), true);
  assert.equal(publicSet.has("vercel_env_metadata"), false);
  assert.equal(publicSet.has("vercel_analytics_countries"), false);
  assert.equal(publicSet.has("vercel_speed_insights"), false);
  assert.equal(publicSet.has("unknown_set"), false);

  const unauthPrivate = await authorizeTelemetryRequest(
    new Request("https://example.com/api/telemetry/vercel_env_metadata"),
    "vercel_env_metadata",
    env,
  );

  assert.equal(unauthPrivate.allowed, false);
  assert.equal(unauthPrivate.status, 401);

  const unauthPublic = await authorizeTelemetryRequest(
    new Request("https://example.com/api/telemetry/catalog_topics"),
    "catalog_topics",
    env,
  );

  assert.equal(unauthPublic.allowed, true);
  assert.equal(unauthPublic.mode, "public");

  const authed = await authorizeTelemetryRequest(
    new Request("https://example.com/api/telemetry/vercel_env_metadata", {
      headers: { Authorization: "Bearer test-api-key-12345" },
    }),
    "vercel_env_metadata",
    env,
  );

  assert.equal(authed.allowed, true);
  assert.equal(authed.mode, "api_key");

  const unconfigured = await authorizeTelemetryRequest(
    new Request("https://example.com/api/telemetry/manifest"),
    "manifest",
    {},
  );

  assert.equal(unconfigured.allowed, false);
  assert.equal(unconfigured.status, 503);
});

test("storage adapter validates dataset names and builds authenticated Supabase Storage requests", async () => {
  const config = getTelemetryStorageConfig({
    SUPABASE_SERVER_URL: "  ",
    SUPABASE_URL: "https://demo.supabase.co/",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    TELEMETRY_SUPABASE_BUCKET: "telemetry-csvs",
    TELEMETRY_STORAGE_PREFIX: "latest",
  });

  assert.ok(config);
  assert.equal(resolveDatasetObjectKey("vercel_projects", config), "latest/vercel_projects.csv");
  assert.throws(() => resolveDatasetObjectKey("../secret", config));
  assert.equal(isValidDatasetName("../secret"), false);

  const calls = [];

  const mockFetch = async (url, init) => {
    calls.push({ url, init });

    if (init.method === "POST") {
      return new Response("{}", { status: 200 });
    }

    return new Response("id,name\r\np1,Demo\r\n", {
      status: 200,
      headers: { "content-type": "text/csv; charset=utf-8" },
    });
  };

  const written = await writeTelemetryObject(
    "latest/vercel_projects.csv",
    "id,name\r\np1,Demo\r\n",
    "text/csv; charset=utf-8",
    config,
    mockFetch,
  );

  assert.ok(written.bytes > 0);

  assert.equal(
    calls[0].url,
    "https://demo.supabase.co/storage/v1/object/telemetry-csvs/latest/vercel_projects.csv",
  );

  assert.equal(calls[0].init.headers["x-upsert"], "true");

  const read = await readTelemetryObject("latest/vercel_projects.csv", config, mockFetch);

  assert.equal(
    calls[1].url,
    "https://demo.supabase.co/storage/v1/object/authenticated/telemetry-csvs/latest/vercel_projects.csv",
  );

  assert.equal(read?.content, "id,name\r\np1,Demo\r\n");
});

test("the sync creates a missing telemetry bucket privately and rejects a public bucket", async () => {
  const config = getTelemetryStorageConfig({
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture_123456",
  });

  assert.ok(config);

  let bucket;
  let creates = 0;

  const mockFetch = async (url, init) => {
    assert.equal(url, "https://demo.supabase.co/storage/v1/bucket");
    assert.equal(init.headers.apikey, "sb_secret_fixture_123456");

    if (init.method !== "POST") {
      return Response.json(bucket ? [bucket] : []);
    }

    creates++;
    bucket = JSON.parse(init.body);

    assert.deepEqual(bucket, {
      id: "telemetry-csvs",
      name: "telemetry-csvs",
      public: false,
      file_size_limit: 10485760,
      allowed_mime_types: ["text/csv", "application/json"],
    });

    return Response.json({ name: bucket.name });
  };

  await ensureTelemetryStorageBucket(config, mockFetch);
  await ensureTelemetryStorageBucket(config, mockFetch);

  assert.equal(creates, 1);

  bucket.public = true;

  await assert.rejects(
    ensureTelemetryStorageBucket(config, mockFetch),
    /must exist and be private/,
  );

  assert.equal(creates, 1);
});

test("collectVercelDatasets masks email and strips secret env var values", async () => {
  const mockFetch = async (url) => {
    const pathname = new URL(url).pathname;

    if (pathname === "/v2/user") {
      return Response.json({
        user: {
          id: "u1",
          name: "Dev",
          username: "devuser",
          email: "alice@example.com",
        },
      });
    }

    if (pathname === "/v2/teams") {
      return Response.json({
        teams: [{ id: "t1", name: "Team One", slug: "team-one" }],
      });
    }

    if (pathname === "/v9/projects") {
      return Response.json({
        projects: [{ id: "prj_1", name: "dsa-studio", framework: "vite", nodeVersion: "22.x" }],
      });
    }

    if (pathname === "/v9/projects/prj_1/env") {
      assert.equal(new URL(url).searchParams.get("decrypt"), null);

      return Response.json({
        envs: [
          {
            id: "env_1",
            key: "SUPABASE_SERVICE_ROLE_KEY",
            type: "encrypted",
            target: ["production"],
            value: "MUST_NEVER_APPEAR",
          },
        ],
      });
    }

    if (pathname === "/v6/deployments") return Response.json({ deployments: [] });
    if (pathname === "/v5/domains") return Response.json({ domains: [] });
    if (pathname === "/v4/aliases") return Response.json({ aliases: [] });
    if (pathname === "/v1/edge-config") return Response.json([]);
    if (pathname === "/v1/integrations/configurations") return Response.json([]);

    return new Response("Not Found", { status: 404 });
  };

  const datasets = await collectVercelDatasets({
    env: { VERCEL_TOKEN: "vcp_fake_token_for_testing_123456" },
    fetchImpl: mockFetch,
  });

  const account = datasets.find((d) => d.dataset === "vercel_account");

  assert.equal(account.rows[0].email_redacted, "a***@example.com");

  const envMeta = datasets.find((d) => d.dataset === "vercel_env_metadata");

  assert.equal(envMeta.rows.length, 1);
  assert.equal(envMeta.rows[0].key, "SUPABASE_SERVICE_ROLE_KEY");
  assert.equal(JSON.stringify(envMeta.rows).includes("MUST_NEVER_APPEAR"), false);
});

test("collectSupabaseAggregates sends HEAD count requests and never fetches rows", async () => {
  const requests = [];

  const mockFetch = async (url, init) => {
    requests.push({
      path: new URL(url).pathname,
      method: init.method,
      prefer: init.headers.Prefer,
    });

    return new Response(null, {
      status: 206,
      headers: { "content-range": "0-0/42" },
    });
  };

  const result = await collectSupabaseAggregates({
    env: {
      SUPABASE_URL: "https://demo.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    },
    fetchImpl: mockFetch,
    now: () => new Date("2026-12-19T00:00:00.000Z"),
  });

  assert.equal(result.status, "ok");

  assert.deepEqual(
    requests.map(({ path }) => path),
    [
      "/rest/v1/profiles",
      "/rest/v1/user_progress",
      "/rest/v1/sheets",
      "/rest/v1/sheet_share_links",
    ],
  );

  assert.ok(requests.every(({ method, prefer }) => method === "HEAD" && prefer === "count=exact"));

  assert.deepEqual(
    result.rows.map(({ row_count }) => row_count),
    [42, 42, 42, 42],
  );
});

test("configured Vercel project scopes and paginates metadata and syncs aggregate country counts", async () => {
  const now = "2026-12-19T06:00:00.000Z";

  const env = {
    VERCEL_TOKEN: "vercel-fixture",
    VERCEL_PROJECT_ID: "dsa-studio",
    VERCEL_TEAM_ID: "team_1",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture_123456",
    TELEMETRY_STORAGE_PROVIDER: "vercel-blob",
  };

  const requested = new Set();
  const aliasProjectIds = [];

  const mockFetch = async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer vercel-fixture");

    const { pathname, searchParams } = new URL(url);

    assert.equal(init.method, pathname === "/v2/observability/query" ? "POST" : "GET");

    if (pathname === "/v2/user") {
      return Response.json({ user: { id: "u1" } });
    }

    assert.equal(searchParams.get("teamId"), "team_1");

    switch (pathname) {
      case "/v2/teams":
        return Response.json({
          teams: [{ id: "team_1" }, { id: "team_other" }],
        });

      case "/v9/projects/dsa-studio":
        return Response.json({
          id: "prj_1",
          name: "dsa-studio",
          env: [{ value: "RAW_SECRET" }],
        });

      case "/v6/deployments": {
        assert.equal(searchParams.get("projectId"), "prj_1");

        const cursor = searchParams.get("until");

        if (cursor) assert.equal(cursor, "42");

        return Response.json({
          deployments: [{ uid: cursor ? "old" : "new", projectId: "prj_1" }],
          pagination: { next: cursor ? null : 42 },
        });
      }

      case "/v9/projects/prj_1/domains":
        return Response.json({
          domains: [{ name: "dsa-studio.example" }],
        });

      case "/v4/aliases":
        aliasProjectIds.push(searchParams.get("projectId"));
        return new Response(null, { status: 503 });

      case "/v9/projects/prj_1/env":
        return Response.json({
          envs: [{ key: "PRIVATE_TOKEN", value: "RAW_SECRET" }],
        });

      case "/v1/edge-config":
      case "/v1/integrations/configurations":
        return Response.json([]);

      case "/v2/observability/query": {
        assert.equal(init.headers["Content-Type"], "application/json");

        const query = JSON.parse(init.body);

        assert.deepEqual(query.scope, {
          type: "project",
          ownerId: "team_1",
          projectIds: ["prj_1"],
        });

        assert.equal(query.filter, "environment eq 'production'");
        assert.equal(query.aggregation, "p75");
        assert.deepEqual(query.granularity, { days: 1 });
        assert.equal(query.limit, 10);
        assert.equal(query.startTime, "2026-12-13T00:00:00.000Z");
        assert.equal(query.endTime, now);

        if (query.metric === "vercel.speed_insights.cls") {
          return Response.json({
            data: [
              {
                timestamp: query.startTime,
                [`${query.metric}_p75`]: 0,
              },
            ],
          });
        }

        if (query.metric === "vercel.speed_insights.lcp_ms") {
          return Response.json({
            data: [
              {
                timestamp: query.startTime,
                [`p75_${query.metric.replaceAll(".", "_")}`]: "1820.5",
              },
            ],
          });
        }

        return Response.json({ summary: [] });
      }

      case "/v1/query/web-analytics/visits/aggregate":
      case "/v1/query/web-analytics/events/aggregate": {
        assert.equal(searchParams.get("projectId"), "prj_1");
        assert.equal(searchParams.get("since"), "2026-11-22T00:00:00.000Z");
        assert.equal(searchParams.get("until"), now);
        assert.equal(searchParams.get("limit"), "100");

        const dimension = searchParams.get("by");

        requested.add(dimension);

        if (dimension === "country") {
          return Response.json({
            data: [
              { country: "IN", visitors: 5, pageviews: 8, ip: "192.0.2.1" },
              { country: "Others", visitors: 1, pageviews: 2 },
              { country: null, visitors: 1, pageviews: 1 },
            ],
          });
        }

        if (dimension === "eventName") {
          return Response.json({ data: "malformed" });
        }

        return Response.json({ data: [] });
      }

      default:
        assert.fail(`Unexpected Vercel endpoint ${pathname}`);
    }
  };

  const collected = await collectVercelDatasets({
    env,
    fetchImpl: mockFetch,
    now: () => new Date(now),
  });

  const datasets = Object.fromEntries(collected.map((item) => [item.dataset, item]));

  assert.equal(datasets.vercel_account.rows.length, 2);

  assert.deepEqual(
    datasets.vercel_deployments.rows.map((row) => row.uid),
    ["new", "old"],
  );

  assert.equal(datasets.vercel_domains.status, "error");
  assert.deepEqual(aliasProjectIds, ["prj_1"]);
  assert.equal(datasets.vercel_analytics_events.status, "error");
  assert.equal(requested.size, 8);

  assert.deepEqual(
    datasets.vercel_analytics_countries.rows.map((row) => row.value),
    ["IN", "Others", null],
  );

  const changed = await syncVercelSnapshots(collected, now, env, async (url, init) => {
    assert.equal(url, "https://demo.supabase.co/rest/v1/rpc/upsert_vercel_telemetry_snapshots");

    assert.equal(init.method, "POST");
    assert.equal(init.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(init.headers.Authorization, undefined);

    const { p_project_id, p_collected_at, p_snapshots } = JSON.parse(init.body);

    assert.equal(p_project_id, "prj_1");
    assert.equal(p_collected_at, now);

    const stored = Object.fromEntries(p_snapshots.map(({ dataset, rows }) => [dataset, rows]));

    assert.equal(stored.vercel_domains, undefined);
    assert.equal(stored.vercel_analytics_events, undefined);
    assert.deepEqual(stored.vercel_analytics_traffic, []);
    assert.equal(stored.vercel_analytics_countries[0].visitors, 5);
    assert.equal(stored.vercel_analytics_countries[0].pageviews, 8);

    assert.deepEqual(
      stored.vercel_speed_insights.map(({ metric, value, unit }) => ({
        metric,
        value,
        unit,
      })),
      [
        { metric: "vercel.speed_insights.cls", value: 0, unit: "score" },
        { metric: "vercel.speed_insights.lcp_ms", value: 1820.5, unit: "ms" },
      ],
    );

    assert.doesNotMatch(init.body, /RAW_SECRET|192\.0\.2\.1|team_other/);

    return Response.json(p_snapshots.length);
  });

  assert.equal(changed, 9);

  await assert.rejects(
    syncVercelSnapshots(
      collected,
      now,
      { ...env, VERCEL_PROJECT_ID: "another-project" },
      async () => assert.fail("Mismatched project must never write"),
    ),
    /Could not resolve/,
  );
});

test("a partial Speed Insights result cannot replace a complete snapshot", async () => {
  const result = await collectVercelSpeedInsights({
    projectId: "prj_1",
    ownerId: "user_1",
    now: new Date("2026-12-19T06:00:00.000Z"),
    query: async ({ metric }) =>
      metric.endsWith("inp_ms")
        ? {
            ok: false,
            message: "HTTP 403 from /v2/observability/query",
          }
        : {
            ok: true,
            data: {
              data: [
                {
                  timestamp: "2026-12-18T00:00:00.000Z",
                  value: 7,
                },
              ],
            },
          },
  });

  assert.equal(result.status, "error");
  assert.deepEqual(result.rows, []);
  assert.match(result.note, /inp_ms.*403/);
});

test("collectCatalogDatasets computes unique problem counts per topic", () => {
  const [topics, problems] = collectCatalogDatasets({
    catalog: {
      topics: [
        {
          slug: "arrays",
          name: "Arrays",
          levels: [
            {
              problems: [{ id: "p1" }, { id: "p1" }, { id: "p2" }],
            },
          ],
        },
      ],
      problems: [
        {
          id: "p1",
          title: "Two Sum",
          difficulty: "Easy",
          platform: "LeetCode",
          url: "https://example.com/1",
        },
      ],
      placements: [{ problemId: "p1", topicSlug: "arrays" }],
    },
  });

  assert.equal(topics.rows[0].problem_count, 2);
  assert.equal(problems.rows[0].topics, "arrays");
});

test("GitHub traffic uses the scoped credential and only complete membership snapshots reach Postgres", async () => {
  const collectedAt = "2026-12-19T06:00:00.000Z";

  const env = {
    GITHUB_REPOSITORY: "Example/DSA_Studio",
    GITHUB_TOKEN: "workflow-fixture",
    TRAFFIC_TOKEN: "traffic-fixture",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture_123456",
  };

  const seen = [];

  const datasets = await collectGithubAnalytics({
    env,
    fetchImpl: async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      const endpoint = pathname.replace("/repos/example/dsa_studio/", "");

      seen.push(endpoint);

      if (
        endpoint.startsWith("traffic/") ||
        endpoint === "stargazers" ||
        endpoint === "subscribers"
      ) {
        assert.equal(init.headers.Authorization, "Bearer traffic-fixture");
      } else {
        assert.equal(init.headers.Authorization, "Bearer workflow-fixture");
      }

      if (endpoint === "stargazers") {
        assert.equal(init.headers.Accept, "application/vnd.github.star+json");

        if (searchParams.get("page") === "1") {
          return Response.json(
            [
              {
                user: { id: 7, login: "one" },
                starred_at: collectedAt,
              },
            ],
            {
              headers: {
                Link: '<https://api.github.com/repositories/3/stargazers?page=2>; rel="next"',
              },
            },
          );
        }

        return Response.json([
          {
            user: { id: 8, login: "two" },
            starred_at: collectedAt,
          },
        ]);
      }

      if (endpoint === "traffic/views" || endpoint === "traffic/clones") {
        assert.equal(searchParams.get("per"), "day");

        return Response.json({
          [endpoint.split("/").at(-1)]: [
            {
              timestamp: "2026-12-18T00:00:00.000Z",
              count: 11,
              uniques: 5,
            },
          ],
        });
      }

      if (endpoint === "forks" && searchParams.get("page") === "1") {
        return Response.json(
          [
            {
              id: 11,
              owner: { login: "forker" },
              created_at: collectedAt,
              full_name: "forker/dsa",
            },
          ],
          {
            headers: {
              Link: '<https://api.github.com/repos/example/dsa_studio/forks?page=2>; rel="next"',
            },
          },
        );
      }

      if (endpoint === "forks") {
        return new Response(null, { status: 503 });
      }

      if (endpoint === "subscribers") {
        return new Response(null, { status: 403 });
      }

      if (endpoint === "languages") {
        return Response.json({ TypeScript: 100 });
      }

      return Response.json([]);
    },
  });

  assert.equal(seen.filter((path) => path === "stargazers").length, 2);

  assert.equal(datasets.find(({ dataset }) => dataset === "github_subscribers")?.status, "skipped");

  const updated = await syncGithubSnapshots(datasets, collectedAt, env, async (url, init) => {
    assert.equal(url, "https://demo.supabase.co/rest/v1/rpc/upsert_github_telemetry");

    const payload = JSON.parse(init.body);

    assert.equal(payload.p_repository, "example/dsa_studio");

    const rows = Object.fromEntries(
      payload.p_snapshots.map(({ dataset, rows }) => [dataset, rows]),
    );

    assert.deepEqual(rows.github_traffic_clones, [
      {
        day: "2026-12-18",
        count: 11,
        uniques: 5,
      },
    ]);

    assert.deepEqual(
      rows.github_stargazers.map((row) => row.login),
      ["one", "two"],
    );

    assert.equal(rows.github_forks, undefined);
    assert.equal(rows.github_subscribers, undefined);

    return Response.json(payload.p_snapshots.length);
  });

  assert.equal(updated, 8);
});

test("GitHub star deletions are recorded only for signed deliveries on the configured repository", async () => {
  const env = {
    GITHUB_TELEMETRY_WEBHOOK_SECRET: "webhook-fixture",
    GITHUB_TELEMETRY_REPOSITORY: "example/dsa",
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_fixture_123456",
  };

  const body = JSON.stringify({
    repository: { full_name: "Example/DSA" },
    action: "deleted",
    sender: { id: 1, login: "alice" },
    starred_at: null,
  });

  const delivery = "00000000-0000-4000-8000-000000000001";

  const signature = createHmac("sha256", env.GITHUB_TELEMETRY_WEBHOOK_SECRET)
    .update(body)
    .digest("hex");

  const request = (signatureValue) =>
    new Request("https://studio.example/api/telemetry/github-webhook", {
      method: "POST",
      headers: {
        "X-GitHub-Event": "star",
        "X-GitHub-Delivery": delivery,
        "X-Hub-Signature-256": `sha256=${signatureValue}`,
      },
      body,
    });

  const rejected = await handleGithubTelemetryWebhook(request("0".repeat(64)), env, async () =>
    assert.fail("Invalid signature must never write"),
  );

  assert.equal(rejected.status, 401);

  const accepted = await handleGithubTelemetryWebhook(
    request(signature),
    env,
    async (url, init) => {
      assert.equal(url, "https://demo.supabase.co/rest/v1/rpc/record_github_webhook_event");

      assert.deepEqual(JSON.parse(init.body), {
        p_delivery_id: delivery,
        p_repository: "example/dsa",
        p_kind: "star",
        p_subject_id: "1",
        p_login: "alice",
        p_action: "deleted",
        p_source_at: null,
      });

      return Response.json(true);
    },
  );

  assert.equal(accepted.status, 204);
});

// New freshness and publishing tests.

test("freshness recognizes timestamps within and beyond the 24-hour limit", () => {
  const now = Date.parse("2026-12-23T12:00:00.000Z");

  const fresh = getFreshness(
    { lastSuccessfulAt: new Date(now - 23 * 60 * 60 * 1000).toISOString() },
    now,
  );

  assert.equal(fresh.stale, false);
  assert.equal(fresh.ageHours, 23);

  const stale = getFreshness(
    { lastSuccessfulAt: new Date(now - FRESHNESS_LIMIT_MS - 1000).toISOString() },
    now,
  );

  assert.equal(stale.stale, true);

  const missing = getFreshness({ lastSuccessfulAt: null }, now);

  assert.equal(missing.stale, true);
  assert.equal(missing.ageHours, null);
  assert.equal(missing.label, "No successful snapshot");
});

test("freshness marks a snapshot exactly 24 hours old as stale", () => {
  const now = Date.parse("2026-12-23T12:00:00.000Z");

  const result = getFreshness(
    {
      lastSuccessfulAt: new Date(now - FRESHNESS_LIMIT_MS).toISOString(),
    },
    now,
  );

  assert.equal(result.stale, true);
  assert.equal(result.ageHours, 24);
});

test("newest source date supports Unix timestamps and date strings", () => {
  const newest = getNewestSourceDate([
    { day: "2026-12-20T00:00:00.000Z" },
    { day: 1797897600 },
    { updated_at: "2026-12-22T00:00:00.000Z" },
  ]);

  assert.equal(newest, "2026-12-22T00:00:00.000Z");
});

test("required freshness datasets depend on configured provider credentials", () => {
  const configured = getRequiredDatasets({
    VERCEL_PROJECT_ID: "project_1",
    VERCEL_TOKEN: "vercel-fixture",
    GITHUB_REPOSITORY: "Example/DSA_Studio",
    TRAFFIC_TOKEN: "traffic-fixture",
  });

  assert.equal(configured.has("vercel_analytics_countries"), true);
  assert.equal(configured.has("vercel_analytics_traffic"), true);
  assert.equal(configured.has("github_traffic_views"), true);
  assert.equal(configured.has("github_traffic_clones"), true);

  const optional = getRequiredDatasets({
    VERCEL_PROJECT_ID: "project_1",
    GITHUB_REPOSITORY: "Example/DSA_Studio",
  });

  assert.equal(optional.size, 0);
});

test("successful zero-row publishing updates the successful snapshot timestamp", async () => {
  const storageConfig = getTelemetryStorageConfig({
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-fixture",
  });

  assert.ok(storageConfig);

  let writeCount = 0;

  const result = await publishDatasetSnapshot({
    item: {
      dataset: "vercel_projects",
      source: "vercel",
      status: "ok",
      rows: [],
    },
    schema: {
      fileName: "vercel_projects.csv",
      columns: ["id", "name"],
    },
    storageConfig,
    dryRun: false,
    generatedAt: "2026-12-23T12:00:00.000Z",
    writeObject: async (key, content, contentType, config) => {
      writeCount++;

      assert.equal(key, "latest/vercel_projects.csv");
      assert.equal(content, "id,name\r\n");
      assert.equal(contentType, "text/csv");
      assert.equal(config, storageConfig);

      return { bytes: content.length };
    },
  });

  assert.equal(writeCount, 1);
  assert.equal(result.published, true);
  assert.equal(result.entry.status, "ok");
  assert.equal(result.entry.rowCount, 0);
  assert.equal(result.entry.lastSuccessfulAt, "2026-12-23T12:00:00.000Z");
});

test("successful dry-run preview reports current row count and CSV bytes without a previous snapshot", async () => {
  const rows = [
    { id: "project-1", name: "Alpha" },
    { id: "project-2", name: "Beta" },
  ];

  const schema = {
    fileName: "vercel_projects.csv",
    columns: ["id", "name"],
  };

  const expectedCsv = serializeCsv(schema.columns, rows);
  let writeCount = 0;

  const result = await publishDatasetSnapshot({
    item: {
      dataset: "vercel_projects",
      source: "vercel",
      status: "ok",
      rows,
    },
    schema,
    storageConfig: null,
    dryRun: true,
    generatedAt: "2026-12-26T12:00:00.000Z",
    writeObject: async () => {
      writeCount++;
    },
  });

  assert.equal(writeCount, 0);
  assert.equal(result.published, false);
  assert.equal(result.entry.status, "ok");
  assert.equal(result.entry.rowCount, rows.length);
  assert.equal(result.entry.bytes, new TextEncoder().encode(expectedCsv).byteLength);
  assert.equal(result.entry.lastSuccessfulAt, null);
  assert.equal(result.entry.updatedAt, null);
  assert.equal(result.entry.newestSourceDate, null);
});

test("successful dry-run preview reports current metrics but preserves previous snapshot metadata", async () => {
  const rows = [
    { id: "project-1", name: "Updated Alpha" },
    { id: "project-2", name: "Beta" },
    { id: "project-3", name: "Gamma" },
  ];

  const schema = {
    fileName: "vercel_projects.csv",
    columns: ["id", "name"],
  };

  const expectedCsv = serializeCsv(schema.columns, rows);
  const previous = {
    status: "ok",
    rowCount: 25,
    bytes: 500,
    updatedAt: "2026-12-22T10:00:00.000Z",
    lastSuccessfulAt: "2026-12-22T10:00:00.000Z",
    newestSourceDate: "2026-12-22T09:00:00.000Z",
  };

  let writeCount = 0;

  const result = await publishDatasetSnapshot({
    item: {
      dataset: "vercel_projects",
      source: "vercel",
      status: "ok",
      rows,
    },
    previous,
    schema,
    storageConfig: null,
    dryRun: true,
    generatedAt: "2026-12-26T12:00:00.000Z",
    writeObject: async () => {
      writeCount++;
    },
  });

  assert.equal(writeCount, 0);
  assert.equal(result.published, false);
  assert.equal(result.entry.status, "ok");
  assert.equal(result.entry.rowCount, rows.length);
  assert.equal(result.entry.bytes, new TextEncoder().encode(expectedCsv).byteLength);
  assert.equal(result.entry.lastSuccessfulAt, previous.lastSuccessfulAt);
  assert.equal(result.entry.updatedAt, previous.lastSuccessfulAt);
  assert.equal(result.entry.newestSourceDate, previous.newestSourceDate);
});

test("failed publishing preserves the previous successful snapshot", async () => {
  const storageConfig = getTelemetryStorageConfig({
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-fixture",
  });

  assert.ok(storageConfig);

  const previous = {
    status: "ok",
    rowCount: 25,
    bytes: 500,
    updatedAt: "2026-12-22T10:00:00.000Z",
    lastSuccessfulAt: "2026-12-22T10:00:00.000Z",
    newestSourceDate: "2026-12-22T09:00:00.000Z",
  };

  let writeCount = 0;

  const result = await publishDatasetSnapshot({
    item: {
      dataset: "vercel_projects",
      source: "vercel",
      status: "ok",
      rows: [{ id: "new-project", name: "New project" }],
    },
    previous,
    schema: {
      fileName: "vercel_projects.csv",
      columns: ["id", "name"],
    },
    storageConfig,
    dryRun: false,
    generatedAt: "2026-12-23T12:00:00.000Z",
    writeObject: async () => {
      writeCount++;
      throw new Error("Simulated storage upload failure");
    },
  });

  assert.equal(writeCount, 1);
  assert.equal(result.published, false);
  assert.match(result.publishError, /Simulated storage upload failure/);
  assert.equal(result.entry.status, "error");

  assert.equal(result.entry.rowCount, 25);
  assert.equal(result.entry.bytes, 500);

  assert.equal(result.entry.lastSuccessfulAt, previous.lastSuccessfulAt);

  assert.equal(result.entry.updatedAt, previous.lastSuccessfulAt);

  assert.equal(result.entry.newestSourceDate, previous.newestSourceDate);

  assert.match(result.entry.note, /previous snapshot retained/i);
});

test("skipped datasets do not publish and preserve previous snapshot metadata", async () => {
  const storageConfig = getTelemetryStorageConfig({
    SUPABASE_URL: "https://demo.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-fixture",
  });

  assert.ok(storageConfig);

  const previous = {
    status: "ok",
    rowCount: 12,
    bytes: 240,
    updatedAt: "2026-12-22T10:00:00.000Z",
    lastSuccessfulAt: "2026-12-22T10:00:00.000Z",
    newestSourceDate: "2026-12-22T09:00:00.000Z",
  };

  let writeCount = 0;

  const result = await publishDatasetSnapshot({
    item: {
      dataset: "vercel_projects",
      source: "vercel",
      status: "skipped",
      rows: [],
      note: "Provider access unavailable",
    },
    previous,
    schema: {
      fileName: "vercel_projects.csv",
      columns: ["id", "name"],
    },
    storageConfig,
    dryRun: false,
    generatedAt: "2026-12-23T12:00:00.000Z",
    writeObject: async () => {
      writeCount++;
      return {};
    },
  });

  assert.equal(writeCount, 0);
  assert.equal(result.published, false);
  assert.equal(result.entry.status, "skipped");
  assert.equal(result.entry.rowCount, 12);
  assert.equal(result.entry.bytes, 240);

  assert.equal(result.entry.lastSuccessfulAt, previous.lastSuccessfulAt);

  assert.equal(result.entry.newestSourceDate, previous.newestSourceDate);
});
