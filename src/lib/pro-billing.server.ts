import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./auth/config";
import { proPlans, type ProPlanId } from "./pro-plans";
import {
  getRazorpayConfig,
  hostedCheckoutUrl,
  isoTimestamp,
  RazorpayRequestError,
  razorpayClient,
  readProEvent,
  verifyRazorpayWebhook,
  type ProEvent,
  type RazorpayConfig,
} from "./razorpay.server";

type Status =
  | "creating"
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "paused"
  | "cancelled"
  | "completed"
  | "expired";

const terminalStatuses = ["cancelled", "completed", "expired"];
const checkoutLifetimeSeconds = 30 * 60;
const maxWebhookBytes = 128 * 1024;

type SubscriptionRow = {
  id: string;
  amount_paise: number;
  status: Status;
  provider_id: string | null;
  checkout_url: string | null;
  checkout_expires_at: string;
  next_charge_at: string | null;
  cancellation_requested_at: string | null;
};

export type ProBillingSummary = {
  status: Status | "free" | "unavailable";
  hasAccess: boolean;
  paidThrough: string | null;
  nextChargeAt: string | null;
  checkoutUrl: string | null;
  amountPaise: number | null;
  canStart: boolean;
  canCancel: boolean;
  renewalCancelled: boolean;
};

export function billingMode() {
  switch (process.env.RAZORPAY_MODE) {
    case "test":
      return "test";
    case "live":
      return "live";
    default:
      return null;
  }
}

