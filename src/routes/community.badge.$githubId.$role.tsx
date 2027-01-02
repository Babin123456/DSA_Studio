import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import {
  CommunityAvatar,
  CommunityBadgeCard,
  CommunityGithubLink,
  CommunityScoreStats,
} from "@/components/CommunityRecognition";
import { StudioLogo } from "@/components/StudioLogo";
import { Button } from "@/components/ui/button";
import {
  communityBadgeImage,
  communityBadgeUrl,
  communityGithubId,
  communityRole,
  communityRoleLabels,
  type CommunityPublicProfile,
  type CommunityRole,
} from "@/lib/community";
import { getCommunityPublicProfile } from "@/lib/community.functions";

export const Route = createFileRoute("/community/badge/$githubId/$role")({
  loader: async ({ params }): Promise<{ member: CommunityPublicProfile; role: CommunityRole }> => {
    const id = communityGithubId.safeParse(params.githubId);
    const role = communityRole.safeParse(params.role);
    if (!id.success || !role.success) throw notFound();
    const member = await getCommunityPublicProfile({ data: { githubId: id.data } });
    if (!member?.roles.includes(role.data)) throw notFound();
    return { member, role: role.data };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { member, role } = loaderData;
    const title = `@${member.githubLogin} · DSA Studio ${communityRoleLabels[role]}`;
    const description = `View this verified community badge and @${member.githubLogin}'s contributions to DSA Studio.`;
    const url = communityBadgeUrl(member.githubId, role);
    const image = new URL(communityBadgeImage(role), url).href;
    return {
      links: [{ rel: "canonical", href: url }],
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:image", content: image },
        { property: "og:image:alt", content: `DSA Studio ${communityRoleLabels[role]} badge` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        { name: "twitter:image", content: image },
      ],
    };
  },
  component: PublicCommunityBadge,
});

function PublicCommunityBadge() {
  const { member, role } = Route.useLoaderData();
  return (
    <main className="min-h-dvh w-full bg-background px-4 py-6 text-foreground sm:px-8 sm:py-10">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <Link to="/" className="inline-flex items-center gap-2 rounded-md font-semibold">
          <StudioLogo className="size-9" /> DSA Studio
        </Link>
        <div className="flex items-center gap-3">
          <CommunityAvatar
            githubId={member.githubId}
            login={member.githubLogin}
            className="size-12"
          />
          <div>
            <h1 className="text-xl leading-tight font-semibold sm:text-3xl">
              {communityRoleLabels[role]} badge
            </h1>
            <CommunityGithubLink login={member.githubLogin} />
          </div>
          <BadgeCheck
            aria-label="Verified badge"
            className="ml-auto size-6 shrink-0 text-primary"
          />
        </div>
        <CommunityBadgeCard role={role} githubId={member.githubId} share link={false} />
        <CommunityScoreStats score={member} />
        <div className="flex flex-wrap gap-2">
          {member.profileSlug && (
            <Button asChild variant="outline">
              <Link to="/profile/$slug" params={{ slug: member.profileSlug }}>
                Studio profile
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/leaderboard" search={{ filter: role, page: 1 }}>
              Leaderboard
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
