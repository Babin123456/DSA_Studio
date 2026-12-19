import { isValidDatasetName, TELEMETRY_DATASETS } from "./datasets.ts";

async function sha256Bytes(value: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(digest);
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < hashA.length; i++) {
    diff |= hashA[i] ^ hashB[i];
  }
  return diff === 0;
}

export function extractTelemetryApiKey(request: Request): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]) return match[1].trim();
  }
  const customHeader = request.headers.get("x-telemetry-key")?.trim();
  return customHeader || null;
}

export function getPublicTelemetryDatasets(
  env: Record<string, string | undefined> = process.env,
): Set<string> {
  const raw = env.TELEMETRY_PUBLIC_DATASETS ?? "";
  const allowed = new Set<string>();
  for (const part of raw.split(",")) {
    const name = part.trim();
    if (!isValidDatasetName(name)) continue;
    if (TELEMETRY_DATASETS[name].alwaysPrivate) continue;
    allowed.add(name);
  }
  return allowed;
}

export type TelemetryAuthResult =
  | { allowed: true; mode: "api_key" | "public" }
  | { allowed: false; status: 401 | 503; error: string };

export async function authorizeTelemetryRequest(
  request: Request,
  datasetName?: string,
  env: Record<string, string | undefined> = process.env,
): Promise<TelemetryAuthResult> {
  if (datasetName && isValidDatasetName(datasetName)) {
    const publicDatasets = getPublicTelemetryDatasets(env);
    if (publicDatasets.has(datasetName)) {
      return { allowed: true, mode: "public" };
    }
  }

  const configuredKey = env.TELEMETRY_API_KEY?.trim();
  if (!configuredKey) {
    return {
      allowed: false,
      status: 503,
      error: "Telemetry API access is not configured. Set TELEMETRY_API_KEY on the server.",
    };
  }

  const providedKey = extractTelemetryApiKey(request);
  if (!providedKey) {
    return {
      allowed: false,
      status: 401,
      error: "Missing telemetry API credentials.",
    };
  }

  const matches = await constantTimeEqual(providedKey, configuredKey);
  if (!matches) {
    return {
      allowed: false,
      status: 401,
      error: "Invalid telemetry API credentials.",
    };
  }

  return { allowed: true, mode: "api_key" };
}
