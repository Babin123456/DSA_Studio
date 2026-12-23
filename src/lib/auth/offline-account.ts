import { combineChunks, parseCookieHeader, stringFromBase64URL } from "@supabase/ssr";
import type { AuthUser } from "./types";

const accountId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

// The local session identifies which device cache to open. Cloud calls still verify the session.
export async function readOfflineAccount(
  cookies: string,
  projectUrl: string,
): Promise<AuthUser | null> {
  try {
    const project = new URL(projectUrl).hostname.split(".")[0];
    const values = new Map(parseCookieHeader(cookies).map(({ name, value }) => [name, value]));
    const value = await combineChunks(`sb-${project}-auth-token`, (name) => values.get(name));
    if (!value) return null;

    const decoded = value.startsWith("base64-") ? stringFromBase64URL(value.slice(7)) : value;
    const session = JSON.parse(decoded) as {
      access_token?: unknown;
      refresh_token?: unknown;
      user?: { id?: unknown };
    } | null;
    if (typeof session?.access_token !== "string" || typeof session.refresh_token !== "string") {
      return null;
    }
    const id = session?.user?.id;
    if (typeof id !== "string" || !accountId.test(id)) return null;

    return { id, email: null, name: null, avatarUrl: null, username: null };
  } catch {
    return null;
  }
}
