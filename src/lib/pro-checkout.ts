export interface ProPlanConfig {
  planId: "pro_monthly";
  name: string;
  amountCents: number;
  currency: "USD";
  interval: "month";
  renewalTerms: string;
}

export const SERVER_PRO_PLAN: ProPlanConfig = {
  planId: "pro_monthly",
  name: "DSA Studio Pro",
  amountCents: 1200,
  currency: "USD",
  interval: "month",
  renewalTerms: "Renews monthly at $12.00 USD. Cancel anytime.",
};

export interface CheckoutAttempt {
  attemptId: string;
  userId: string;
  planId: string;
  amountCents: number;
  currency: string;
  status: "open" | "pending_webhook" | "completed" | "canceled";
  checkoutUrl: string;
  createdAt: string;
}

/**
 * Creates or reuses an active hosted checkout attempt for an authenticated user.
 * Always derives plan price and currency from `SERVER_PRO_PLAN` to prevent client tampering.
 */
export function createOrReuseCheckoutAttempt(
  userId: string,
  existingAttempt: CheckoutAttempt | null,
  createUrl: (attemptId: string) => string,
  nowIso: string = new Date().toISOString(),
  planId: string = SERVER_PRO_PLAN.planId,
): { attempt: CheckoutAttempt; reused: boolean } {
  if (!userId) {
    throw new Error("Authentication required to start Pro checkout.");
  }

  if (
    existingAttempt &&
    existingAttempt.userId === userId &&
    existingAttempt.planId === planId &&
    (existingAttempt.status === "open" || existingAttempt.status === "pending_webhook")
  ) {
    return { attempt: existingAttempt, reused: true };
  }

  const attemptId = `chk_${crypto.randomUUID()}`;
  return {
    reused: false,
    attempt: {
      attemptId,
      userId,
      planId,
      amountCents: SERVER_PRO_PLAN.amountCents,
      currency: SERVER_PRO_PLAN.currency,
      status: "open",
      checkoutUrl: createUrl(attemptId),
      createdAt: nowIso,
    },
  };
}

/**
 * Transitions a checkout attempt to `pending_webhook` on provider success return.
 * A browser redirect alone never grants Pro access.
 */
export function markCheckoutReturnPending(attempt: CheckoutAttempt): CheckoutAttempt {
  return {
    ...attempt,
    status: "pending_webhook",
  };
}
