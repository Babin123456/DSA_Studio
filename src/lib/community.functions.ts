import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/auth.middleware";
import {
  communityApplication,
  communityLeaderboard,
  communityMembership,
  leaderboardPageSize,
  leaderboardRequest,
} from "@/lib/community";

export const resolveCommunityMembership = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("claim_community_contributor");
    if (error) throw new Error("Unable to load your program membership.");
    return communityMembership.parse(data);
  });

export const submitCommunityApplication = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(communityApplication)
  .handler(async ({ context, data }) => {
    const result = await context.supabase.rpc("apply_to_community", {
      p_role: data.role,
      p_name: data.name,
      p_github_login: data.github,
      p_impact: data.impact,
      p_referral: data.referral ?? null,
    });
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
      return { ok: false as const, message: "Your application could not be saved. Try again." };
    }
    return { ok: true as const, membership: communityMembership.parse(result.data) };
  });

export const getCommunityLeaderboard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(leaderboardRequest)
  .handler(async ({ context, data }) => {
    const result = await context.supabase.rpc("get_community_leaderboard", {
      p_role: data.filter,
      p_offset: (data.page - 1) * leaderboardPageSize,
    });
    if (result.error) throw new Error("Unable to load the community leaderboard.");
    return communityLeaderboard.parse(result.data);
  });
