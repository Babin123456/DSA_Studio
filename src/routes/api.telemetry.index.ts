import { createFileRoute } from "@tanstack/react-router";

import { authorizeTelemetryRequest, getPublicTelemetryDatasets } from "@/lib/telemetry/auth";
import {
  TELEMETRY_DATASET_NAMES,
  TELEMETRY_DATASETS,
  type TelemetryManifest,
} from "@/lib/telemetry/datasets";
import {
  getTelemetryStorageConfig,
  readTelemetryObject,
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

export const Route = createFileRoute("/api/telemetry/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authorizeTelemetryRequest(request);
        const publicSet = getPublicTelemetryDatasets();

        if (!auth.allowed) {
          if (publicSet.size === 0) {
            return jsonResponse({ error: auth.error }, auth.status);
          }

          return jsonResponse(
            {
              access: "public",
              datasets: TELEMETRY_DATASET_NAMES.filter((name) => publicSet.has(name)).map(
                (name) => ({
                  dataset: name,
                  source: TELEMETRY_DATASETS[name].source,
                  description: TELEMETRY_DATASETS[name].description,
                  columns: TELEMETRY_DATASETS[name].columns,
                  endpoint: `/api/telemetry/${name}`,
                }),
              ),
            },
            200,
            "public, max-age=300",
          );
        }

        const storageConfig = getTelemetryStorageConfig();
        let manifest: TelemetryManifest | null = null;

        if (storageConfig) {
          try {
            const manifestObj = await readTelemetryObject(
              resolveManifestJsonKey(storageConfig),
              storageConfig,
            );

            if (manifestObj) {
              manifest = JSON.parse(manifestObj.content) as TelemetryManifest;
            }
          } catch {
            manifest = null;
          }
        }

        return jsonResponse({
          access: "api_key",
          storageConfigured: Boolean(storageConfig),
          storageProvider: storageConfig?.provider ?? null,
          generatedAt: manifest?.generatedAt ?? null,
          datasets: TELEMETRY_DATASET_NAMES.map((name) => {
            const meta = TELEMETRY_DATASETS[name];
            const entry = manifest?.datasets.find((dataset) => dataset.dataset === name);
            const generatedManifest = name === "manifest" ? manifest : null;

            return {
              dataset: name,
              source: meta.source,
              description: meta.description,
              alwaysPrivate: meta.alwaysPrivate,
              publicEnabled: publicSet.has(name),
              columns: meta.columns,
              status: generatedManifest ? "ok" : (entry?.status ?? "missing"),
              rowCount: generatedManifest?.datasets.length ?? entry?.rowCount ?? null,
              updatedAt: generatedManifest?.generatedAt ?? entry?.updatedAt ?? null,
              lastSuccessfulAt: entry?.lastSuccessfulAt ?? null,
              newestSourceDate: entry?.newestSourceDate ?? null,
              bytes: entry?.bytes ?? null,
              note: entry?.note ?? null,
              endpoint: `/api/telemetry/${name}`,
            };
          }),
          bundleEndpoint: "/api/telemetry/all",
        });
      },
    },
  },
});
