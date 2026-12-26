import { serializeCsv } from "./csv.ts";
import { redactSecrets } from "./datasets.ts";
import { resolveDatasetObjectKey } from "./storage.ts";

export const FRESHNESS_LIMIT_MS = 24 * 60 * 60 * 1000;

export function parseSourceDate(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;

  let timestamp: number;

  if (typeof value === "number" || /^\d+$/.test(String(value))) {
    const numeric = Number(value);
    timestamp = new Date(numeric < 1e12 ? numeric * 1000 : numeric).getTime();
  } else {
    timestamp = new Date(value as string).getTime();
  }

  return Number.isFinite(timestamp) ? timestamp : null;
}

export function getNewestSourceDate(rows: Record<string, unknown>[]): string | null {
  const dateFields = [
    "window_end",
    "updated_at",
    "created_at",
    "source_at",
    "published_at",
    "date",
    "day",
    "week",
  ];

  let newest: number | null = null;

  for (const row of rows) {
    for (const field of dateFields) {
      const timestamp = parseSourceDate(row[field]);

      if (timestamp !== null && (newest === null || timestamp > newest)) {
        newest = timestamp;
      }
    }
  }

  return newest === null ? null : new Date(newest).toISOString();
}

export function getRequiredDatasets(env: Record<string, string | undefined>): Set<string> {
  const required = new Set<string>();

  if (env.VERCEL_PROJECT_ID?.trim() && env.VERCEL_TOKEN?.trim()) {
    required.add("vercel_analytics_countries");
    required.add("vercel_analytics_traffic");
  }

  if (env.GITHUB_REPOSITORY?.trim() && env.TRAFFIC_TOKEN?.trim()) {
    required.add("github_traffic_views");
    required.add("github_traffic_clones");
  }

  return required;
}

export function getFreshness(
  entry: { lastSuccessfulAt?: string | null },
  now: number,
): {
  stale: boolean;
  ageHours: number | null;
  label: string;
} {
  const timestamp = parseSourceDate(entry.lastSuccessfulAt);

  if (timestamp === null) {
    return {
      stale: true,
      ageHours: null,
      label: "No successful snapshot",
    };
  }

  const ageMs = Math.max(0, now - timestamp);
  const ageHours = ageMs / (60 * 60 * 1000);

  return {
    stale: ageMs >= FRESHNESS_LIMIT_MS,
    ageHours,
    label: `${ageHours.toFixed(1)} hours old`,
  };
}

type DatasetItem = {
  dataset: string;
  source: string;
  status: "ok" | "skipped" | "error";
  rows: Record<string, unknown>[];
  note?: string;
};

type PreviousEntry = {
  status?: string;
  rowCount?: number;
  bytes?: number;
  updatedAt?: string | null;
  lastSuccessfulAt?: string | null;
  newestSourceDate?: string | null;
};

export async function publishDatasetSnapshot({
  item,
  previous,
  schema,
  storageConfig,
  dryRun,
  generatedAt,
  secrets = [],
  writeObject,
}: {
  item: DatasetItem;
  previous?: PreviousEntry;
  schema: {
    fileName: string;
    columns: string[];
  };
  storageConfig: Parameters<typeof resolveDatasetObjectKey>[1] | null;
  dryRun: boolean;
  generatedAt: string;
  secrets?: (string | undefined)[];
  writeObject: (
    key: string,
    content: string,
    contentType: string,
    config: NonNullable<Parameters<typeof resolveDatasetObjectKey>[1]>,
  ) => Promise<unknown>;
}) {
  const csv = serializeCsv(schema.columns, item.rows);
  const currentBytes = new TextEncoder().encode(csv).byteLength;

  let status = item.status;
  let safeNote = redactSecrets(item.note ?? "", secrets);
  let published = false;
  let publishError: string | null = null;

  if (!dryRun && storageConfig && status === "ok") {
    try {
      const key = resolveDatasetObjectKey(item.dataset, storageConfig);

      await writeObject(key, csv, "text/csv", storageConfig);
      published = true;
    } catch (error) {
      status = "error";

      publishError = redactSecrets(
        error instanceof Error ? error.message : "Unknown storage upload error.",
        secrets,
      );

      safeNote = `Publish failed; previous snapshot retained. ${publishError}`;
    }
  }

  const successful = !dryRun && item.status === "ok" && published;
  const preview = dryRun && item.status === "ok";

  const previousSuccessfulAt =
    previous?.lastSuccessfulAt ?? (previous?.status === "ok" ? previous.updatedAt : null) ?? null;

  const lastSuccessfulAt = successful ? generatedAt : previousSuccessfulAt;

  const newestSourceDate = successful
    ? getNewestSourceDate(item.rows)
    : (previous?.newestSourceDate ?? null);

  return {
    csv,
    published,
    publishError,
    entry: {
      dataset: item.dataset,
      source: item.source,
      status,
      rowCount: successful || preview ? item.rows.length : (previous?.rowCount ?? 0),
      fileName: schema.fileName,
      bytes: successful || preview ? currentBytes : (previous?.bytes ?? 0),
      updatedAt: lastSuccessfulAt,
      lastSuccessfulAt,
      newestSourceDate,
      note: safeNote,
    },
  };
}
