import { z } from "zod";

export const communityRoles = ["ambassador", "contributor"] as const;
export const communityRole = z.enum(communityRoles);
export const communityFilter = z.enum(["all", ...communityRoles]);
export const communityGithubLinkResult = z
  .enum(["cancelled", "failed"])
  .optional()
  .catch(undefined);
export type CommunityRole = z.infer<typeof communityRole>;
export type CommunityFilter = z.infer<typeof communityFilter>;
export type CommunityGithubLinkResult = z.infer<typeof communityGithubLinkResult>;
export const referralCode = z.uuid();
export const leaderboardPageSize = 25;
export const communityRoleLabels = {
  ambassador: "Ambassador",
  contributor: "Contributor",
} as const;

export const communityApplication = z.object({
  role: communityRole,
  name: z.string().trim().min(2).max(100),
  github: z
    .string()
    .trim()
    .regex(/^[a-z\d][a-z\d-]{0,38}$/i),
  impact: z.string().trim().min(30).max(1800),
  referral: referralCode.optional(),
});
export type CommunityApplication = z.infer<typeof communityApplication>;

export const communityMembership = z.object({
  verifiedGithubLogin: z.string().nullable(),
  referralCode: referralCode.nullable(),
  roles: z.array(z.object({ role: communityRole, acceptedAt: z.string() })),
});

export const leaderboardRequest = z.object({
  filter: communityFilter,
  page: z.number().int().min(1).max(100_000),
});

const score = z.object({
  mergedPrs: z.number().int().nonnegative(),
  completedIssues: z.number().int().nonnegative(),
  referrals: z.number().int().nonnegative(),
  points: z.number().int().nonnegative(),
});

export const communityLeaderboard = z.object({
  eligible: z.boolean(),
  total: z.number().int().nonnegative(),
  syncedAt: z.string().nullable(),
  viewer: score.nullable(),
  entries: z.array(
    score.extend({
      rank: z.number().int().positive(),
      githubLogin: z.string(),
      roles: z.array(communityRole),
      isYou: z.boolean(),
    }),
  ),
});
