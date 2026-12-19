import { createServerClient, type CookieMethodsServer, type CookieOptions } from "@supabase/ssr";

import { getCookies, getRequest, setCookie, setResponseHeader } from "@tanstack/react-start/server";

import { supabaseUrl, supabaseKey, isAuthConfigured } from "../auth/config";

function readCookies() {
  return Object.entries(getCookies()).map(([name, value]) => ({
    name,
    value,
  }));
}

function createClientWithCookies(cookies: CookieMethodsServer) {
  if (!isAuthConfigured) {
    throw new Error("Supabase authentication is not configured.");
  }

  const serverUrl = process.env.SUPABASE_SERVER_URL;
  if (!serverUrl) return createServerClient(supabaseUrl, supabaseKey, { cookies });

  // The browser uses the public URL even when the server reaches the same project on Docker's host network.
  const browserProject = new URL(supabaseUrl).hostname.split(".")[0];
  return createServerClient(serverUrl, supabaseKey, {
    cookies,
    cookieOptions: { name: `sb-${browserProject}-auth-token` },
  });
}

// Ordinary SSR authentication keeps its existing behavior.
export function getSupabaseServerClient() {
  return createClientWithCookies({
    getAll: readCookies,

    setAll(cookiesToSet, headers) {
      cookiesToSet.forEach(({ name, value, options }) => {
        setCookie(name, value, options);
      });

      Object.entries(headers ?? {}).forEach(([name, value]) => {
        setResponseHeader(name, value);
      });
    },
  });
}

type ServerClient = ReturnType<typeof getSupabaseServerClient>;
type UserVerification = Awaited<ReturnType<ServerClient["auth"]["getUser"]>>;

const verifiedSessions = new WeakMap<
  Request,
  Promise<{ supabase: ServerClient; verification: UserVerification }>
>();

/** Share verified auth across loaders and server functions within one request. */
export function getVerifiedSupabaseSession() {
  const request = getRequest();
  const existing = verifiedSessions.get(request);
  if (existing) return existing;

  const supabase = getSupabaseServerClient();
  const pending = supabase.auth.getUser().then((verification) => ({ supabase, verification }));
  verifiedSessions.set(request, pending);
  return pending;
}

interface PendingCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

// Matches PKCE verifier cookies, including chunked
// verifiers and the pending-flow index.
function isVerifierCookie(name: string): boolean {
  return /-code-verifier(?:\.\d+)?$/.test(name);
}

function isExpiredCookie(options: CookieOptions): boolean {
  if (options.maxAge !== undefined) {
    return options.maxAge <= 0;
  }

  return options.expires !== undefined && options.expires.getTime() <= Date.now();
}

// Only the OAuth callback uses staged session cookies.
export function createCallbackSupabaseClient() {
  const incomingCookies = new Map(readCookies().map(({ name, value }) => [name, value]));

  const currentCookies = new Map(incomingCookies);

  const pendingCookies = new Map<string, PendingCookie>();

  const supabase = createClientWithCookies({
    getAll() {
      return Array.from(currentCookies, ([name, value]) => ({
        name,
        value,
      }));
    },

    setAll(cookiesToSet, headers) {
      for (const cookie of cookiesToSet) {
        const { name, value, options } = cookie;

        if (isExpiredCookie(options)) {
          currentCookies.delete(name);
          pendingCookies.delete(name);

          // Cookie removals must not be discarded.
          setCookie(name, value, options);
          continue;
        }

        currentCookies.set(name, value);

        if (isVerifierCookie(name)) {
          // Preserve PKCE verifier updates separately.
          setCookie(name, value, options);
          continue;
        }

        // Do not publish session tokens yet.
        pendingCookies.set(name, cookie);
      }

      Object.entries(headers ?? {}).forEach(([name, value]) => {
        setResponseHeader(name, value);
      });
    },
  });

  function commitSessionCookies() {
    for (const cookie of pendingCookies.values()) {
      setCookie(cookie.name, cookie.value, cookie.options);
    }

    pendingCookies.clear();
  }

  function discardSessionCookies() {
    for (const cookie of pendingCookies.values()) {
      currentCookies.delete(cookie.name);

      // Clear an incoming cookie if it was going
      // to be replaced by the rejected session.
      if (incomingCookies.has(cookie.name)) {
        setCookie(cookie.name, "", {
          ...cookie.options,
          maxAge: 0,
          expires: new Date(0),
        });
      }
    }

    pendingCookies.clear();
  }

  return {
    supabase,
    commitSessionCookies,
    discardSessionCookies,
  };
}
