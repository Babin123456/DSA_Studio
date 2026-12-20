import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { serializeCsv } from "../src/lib/telemetry/csv.ts";
import {
  redactSecrets,
  TELEMETRY_DATASETS,
} from "../src/lib/telemetry/datasets.ts";
import {
  collectCatalogDatasets,
  collectGithubDatasets,
  collectSupabaseAggregates,
  collectVercelDatasets,
} from "../src/lib/telemetry/collectors.ts";
import {
  ensureTelemetryStorageBucket,
  getTelemetryStorageConfig,
  resolveDatasetObjectKey,
  resolveManifestJsonKey,
  writeTelemetryObject,
} from "../src/lib/telemetry/storage.ts";
import { collectGithubAnalytics } from "../src/lib/telemetry/github-analytics.ts";
import { syncGithubSnapshots, syncVercelSnapshots } from "../src/lib/telemetry/supabase.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function parseArgs(argv) {
  let dryRun = false;
  let outDir = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--out-dir" && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i++;
    }
  }

  return { dryRun, outDir };
}

async function loadCatalog() {
  try {
    const { createServer } = await import("vite");
    const server = await createServer({
      root: ROOT_DIR,
      logLevel: "error",
      server: { middlewareMode: true, hmr: false },
      appType: "custom",
    });
    try {
      const mod = await server.ssrLoadModule("/src/data/problems.ts");
      return {
        topics: mod.TOPICS ?? [],
        problems: mod.PROBLEMS ?? [],
        placements: mod.ALL_PLACEMENTS ?? [],
      };
    } finally {
      await server.close();
    }
  } catch (err) {
    console.warn(
      "[telemetry] Skipping catalog export:",
      err instanceof Error ? err.message : "could not load src/data/problems.ts",
    );
    return undefined;
  }
}

