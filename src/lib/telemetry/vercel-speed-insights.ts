import type { CollectedDataset } from "./collectors.ts";

const SPEED_INSIGHTS_METRICS = [
  ["cls", "score"],
  ["fcp_ms", "ms"],
  ["inp_ms", "ms"],
  ["lcp_ms", "ms"],
  ["ttfb_ms", "ms"],
] as const;

type MetricsResult = { ok: true; data: unknown } | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readP75(row: Record<string, unknown>, metric: string): unknown {
  // A single-metric query has a rollup named after the metric and aggregation.
  // The column name can use dots or underscores as separators.
  const canonicalMetric = metric.replace(/[._]/g, "");
  const rollups = Object.keys(row).filter((key) => {
    const canonicalKey = key.replace(/[._]/g, "");
    return canonicalKey === `${canonicalMetric}p75` || canonicalKey === `p75${canonicalMetric}`;
  });
  if (rollups.length === 1) return row[rollups[0]];
  if ("value" in row) return row.value;
  return row[metric];
}

export async function collectVercelSpeedInsights({
  projectId,
  ownerId,
  now,
  query,
}: {
  projectId?: string;
  ownerId?: string;
  now: Date;
  query: (body: Record<string, unknown>) => Promise<MetricsResult>;
}): Promise<CollectedDataset> {
  const dataset = { dataset: "vercel_speed_insights", source: "vercel" } as const;
  if (!projectId || !ownerId) {
    return {
      ...dataset,
      status: "skipped",
      rows: [],
      note: "Speed Insights requires a resolved Vercel project and owner.",
    };
  }

  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 6);
  const startTime = start.toISOString();
  const endTime = now.toISOString();
  const reports = await Promise.all(
    SPEED_INSIGHTS_METRICS.map(async ([metricName, unit]) => {
      const metric = `vercel.speed_insights.${metricName}`;
      const response = await query({
        scope: { type: "project", ownerId, projectIds: [projectId] },
        metric,
        aggregation: "p75",
        filter: "environment eq 'production'",
        granularity: { days: 1 },
        limit: 10,
        startTime,
        endTime,
      });
      if (!response.ok) return { error: `${metricName}: ${response.message}` };

      if (!isRecord(response.data))
        return { error: `Invalid Speed Insights response for ${metricName}.` };
      const { data, summary } = response.data;
      if (data === undefined && Array.isArray(summary) && summary.length === 0) return { rows: [] };
      if (!Array.isArray(data))
        return { error: `Invalid Speed Insights series for ${metricName}.` };

      const rows: Record<string, unknown>[] = [];
      for (const bucket of data) {
        if (
          !isRecord(bucket) ||
          typeof bucket.timestamp !== "string" ||
          !Number.isFinite(Date.parse(bucket.timestamp))
        ) {
          return { error: `Invalid Speed Insights timestamp for ${metricName}.` };
        }
        const sample = readP75(bucket, metric);
        if (sample === null) continue;
        const value = typeof sample === "string" && sample.trim() ? Number(sample) : sample;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
          return { error: `Invalid Speed Insights value for ${metricName}.` };
        }
        rows.push({
          bucket_start: new Date(bucket.timestamp).toISOString(),
          window_start: startTime,
          window_end: endTime,
          metric,
          aggregation: "p75",
          value,
          unit,
        });
      }
      return { rows };
    }),
  );

  const errors = reports.flatMap((report) => (report.error ? [report.error] : []));
  if (errors.length > 0) return { ...dataset, status: "error", rows: [], note: errors.join("; ") };
  return {
    ...dataset,
    status: "ok",
    rows: reports.flatMap((report) => report.rows ?? []),
    note: "",
  };
}
