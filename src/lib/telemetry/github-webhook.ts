import { callTelemetryRpc } from "./supabase.ts";

const MAX_BYTES = 1024 * 1024;
const DELIVERY_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const encoder = new TextEncoder();

export async function handleGithubTelemetryWebhook(
  request: Request,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  const secret = env.GITHUB_TELEMETRY_WEBHOOK_SECRET?.trim();
  const repository = env.GITHUB_TELEMETRY_REPOSITORY?.trim().toLowerCase();
  if (!secret || !repository) return new Response(null, { status: 503 });

  const signature = request.headers.get("X-Hub-Signature-256") ?? "";
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signature);
  if (!match) return new Response(null, { status: 401 });
  if (Number(request.headers.get("Content-Length")) > MAX_BYTES)
    return new Response(null, { status: 413 });

  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response(null, { status: 413 });
  const bytes = Uint8Array.from(match[1].match(/../g)!, (byte) => Number.parseInt(byte, 16));
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  if (!(await crypto.subtle.verify("HMAC", key, bytes, body)))
    return new Response(null, { status: 401 });

  const kind = request.headers.get("X-GitHub-Event");
  if (kind !== "star" && kind !== "fork") return new Response(null, { status: 204 });
  const deliveryId = request.headers.get("X-GitHub-Delivery") ?? "";
  if (!DELIVERY_ID.test(deliveryId)) return new Response(null, { status: 400 });

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (payload?.repository?.full_name?.toLowerCase?.() !== repository)
    return new Response(null, { status: 403 });

  const action = kind === "fork" ? "created" : payload.action;
  const actor = kind === "fork" ? payload.forkee?.owner : payload.sender;
  const subjectId = kind === "fork" ? payload.forkee?.id : actor?.id;
  const sourceAt = kind === "fork" ? payload.forkee?.created_at : payload.starred_at;
  if (
    (action !== "created" && action !== "deleted") ||
    !Number.isSafeInteger(subjectId) ||
    subjectId <= 0 ||
    typeof actor?.login !== "string" ||
    !actor.login ||
    (action === "created" &&
      (typeof sourceAt !== "string" || !Number.isFinite(Date.parse(sourceAt))))
  ) {
    return new Response(null, { status: 400 });
  }
  try {
    await callTelemetryRpc(
      "record_github_webhook_event",
      {
        p_delivery_id: deliveryId,
        p_repository: repository,
        p_kind: kind,
        p_subject_id: String(subjectId),
        p_login: actor.login,
        p_action: action,
        p_source_at: action === "created" ? sourceAt : null,
      },
      env,
      fetchImpl,
    );
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
