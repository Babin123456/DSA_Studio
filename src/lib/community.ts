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
export const communityGithubId = z.string().regex(/^[1-9][0-9]{0,17}$/);
export const communityPublicProfileRequest = z.union([
  z.object({ profileId: z.uuid() }),
  z.object({ githubId: communityGithubId }),
]);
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
  githubId: communityGithubId.nullish(),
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

const publicIdentity = z.object({
  githubLogin: z.string().regex(/^[a-z\d][a-z\d-]{0,38}$/i),
  profileSlug: z.string().nullish(),
  roles: z.array(communityRole),
});

export const communityPublicProfile = score.extend(publicIdentity.shape).extend({
  githubId: communityGithubId,
});
export type CommunityPublicProfile = z.infer<typeof communityPublicProfile>;
export type CommunityScore = z.infer<typeof score>;

export function communityBadgeImage(role: CommunityRole) {
  return `/community/${role}-badge.png`;
}

export function communityBadgeUrl(githubId: string, role: CommunityRole) {
  return `https://dsa-studio-nine.vercel.app/community/badge/${githubId}/${role}`;
}

export const communityLeaderboard = z.object({
  eligible: z.boolean(),
  total: z.number().int().nonnegative(),
  syncedAt: z.string().nullable(),
  viewer: score.nullable(),
  viewerRank: z.number().int().positive().nullable().optional(),
  entries: z.array(
    score.extend(publicIdentity.shape).extend({
      rank: z.number().int().positive(),
      githubId: communityGithubId.optional(),
      isYou: z.boolean(),
    }),
  ),
});
