import { createFileRoute } from "@tanstack/react-router";

import { isAuthConfigured } from "@/lib/auth/config";
import { getSafeRedirect } from "@/lib/auth/redirect";

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      HEAD: () =>
        new Response(null, {
          status: 204,
          headers: {
            "Cache-Control": "private, no-store",
            "Referrer-Policy": "no-referrer",
          },
        }),

      GET: async ({ request }) => {
        const url = new URL(request.url);

        const code = url.searchParams.get("code");

        const next = getSafeRedirect(url.searchParams.get("next"));

        function redirectTo(destination: string) {
          return new Response(null, {
            status: 303,
            headers: {
              Location: destination,
              "Cache-Control": "private, no-store",
              "Referrer-Policy": "no-referrer",
            },
          });
        }

        function redirectToLogin(error: string) {
          if (url.searchParams.get("flow") === "community-github") {
            const community = new URL(next, url.origin);
            if (community.pathname === "/apply" || community.pathname === "/leaderboard") {
              community.searchParams.set(
                "githubLink",
                error === "oauth_cancelled" ? "cancelled" : "failed",
              );
              return redirectTo(community.pathname + community.search);
            }
          }
          const params = new URLSearchParams({
            error,
            next,
          });

          return redirectTo(`/login?${params.toString()}`);
        }

        if (!isAuthConfigured) {
          return redirectToLogin("auth_unavailable");
        }

        const oauthError = url.searchParams.get("error");
        const oauthErrorCode = url.searchParams.get("error_code");

        if (oauthError || oauthErrorCode) {
          return redirectToLogin(
            oauthError === "access_denied" ? "oauth_cancelled" : "authentication_failed",
          );
        }

        if (!code) {
          return redirectToLogin("missing_code");
        }

        let discardSessionCookies: (() => void) | undefined;

        try {
          const { createCallbackSupabaseClient } = await import("@/lib/supabase/server");

          const callbackClient = createCallbackSupabaseClient();

          const { supabase, commitSessionCookies } = callbackClient;

          discardSessionCookies = callbackClient.discardSessionCookies;

          async function clearFailedSession() {
            try {
              const { error: signOutError } = await supabase.auth.signOut({
                scope: "local",
              });

              if (signOutError) {
                console.error("[Auth] Session cleanup failed", {
                  code: signOutError.code,
                  status: signOutError.status,
                });
              }
            } catch {
              console.error("[Auth] Session cleanup failed");
            }
          }

          const { error } = await supabase.auth.exchangeCodeForSession(code);

          if (error) {
            return redirectToLogin("authentication_failed");
          }

          const {
            data: { user },
            error: userError,
          } = await supabase.auth.getUser();

          if (userError || !user) {
            await clearFailedSession();

            return redirectToLogin("invalid_session");
          }

          const { initializeProfile } = await import("@/lib/auth/profile.server");

          try {
            await initializeProfile(supabase, user);
          } catch {
            await clearFailedSession();

            return redirectToLogin("profile_init_failed");
          }

          try {
            const { recordReferredSignup } = await import("@/lib/telemetry/referrals.server");
            await recordReferredSignup(user.id);
          } catch {
            // Referral telemetry is optional for a valid session.
          }

          // Publish session cookies only after
          // successful profile initialization.
          const response = redirectTo(next);

          commitSessionCookies();

          return response;
        } catch {
          return redirectToLogin("authentication_failed");
        } finally {
          // Discard any remaining unpublished cookies
          // on unsuccessful callback paths.
          discardSessionCookies?.();
        }
      },
    },
  },
});
