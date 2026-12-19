import type { SupabaseClient } from "@supabase/supabase-js";
import { isProfilePathSegment } from "./studio-card";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPublicProfileHandle(value: string) {
  return isProfilePathSegment(value) && !uuidPattern.test(value);
}

export function profileUrlSegment(
  id: string,
  username: string | null | undefined,
  route: PublicProfileRoute | null | undefined,
) {
  if (route) return route.public_handle ?? id;
  return username && isPublicProfileHandle(username) ? username : id;
}

type PublicProfileRoute = { profile_id: string; public_handle: string | null };

export async function resolvePublicProfileRoute(supabase: SupabaseClient, identifier: string) {
  const { data, error } = await supabase
    .rpc("resolve_public_profile_route", { identifier })
    .maybeSingle();
  if (error?.code === "PGRST202") return undefined;
  if (error) throw error;
  return data as PublicProfileRoute | null;
}
