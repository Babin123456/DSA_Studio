export type CouponDiscountType = "percentage" | "fixed_cents";

export interface CouponOffer {
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  currency: string | null;
  eligiblePlanIds: string[];
  appliesToRenewals: boolean;
  validFromIso: string;
  validUntilIso: string;
  maxGlobalRedemptions: number;
  globalRedemptions: number;
  maxPerAccount: number;
  active: boolean;
}

export interface CouponValidationInput {
  code: string;
  planId: string;
  currency: string;
  baseAmountCents: number;
  accountRedemptions: number;
  nowIso?: string;
}

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  discountCents: number;
  finalAmountCents: number;
  currency: string;
  appliesToRenewals: boolean;
  reason?: string;
}

/**
 * Validates a coupon code server-side against expiration, plan/currency eligibility,
 * global and per-account redemption limits, and computes the final checkout amount.
 * Stacking is disabled in v1 (one coupon per checkout).
 */
export function validateCouponOffer(
  offer: CouponOffer | null | undefined,
  input: CouponValidationInput,
): CouponValidationResult {
  const normalizedCode = input.code.trim().toUpperCase();
  const baseResult: CouponValidationResult = {
    valid: false,
    code: normalizedCode,
    discountCents: 0,
    finalAmountCents: input.baseAmountCents,
    currency: input.currency,
    appliesToRenewals: false,
  };

  if (!Number.isSafeInteger(input.baseAmountCents) || input.baseAmountCents < 0) {
    return { ...baseResult, reason: "Invalid checkout amount." };
  }

  if (!offer || !offer.active || offer.code.toUpperCase() !== normalizedCode) {
    return { ...baseResult, reason: "Coupon code not found or inactive." };
  }

  const nowMs = Date.parse(input.nowIso ?? new Date().toISOString());
  const fromMs = Date.parse(offer.validFromIso);
  const untilMs = Date.parse(offer.validUntilIso);
  if (!Number.isFinite(nowMs) || !Number.isFinite(fromMs) || !Number.isFinite(untilMs)) {
    return { ...baseResult, reason: "Invalid coupon validity window." };
  }
  if (nowMs < fromMs || nowMs > untilMs) {
    return { ...baseResult, reason: "This coupon code has expired or is not yet active." };
  }

  if (!offer.eligiblePlanIds.includes(input.planId)) {
    return { ...baseResult, reason: "This coupon is not eligible for the selected plan." };
  }

  if (offer.currency && offer.currency.toUpperCase() !== input.currency.toUpperCase()) {
    return { ...baseResult, reason: `This coupon is only valid for ${offer.currency}.` };
  }

  if (offer.globalRedemptions >= offer.maxGlobalRedemptions) {
    return { ...baseResult, reason: "This coupon has reached its global redemption limit." };
  }

  if (input.accountRedemptions >= offer.maxPerAccount) {
    return { ...baseResult, reason: "You have already redeemed this coupon." };
  }

  if (
    offer.discountType === "fixed_cents" &&
    (!Number.isSafeInteger(offer.discountValue) || offer.discountValue < 0)
  ) {
    return { ...baseResult, reason: "Invalid fixed coupon discount amount." };
  }

  const rawDiscount =
    offer.discountType === "percentage"
      ? Math.round((input.baseAmountCents * offer.discountValue) / 100)
      : offer.discountValue;

  const discountCents = Math.max(0, Math.min(input.baseAmountCents, rawDiscount));
  const finalAmountCents = Math.max(0, input.baseAmountCents - discountCents);

  return {
    valid: true,
    code: offer.code,
    discountCents,
    finalAmountCents,
    currency: input.currency,
    appliesToRenewals: offer.appliesToRenewals,
  };
}
