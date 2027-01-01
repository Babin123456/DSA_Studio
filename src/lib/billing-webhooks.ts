export type WebhookEventType =
  | "checkout.completed"
  | "invoice.paid"
  | "invoice.payment_failed"
  | "subscription.canceled"
  | "subscription.expired"
  | "charge.refunded"
  | "charge.disputed";

export type EntitlementState = "active" | "pending" | "past_due" | "canceled" | "expired";

export interface BillingEntitlementRecord {
  userId: string;
  state: EntitlementState;
  paidThroughAt: string | null;
  lastEventAt: string;
  processedEventIds: string[];
}

export interface VerifiedWebhookEvent {
  eventId: string;
  type: WebhookEventType;
  userId: string;
  occurredAt: string;
  paidThroughAt: string | null;
}

/**
 * Constant-time string comparison for webhook signature verification.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Applies a verified billing webhook event to an entitlement record idempotently,
 * ignoring duplicate event IDs and out-of-order stale events.
 */
export function applyBillingWebhookEvent(
  current: BillingEntitlementRecord | null,
  event: VerifiedWebhookEvent,
): { next: BillingEntitlementRecord; applied: boolean; reason?: string } {
  if (current && current.processedEventIds.includes(event.eventId)) {
    return { next: current, applied: false, reason: "duplicate_event" };
  }

  if (current && Date.parse(event.occurredAt) < Date.parse(current.lastEventAt)) {
    return { next: current, applied: false, reason: "stale_event" };
  }

  const processedEventIds = [...(current?.processedEventIds ?? []), event.eventId];
  let state: EntitlementState = current?.state ?? "pending";
  let paidThroughAt = event.paidThroughAt ?? current?.paidThroughAt ?? null;

  switch (event.type) {
    case "checkout.completed":
    case "invoice.paid":
      state = "active";
      break;
    case "invoice.payment_failed":
      state = "past_due";
      break;
    case "subscription.canceled":
      state = "canceled";
      break;
    case "subscription.expired":
    case "charge.refunded":
    case "charge.disputed":
      state = "expired";
      paidThroughAt = null;
      break;
  }

  return {
    applied: true,
    next: {
      userId: event.userId,
      state,
      paidThroughAt,
      lastEventAt: event.occurredAt,
      processedEventIds,
    },
  };
}

/**
 * Shared server-side entitlement check for Pro routes and actions.
 */
export function hasActiveProEntitlement(
  record: BillingEntitlementRecord | null,
  nowIso: string = new Date().toISOString(),
): boolean {
  if (!record) return false;
  if (record.state === "active") {
    return Boolean(record.paidThroughAt) && Date.parse(record.paidThroughAt!) > Date.parse(nowIso);
  }
  if (record.state === "canceled" && record.paidThroughAt) {
    return Date.parse(record.paidThroughAt) > Date.parse(nowIso);
  }
  return false;
}
