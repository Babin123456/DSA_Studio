import assert from "node:assert/strict";
import test from "node:test";

import { serializeCsv, parseCsv } from "../src/lib/telemetry/csv.ts";
import { isValidDatasetName, redactSecrets } from "../src/lib/telemetry/datasets.ts";
import {
  authorizeTelemetryRequest,
  getPublicTelemetryDatasets,
} from "../src/lib/telemetry/auth.ts";
import {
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

test("CSV serializer escapes quotes/commas, neutralizes formulas, and preserves negative numbers", () => {
  const csv = serializeCsv(
    ["name", "formula", "delta", "note"],
    [
      { name: 'Alpha, "One"', formula: "=cmd|' /C calc'!A0", delta: -42, note: "line1\nline2" },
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
    TELEMETRY_PUBLIC_DATASETS: "catalog_topics,vercel_env_metadata,unknown_set",
  };

  const publicSet = getPublicTelemetryDatasets(env);
  assert.equal(publicSet.has("catalog_topics"), true);
  assert.equal(publicSet.has("vercel_env_metadata"), false);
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
  assert.equal(calls[0].url, "https://demo.supabase.co/storage/v1/object/telemetry-csvs/latest/vercel_projects.csv");
  assert.equal(calls[0].init.headers["x-upsert"], "true");

  const read = await readTelemetryObject("latest/vercel_projects.csv", config, mockFetch);
  assert.equal(
    calls[1].url,
    "https://demo.supabase.co/storage/v1/object/authenticated/telemetry-csvs/latest/vercel_projects.csv",
  );
  assert.equal(read?.content, "id,name\r\np1,Demo\r\n");
});

test("collectVercelDatasets masks email and strips secret env var values", async () => {
  const mockFetch = async (url) => {
    const pathname = new URL(url).pathname;
    if (pathname === "/v2/user") {
      return Response.json({
        user: { id: "u1", name: "Dev", username: "devuser", email: "alice@example.com" },
      });
    }
    if (pathname === "/v2/teams") {
      return Response.json({ teams: [{ id: "t1", name: "Team One", slug: "team-one" }] });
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
  const mockFetch = async (url, init) => {
    assert.equal(init.method, "HEAD");
    assert.equal(init.headers.Prefer, "count=exact");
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
  assert.equal(result.rows.length, 5);
  assert.equal(result.rows[0].row_count, 42);
});

test("collectCatalogDatasets computes unique problem counts per topic", () => {
  const [topics, problems] = collectCatalogDatasets({
    catalog: {
      topics: [
        {
          slug: "arrays",
          name: "Arrays",
          levels: [{ problems: [{ id: "p1" }, { id: "p1" }, { id: "p2" }] }],
        },
      ],
      problems: [
        { id: "p1", title: "Two Sum", difficulty: "Easy", platform: "LeetCode", url: "https://example.com/1" },
      ],
      placements: [{ problemId: "p1", topicSlug: "arrays" }],
    },
  });

  assert.equal(topics.rows[0].problem_count, 2);
  assert.equal(problems.rows[0].topics, "arrays");
});
