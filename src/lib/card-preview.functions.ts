import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cardSchema, isProfilePathSegment } from "./studio-card";

// Give link previews just the public card summary, never the owner's account.
export const getCardPreview = createServerFn({ method: "GET" })
  .validator((input: string) => z.string().parse(input))
  .handler(async ({ data }) => {
    if (!isProfilePathSegment(data)) return null;
    try {
      const { getRequestUrl, setResponseHeader } = await import("@tanstack/react-start/server");
      setResponseHeader("Cache-Control", "private, no-store");
      const { getSupabaseServerClient } = await import("./supabase/server");
      const { data: row, error } = await getSupabaseServerClient()
        .rpc("read_public_profile_by_identifier", { identifier: data })
        .select("profile_id,username,display_name,solved,snapshot")
        .maybeSingle();
      if (error) throw error;
      if (!row) return null;
      const card = row.snapshot ? cardSchema.safeParse(row.snapshot) : null;
      const name = row.display_name || row.username || "DSA Learner";
      const sites = card?.success ? card.data.links.map((link) => link.site).join(", ") : "";
      return {
        profileId: row.profile_id as string,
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
  });
