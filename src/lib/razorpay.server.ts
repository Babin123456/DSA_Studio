import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { proPlans, type ProPlanId } from "./pro-plans";

export const providerStatus = z.enum([
  "created",
  "authenticated",
  "active",
  "pending",
  "halted",
  "paused",
  "cancelled",
  "completed",
  "expired",
]);
const timestamp = z.number().int().positive().max(8_640_000_000_000);
const providerId = (prefix: string) =>
  z.string().regex(new RegExp("^" + prefix + "_[a-zA-Z0-9]+$"));
const subscription = z.object({
  id: providerId("sub"),
  plan_id: providerId("plan"),
  customer_id: providerId("cust").nullish(),
  status: providerStatus,
  current_start: timestamp.nullish(),
  current_end: timestamp.nullish(),
  charge_at: timestamp.nullish(),
  short_url: z.string().nullish(),
  has_scheduled_changes: z.boolean().optional(),
});

export type RazorpaySubscription = z.infer<typeof subscription>;

export type RazorpayConfig = {
  mode: "test" | "live";
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  accountId: string;
  planIds: Record<ProPlanId, string>;
};

export function getRazorpayConfig(env = process.env): RazorpayConfig | null {
  const mode = env.RAZORPAY_MODE;
  if (mode !== "test" && mode !== "live") return null;
  const keyId = env.RAZORPAY_KEY_ID;
  const keySecret = env.RAZORPAY_KEY_SECRET;
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET;
  const accountId = providerId("acc").safeParse(env.RAZORPAY_ACCOUNT_ID);
  const monthly = providerId("plan").safeParse(env.RAZORPAY_MONTHLY_PLAN_ID);
  const yearly = providerId("plan").safeParse(env.RAZORPAY_YEARLY_PLAN_ID);

  if (
    !keyId?.startsWith("rzp_" + mode + "_") ||
    !keySecret ||
    !webhookSecret ||
    !accountId.success ||
    !monthly.success ||
    !yearly.success ||
    monthly.data === yearly.data ||
    !env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return null;
  }

  return {
    mode,
    keyId,
    keySecret,
    webhookSecret,
    accountId: accountId.data,
    planIds: { monthly: monthly.data, yearly: yearly.data },
  };
}

export function isoTimestamp(value: number | null | undefined) {
  return value ? new Date(value * 1000).toISOString() : null;
}

export function hostedCheckoutUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin === "https://rzp.io" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export class RazorpayRequestError extends Error {
  constructor(readonly status: number) {
    super("Razorpay did not accept the request.");
  }
}

export function razorpayClient(config: RazorpayConfig, request = fetch) {
  async function call<T>(schema: z.ZodType<T>, path: string, input?: object): Promise<T> {
    const response = await request("https://api.razorpay.com/v1/" + path, {
      method: input ? "POST" : "GET",
      headers: {
        Authorization:
          "Basic " + Buffer.from(config.keyId + ":" + config.keySecret).toString("base64"),
        "Content-Type": "application/json",
      },
      ...(input ? { body: JSON.stringify(input) } : {}),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new RazorpayRequestError(response.status);
    return schema.parse(await response.json());
  }

  return {
    async verifyPlan(planId: ProPlanId) {
      const providerPlanId = config.planIds[planId];
      const plan = await call(
        z.object({
          id: providerId("plan"),
          period: z.string(),
          interval: z.number(),
          item: z.object({ amount: z.number(), currency: z.string() }),
        }),
        "plans/" + providerPlanId,
      );

      if (
        plan.id !== providerPlanId ||
        plan.period !== planId ||
        plan.interval !== 1 ||
        plan.item.amount !== proPlans[planId].amountPaise ||
        plan.item.currency !== "INR"
      ) {
        throw new Error("The Razorpay plan does not match the displayed Pro price.");
      }
    },
    createSubscription(planId: ProPlanId, attemptId: string, expiresAt: number) {
      return call(subscription, "subscriptions", {
        plan_id: config.planIds[planId],
        quantity: 1,
        total_count: proPlans[planId].cycles,
        expire_by: expiresAt,
        customer_notify: true,
        notes: { studio_checkout: attemptId },
      });
    },
    getSubscription(id: string) {
      return call(subscription, "subscriptions/" + providerId("sub").parse(id));
    },
    cancelAtCycleEnd(id: string) {
      return call(subscription, "subscriptions/" + providerId("sub").parse(id) + "/cancel", {
        cancel_at_cycle_end: true,
      });
    },
  };
}

const envelope = z.object({
  account_id: providerId("acc"),
  event: z.string(),
  created_at: timestamp,
  payload: z.record(z.string(), z.object({ entity: z.unknown() })),
});

export type ProEvent = {
  type: "subscription" | "charge" | "refund" | "dispute";
  occurredAt: string;
  data: Record<string, string | number | boolean | null>;
};

const subscriptionEvents = new Set([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.completed",
  "subscription.updated",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.paused",
  "subscription.resumed",
]);
const disputeEvents = new Set([
  "payment.dispute.created",
  "payment.dispute.won",
  "payment.dispute.lost",
]);

export function verifyRazorpayWebhook(raw: Buffer, signature: string | null, secret: string) {
  if (!signature || !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export function readProEvent(raw: Buffer, accountId: string): ProEvent | null {
  const event = envelope.parse(JSON.parse(raw.toString("utf8")));
  if (event.account_id !== accountId) throw new Error("Unexpected Razorpay account.");
  const occurredAt = isoTimestamp(event.created_at)!;

  if (event.event === "refund.processed") {
    const refund = z
      .object({
        id: providerId("rfnd"),
        payment_id: providerId("pay"),
        amount: z.number().int().positive(),
        status: z.literal("processed"),
      })
      .parse(event.payload.refund?.entity);
    return {
      type: "refund",
      occurredAt,
      data: { adjustmentId: refund.id, paymentId: refund.payment_id, refundPaise: refund.amount },
    };
  }

  if (disputeEvents.has(event.event)) {
    const dispute = z
      .object({
        id: providerId("disp"),
        payment_id: providerId("pay"),
      })
      .parse(event.payload.dispute?.entity);
    return {
      type: "dispute",
      occurredAt,
      data: {
        adjustmentId: dispute.id,
        paymentId: dispute.payment_id,
        blocksAccess: event.event !== "payment.dispute.won",
      },
    };
  }

  if (!subscriptionEvents.has(event.event)) return null;
  const row = subscription.parse(event.payload.subscription?.entity);
  const data = {
    subscriptionId: row.id,
    planId: row.plan_id,
    customerId: row.customer_id ?? null,
    status: row.status,
    nextChargeAt: isoTimestamp(row.charge_at),
  };

  if (event.event !== "subscription.charged") return { type: "subscription", occurredAt, data };

  const payment = z
    .object({
      id: providerId("pay"),
      status: z.literal("captured"),
      amount: z.number().int().positive(),
      currency: z.literal("INR"),
    })
    .parse(event.payload.payment?.entity);
  const paidThrough = isoTimestamp(row.current_end);
  if (
    !paidThrough ||
    !row.current_start ||
    !row.current_end ||
    row.current_end <= row.current_start
  ) {
    throw new Error("Invalid Razorpay paid period.");
  }
  return {
    type: "charge",
    occurredAt,
    data: {
      ...data,
      paymentId: payment.id,
      amountPaise: payment.amount,
      currency: payment.currency,
      paidThrough,
    },
  };
}
