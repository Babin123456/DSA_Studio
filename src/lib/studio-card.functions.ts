import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "./auth/auth.middleware";
import { cardSchema, names, handleFor } from "./studio-card";

const ids = z
  .array(z.object({ site: z.enum(names), handle: z.string().min(1).max(60) }))
  .min(1)
  .max(names.length)
  .refine(
    (rows) =>
      new Set(rows.map((x) => x.site)).size === rows.length &&
      rows.every((x) => handleFor(x.site, x.handle) === x.handle),
  );

export const fetchCardStats = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: z.input<typeof ids>) => ids.parse(input))
  .handler(async ({ data }) => {
    const { importStats } = await import("./studio-card.server");
    return Promise.all(
      data.map(async ({ site, handle }) => {
        try {
          return await importStats(site, handle);
        } catch {
          return null;
        }
      }),
    );
  });

export const fetchPublishedCardStats = createServerFn({ method: "GET" })
  .validator((profileId: string) => z.uuid().parse(profileId))
  .handler(async ({ data: profileId }) => {
    const [{ setResponseHeader }, { getSupabaseServerClient }, { readCardStats }] =
      await Promise.all([
        import("@tanstack/react-start/server"),
        import("./supabase/server"),
        import("./studio-card.server"),
      ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const { data, error } = await getSupabaseServerClient()
      .rpc("read_public_profile_by_identifier", { identifier: profileId })
      .select("snapshot")
      .maybeSingle();
    if (error) throw new Error("Unable to refresh published card stats.");
    const card = cardSchema.safeParse(data?.snapshot);
    if (!card.success) return [];
    return Promise.all(
      card.data.links.map(async ({ site, handle }) => {
        const result = await readCardStats(site, handle);
        return { site, handle, ...result };
      }),
    );
  });