export function billingDatabase(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.SUPABASE_SERVER_URL || supabaseUrl;
  if (!key || !url) throw new Error("Billing storage is unavailable.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function latestSubscription(database: SupabaseClient, userId: string, mode: "test" | "live") {
  const { data, error } = await database
    .from("pro_subscriptions")
    .select(
      "id,amount_paise,status,provider_id,checkout_url,checkout_expires_at,next_charge_at,cancellation_requested_at",
    )
    .eq("user_id", userId)
    .eq("mode", mode)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<SubscriptionRow>();
  if (error) throw new Error("Unable to read your subscription.");
  return data;
}

export async function readPaidThrough(database: SupabaseClient, mode: "test" | "live" | null) {
  if (!mode) return null;
  const { data, error } = await database.rpc("read_pro_paid_through", { p_mode: mode });
  if (error) throw new Error("Unable to verify Pro access.");
  return typeof data === "string" ? data : null;
}

export function hasPaidAccess(paidThrough: string | null, now = Date.now()) {
  return Boolean(paidThrough && Date.parse(paidThrough) > now);
}

export function describeBilling(
  row: SubscriptionRow | null,
  paidThrough: string | null,
  available: boolean,
  now = Date.now(),
): ProBillingSummary {
  const status = row?.status ?? "free";
  const hasAccess = hasPaidAccess(paidThrough, now);
  const checkoutExpired = Boolean(row && Date.parse(row.checkout_expires_at) <= now);
  const renewalCancelled = Boolean(row?.cancellation_requested_at || status === "cancelled");
  return {
    status,
    hasAccess,
    amountPaise: row?.amount_paise ?? null,
    paidThrough,
    nextChargeAt: renewalCancelled ? null : (row?.next_charge_at ?? null),
    checkoutUrl:
      !checkoutExpired && status === "created" ? hostedCheckoutUrl(row?.checkout_url) : null,
    canStart:
      available &&
      !hasAccess &&
      (status === "free" ||
        terminalStatuses.includes(status) ||
        (checkoutExpired && (status === "created" || status === "creating"))),
    canCancel:
      available &&
      Boolean(row?.provider_id) &&
      !renewalCancelled &&
      ["authenticated", "active", "pending", "halted", "paused"].includes(status),
    renewalCancelled,
  };
}

export async function getBillingSummary(database: SupabaseClient, userId: string) {
  const mode = billingMode();
  if (!mode) {
    return {
      status: "unavailable" as const,
      hasAccess: false,
      paidThrough: null,
      nextChargeAt: null,
      checkoutUrl: null,
      amountPaise: null,
      canStart: false,
      canCancel: false,
      renewalCancelled: false,
    };
  }
  const [row, paidThrough] = await Promise.all([
    latestSubscription(database, userId, mode),
    readPaidThrough(database, mode),
  ]);
  return describeBilling(row, paidThrough, Boolean(getRazorpayConfig()));
}

export async function startCheckout(session: SupabaseClient, userId: string, plan: ProPlanId) {
  const config = getRazorpayConfig();
  if (!config) throw new Error("Pro checkout is currently unavailable.");
  const database = billingDatabase();
  if (hasPaidAccess(await readPaidThrough(session, config.mode)))
    return getBillingSummary(session, userId);

  const provider = razorpayClient(config);
  const current = await latestSubscription(database, userId, config.mode);

  if (current && !terminalStatuses.includes(current.status)) {
    const expired = Date.parse(current.checkout_expires_at) <= Date.now();
    if (!expired || (current.status !== "created" && current.status !== "creating")) {
      return getBillingSummary(session, userId);
    }
    if (current.provider_id) {
      const observed = await provider.getSubscription(current.provider_id);
      if (observed.id !== current.provider_id)
        throw new Error("Unable to confirm checkout expiry.");
      if (!terminalStatuses.includes(observed.status)) return getBillingSummary(session, userId);
      const { error } = await database
        .from("pro_subscriptions")
        .update({ status: observed.status })
        .eq("id", current.id)
        .eq("status", current.status);
      if (error) throw new Error("Unable to close the expired checkout.");
    } else {
      // No checkout URL was published for this reservation, and its authorization deadline passed.
      const { error } = await database
        .from("pro_subscriptions")
        .update({ status: "expired" })
        .eq("id", current.id)
        .eq("status", "creating")
        .is("provider_id", null);
      if (error) throw new Error("Unable to close the expired checkout.");
    }
  }

  await provider.verifyPlan(plan);
  const expiresAt = Math.floor(Date.now() / 1000) + checkoutLifetimeSeconds;
  const { data: attempt, error: reservationError } = await database
    .from("pro_subscriptions")
    .insert({
      mode: config.mode,
      user_id: userId,
      plan_id: config.planIds[plan],
      amount_paise: proPlans[plan].amountPaise,
      checkout_expires_at: isoTimestamp(expiresAt),
    })
    .select("id")
    .single<{ id: string }>();
  if (reservationError?.code === "23505") return getBillingSummary(session, userId);
  if (reservationError || !attempt) throw new Error("Unable to reserve a Pro checkout.");

  let created;
  try {
    created = await provider.createSubscription(plan, attempt.id, expiresAt);
  } catch (error) {
    if (error instanceof RazorpayRequestError && [400, 401, 403, 404, 422].includes(error.status)) {
      await database
        .from("pro_subscriptions")
        .update({ status: "expired" })
        .eq("id", attempt.id)
        .eq("status", "creating");
      throw new Error("Razorpay could not create this checkout. You can retry.");
    }
    throw new Error(
      "Razorpay did not confirm checkout creation. Refresh your status before retrying.",
    );
  }

  const checkoutUrl = hostedCheckoutUrl(created.short_url);
  if (created.plan_id !== config.planIds[plan] || created.status !== "created" || !checkoutUrl) {
    throw new Error("Razorpay returned an unexpected checkout.");
  }

  const { data: bound, error: bindError } = await database
    .from("pro_subscriptions")
    .update({ provider_id: created.id, checkout_url: checkoutUrl, status: "created" })
    .eq("id", attempt.id)
    .eq("status", "creating")
    .select("id")
    .maybeSingle();
  if (bindError || !bound) throw new Error("Unable to save your Pro checkout.");
  return getBillingSummary(session, userId);
}

export async function cancelProRenewal(session: SupabaseClient, userId: string) {
  const config = getRazorpayConfig();
  if (!config) throw new Error("Subscription management is currently unavailable.");
  const database = billingDatabase();
  const row = await latestSubscription(database, userId, config.mode);
  if (!row?.provider_id || !describeBilling(row, null, true).canCancel) {
    return getBillingSummary(session, userId);
  }
  const provider = razorpayClient(config);
  const current = await provider.getSubscription(row.provider_id);
  if (current.id !== row.provider_id) throw new Error("Unable to verify your subscription.");
  const cancelled = terminalStatuses.includes(current.status)
    ? current
    : await provider.cancelAtCycleEnd(row.provider_id);
  if (cancelled.id !== row.provider_id)
    throw new Error("Razorpay returned an unexpected subscription.");
  const { error } = await database
    .from("pro_subscriptions")
    .update({
      cancellation_requested_at: new Date().toISOString(),
    })
    .eq("id", row.id)
    .eq("user_id", userId);
  if (error) throw new Error("Unable to refresh your subscription after cancellation.");
  return getBillingSummary(session, userId);
}

async function readWebhookBody(request: Request): Promise<Buffer | null> {
  if (Number(request.headers.get("content-length")) > maxWebhookBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);

  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks, bytes);
    bytes += value.byteLength;
    if (bytes > maxWebhookBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

type RecordEvent = (mode: RazorpayConfig["mode"], id: string, event: ProEvent) => Promise<void>;

const recordRazorpayEvent: RecordEvent = async (mode, id, event) => {
  const { error } = await billingDatabase().rpc("apply_razorpay_pro_event", {
    p_mode: mode,
    p_event_id: id,
    p_type: event.type,
    p_occurred_at: event.occurredAt,
    p_data: event.data,
  });
  if (error) throw new Error("Unable to record the Razorpay event.");
};

export async function handleRazorpayWebhook(
  request: Request,
  config = getRazorpayConfig(),
  record = recordRazorpayEvent,
): Promise<Response> {
  const reply = (status: number) =>
    new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return reply(405);
  if (!config) return reply(503);
  const eventId = request.headers.get("x-razorpay-event-id");
  if (!eventId || !/^[a-zA-Z0-9_-]{1,128}$/.test(eventId)) return reply(400);

  const raw = await readWebhookBody(request);
  if (!raw) return reply(413);
  if (
    !verifyRazorpayWebhook(raw, request.headers.get("x-razorpay-signature"), config.webhookSecret)
  ) {
    return reply(401);
  }

  let event;
  try {
    event = readProEvent(raw, config.accountId);
  } catch {
    // Do not log the payment payload. The event ID is sufficient for provider-side investigation.
    console.warn("Razorpay event rejected", eventId);
    return reply(422);
  }
  if (!event) return reply(204);

  try {
    await record(config.mode, eventId, event);
    return reply(204);
  } catch {
    console.error("Razorpay event could not be saved", eventId);
    return reply(503);
  }
}
