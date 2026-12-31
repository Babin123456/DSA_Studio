import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { authMiddleware } from "@/lib/auth/auth.middleware";
import {
  communityApplication,
  communityLeaderboard,
  communityMembership,
  communityPublicProfile,
  communityPublicProfileRequest,
  leaderboardPageSize,
  leaderboardRequest,
  referralCode,
} from "@/lib/community";

export const resolveCommunityMembership = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(z.object({ referral: referralCode.optional() }))
  .handler(async ({ context, data: { referral } }) => {
    const { data, error } = await context.supabase
      .rpc("claim_community_contributor", referral ? { p_referral: referral } : {})
      .abortSignal(AbortSignal.timeout(10_000));
    if (error?.code === "PGRST202" || error?.code === "42883") {
      return { status: "unavailable" as const };
    }
    const membership = communityMembership.safeParse(data);
    if (error || !membership.success) return { status: "failed" as const };
    return { status: "ready" as const, membership: membership.data };
  });

export const submitCommunityApplication = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(communityApplication)
  .handler(async ({ context, data }) => {
    const result = await context.supabase
      .rpc("apply_to_community", {
        p_role: data.role,
        p_name: data.name,
        p_github_login: data.github,
        p_impact: data.impact,
        p_referral: data.referral ?? null,
      })
      .abortSignal(AbortSignal.timeout(10_000));
    if (result.error) {
      if (result.error.code === "42501") {
        return {
          ok: false as const,
          message: "Use the GitHub username verified for your account.",
        };
      }
      if (result.error.code === "23505") {
        return {
          ok: false as const,
          message: "This GitHub account already has a program membership.",
        };
      }
      if (result.error.code === "PGRST202" || result.error.code === "42883") {
        return {
          ok: false as const,
          message: "Applications are temporarily unavailable. Your draft is still here.",
        };
      }
      return { ok: false as const, message: "Your application could not be saved. Try again." };
    }
    return { ok: true as const, membership: communityMembership.parse(result.data) };
  });

export const getCommunityLeaderboard = createServerFn({ method: "GET" })
  .validator(leaderboardRequest)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { getSupabaseServerClient } = await import("@/lib/supabase/server");
    const result = await getSupabaseServerClient()
      .rpc("get_community_leaderboard", {
        p_role: data.filter,
        p_offset: (data.page - 1) * leaderboardPageSize,
      })
      .abortSignal(AbortSignal.timeout(10_000));
    if (result.error) throw new Error("Unable to load the community leaderboard.");
    return communityLeaderboard.parse(result.data);
  });

export const getCommunityPublicProfile = createServerFn({ method: "GET" })
  .validator(communityPublicProfileRequest)
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { getSupabaseServerClient } = await import("@/lib/supabase/server");
    const result = await getSupabaseServerClient()
      .rpc("get_community_public_profile", {
        p_profile_id: "profileId" in data ? data.profileId : null,
        p_github_id: "githubId" in data ? data.githubId : null,
      })
      .abortSignal(AbortSignal.timeout(10_000));
    if (result.error?.code === "PGRST202") return null;
    if (result.error) throw new Error("Unable to load community contributions.");
    return communityPublicProfile.nullable().parse(result.data);
  });
