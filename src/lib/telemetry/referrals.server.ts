import { getCookies, setCookie } from "@tanstack/react-start/server";
import { callTelemetryRpc } from "./supabase.ts";

export const REFERRAL_COOKIE = "dsa_referral";
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const DAYS_30 = 30 * 24 * 60 * 60;

function referralCookie() {
  const [code, browserId, extra] = (getCookies()[REFERRAL_COOKIE] ?? "").split(".");
  if (code && browserId && !extra && UUID.test(code) && UUID.test(browserId)) {
    return { code, browserId };
  }
}

export async function recordReferralVisit(code: string, request: Request) {
  const purpose = request.headers.get("Sec-Purpose") ?? request.headers.get("Purpose") ?? "";
  if (!UUID.test(code) || /prefetch|prerender/i.test(purpose)) return;

  const previous = referralCookie();
  if (previous?.code === code) return;
  const browserId = previous?.browserId ?? crypto.randomUUID();
  try {
    const recorded = await callTelemetryRpc(
      "record_referral_visit",
      { p_code: code, p_browser_id: browserId },
      undefined,
      undefined,
      1500,
    );
    if (recorded === true) {
      setCookie(REFERRAL_COOKIE, `${code}.${browserId}`, {
        httpOnly: true,
        secure: new URL(request.url).protocol === "https:",
        sameSite: "lax",
        path: "/",
        maxAge: DAYS_30,
      });
    }
  } catch {
    // The destination is available when telemetry is unavailable.
  }
}

export async function recordReferredSignup(userId: string) {
  const referral = referralCookie();
  if (!referral) return;
  try {
    await callTelemetryRpc(
      "record_referred_signup",
      {
        p_code: referral.code,
        p_browser_id: referral.browserId,
        p_user_id: userId,
      },
      undefined,
      undefined,
      1500,
    );
  } catch {
    // OAuth still succeeds when attribution is unavailable.
  }
}
