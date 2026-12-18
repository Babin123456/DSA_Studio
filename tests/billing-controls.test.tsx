import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AccountBillingPanel } from "@/components/billing/AccountBillingPanel";
import {
  describeAccessPolicy,
  evaluateWebhookFailureAlert,
  redactPaymentPayload,
  type BillingSummary,
} from "@/lib/billing-controls";

afterEach(() => {
  cleanup();
});

const activeSummary: BillingSummary = {
  planName: "Pro",
  status: "active",
  amountCents: 1200,
  currency: "USD",
  interval: "month",
  nextChargeAt: "2027-01-14T00:00:00Z",
  paidThroughAt: "2027-01-14T00:00:00Z",
  cancelAtPeriodEnd: false,
  latestInvoiceUrl: "https://billing.example.com/inv/123",
  portalEligible: true,
};

describe("billing controls (Issue #117)", () => {
  it("describes access end dates accurately for active, canceled, and past_due states", () => {
    expect(describeAccessPolicy(activeSummary)).toContain("2027-01-14");
    expect(
      describeAccessPolicy({ ...activeSummary, status: "canceled", cancelAtPeriodEnd: true }),
    ).toContain("remains active until 2027-01-14");
    expect(describeAccessPolicy({ ...activeSummary, status: "past_due" })).toContain(
      "Update your payment method",
    );
  });

  it("redacts sensitive payment fields recursively including nested arrays", () => {
    const redacted = redactPaymentPayload({
      eventId: "evt_1",
      signature: "sig_secret",
      nested: { card_number: "4242", last4: "4242" },
      records: [{ token: "tok_abc", amount: 1200 }],
    });
    expect(redacted.signature).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).card_number).toBe("[REDACTED]");
    expect((redacted.nested as Record<string, unknown>).last4).toBe("4242");
    expect((redacted.records as Array<Record<string, unknown>>)[0]?.token).toBe("[REDACTED]");
    expect((redacted.records as Array<Record<string, unknown>>)[0]?.amount).toBe(1200);
  });

  it("triggers webhook failure alert at threshold", () => {
    expect(evaluateWebhookFailureAlert(2, null).shouldAlert).toBe(false);
    expect(evaluateWebhookFailureAlert(3, "2026-12-14T12:00:00Z").shouldAlert).toBe(true);
  });

  it("renders billing summary, invoice link, and portal/cancel actions", () => {
    const onPortal = vi.fn();
    const onCancel = vi.fn();
    render(
      <AccountBillingPanel
        summary={activeSummary}
        onOpenPortal={onPortal}
        onCancelSubscription={onCancel}
      />,
    );

    expect(screen.getByText(/View latest invoice/i).getAttribute("href")).toBe(
      "https://billing.example.com/inv/123",
    );
    fireEvent.click(screen.getByRole("button", { name: /Manage payment details/i }));
    fireEvent.click(screen.getByRole("button", { name: /Cancel subscription/i }));
    expect(onPortal).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
