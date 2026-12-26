import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { serializeCsv } from "../src/lib/telemetry/csv.ts";
import { redactSecrets, TELEMETRY_DATASETS } from "../src/lib/telemetry/datasets.ts";
import {
  collectCatalogDatasets,
  collectGithubDatasets,
  collectSupabaseAggregates,
  collectVercelDatasets,
} from "../src/lib/telemetry/collectors.ts";
import {
  ensureTelemetryStorageBucket,
  getTelemetryStorageConfig,
  readTelemetryObject,
  resolveDatasetObjectKey,
  resolveManifestJsonKey,
  writeTelemetryObject,
} from "../src/lib/telemetry/storage.ts";
import { collectGithubAnalytics } from "../src/lib/telemetry/github-analytics.ts";
import { syncGithubSnapshots, syncVercelSnapshots } from "../src/lib/telemetry/supabase.ts";
import {
  getFreshness,
  getRequiredDatasets,
  publishDatasetSnapshot,
  parseSourceDate,
} from "../src/lib/telemetry/freshness.ts";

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

async function loadPreviousManifest(storageConfig) {
  if (!storageConfig) return null;

  const stored = await readTelemetryObject(resolveManifestJsonKey(storageConfig), storageConfig);

  if (!stored) return null;

  let manifest;

  try {
    manifest = JSON.parse(stored.content);
  } catch {
    throw new Error("The previous telemetry manifest contains invalid JSON.");
  }

  if (!manifest || !Array.isArray(manifest.datasets)) {
    throw new Error("The previous telemetry manifest has an invalid structure.");
  }

  return manifest;
}

function formatTimestamp(value) {
  if (!value) return "Not available";

  const timestamp = parseSourceDate(value);

  if (timestamp === null) return "Invalid timestamp";

  return new Date(timestamp).toISOString();
}

function markdownCell(value) {
  return String(value ?? "")
    .replaceAll("|", "\\|")
    .replaceAll("\r", " ")
    .replaceAll("\n", " ");
}

