import { createFileRoute } from "@tanstack/react-router";
import { recordReferralVisit } from "@/lib/telemetry/referrals.server";

function redirectToStudio() {
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}

export const Route = createFileRoute("/r/$code")({
  server: {
    handlers: {
      HEAD: redirectToStudio,
      GET: async ({ params, request }) => {
        await recordReferralVisit(params.code, request);
        return redirectToStudio();
      },
    },
  },
});
