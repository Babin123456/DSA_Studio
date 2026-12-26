import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const columns = [
  "window_start",
  "window_end",
  "dimension",
  "value",
  "pageviews",
  "visitors",
  "event_count",
];
const metrics = ["pageviews", "visitors", "event_count"];
const oneDay = 86_400_000;

function utcTime(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value))
    return NaN;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 19) !== value.slice(0, 19))
    return NaN;
  return time;
}

export async function importTrafficFixture(manifestPath, dataPath) {
  const [rawManifest, bytes] = await Promise.all([
    readFile(manifestPath, "utf8"),
    readFile(dataPath),
  ]);
  const manifest = JSON.parse(rawManifest);
  const start = utcTime(manifest?.provider_window_start);
  const end = utcTime(manifest?.provider_window_end);
  const collected = utcTime(manifest?.collection_time_utc);

  if (
    manifest?.contract_version !== "1" ||
    manifest.dataset !== "vercel_analytics_traffic" ||
    manifest.source !== "vercel" ||
    manifest.status !== "ok" ||
    manifest.timezone !== "UTC" ||
    manifest.grain !== "day+dimension" ||
    manifest.is_complete_day !== true ||
    typeof manifest.batch_id !== "string" ||
    !manifest.batch_id.trim() ||
    typeof manifest.project !== "string" ||
    !manifest.project.trim() ||
    !Number.isSafeInteger(manifest.source_revision) ||
    manifest.source_revision < 0 ||
    start % oneDay !== 0 ||
    end % oneDay !== 0 ||
    !(start < end && end <= collected) ||
    !Array.isArray(manifest.allowlisted_columns) ||
    manifest.allowlisted_columns.length !== columns.length ||
    columns.some((name) => !manifest.allowlisted_columns.includes(name))
  ) {
    throw new Error(
      "Expected a complete, UTC daily Vercel traffic manifest using contract version 1.",
    );
  }

  if (manifest.checksum_sha256 !== createHash("sha256").update(bytes).digest("hex")) {
    throw new Error("Data file checksum does not match the manifest.");
  }
  const rows = JSON.parse(bytes.toString("utf8"));
  if (!Array.isArray(rows) || rows.length !== manifest.row_count) {
    throw new Error("Data file row count does not match the manifest.");
  }

  const seen = new Set();
  for (const [index, row] of rows.entries()) {
    const dayStart = utcTime(row?.window_start);
    const dayEnd = utcTime(row?.window_end);
    if (
      !row ||
      Object.keys(row).length !== columns.length ||
      columns.some((name) => !Object.hasOwn(row, name)) ||
      dayStart % oneDay !== 0 ||
      dayEnd - dayStart !== oneDay ||
      dayStart < start ||
      dayEnd > end ||
      typeof row.dimension !== "string" ||
      !row.dimension.trim() ||
      typeof row.value !== "string" ||
      !row.value.trim() ||
      metrics.some((metric) => !Number.isSafeInteger(row[metric]) || row[metric] < 0)
    ) {
      throw new Error(`Invalid UTC day, columns, or metric values on data row ${index + 1}.`);
    }
    const key = JSON.stringify([dayStart, row.dimension, row.value]);
    if (seen.has(key)) throw new Error(`Duplicate daily fact on data row ${index + 1}.`);
    seen.add(key);
  }

  return { manifest, rows };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 0 && args.length !== 2) {
    throw new Error(
      "Usage: node scripts/import-analytics-fixture.mjs [manifest.json traffic.json]",
    );
  }
  const [manifestPath, dataPath] = args.length
    ? args
    : [
        new URL("../docs/analytics/fixtures/vercel-traffic.manifest.json", import.meta.url),
        new URL("../docs/analytics/fixtures/vercel-traffic.json", import.meta.url),
      ];
  const result = await importTrafficFixture(manifestPath, dataPath);
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Analytics fixture import failed.");
    process.exitCode = 1;
  });
}
