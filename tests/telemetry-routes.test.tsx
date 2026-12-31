import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { get, put } from "@vercel/blob";
import { Route as datasetRoute } from "@/routes/api.telemetry.$dataset";
import { Route as indexRoute } from "@/routes/api.telemetry.index";
import {
  getTelemetryStorageConfig,
  readTelemetryObject,
  writeTelemetryObject,
} from "@/lib/telemetry/storage";

vi.mock("@vercel/blob", () => ({ get: vi.fn(), put: vi.fn() }));

const generatedAt = "2026-12-19T06:00:00.000Z";
const csv = "id,name\r\np1,Demo\r\n";
const manifest = JSON.stringify({
  generatedAt,
  datasets: [{ dataset: "vercel_projects", status: "ok", rowCount: 1 }],
});

beforeEach(() => {
  vi.stubEnv("TELEMETRY_API_KEY", "test-api-key");
  vi.stubEnv("TELEMETRY_STORAGE_PROVIDER", "vercel-blob");
  vi.stubEnv("TELEMETRY_STORAGE_PREFIX", "latest");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "test-blob-token");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function blobContent(text: string, contentType = "text/csv") {
  return { statusCode: 200, stream: new Response(text).body, blob: { contentType } } as Awaited<
    ReturnType<typeof get>
  >;
}

function telemetryRequest(path: string) {
  return new Request(`https://studio.example/api/telemetry${path}`, {
    headers: { Authorization: "Bearer test-api-key" },
  });
}

it("writes replaceable private Blob snapshots and reads their latest contents", async () => {
  const config = getTelemetryStorageConfig()!;
  const key = "latest/vercel_projects.csv";
  vi.mocked(get).mockResolvedValueOnce(blobContent(csv)).mockResolvedValueOnce(null);

  await writeTelemetryObject(key, csv, "text/csv", config);
  expect(put).toHaveBeenCalledWith(
    key,
    csv,
    expect.objectContaining({ access: "private", token: "test-blob-token", allowOverwrite: true }),
  );
  expect(await readTelemetryObject(key, config)).toEqual({ content: csv, contentType: "text/csv" });
  expect(get).toHaveBeenCalledWith(
    key,
    expect.objectContaining({ access: "private", token: "test-blob-token", useCache: false }),
  );
  expect(await readTelemetryObject("latest/missing.csv", config)).toBeNull();
});

it("lists the generated manifest without looking for a self-entry", async () => {
  vi.mocked(get).mockResolvedValue(blobContent(manifest, "application/json"));
  const handlers = indexRoute.options.server!.handlers as {
    GET: (context: { request: Request }) => Promise<Response>;
  };

  const response = await handlers.GET({ request: telemetryRequest("") });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(
    body.datasets.find(({ dataset }: { dataset: string }) => dataset === "manifest"),
  ).toMatchObject({
    status: "ok",
    rowCount: 1,
    updatedAt: generatedAt,
  });
});

it("returns a controlled JSON error when an authenticated bundle read fails", async () => {
  vi.mocked(get).mockImplementation(async (key) => {
    if (key === "latest/manifest.json") return blobContent(manifest, "application/json");
    if (key === "latest/vercel_projects.csv") throw new Error("Upstream storage unavailable");
    return null;
  });
  const handlers = datasetRoute.options.server!.handlers as {
    GET: (context: { request: Request; params: { dataset: string } }) => Promise<Response>;
  };

  const response = await handlers.GET({
    request: telemetryRequest("/all"),
    params: { dataset: "all" },
  });
  expect(response.status).toBe(502);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toEqual({
    error: "Failed to load the telemetry bundle from storage.",
  });
});
