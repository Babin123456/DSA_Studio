import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "./auth.middleware";

export interface ProfileData {
  username: string | null;
  displayName: string | null;
  bio: string | null;
  createdAt: string;
  publishedSlug: string | null;
}

const MAX_DISPLAY_NAME = 50;
const MAX_BIO = 300;

export const getProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ProfileData | null> => {
    const { supabase } = context;

    const [{ data, error }, published] = await Promise.all([
      supabase
        .from("profiles")
        .select("username, display_name, bio, created_at")
        .eq("id", context.user.id)
        .maybeSingle(),
      supabase
        .from("studio_cards")
        .select("slug")
        .eq("owner_id", context.user.id)
        .eq("published", true)
        .maybeSingle(),
    ]);

    if (error) {
      console.error("[Profile] Load failed", { code: error.code });
      throw new Error("Unable to load your profile.");
    }

    if (!data) return null;

    return {
      username: data.username,
      displayName: data.display_name,
      bio: data.bio,
      createdAt: data.created_at,
      publishedSlug: published.data?.slug ?? null,
    };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { displayName: string; bio: string }) => {
    const displayName = input.displayName.trim();
    const bio = input.bio.trim();

    if (displayName.length > MAX_DISPLAY_NAME) {
      throw new Error(`Display name must be ${MAX_DISPLAY_NAME} characters or fewer.`);
    }
    if (bio.length > MAX_BIO) {
      throw new Error(`Bio must be ${MAX_BIO} characters or fewer.`);
    }

    return { displayName, bio };
  })
  .handler(async ({ context, data }) => {
    const { supabase } = context;

    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: data.displayName || null,
        bio: data.bio || null,
      })
      .eq("id", context.user.id);

    if (error) {
      console.error("[Profile] Update failed", { code: error.code });
      throw new Error("Unable to save your profile.");
    }
  });
