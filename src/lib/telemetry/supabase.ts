import type { CollectedDataset } from "./collectors.ts";
import { redactSecrets, TELEMETRY_DATASETS } from "./datasets.ts";

export function getTelemetrySupabaseConfig(env: Record<string, string | undefined> = process.env) {
  const url = (env.SUPABASE_SERVER_URL ?? env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? { url, key } : null;
}

export function getTelemetrySupabaseHeaders(key: string): Record<string, string> {
  const headers: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_secret_")) headers.Authorization = `Bearer ${key}`;
  return headers;
}

export async function syncVercelSnapshots(
  datasets: readonly CollectedDataset[],
  collectedAt: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const selectedProject = env.VERCEL_PROJECT_ID?.trim();
  if (!selectedProject) return 0;

  const project = datasets.find((item) => item.dataset === "vercel_projects" && item.status === "ok");
  const projects = project?.rows;
  const projectId = projects?.[0]?.id;
  if (
    projects?.length !== 1 ||
    typeof projectId !== "string" ||
    !projectId.startsWith("prj_") ||
    (projectId !== selectedProject && projects[0].name !== selectedProject)
  ) {
    throw new Error("Could not resolve the Vercel project for the database sync.");
  }

  const config = getTelemetrySupabaseConfig(env);
  if (!config) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the database sync.");

  const secrets = [
    env.VERCEL_TOKEN,
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.GITHUB_TOKEN,
    env.BLOB_READ_WRITE_TOKEN,
    env.TELEMETRY_API_KEY,
  ].map((secret) => secret?.trim());
  const snapshots = datasets
    .filter((item) => TELEMETRY_DATASETS[item.dataset].source === "vercel" && item.status === "ok")
    .map((item) => ({
      dataset: item.dataset,
      rows: item.rows.map((row) => Object.fromEntries(
        TELEMETRY_DATASETS[item.dataset].columns.map((column) => {
          const value = row[column];
          if (typeof value === "string") return [column, redactSecrets(value, secrets)];
          return [column, typeof value === "number" || typeof value === "boolean" ? value : null];
        }),
      )),
    }));

  const response = await fetchImpl(`${config.url}/rest/v1/rpc/upsert_vercel_telemetry_snapshots`, {
    method: "POST",
    redirect: "error",
    headers: { ...getTelemetrySupabaseHeaders(config.key), "Content-Type": "application/json" },
    body: JSON.stringify({
      p_project_id: projectId,
      p_collected_at: collectedAt,
      p_snapshots: snapshots,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Supabase telemetry database write failed (HTTP ${response.status}).`);
  const updated = await response.json();
  if (!Number.isInteger(updated)) throw new Error("Unexpected response from the Supabase telemetry database.");
  return updated as number;
}
