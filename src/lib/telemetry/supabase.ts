import type { CollectedDataset } from "./collectors.ts";
import { redactSecrets, TELEMETRY_DATASETS } from "./datasets.ts";
import { githubRepository } from "./github-analytics.ts";

export function getTelemetrySupabaseConfig(env: Record<string, string | undefined> = process.env) {
  const configuredUrl = [env.SUPABASE_SERVER_URL, env.SUPABASE_URL, env.VITE_SUPABASE_URL]
    .map((value) => value?.trim())
    .find(Boolean);
  const url = configuredUrl?.replace(/\/+$/, "");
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

  const project = datasets.find(
    (item) => item.dataset === "vercel_projects" && item.status === "ok",
  );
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

  return syncSnapshots(
    "vercel",
    { p_project_id: projectId },
    datasets,
    collectedAt,
    env,
    fetchImpl,
  );
}

export async function syncGithubSnapshots(
  datasets: readonly CollectedDataset[],
  collectedAt: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const repository = githubRepository(env);
  if (!repository) return 0;
  return syncSnapshots(
    "github",
    { p_repository: repository },
    datasets,
    collectedAt,
    env,
    fetchImpl,
  );
}

async function syncSnapshots(
  source: "vercel" | "github",
  scope: { p_project_id: string } | { p_repository: string },
  datasets: readonly CollectedDataset[],
  collectedAt: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
) {
  const secrets = [
    env.VERCEL_TOKEN,
    env.SUPABASE_SERVICE_ROLE_KEY,
    env.GITHUB_TOKEN,
    env.TRAFFIC_TOKEN,
    env.BLOB_READ_WRITE_TOKEN,
    env.TELEMETRY_API_KEY,
  ].map((secret) => secret?.trim());
  const snapshots = datasets
    .filter((item) => TELEMETRY_DATASETS[item.dataset].source === source && item.status === "ok")
    .map((item) => ({
      dataset: item.dataset,
      rows: item.rows.map((row) =>
        Object.fromEntries(
          TELEMETRY_DATASETS[item.dataset].columns.map((column) => {
            const value = row[column];
            if (typeof value === "string") return [column, redactSecrets(value, secrets)];
            return [column, typeof value === "number" || typeof value === "boolean" ? value : null];
          }),
        ),
      ),
    }));

  if (snapshots.length === 0) return 0;
  const updated = await callTelemetryRpc(
    source === "vercel" ? "upsert_vercel_telemetry_snapshots" : "upsert_github_telemetry",
    { ...scope, p_collected_at: collectedAt, p_snapshots: snapshots },
    env,
    fetchImpl,
  );
  if (!Number.isInteger(updated))
    throw new Error("Unexpected response from the Supabase telemetry database.");
  return updated as number;
}

export async function callTelemetryRpc(
  name:
    | "upsert_vercel_telemetry_snapshots"
    | "upsert_github_telemetry"
    | "record_referral_visit"
    | "record_referred_signup"
    | "record_github_webhook_event"
    | "replace_community_github_scores",
  args: Record<string, unknown>,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  timeout = 30_000,
): Promise<unknown> {
  const config = getTelemetrySupabaseConfig(env);
  if (!config)
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for the database sync.");
  const response = await fetchImpl(`${config.url}/rest/v1/rpc/${name}`, {
    method: "POST",
    redirect: "error",
    headers: { ...getTelemetrySupabaseHeaders(config.key), "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) {
    const body =
      response.status === 404 || name === "replace_community_github_scores"
        ? await response.json().catch(() => null)
        : null;
    if (body?.code === "PGRST202") {
      throw new Error(
        `Supabase RPC ${name} is unavailable. Apply the pending Supabase migrations.`,
      );
    }
    const code =
      typeof body?.code === "string" && /^[A-Z0-9]{5,12}$/.test(body.code)
        ? `, code ${body.code}`
        : "";
    throw new Error(`Supabase telemetry database write failed (HTTP ${response.status}${code}).`);
  }
  return response.json();
}
