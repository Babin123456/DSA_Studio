import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, BadgeCheck } from "lucide-react";
import {
  CommunityBadgeCard,
  CommunityGithubLink,
  CommunityScoreStats,
} from "@/components/CommunityRecognition";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/use-online";
import { getCommunityPublicProfile, resolveCommunityMembership } from "@/lib/community.functions";

export function ProfileCommunity({ profileId, owner }: { profileId: string; owner: boolean }) {
  const online = useOnline();
  const community = useQuery({
    queryKey: ["community-profile", profileId, owner],
    enabled: online,
    retry: false,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (owner) {
        try {
          await resolveCommunityMembership({ data: {}, signal });
        } catch {
          // The public profile is still available if claiming needs a fresh sign-in.
        }
      }
      return getCommunityPublicProfile({ data: { profileId }, signal });
    },
  });

  if (!community.data && !(owner && community.isSuccess)) return null;
  const member = community.data;
  return (
    <section
      aria-labelledby="profile-community-heading"
      className="@container min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="profile-community-heading"
            className="flex items-center gap-2 text-lg font-semibold"
          >
            <BadgeCheck aria-hidden="true" className="size-5 text-primary" /> Community
            contributions
          </h2>
          {member && (
            <p className="mt-1 text-sm text-muted-foreground">
              <CommunityGithubLink login={member.githubLogin} />
            </p>
          )}
        </div>
        <Button asChild size="sm" variant="outline">
          {member ? (
            <Link to="/leaderboard" search={{ filter: "all", page: 1 }}>
              Leaderboard <ArrowUpRight aria-hidden="true" />
            </Link>
          ) : (
            <Link to="/apply" search={{ role: "contributor" }}>
              Join or claim a badge <ArrowUpRight aria-hidden="true" />
            </Link>
          )}
        </Button>
      </div>
      {member && (
        <>
          <CommunityScoreStats score={member} />
          <div className="grid gap-4 @2xl:grid-cols-2">
            {member.roles.map((role) => (
              <CommunityBadgeCard key={role} role={role} githubId={member.githubId} share={owner} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
