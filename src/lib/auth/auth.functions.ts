import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { isAuthSessionMissingError } from "@supabase/supabase-js";

import { isAuthConfigured } from "./config";
import { mapAuthUser } from "./user";
import { authMiddleware } from "./auth.middleware";

import type { AuthUser } from "./types";

export const getCurrentUser = createServerFn({
  method: "GET",
}).handler(async (): Promise<AuthUser | null> => {
  setResponseHeader("Cache-Control", "private, no-store");

  if (!isAuthConfigured) {
    return null;
  }

  const { getVerifiedSupabaseSession } = await import("../supabase/server");
  const {
    verification: {
      data: { user },
      error,
    },
  } = await getVerifiedSupabaseSession();

  if (error) {
    if (isAuthSessionMissingError(error)) {
      return null;
    }

    console.error("[Auth] Session verification failed", {
      code: error.code,
      status: error.status,
    });

    throw new Error("Unable to verify your session. Please try again.");
  }

  return user ? mapAuthUser(user) : null;
});

export const getPrivateUser = createServerFn({
  method: "GET",
})
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AuthUser> => {
    return mapAuthUser(context.user);
  });
