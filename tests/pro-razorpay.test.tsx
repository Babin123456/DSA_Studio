import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  describeBilling,
  handleRazorpayWebhook,
  hasPaidAccess,
} from "../src/lib/pro-billing.server";
import { getRazorpayConfig, hostedCheckoutUrl, razorpayClient } from "../src/lib/razorpay.server";

const config = {
  mode: "test" as const,
  keyId: "rzp_test_fixture",
  keySecret: "fixture-secret",
  webhookSecret: "fixture-webhook-secret",
  accountId: "acc_fixture",
  planIds: { monthly: "plan_monthly", yearly: "plan_yearly" },
};
const captured = {
  account_id: config.accountId,
  created_at: 1797638400,
  event: "subscription.charged",
  payload: {
    subscription: {
      entity: {
        id: "sub_fixture",
        plan_id: config.planIds.monthly,
        customer_id: "cust_fixture",
        status: "active",
        current_start: 1797638400,
        current_end: 1800316800,
      },
    },
    payment: { entity: { id: "pay_fixture", status: "captured", amount: 4_900, currency: "INR" } },
  },
};
const url = "https://dsa.example/api/billing/razorpay/webhook";

function signed(body: object, signature?: string) {
  const raw = JSON.stringify(body, null, 2) + "\n";
  return new Request(url, {
    method: "POST",
    headers: {
      "x-razorpay-event-id": "evt_fixture",
      "x-razorpay-signature":
        signature ?? createHmac("sha256", config.webhookSecret).update(raw).digest("hex"),
    },
    body: raw,
  });
}

describe("Razorpay checkout", () => {
  it("keeps checkout disabled for missing or mixed-mode credentials", () => {
    expect(getRazorpayConfig({})).toBeNull();
    const env = {
      RAZORPAY_MODE: "test",
      RAZORPAY_KEY_ID: config.keyId,
      RAZORPAY_KEY_SECRET: config.keySecret,
      RAZORPAY_WEBHOOK_SECRET: config.webhookSecret,
      RAZORPAY_ACCOUNT_ID: config.accountId,
      RAZORPAY_MONTHLY_PLAN_ID: config.planIds.monthly,
      RAZORPAY_YEARLY_PLAN_ID: config.planIds.yearly,
      SUPABASE_SERVICE_ROLE_KEY: "fixture",
    };
    expect(getRazorpayConfig(env)).toEqual(config);
    expect(getRazorpayConfig({ ...env, RAZORPAY_MODE: "live" })).toBeNull();
    expect(getRazorpayConfig({ ...env, RAZORPAY_YEARLY_PLAN_ID: "" })).toBeNull();
    expect(
      getRazorpayConfig({ ...env, RAZORPAY_YEARLY_PLAN_ID: config.planIds.monthly }),
    ).toBeNull();
  });

  it.each([
    { period: "monthly", amount: 4_900, cycles: 12 },
    { period: "yearly", amount: 39_900, cycles: 5 },
  ] as const)("verifies and creates a $period subscription", async ({ period, amount, cycles }) => {
    const planId = config.planIds[period];
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          id: planId,
          period,
          interval: 1,
          item: { amount, currency: "INR" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          ...captured.payload.subscription.entity,
          plan_id: planId,
          status: "created",
          short_url: "https://rzp.io/rzp/fixture",
        }),
      );
    const provider = razorpayClient(config, request);
    await provider.verifyPlan(period);
    const result = await provider.createSubscription(period, "attempt-1", 1797640200);

    expect(request.mock.calls[0]?.[0]).toBe(`https://api.razorpay.com/v1/plans/${planId}`);
    const options = request.mock.calls[1]?.[1];
    expect(JSON.parse(String(options?.body))).toMatchObject({
      plan_id: planId,
      quantity: 1,
      total_count: cycles,
      expire_by: 1797640200,
      notes: { studio_checkout: "attempt-1" },
    });
    expect(hostedCheckoutUrl(result.short_url)).toBe("https://rzp.io/rzp/fixture");
    expect(hostedCheckoutUrl("https://rzp.io.example/")).toBeNull();
  });

  it.each([
    { period: "yearly", amount: 100 },
    { period: "monthly", amount: 39_900 },
  ])(
    "refuses a yearly plan with provider period $period and amount $amount",
    async ({ period, amount }) => {
      const request = vi.fn<typeof fetch>().mockResolvedValue(
        Response.json({
          id: config.planIds.yearly,
          period,
          interval: 1,
          item: { amount, currency: "INR" },
        }),
      );
      await expect(razorpayClient(config, request).verifyPlan("yearly")).rejects.toThrow(
        /displayed Pro price/,
      );
    },
  );

  it("keeps access through the paid period after cancellation and expires it at the boundary", () => {
    const paidThrough = "2027-01-01T00:00:00Z";
    const row = {
      id: "attempt",
      amount_paise: 39_900,
      provider_id: "sub_fixture",
      status: "cancelled" as const,
      checkout_url: null,
      checkout_expires_at: "2026-12-01T01:00:00Z",
      next_charge_at: paidThrough,
      cancellation_requested_at: "2026-12-15T00:00:00Z",
    };
    expect(describeBilling(row, paidThrough, true, Date.parse(paidThrough) - 1)).toMatchObject({
      hasAccess: true,
      nextChargeAt: null,
      canStart: false,
      renewalCancelled: true,
    });
    expect(describeBilling(row, paidThrough, true, Date.parse(paidThrough))).toMatchObject({
      hasAccess: false,
      canStart: true,
    });
    expect(hasPaidAccess(null)).toBe(false);
  });
});

describe("Razorpay webhook receiver", () => {
  it("verifies the raw body and maps a captured monthly charge", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const response = await handleRazorpayWebhook(signed(captured), config, record);
    expect(response.status).toBe(204);
    expect(record).toHaveBeenCalledWith(
      "test",
      "evt_fixture",
      expect.objectContaining({
        type: "charge",
        data: expect.objectContaining({
          paymentId: "pay_fixture",
          amountPaise: 4_900,
          currency: "INR",
        }),
      }),
    );
  });

  it("rejects invalid signatures, other merchant accounts, and uncaptured charges", async () => {
    const record = vi.fn();
    expect(
      (await handleRazorpayWebhook(signed(captured, "00".repeat(32)), config, record)).status,
    ).toBe(401);
    expect(
      (
        await handleRazorpayWebhook(
          signed({ ...captured, account_id: "acc_other" }),
          config,
          record,
        )
      ).status,
    ).toBe(422);
    const unpaid = {
      ...captured,
      payload: {
        ...captured.payload,
        payment: { entity: { ...captured.payload.payment.entity, status: "authorized" } },
      },
    };
    expect((await handleRazorpayWebhook(signed(unpaid), config, record)).status).toBe(422);
    expect(record).not.toHaveBeenCalled();
  });

  it("does not treat an authenticated mandate as a payment and retries failed writes", async () => {
    const record = vi
      .fn()
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(undefined);
    const event = { ...captured, event: "subscription.authenticated" };
    expect((await handleRazorpayWebhook(signed(event), config, record)).status).toBe(503);
    expect((await handleRazorpayWebhook(signed(event), config, record)).status).toBe(204);
    expect(record.mock.calls[1]?.[2].type).toBe("subscription");
    expect(record.mock.calls[1]?.[2].data).not.toHaveProperty("paidThrough");
  });
});