async function writeJobSummary({
  manifestDatasets,
  requiredDatasets,
  generatedAt,
  dryRun,
  storageReady,
  secrets,
  hadError,
  failureMessage,
}) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;

  if (!summaryPath) return;

  const now = Date.now();
  const lines = [];

  let staleRequiredCount = 0;
  let requiredErrorCount = 0;
  let optionalIssueCount = 0;

  for (const entry of manifestDatasets) {
    const required = requiredDatasets.has(entry.dataset);
    const freshness = getFreshness(entry, now);

    // Dry runs do not publish snapshots, so they cannot establish
    // or verify the freshness of a successful published snapshot.
    if (required && !dryRun && freshness.stale) {
      staleRequiredCount++;
    }

    if (required && ["error", "missing", "skipped"].includes(entry.status)) {
      requiredErrorCount++;
    }

    if (!required && entry.status !== "ok") {
      optionalIssueCount++;
    }
  }

  const partial = hadError || staleRequiredCount > 0 || requiredErrorCount > 0;

  lines.push(
    "## Telemetry Sync Summary",
    "",
    `- **Workflow run:** ${partial ? "Partial / Attention required" : "Completed"}`,
    `- **Generated at:** ${generatedAt}`,
    `- **Mode:** ${dryRun ? "Dry run — no snapshots published" : "Published sync"}`,
    `- **Storage:** ${storageReady ? "Configured" : "Unavailable"}`,
    "",
  );

  if (!storageReady) {
    lines.push(
      "**Collection could not proceed:** Storage credentials or configuration are unavailable.",
      "",
    );
  }

  if (failureMessage) {
    lines.push(`**Fatal error:** ${markdownCell(redactSecrets(failureMessage, secrets))}`, "");
  }

  lines.push(
    "### Dataset freshness",
    "",
    "| Dataset | Requirement | Status | Rows | Last successful | Newest source date | Details |",
    "|---|---|---|---:|---|---|---|",
  );

  for (const entry of manifestDatasets) {
    const required = requiredDatasets.has(entry.dataset);
    const freshness = getFreshness(entry, now);

    let statusLabel = entry.status;

    if (entry.status === "ok" && entry.rowCount === 0) {
      statusLabel = "Success (valid zero rows)";
    } else if (entry.status === "error") {
      statusLabel = "Failed";
    } else if (entry.status === "skipped") {
      statusLabel = "Skipped";
    } else if (entry.status === "missing") {
      statusLabel = "Missing from collection";
    }

    if (required && !dryRun && freshness.stale) {
      statusLabel += " — STALE";
    }

    const detailParts = [];

    if (entry.note) {
      detailParts.push(redactSecrets(entry.note, secrets));
    }

    detailParts.push(dryRun ? "Freshness not evaluated during dry run" : freshness.label);

    if (entry.status !== "ok" && entry.lastSuccessfulAt) {
      detailParts.push("Previous successful snapshot retained");
    } else if (entry.status !== "ok") {
      detailParts.push("No previous successful snapshot recorded");
    }

    lines.push(
      `| ${markdownCell(entry.dataset)} ` +
        `| ${required ? "Required" : "Optional"} ` +
        `| ${markdownCell(statusLabel)} ` +
        `| ${entry.rowCount ?? 0} ` +
        `| ${markdownCell(formatTimestamp(entry.lastSuccessfulAt))} ` +
        `| ${markdownCell(formatTimestamp(entry.newestSourceDate))} ` +
        `| ${markdownCell(detailParts.join("; "))} |`,
    );
  }

  lines.push("", "### Freshness checks", "");

  if (dryRun) {
    lines.push(
      "- Freshness checks were not evaluated because this was a dry run. No snapshots were published.",
    );
  } else if (!storageReady) {
    lines.push(
      "- **ALERT:** Storage is unavailable. Required dataset freshness could not be verified.",
    );
  } else if (requiredDatasets.size === 0) {
    lines.push(
      "- No required freshness feeds are configured. Configure the relevant provider credentials to enable these checks.",
    );
  } else if (staleRequiredCount > 0) {
    lines.push(
      `- **ALERT:** ${staleRequiredCount} required dataset(s) have no successful snapshot within 24 hours.`,
    );
  } else {
    lines.push("- All configured required datasets have successful snapshots within 24 hours.");
  }

  if (requiredErrorCount > 0) {
    lines.push(
      `- **WARNING:** ${requiredErrorCount} required dataset(s) were skipped, failed collection or publishing, or were missing from collection.`,
    );
  }

  if (optionalIssueCount > 0) {
    lines.push(
      `- **NOTICE:** ${optionalIssueCount} optional dataset(s) were skipped or reported errors. These do not independently fail the freshness check.`,
    );
  }

  lines.push(
    "",
    "A zero-row successful result is recorded as a successful collection, not as a failure.",
    "",
  );

  await appendFile(summaryPath, `${lines.join("\n")}\n`, "utf8");

  return {
    staleRequiredCount,
    requiredErrorCount,
    optionalIssueCount,
  };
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
  const requiredDatasets = getRequiredDatasets(process.env);
  const storageReady = Boolean(storageConfig);

  if (!dryRun && !storageConfig) {
    console.error(
      "[telemetry] Storage backend is not configured. Set SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY " +
        "(or TELEMETRY_STORAGE_PROVIDER=vercel-blob + BLOB_READ_WRITE_TOKEN). Use --dry-run for local preview.",
    );

    const unavailableDatasets = [...requiredDatasets]
      .map((dataset) => {
        const schema = TELEMETRY_DATASETS[dataset];

        if (!schema) return null;

        return {
          dataset,
          source: schema.source,
          status: "missing",
          rowCount: 0,
          fileName: schema.fileName,
          bytes: 0,
          updatedAt: null,
          lastSuccessfulAt: null,
          newestSourceDate: null,
          note: "Collection could not run because the telemetry storage backend is unavailable.",
        };
      })
      .filter(Boolean);

    await writeJobSummary({
      manifestDatasets: unavailableDatasets,
      requiredDatasets,
      generatedAt,
      dryRun,
      storageReady: false,
      secrets,
      hadError: true,
    });

    process.exitCode = 1;
    return;
  }

  // A missing manifest is normal on the first run.
  // A storage read error or invalid manifest must stop the run.
  let previousManifest;

  try {
    previousManifest = await loadPreviousManifest(dryRun ? null : storageConfig);
  } catch (err) {
    const failureMessage = redactSecrets(err instanceof Error ? err.message : String(err), secrets);

    try {
      await writeJobSummary({
        manifestDatasets: [],
        requiredDatasets,
        generatedAt,
        dryRun,
        storageReady,
        secrets,
        hadError: true,
        failureMessage,
      });
    } catch (summaryError) {
      console.error(
        "[telemetry] Could not write failure summary:",
        redactSecrets(
          summaryError instanceof Error ? summaryError.message : String(summaryError),
          secrets,
        ),
      );
    }

    throw err;
  }

  const catalog = await loadCatalog();

  const [vercelSets, githubSets, githubAnalytics, supabaseSet, catalogSets] = await Promise.all([
    collectVercelDatasets({
      env: process.env,
      now: () => new Date(generatedAt),
    }),
    collectGithubDatasets({ env: process.env }),
    collectGithubAnalytics({ env: process.env }),
    collectSupabaseAggregates({ env: process.env }),
    Promise.resolve(collectCatalogDatasets({ catalog })),
  ]);

  const github = [...githubSets, ...githubAnalytics];
  const collected = [...vercelSets, ...github, supabaseSet, ...catalogSets];

  const manifestDatasets = [];
  const collectedNames = new Set(collected.map((item) => item.dataset));

  if (!dryRun && process.env.VERCEL_PROJECT_ID?.trim() && process.env.VERCEL_TOKEN?.trim()) {
    try {
      const updated = await syncVercelSnapshots(vercelSets, generatedAt);
      console.log(`[telemetry] Updated ${updated} Vercel datasets in Supabase Postgres.`);
    } catch (err) {
      console.error(
        "[telemetry]",
        redactSecrets(
          err instanceof Error ? err.message : "Supabase telemetry database write failed.",
          secrets,
        ),
      );
      process.exitCode = 1;
    }
  }

  if (!dryRun && process.env.GITHUB_REPOSITORY?.trim()) {
    try {
      const updated = await syncGithubSnapshots(github, generatedAt);
      console.log(`[telemetry] Updated ${updated} GitHub datasets in Supabase Postgres.`);
    } catch (err) {
      console.error(
        "[telemetry]",
        redactSecrets(err instanceof Error ? err.message : "GitHub database sync failed.", secrets),
      );
      process.exitCode = 1;
    }

    if (
      githubAnalytics.some(
        (item) =>
          item.status === "error" && ["github_stargazers", "github_forks"].includes(item.dataset),
      )
    ) {
      process.exitCode = 1;
    }
  }

  if (outDir) {
    await mkdir(outDir, { recursive: true });
  }

  if (!dryRun) {
    await ensureTelemetryStorageBucket(storageConfig);
  }

  // Publish each dataset independently.
  // A failed upload preserves the previous successful snapshot metadata.
  for (const item of collected) {
    const schema = TELEMETRY_DATASETS[item.dataset];

    if (!schema) {
      console.warn(`[telemetry] Unknown dataset: ${item.dataset}`);
      process.exitCode = 1;
      continue;
    }

    const previous = previousManifest?.datasets.find((entry) => entry.dataset === item.dataset);

    const result = await publishDatasetSnapshot({
      item,
      previous,
      schema,
      storageConfig,
      dryRun,
      generatedAt,
      secrets,
      writeObject: writeTelemetryObject,
    });

    if (outDir) {
      await writeFile(path.join(outDir, schema.fileName), result.csv, "utf8");
    }

    if (result.publishError) {
      console.error(`[telemetry] ${item.dataset}: ${result.entry.note}`);
      process.exitCode = 1;
    }

    manifestDatasets.push(result.entry);
  }

  // Explicitly report required datasets that collectors did not return.
  for (const dataset of requiredDatasets) {
    if (collectedNames.has(dataset)) continue;

    const schema = TELEMETRY_DATASETS[dataset];

    if (!schema) continue;

    const previous = previousManifest?.datasets.find((entry) => entry.dataset === dataset);

    const lastSuccessfulAt =
      previous?.lastSuccessfulAt ?? (previous?.status === "ok" ? previous.updatedAt : null) ?? null;

    manifestDatasets.push({
      dataset,
      source: schema.source,
      status: "missing",
      rowCount: previous?.rowCount ?? 0,
      fileName: schema.fileName,
      bytes: previous?.bytes ?? 0,
      updatedAt: lastSuccessfulAt,
      lastSuccessfulAt,
      newestSourceDate: previous?.newestSourceDate ?? null,
      note: "Required dataset was not returned by the collector. Previous snapshot, if any, was retained.",
    });

    console.error(`[telemetry] Required dataset missing from collection: ${dataset}`);

    process.exitCode = 1;
  }

  // A skipped required dataset is a failed required feed, even if its
  // previous successful snapshot is still within the 24-hour freshness limit.
  // This check also works when GITHUB_STEP_SUMMARY is unavailable.
  if (
    manifestDatasets.some(
      (entry) =>
        requiredDatasets.has(entry.dataset) &&
        ["error", "missing", "skipped"].includes(entry.status),
    )
  ) {
    process.exitCode = 1;
  }

  const manifestRows = manifestDatasets.map((entry) => ({
    dataset: entry.dataset,
    source: entry.source,
    status: entry.status,
    row_count: entry.rowCount,
    file_name: entry.fileName,
    bytes: entry.bytes,
    updated_at: entry.updatedAt ?? "",
    last_successful_at: entry.lastSuccessfulAt ?? "",
    newest_source_date: entry.newestSourceDate ?? "",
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

  let manifestPublishFailed = false;

  if (!dryRun && storageConfig) {
    try {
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
    } catch (err) {
      manifestPublishFailed = true;
      process.exitCode = 1;

      console.error(
        "[telemetry] Manifest publishing failed:",
        redactSecrets(
          err instanceof Error ? err.message : "Unknown manifest publishing error.",
          secrets,
        ),
      );
    }
  }

  const okCount = manifestDatasets.filter((entry) => entry.status === "ok").length;

  const skippedCount = manifestDatasets.filter((entry) => entry.status === "skipped").length;

  const errorCount = manifestDatasets.filter(
    (entry) => entry.status === "error" || entry.status === "missing",
  ).length;

  console.log(
    `[telemetry] Done (${dryRun ? "dry-run" : storageConfig?.provider}): ` +
      `${okCount} ok, ${skippedCount} skipped, ${errorCount} error`,
  );

  for (const entry of manifestDatasets) {
    const suffix = entry.note ? ` — ${entry.note}` : "";

    console.log(
      `  - ${entry.dataset}: ${entry.status} ` +
        `(${entry.rowCount} rows, ${entry.bytes} bytes)${suffix}`,
    );
  }

  const freshnessResult = await writeJobSummary({
    manifestDatasets,
    requiredDatasets,
    generatedAt,
    dryRun,
    storageReady,
    secrets,
    hadError: process.exitCode === 1 || errorCount > 0 || manifestPublishFailed,
  });

  if (!dryRun && freshnessResult?.staleRequiredCount > 0) {
    console.error(
      `[telemetry] ALERT: ${freshnessResult.staleRequiredCount} required dataset(s) have no successful snapshot within 24 hours.`,
    );
    process.exitCode = 1;
  }

  if (freshnessResult?.requiredErrorCount > 0) {
    process.exitCode = 1;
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
