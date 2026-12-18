export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "expired"
  | "free";

export interface BillingSummary {
  planName: "Free" | "Pro";
  status: SubscriptionStatus;
  amountCents: number;
  currency: string;
  interval: "month" | "year" | null;
  nextChargeAt: string | null;
  paidThroughAt: string | null;
  cancelAtPeriodEnd: boolean;
  latestInvoiceUrl: string | null;
  portalEligible: boolean;
}

export interface WebhookAlertState {
  consecutiveFailures: number;
  shouldAlert: boolean;
  lastFailureAt: string | null;
}

const SENSITIVE_PAYLOAD_KEYS = new Set([
  "card",
  "card_number",
  "cvc",
  "cvv",
  "pan",
  "authorization",
  "signature",
  "webhook_secret",
  "client_secret",
  "token",
]);

/**
 * Computes human-readable access end messaging under the documented billing policy:
 * canceled subscriptions retain Pro access until `paidThroughAt`.
 */
export function describeAccessPolicy(summary: BillingSummary): string {
  if (summary.planName === "Free" || summary.status === "free") {
    return "You are on the Free plan with no recurring charges.";
  }
  if (summary.status === "canceled" || summary.cancelAtPeriodEnd) {
    return summary.paidThroughAt
      ? `Your Pro access remains active until ${summary.paidThroughAt.slice(0, 10)}, after which your account returns to Free.`
      : "Your subscription is canceled and will return to Free at the end of the current period.";
  }
  if (summary.status === "past_due") {
    return "Your last renewal failed. Update your payment method to keep Pro access.";
  }
  if (summary.status === "expired") {
    return "Your Pro access has expired. Renew anytime to restore Pro features.";
  }
  return summary.nextChargeAt
    ? `Next renewal on ${summary.nextChargeAt.slice(0, 10)}.`
    : "Your Pro subscription is active.";
}

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item));
  }
  if (value && typeof value === "object") {
    return redactPaymentPayload(value as Record<string, unknown>);
  }
  return value;
}

/**
 * Redacts sensitive payment fields from webhook or portal payloads before logging.
 */
export function redactPaymentPayload<T extends Record<string, unknown>>(
  payload: T,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (SENSITIVE_PAYLOAD_KEYS.has(key.toLowerCase())) {
      output[key] = "[REDACTED]";
    } else {
      output[key] = redactValue(value);
    }
  }
  return output;
}

/**
 * Evaluates whether repeated webhook failures should trigger an operational alert.
 */
export function evaluateWebhookFailureAlert(
  consecutiveFailures: number,
  lastFailureAt: string | null,
  threshold = 3,
): WebhookAlertState {
  return {
    consecutiveFailures,
    shouldAlert: consecutiveFailures >= threshold,
    lastFailureAt,
  };
}
