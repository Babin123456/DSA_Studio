import { describe, expect, it } from "vitest";
import {
  applyBillingWebhookEvent,
  constantTimeEqual,
  hasActiveProEntitlement,
} from "@/lib/billing-webhooks";

describe("billing webhook entitlements (Issue #109)", () => {
  it("verifies signatures with constant-time comparison", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("abc123", "abc")).toBe(false);
  });

  it("handles initial payment, duplicate events, stale events, and refunds", () => {
    const paid = applyBillingWebhookEvent(null, {
      eventId: "evt_1",
      type: "invoice.paid",
      userId: "user_1",
      occurredAt: "2026-12-14T10:00:00Z",
      paidThroughAt: "2027-01-14T10:00:00Z",
    });
    expect(paid.applied).toBe(true);
    expect(hasActiveProEntitlement(paid.next, "2026-12-15T00:00:00Z")).toBe(true);

    const dup = applyBillingWebhookEvent(paid.next, {
      eventId: "evt_1",
      type: "invoice.paid",
      userId: "user_1",
      occurredAt: "2026-12-14T10:00:00Z",
      paidThroughAt: "2027-01-14T10:00:00Z",
    });
    expect(dup.applied).toBe(false);
    expect(dup.reason).toBe("duplicate_event");

    const stale = applyBillingWebhookEvent(paid.next, {
      eventId: "evt_0",
      type: "subscription.expired",
      userId: "user_1",
      occurredAt: "2026-12-13T10:00:00Z",
      paidThroughAt: null,
    });
    expect(stale.applied).toBe(false);
    expect(stale.reason).toBe("stale_event");

    const refunded = applyBillingWebhookEvent(paid.next, {
      eventId: "evt_2",
      type: "charge.refunded",
      userId: "user_1",
      occurredAt: "2026-12-14T12:00:00Z",
      paidThroughAt: null,
    });
    expect(refunded.applied).toBe(true);
    expect(hasActiveProEntitlement(refunded.next, "2026-12-15T00:00:00Z")).toBe(false);
  });
});
