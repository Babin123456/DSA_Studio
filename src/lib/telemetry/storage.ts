import { isValidDatasetName, TELEMETRY_DATASETS } from "./datasets.ts";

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

  const supabaseUrl = (
    env.SUPABASE_SERVER_URL ??
    env.SUPABASE_URL ??
    env.VITE_SUPABASE_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) return null;
  if (!SAFE_SEGMENT_RE.test(supabaseBucket)) {
    throw new Error("Invalid TELEMETRY_SUPABASE_BUCKET value.");
  }

  return {
    provider: "supabase",
    prefix,
    supabaseUrl,
    supabaseServiceRoleKey: serviceKey,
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
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      apikey: config.supabaseServiceRoleKey,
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
    headers: {
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      apikey: config.supabaseServiceRoleKey,
    },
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
