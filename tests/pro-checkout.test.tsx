import { describe, expect, it } from "vitest";
import {
  createOrReuseCheckoutAttempt,
  markCheckoutReturnPending,
  SERVER_PRO_PLAN,
} from "@/lib/pro-checkout";

describe("hosted recurring Pro checkout (Issue #108)", () => {
  it("derives price and currency from server config and reuses open attempts", () => {
    const first = createOrReuseCheckoutAttempt(
      "user_12345678",
      null,
      (id) => `https://checkout.example.com/${id}`,
      "2026-12-14T12:00:00Z",
    );

    expect(first.reused).toBe(false);
    expect(first.attempt.amountCents).toBe(SERVER_PRO_PLAN.amountCents);
    expect(first.attempt.currency).toBe("USD");

    const second = createOrReuseCheckoutAttempt(
      "user_12345678",
      first.attempt,
      (id) => `https://checkout.example.com/${id}`,
    );
    expect(second.reused).toBe(true);
    expect(second.attempt.attemptId).toBe(first.attempt.attemptId);
  });

  it("marks returned checkout as pending_webhook rather than granting Pro immediately", () => {
    const { attempt } = createOrReuseCheckoutAttempt(
      "user_12345678",
      null,
      (id) => `https://checkout.example.com/${id}`,
    );
    const pending = markCheckoutReturnPending(attempt);
    expect(pending.status).toBe("pending_webhook");
  });
});
