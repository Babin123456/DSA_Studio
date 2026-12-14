import { describe, expect, it } from "vitest";
import { validateCouponOffer, type CouponOffer } from "@/lib/coupons";

const SAMPLE_OFFER: CouponOffer = {
  code: "PRO25",
  discountType: "percentage",
  discountValue: 25,
  currency: "USD",
  eligiblePlanIds: ["pro_monthly"],
  appliesToRenewals: false,
  validFromIso: "2026-12-01T00:00:00Z",
  validUntilIso: "2026-12-31T23:59:59Z",
  maxGlobalRedemptions: 100,
  globalRedemptions: 10,
  maxPerAccount: 1,
  active: true,
};

describe("Pro checkout coupon validation (Issue #110)", () => {
  it("applies valid percentage discount and reports first-charge vs renewal terms", () => {
    const res = validateCouponOffer(SAMPLE_OFFER, {
      code: "pro25",
      planId: "pro_monthly",
      currency: "USD",
      baseAmountCents: 1200,
      accountRedemptions: 0,
      nowIso: "2026-12-14T12:00:00Z",
    });

    expect(res.valid).toBe(true);
    expect(res.discountCents).toBe(300);
    expect(res.finalAmountCents).toBe(900);
    expect(res.appliesToRenewals).toBe(false);
  });

  it("rejects expired, exhausted, currency-mismatched, and duplicate-account codes", () => {
    expect(
      validateCouponOffer(SAMPLE_OFFER, {
        code: "PRO25",
        planId: "pro_monthly",
        currency: "USD",
        baseAmountCents: 1200,
        accountRedemptions: 0,
        nowIso: "2027-01-02T00:00:00Z",
      }).valid,
    ).toBe(false);

    expect(
      validateCouponOffer(
        { ...SAMPLE_OFFER, globalRedemptions: 100 },
        {
          code: "PRO25",
          planId: "pro_monthly",
          currency: "USD",
          baseAmountCents: 1200,
          accountRedemptions: 0,
          nowIso: "2026-12-14T12:00:00Z",
        },
      ).valid,
    ).toBe(false);

    expect(
      validateCouponOffer(SAMPLE_OFFER, {
        code: "PRO25",
        planId: "pro_monthly",
        currency: "EUR",
        baseAmountCents: 1200,
        accountRedemptions: 0,
        nowIso: "2026-12-14T12:00:00Z",
      }).valid,
    ).toBe(false);

    expect(
      validateCouponOffer(SAMPLE_OFFER, {
        code: "PRO25",
        planId: "pro_monthly",
        currency: "USD",
        baseAmountCents: 1200,
        accountRedemptions: 1,
        nowIso: "2026-12-14T12:00:00Z",
      }).valid,
    ).toBe(false);
  });
});
