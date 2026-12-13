import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "./auth.middleware";
import {
  isPublicProfileHandle,
  profileUrlSegment,
  resolvePublicProfileRoute,
} from "../public-profile";

export interface ProfileData {
  username: string | null;
  displayName: string | null;
  bio: string | null;
  createdAt: string;
  urlSegment: string;
  publicHandle: string | null;
  canEditHandle: boolean;
}

const MAX_DISPLAY_NAME = 50;
const MAX_BIO = 300;

export const getProfile = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ProfileData | null> => {
    const { supabase } = context;

    const { data, error } = await supabase
      .from("profiles")
      .select("username, display_name, bio, created_at")
      .eq("id", context.user.id)
      .maybeSingle();

    if (error) {
      console.error("[Profile] Load failed", { code: error.code });
      throw new Error("Unable to load your profile.");
    }

    if (!data) return null;
    const route = await resolvePublicProfileRoute(supabase, context.user.id);

    return {
      username: data.username,
      displayName: data.display_name,
      bio: data.bio,
      createdAt: data.created_at,
      urlSegment: profileUrlSegment(context.user.id, data.username, route),
      publicHandle: route?.public_handle ?? null,
      canEditHandle: route != null,
    };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { displayName: string; bio: string; publicHandle?: string }) => {
    const displayName = input.displayName.trim();
    const bio = input.bio.trim();
    const publicHandle = input.publicHandle?.trim().toLowerCase();

    if (displayName.length > MAX_DISPLAY_NAME) {
      throw new Error(`Display name must be ${MAX_DISPLAY_NAME} characters or fewer.`);
    }
    if (bio.length > MAX_BIO) {
      throw new Error(`Bio must be ${MAX_BIO} characters or fewer.`);
    }

    if (publicHandle !== undefined && !isPublicProfileHandle(publicHandle)) {
      throw new Error(
        "Use 1–60 letters, numbers, dots, underscores or hyphens. Start with a letter or number.",
      );
    }
    return { displayName, bio, publicHandle };
  })
  .handler(async ({ context, data }) => {
    const { supabase } = context;
    if (data.publicHandle !== undefined) {
      const { error } = await supabase.rpc("update_my_public_profile", {
        new_display_name: data.displayName,
        new_bio: data.bio,
        new_handle: data.publicHandle,
      });
      if (error?.code === "23505") throw new Error("That profile handle is already taken.");
      if (error) throw new Error("Unable to save your profile handle. Try again.");
      return;
    }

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
