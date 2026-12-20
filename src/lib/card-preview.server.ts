import { getRequestUrl, setResponseHeader } from "@tanstack/react-start/server";
import { cardSchema, isProfilePathSegment } from "./studio-card";
import { profileUrlSegment, resolvePublicProfileRoute } from "./public-profile";
import { getSupabaseServerClient } from "./supabase/server";

// Give link previews just the public card summary, never the owner's account.
export async function getCardPreview(identifier: string) {
  if (!isProfilePathSegment(identifier)) return null;
  try {
    setResponseHeader("Cache-Control", "private, no-store");
    const supabase = getSupabaseServerClient();
    const route = await resolvePublicProfileRoute(supabase, identifier);
    const { data: row, error } = await supabase
      .rpc("read_public_profile_by_identifier", { identifier: route?.profile_id ?? identifier })
      .select("profile_id,username,display_name,solved,snapshot")
      .maybeSingle();
    if (error) throw error;
    if (!row) return null;
    const card = row.snapshot ? cardSchema.safeParse(row.snapshot) : null;
    const name = row.display_name || row.username || "DSA Learner";
    const sites = card?.success ? card.data.links.map((link) => link.site).join(", ") : "";
    return {
      profileId: row.profile_id as string,
      urlSegment: profileUrlSegment(row.profile_id, row.username, route),
      publicHandle: route?.public_handle ?? null,
      title: name + " | DSA Studio",
      description:
        row.solved +
        " problems solved on DSA Studio. " +
        (sites ? "Coding profiles on " + sites + "." : ""),
      image: new URL("/favicon.png", getRequestUrl()).href,
    };
  } catch {
    return null;
  }
}
