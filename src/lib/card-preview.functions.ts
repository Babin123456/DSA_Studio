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
      const { data: row } = await getSupabaseServerClient()
        .rpc("read_studio_card_by_identifier", { identifier: data })
        .select("snapshot")
        .maybeSingle();
      const parsed = cardSchema.safeParse((row as { snapshot?: unknown } | null)?.snapshot);
      if (!parsed.success) return null;
      const { name, stats, links } = parsed.data;
      const sites = links.map((link) => link.site).join(", ");
      return {
        title: name + " | DSA Studio",
        description:
          stats.solved +
          " problems solved on DSA Studio. " +
          (sites ? "Coding profiles on " + sites + "." : ""),
        image: new URL("/favicon.png", getRequestUrl()).href,
      };
    } catch {
      return null;
    }
  });
