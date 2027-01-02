import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Copy,
  Download,
  GitPullRequest,
  Linkedin,
  Trophy,
  Users,
  CircleCheck,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  communityBadgeImage,
  communityBadgeUrl,
  communityRoleLabels,
  type CommunityRole,
  type CommunityScore,
} from "@/lib/community";
import { cn } from "@/lib/utils";

export function CommunityAvatar({
  githubId,
  login,
  className,
}: {
  githubId?: string;
  login: string;
  className?: string;
}) {
  const image = githubId
    ? `https://avatars.githubusercontent.com/u/${githubId}?s=96`
    : `https://github.com/${login}.png?size=96`;
  return (
    <Avatar className={cn("size-10 border border-border bg-muted", className)}>
      <AvatarImage src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <AvatarFallback className="font-mono text-xs font-semibold uppercase">
        {login.slice(0, 2)}
      </AvatarFallback>
    </Avatar>
  );
}

export function CommunityRoleBadge({ role, githubId }: { role: CommunityRole; githubId?: string }) {
  const className = cn(
    "inline-flex w-fit items-center gap-1.5 rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium",
    githubId && "hover:border-primary/50 hover:text-primary",
  );
  const label = (
    <>
      <img src={`/community/${role}-emblem.png`} width={18} height={18} alt="" />
      {communityRoleLabels[role]}
    </>
  );
  return githubId ? (
    <Link to="/community/badge/$githubId/$role" params={{ githubId, role }} className={className}>
      {label}
    </Link>
  ) : (
    <span className={className}>{label}</span>
  );
}

export function CommunityBadgeCard({
  role,
  githubId,
  share = false,
  link = true,
}: {
  role: CommunityRole;
  githubId?: string | null;
  share?: boolean;
  link?: boolean;
}) {
  const [message, setMessage] = useState("");
  const name = communityRoleLabels[role];
  const url = githubId ? communityBadgeUrl(githubId, role) : null;
  const image = (
    <img
      className="aspect-[40/21] w-full rounded-xl border border-border object-cover"
      src={communityBadgeImage(role)}
      alt={`DSA Studio ${name} badge`}
      width={1200}
      height={630}
    />
  );

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Badge link copied.");
    } catch {
      setMessage("Open the badge to copy its link.");
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      {githubId && link ? (
        <Link
          to="/community/badge/$githubId/$role"
          params={{ githubId, role }}
          className="block rounded-xl focus-visible:outline-ring"
        >
          {image}
        </Link>
      ) : (
        image
      )}
      {share && (
        <div className="flex flex-wrap gap-1.5">
          {url && (
            <>
              <Button asChild size="sm" variant="outline">
                <a
                  href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Linkedin aria-hidden="true" /> Share on LinkedIn
                </a>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void copyLink()}>
                <Copy aria-hidden="true" /> Copy link
              </Button>
            </>
          )}
          <Button asChild size="sm" variant="ghost">
            <a href={communityBadgeImage(role)} download={`dsa-studio-${role}-badge.png`}>
              <Download aria-hidden="true" /> Download
            </a>
          </Button>
        </div>
      )}
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}

export function CommunityScoreStats({ score }: { score: CommunityScore }) {
  const metrics = [
    { label: "Program points", value: score.points, Icon: Trophy },
    { label: "Merged PRs", value: score.mergedPrs, Icon: GitPullRequest },
    { label: "Completed issues", value: score.completedIssues, Icon: CircleCheck },
    { label: "Referrals", value: score.referrals, Icon: Users },
  ];
  // Size the grid by its own width: it sits full width on the leaderboard and badge pages but
  // in a half-width column on profiles.
  return (
    <div className="@container min-w-0">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border @xl:grid-cols-4">
        {metrics.map(({ label, value, Icon }) => (
          <div key={label} className="min-w-0 bg-card p-3 @xl:p-4">
            <dt className="flex items-center gap-2 text-xs text-muted-foreground">
              <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" /> {label}
            </dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function CommunityGithubLink({ login }: { login: string }) {
  return (
    <a
      href={`https://github.com/${login}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-1 break-all hover:text-primary"
    >
      @{login} <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
    </a>
  );
}