async function main() {
  const { dryRun, outDir } = parseArgs(process.argv.slice(2));
  const generatedAt = new Date().toISOString();
  const secrets = [
    process.env.VERCEL_TOKEN,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.BLOB_READ_WRITE_TOKEN,
    process.env.GITHUB_TOKEN,
    process.env.TRAFFIC_TOKEN,
    process.env.TELEMETRY_API_KEY,
  ];

  const storageConfig = getTelemetryStorageConfig(process.env);
  if (!dryRun && !storageConfig) {
    console.error(
      "[telemetry] Storage backend is not configured. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY " +
        "(or TELEMETRY_STORAGE_PROVIDER=vercel-blob + BLOB_READ_WRITE_TOKEN). Use --dry-run for local preview.",
    );
    process.exitCode = 1;
    return;
  }

  const catalog = await loadCatalog();
  const [vercelSets, githubSets, githubAnalytics, supabaseSet, catalogSets] = await Promise.all([
    collectVercelDatasets({ env: process.env, now: () => new Date(generatedAt) }),
    collectGithubDatasets({ env: process.env }),
    collectGithubAnalytics({ env: process.env }),
    collectSupabaseAggregates({ env: process.env }),
    Promise.resolve(collectCatalogDatasets({ catalog })),
  ]);

  const github = [...githubSets, ...githubAnalytics];
  const collected = [...vercelSets, ...github, supabaseSet, ...catalogSets];
  const manifestDatasets = [];

  if (!dryRun && process.env.VERCEL_PROJECT_ID?.trim()) {
    try {
      const updated = await syncVercelSnapshots(vercelSets, generatedAt);
      console.log(`[telemetry] Updated ${updated} Vercel datasets in Supabase Postgres.`);
    } catch (err) {
      console.error(
        "[telemetry]",
        redactSecrets(err instanceof Error ? err.message : "Supabase telemetry database write failed.", secrets),
      );
      process.exitCode = 1;
    }
    if (vercelSets.some((item) =>
      (item.dataset === "vercel_analytics_countries" || item.dataset === "vercel_analytics_traffic") &&
      item.status !== "ok"
    )) {
      process.exitCode = 1;
    }
  }

  if (!dryRun && process.env.GITHUB_REPOSITORY?.trim()) {
    try {
      const updated = await syncGithubSnapshots(github, generatedAt);
      console.log(`[telemetry] Updated ${updated} GitHub datasets in Supabase Postgres.`);
    } catch (err) {
      console.error("[telemetry]", redactSecrets(err instanceof Error ? err.message : "GitHub database sync failed.", secrets));
      process.exitCode = 1;
    }
    if (githubAnalytics.some((item) =>
      (item.dataset.startsWith("github_traffic_") && item.status !== "ok") ||
      (item.status === "error" && ["github_stargazers", "github_forks"].includes(item.dataset))
    )) {
      process.exitCode = 1;
    }
  }

  if (outDir) {
    await mkdir(outDir, { recursive: true });
  }

  if (!dryRun) {
    await ensureTelemetryStorageBucket(storageConfig);
  }

  for (const item of collected) {
    const schema = TELEMETRY_DATASETS[item.dataset];
    const csv = serializeCsv(schema.columns, item.rows);
    const bytes = new TextEncoder().encode(csv).byteLength;
    const safeNote = redactSecrets(item.note, secrets);

    if (outDir) {
      await writeFile(path.join(outDir, schema.fileName), csv, "utf8");
    }

    if (!dryRun && storageConfig) {
      // Do not overwrite an existing good snapshot with an empty errored/skipped run.
      if (item.status === "ok") {
        const key = resolveDatasetObjectKey(item.dataset, storageConfig);
        await writeTelemetryObject(key, csv, "text/csv", storageConfig);
      }
    }

    manifestDatasets.push({
      dataset: item.dataset,
      source: item.source,
      status: item.status,
      rowCount: item.rows.length,
      fileName: schema.fileName,
      bytes,
      updatedAt: generatedAt,
      note: safeNote,
    });
  }

  const manifestRows = manifestDatasets.map((entry) => ({
    dataset: entry.dataset,
    source: entry.source,
    status: entry.status,
    row_count: entry.rowCount,
    file_name: entry.fileName,
    bytes: entry.bytes,
    updated_at: entry.updatedAt,
    note: entry.note,
  }));
  const manifestCsv = serializeCsv(TELEMETRY_DATASETS.manifest.columns, manifestRows);
  const manifestJson = JSON.stringify(
    {
      generatedAt,
      storageProvider: storageConfig?.provider ?? "dry-run",
      datasets: manifestDatasets,
    },
    null,
    2,
  );

  if (outDir) {
    await writeFile(path.join(outDir, TELEMETRY_DATASETS.manifest.fileName), manifestCsv, "utf8");
    await writeFile(path.join(outDir, "manifest.json"), manifestJson, "utf8");
  }

  if (!dryRun && storageConfig) {
    await writeTelemetryObject(
      resolveDatasetObjectKey("manifest", storageConfig),
      manifestCsv,
      "text/csv",
      storageConfig,
    );
    await writeTelemetryObject(
      resolveManifestJsonKey(storageConfig),
      manifestJson,
      "application/json",
      storageConfig,
    );
  }

  const okCount = manifestDatasets.filter((d) => d.status === "ok").length;
  const skippedCount = manifestDatasets.filter((d) => d.status === "skipped").length;
  const errorCount = manifestDatasets.filter((d) => d.status === "error").length;

  console.log(
    `[telemetry] Done (${dryRun ? "dry-run" : storageConfig?.provider}): ` +
      `${okCount} ok, ${skippedCount} skipped, ${errorCount} error`,
  );
  for (const entry of manifestDatasets) {
    const suffix = entry.note ? ` — ${entry.note}` : "";
    console.log(`  - ${entry.dataset}: ${entry.status} (${entry.rowCount} rows, ${entry.bytes} bytes)${suffix}`);
  }

  if (!dryRun && errorCount > 0 && okCount === 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const safeMsg = redactSecrets(err instanceof Error ? err.message : String(err), [
    process.env.VERCEL_TOKEN,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.BLOB_READ_WRITE_TOKEN,
    process.env.GITHUB_TOKEN,
    process.env.TRAFFIC_TOKEN,
    process.env.TELEMETRY_API_KEY,
  ]);
  console.error("[telemetry] Fatal error:", safeMsg);
  process.exitCode = 1;
});
