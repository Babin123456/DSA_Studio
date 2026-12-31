import { createFileRoute } from "@tanstack/react-router";

import { authorizeTelemetryRequest } from "@/lib/telemetry/auth";
import { parseCsv } from "@/lib/telemetry/csv";
import {
  isValidDatasetName,
  TELEMETRY_DATASET_NAMES,
  TELEMETRY_DATASETS,
  type TelemetryManifest,
} from "@/lib/telemetry/datasets";
import {
  getTelemetryStorageConfig,
  readTelemetryObject,
  resolveDatasetObjectKey,
  resolveManifestJsonKey,
} from "@/lib/telemetry/storage";

function jsonResponse(body: unknown, status = 200, cacheControl = "private, no-store") {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const Route = createFileRoute("/api/telemetry/$dataset")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const rawDataset = params.dataset.trim();
        const url = new URL(request.url);
        const accept = request.headers.get("accept") ?? "";
        const formatParam = url.searchParams.get("format")?.toLowerCase();
        const wantsCsv =
          formatParam === "csv" || (!formatParam && accept.toLowerCase().includes("text/csv"));
        const download = url.searchParams.get("download") === "1";

        // Combined bundle endpoint (always requires TELEMETRY_API_KEY)
        if (rawDataset === "all") {
          const auth = await authorizeTelemetryRequest(request);
          if (!auth.allowed) {
            return jsonResponse({ error: auth.error }, auth.status);
          }

          const storageConfig = getTelemetryStorageConfig();
          if (!storageConfig) {
            return jsonResponse({ error: "Telemetry storage is not configured." }, 503);
          }

          let manifest: TelemetryManifest | null = null;
          try {
            const manifestObj = await readTelemetryObject(
              resolveManifestJsonKey(storageConfig),
              storageConfig,
            );
            if (manifestObj) {
              manifest = JSON.parse(manifestObj.content) as TelemetryManifest;
            }
          } catch {
            return jsonResponse({ error: "Failed to read telemetry manifest." }, 502);
          }

          const datasets: Record<
            string,
            { columns: string[]; rowCount: number; rows: Record<string, string>[] }
          > = {};

          try {
            await Promise.all(
              TELEMETRY_DATASET_NAMES.map(async (name) => {
                const obj = await readTelemetryObject(
                  resolveDatasetObjectKey(name, storageConfig),
                  storageConfig,
                );
                if (!obj) return;
                const parsed = parseCsv(obj.content);
                datasets[name] = {
                  columns: parsed.columns,
                  rowCount: parsed.rows.length,
                  rows: parsed.rows,
                };
              }),
            );
          } catch {
            return jsonResponse(
              { error: "Failed to load the telemetry bundle from storage." },
              502,
            );
          }

          return jsonResponse({
            generatedAt: manifest?.generatedAt ?? null,
            storageProvider: storageConfig.provider,
            datasetCount: Object.keys(datasets).length,
            datasets,
          });
        }

        if (!isValidDatasetName(rawDataset)) {
          return jsonResponse(
            {
              error: `Unknown dataset "${rawDataset}".`,
              available: [...TELEMETRY_DATASET_NAMES, "all"],
            },
            404,
          );
        }

        const auth = await authorizeTelemetryRequest(request, rawDataset);
        if (!auth.allowed) {
          return jsonResponse({ error: auth.error }, auth.status);
        }

        const storageConfig = getTelemetryStorageConfig();
        if (!storageConfig) {
          return jsonResponse({ error: "Telemetry storage is not configured." }, 503);
        }

        const meta = TELEMETRY_DATASETS[rawDataset];
        let stored;
        try {
          stored = await readTelemetryObject(
            resolveDatasetObjectKey(rawDataset, storageConfig),
            storageConfig,
          );
        } catch {
          return jsonResponse({ error: "Failed to load telemetry dataset from storage." }, 502);
        }

        if (!stored) {
          return jsonResponse(
            { error: `No snapshot has been uploaded for "${rawDataset}" yet.` },
            404,
          );
        }

        const cacheControl = auth.mode === "public" ? "public, max-age=300" : "private, no-store";

        if (wantsCsv) {
          const headers: Record<string, string> = {
            "Content-Type": "text/csv; charset=utf-8",
            "Cache-Control": cacheControl,
            "X-Content-Type-Options": "nosniff",
          };
          if (download) {
            headers["Content-Disposition"] = `attachment; filename="${meta.fileName}"`;
          }
          return new Response(stored.content, { status: 200, headers });
        }

        const parsed = parseCsv(stored.content);
        return jsonResponse(
          {
            dataset: rawDataset,
            source: meta.source,
            description: meta.description,
            columns: parsed.columns,
            rowCount: parsed.rows.length,
            rows: parsed.rows,
          },
          200,
          cacheControl,
        );
      },
    },
  },
});
