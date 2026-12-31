import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "./auth/auth.middleware";
import { isAuthConfigured } from "./auth/config";
import { proPlanIds } from "./pro-plans";

const billingSession = z.strictObject({ expectedUserId: z.uuid() });

function checkBillingAccount(userId: string, expectedUserId: string) {
  if (userId !== expectedUserId) throw new Error("Your session changed. Sign in again.");
}

export const getProOffer = createServerFn({ method: "GET" }).handler(async () => {
  const { getRazorpayConfig } = await import("./razorpay.server");
  const config = isAuthConfigured ? getRazorpayConfig() : null;
  return { mode: config?.mode ?? null };
});

export const getProBilling = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(billingSession)
  .handler(async ({ context, data }) => {
    checkBillingAccount(context.user.id, data.expectedUserId);
    const { getBillingSummary } = await import("./pro-billing.server");
    return getBillingSummary(context.supabase, context.user.id);
  });

export const createProCheckout = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(billingSession.extend({ plan: z.enum(proPlanIds) }))
  .handler(async ({ context, data }) => {
    checkBillingAccount(context.user.id, data.expectedUserId);
    const { startCheckout } = await import("./pro-billing.server");
    return startCheckout(context.supabase, context.user.id, data.plan);
  });

export const stopProRenewal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(billingSession)
  .handler(async ({ context, data }) => {
    checkBillingAccount(context.user.id, data.expectedUserId);
    const { cancelProRenewal } = await import("./pro-billing.server");
    return cancelProRenewal(context.supabase, context.user.id);
  });

export const getProWeeklyReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(billingSession)
  .handler(async ({ context, data }) => {
    checkBillingAccount(context.user.id, data.expectedUserId);
    const { billingMode, hasPaidAccess, readPaidThrough } = await import("./pro-billing.server");
    const paidThrough = await readPaidThrough(context.supabase, billingMode());
    if (!hasPaidAccess(paidThrough)) throw new Error("An active Pro subscription is required.");

    const end = new Date();
    end.setUTCHours(0, 0, 0, 0);
    end.setUTCDate(end.getUTCDate() + 1);
    const week = Array.from({ length: 8 }, (_, index) => {
      const boundary = new Date(end);
      boundary.setUTCDate(boundary.getUTCDate() - (7 - index));
      return boundary.toISOString();
    });

    const days = await Promise.all(
      week.slice(0, -1).map(async (start, index) => {
        const { count, error } = await context.supabase
          .from("user_progress")
          .select("problem_id", { head: true, count: "exact" })
          .eq("user_id", context.user.id)
          .eq("completed", true)
          .gte("completed_at", start)
          .lt("completed_at", week[index + 1]!);
        if (error || count === null) throw new Error("Unable to load your weekly report.");
        return { date: start.slice(0, 10), completed: count };
      }),
    );
    return days;
  });
