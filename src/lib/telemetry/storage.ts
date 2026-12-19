import { isValidDatasetName, TELEMETRY_DATASETS } from "./datasets.ts";
import { getTelemetrySupabaseConfig, getTelemetrySupabaseHeaders } from "./supabase.ts";

export type TelemetryStorageProvider = "supabase" | "vercel-blob";

export interface TelemetryStorageConfig {
  provider: TelemetryStorageProvider;
  prefix: string;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  supabaseBucket: string;
  blobReadWriteToken?: string;
  blobBaseUrl: string;
}

export interface StoredTelemetryObject {
  content: string;
  contentType: string;
}

const DEFAULT_BUCKET = "telemetry-csvs";
const DEFAULT_PREFIX = "latest";
const DEFAULT_BLOB_BASE = "https://blob.vercel-storage.com";
const SAFE_SEGMENT_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;

function sanitizePrefix(raw: string | undefined): string {
  if (!raw) return DEFAULT_PREFIX;
  const cleaned = raw.replace(/^\/+|\/+$/g, "");
  if (!cleaned) return DEFAULT_PREFIX;
  const parts = cleaned.split("/");
  if (parts.some((p) => !SAFE_SEGMENT_RE.test(p) || p === "..")) {
    throw new Error("Invalid TELEMETRY_STORAGE_PREFIX value.");
  }
  return parts.join("/");
}

export function getTelemetryStorageConfig(
  env: Record<string, string | undefined> = process.env,
): TelemetryStorageConfig | null {
  const providerRaw = (env.TELEMETRY_STORAGE_PROVIDER ?? "supabase").trim().toLowerCase();
  const prefix = sanitizePrefix(env.TELEMETRY_STORAGE_PREFIX);
  const supabaseBucket = (env.TELEMETRY_SUPABASE_BUCKET ?? DEFAULT_BUCKET).trim();
  const blobBaseUrl = (env.TELEMETRY_BLOB_BASE_URL ?? DEFAULT_BLOB_BASE).replace(/\/+$/, "");

  if (providerRaw === "vercel-blob") {
    const token = env.BLOB_READ_WRITE_TOKEN?.trim();
    if (!token) return null;
    return {
      provider: "vercel-blob",
      prefix,
      supabaseBucket,
      blobReadWriteToken: token,
      blobBaseUrl,
    };
  }

  if (providerRaw !== "supabase") {
    throw new Error(`Unsupported TELEMETRY_STORAGE_PROVIDER: ${providerRaw}`);
  }

  const supabase = getTelemetrySupabaseConfig(env);
  if (!supabase) return null;
  if (!SAFE_SEGMENT_RE.test(supabaseBucket)) {
    throw new Error("Invalid TELEMETRY_SUPABASE_BUCKET value.");
  }

  return {
    provider: "supabase",
    prefix,
    supabaseUrl: supabase.url,
    supabaseServiceRoleKey: supabase.key,
    supabaseBucket,
    blobBaseUrl,
  };
}

export function resolveDatasetObjectKey(dataset: string, config: TelemetryStorageConfig): string {
  if (!isValidDatasetName(dataset)) {
    throw new Error(`Unknown telemetry dataset: ${dataset}`);
  }
  const fileName = TELEMETRY_DATASETS[dataset].fileName;
  return `${config.prefix}/${fileName}`;
}

export function resolveManifestJsonKey(config: TelemetryStorageConfig): string {
  return `${config.prefix}/manifest.json`;
}

function encodeObjectPath(objectPath: string): string {
  return objectPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export async function ensureTelemetryStorageBucket(
  config: TelemetryStorageConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (config.provider !== "supabase") return;
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error("Missing Supabase Storage credentials.");
  }

  const url = `${config.supabaseUrl}/storage/v1/bucket`;
  const headers = getTelemetrySupabaseHeaders(config.supabaseServiceRoleKey);
  async function findBucket() {
    const response = await fetchImpl(url, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Could not list Supabase Storage buckets (HTTP ${response.status}).`);
    const buckets: { id: string; public: boolean }[] = await response.json();
    return buckets.find((bucket) => bucket.id === config.supabaseBucket);
  }

  let bucket = await findBucket();
  if (!bucket && config.supabaseBucket === DEFAULT_BUCKET) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: DEFAULT_BUCKET,
        name: DEFAULT_BUCKET,
        public: false,
        file_size_limit: 10 * 1024 * 1024,
        allowed_mime_types: ["text/csv", "application/json"],
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) return;
    bucket = await findBucket();
    if (!bucket) throw new Error(`Could not create the private Supabase telemetry bucket (HTTP ${response.status}).`);
  }

  if (!bucket || bucket.public !== false) {
    throw new Error(`Supabase Storage bucket "${config.supabaseBucket}" must exist and be private.`);
  }
}

export async function writeTelemetryObject(
  objectPath: string,
  content: string,
  contentType: string,
  config: TelemetryStorageConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<{ key: string; bytes: number }> {
  const bytes = new TextEncoder().encode(content).byteLength;

  if (config.provider === "vercel-blob") {
    if (!config.blobReadWriteToken) {
      throw new Error("Missing BLOB_READ_WRITE_TOKEN.");
    }
    const url = `${config.blobBaseUrl}/${encodeObjectPath(objectPath)}`;
    const response = await fetchImpl(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${config.blobReadWriteToken}`,
        "x-content-type": contentType,
        "x-add-random-suffix": "0",
      },
      body: content,
    });
    if (!response.ok) {
      throw new Error(`Vercel Blob upload failed (${response.status}).`);
    }
    return { key: objectPath, bytes };
  }

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error("Missing Supabase Storage credentials.");
  }
  const url = `${config.supabaseUrl}/storage/v1/object/${encodeURIComponent(
    config.supabaseBucket,
  )}/${encodeObjectPath(objectPath)}`;

  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      ...getTelemetrySupabaseHeaders(config.supabaseServiceRoleKey),
      "Content-Type": contentType,
      "x-upsert": "true",
    },
    body: content,
  });

  if (!response.ok) {
    throw new Error(`Supabase Storage upload failed (${response.status}).`);
  }

  return { key: objectPath, bytes };
}

export async function readTelemetryObject(
  objectPath: string,
  config: TelemetryStorageConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredTelemetryObject | null> {
  if (config.provider === "vercel-blob") {
    if (!config.blobReadWriteToken) {
      throw new Error("Missing BLOB_READ_WRITE_TOKEN.");
    }
    const url = `${config.blobBaseUrl}/${encodeObjectPath(objectPath)}`;
    const response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.blobReadWriteToken}`,
      },
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Vercel Blob read failed (${response.status}).`);
    }
    return {
      content: await response.text(),
      contentType: response.headers.get("content-type") ?? "text/csv; charset=utf-8",
    };
  }

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    throw new Error("Missing Supabase Storage credentials.");
  }
  const url = `${config.supabaseUrl}/storage/v1/object/authenticated/${encodeURIComponent(
    config.supabaseBucket,
  )}/${encodeObjectPath(objectPath)}`;

  const response = await fetchImpl(url, {
    method: "GET",
    headers: getTelemetrySupabaseHeaders(config.supabaseServiceRoleKey),
  });

  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) {
    throw new Error(`Supabase Storage read failed (${response.status}).`);
  }

  return {
    content: await response.text(),
    contentType: response.headers.get("content-type") ?? "text/csv; charset=utf-8",
  };
}
