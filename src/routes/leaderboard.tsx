import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CommunityGithubAccess } from "@/components/CommunityGithubAccess";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/use-online";
import { useCommunityMembership } from "@/hooks/useCommunityMembership";
import {
  communityFilter,
  communityGithubLinkResult,
  communityRoleLabels,
  leaderboardPageSize,
  leaderboardRequest,
  type CommunityFilter,
  type CommunityGithubLinkResult,
} from "@/lib/community";
import { getCommunityLeaderboard } from "@/lib/community.functions";
import { cn } from "@/lib/utils";

const filters = [
  { value: "all", label: "Both" },
  { value: "ambassador", label: "Ambassadors" },
  { value: "contributor", label: "Contributors" },
] as const;

export const Route = createFileRoute("/leaderboard")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    filter: CommunityFilter;
    page: number;
    githubLink?: CommunityGithubLinkResult;
  } => ({
    filter: communityFilter.catch("all").parse(search.filter),
    page: leaderboardRequest.shape.page.catch(1).parse(search.page),
    githubLink: communityGithubLinkResult.parse(search.githubLink),
  }),
  head: () => ({
    meta: [{ title: "Community leaderboard | DSA Studio" }, { name: "robots", content: "noindex" }],
  }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const { filter, page, githubLink } = Route.useSearch();
  const { isAuthenticated, isLoading, user } = useAuth();
  const online = useOnline();
  const membership = useCommunityMembership();
  const board = useQuery({
    queryKey: ["community-leaderboard", user?.id, filter, page],
    queryFn: ({ signal }) =>
      getCommunityLeaderboard({
        data: { filter, page },
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      }),
    enabled: online && isAuthenticated && Boolean(membership.data?.referralCode),
    retry: false,
    refetchInterval: 60_000,
  });

  const pages = Math.max(1, Math.ceil((board.data?.total ?? 0) / leaderboardPageSize));
  const next = "/leaderboard?" + new URLSearchParams({ filter, page: String(page) });

  return (
    <AppShell title="Community leaderboard">
      <section className="mx-auto w-full max-w-5xl space-y-5 pb-10">
        <div className="rounded-2xl border border-border bg-card p-5 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl space-y-2">
              <Trophy aria-hidden="true" className="size-7 text-primary" />
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Community leaderboard
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
                Earn 10 points per merged pull request, 3 per issue closed as completed, and 5 per
                new member you refer. GitHub activity counts from the DSA Studio repository.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/apply" search={{ role: "ambassador" }}>
                Apply or view your badges
              </Link>
            </Button>
          </div>
        </div>

        {!online ? (
          <p role="status">You're offline. Reconnect to open the leaderboard.</p>
        ) : isLoading ? (
          <p role="status">Checking your Studio session…</p>
        ) : !isAuthenticated ? (
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="max-w-sm space-y-3">
              <h3 className="font-semibold">Already contributed?</h3>
              <p className="text-sm text-muted-foreground">
                Sign in with the GitHub account that earned your points to claim your contributor
                badge and see the rankings.
              </p>
              <CommunityGithubAccess next={next} linkResult={githubLink} />
            </div>
          </div>
        ) : membership.data === null || (membership.isError && !membership.data) ? (
          <div className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p role="alert">
              {membership.data === null
                ? "The community leaderboard is temporarily unavailable."
                : "We couldn't check your community membership."}
            </p>
            <Button
              variant="outline"
              onClick={() => void membership.refetch()}
              disabled={membership.isFetching}
            >
              {membership.isFetching ? "Checking…" : "Try again"}
            </Button>
          </div>
        ) : !membership.data ? (
          <p role="status">Checking your GitHub contributions…</p>
        ) : !membership.data.referralCode || board.data?.eligible === false ? (
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="max-w-sm space-y-3">
              <p className="text-sm">
                Join as an ambassador or contributor to see member rankings.
              </p>
              {!membership.data.verifiedGithubLogin && (
                <CommunityGithubAccess next={next} linkResult={githubLink} />
              )}
            </div>
          </div>
        ) : board.isError && !board.data ? (
          <div className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p role="alert">The leaderboard couldn’t load.</p>
            <Button variant="outline" onClick={() => void board.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            {board.data?.viewer && (
              <dl
                aria-label="Your program score"
                className="grid grid-cols-2 gap-4 rounded-xl border border-border bg-card p-4 sm:grid-cols-4 sm:p-5"
              >
                <div>
                  <dt className="text-xs text-muted-foreground">Your points</dt>
                  <dd className="text-xl font-semibold tabular-nums text-primary">
                    {board.data.viewer.points}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Your referrals</dt>
                  <dd className="text-xl font-semibold tabular-nums">
                    {board.data.viewer.referrals}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Your merged PRs</dt>
                  <dd className="text-xl font-semibold tabular-nums">
                    {board.data.viewer.mergedPrs}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Your completed issues</dt>
                  <dd className="text-xl font-semibold tabular-nums">
                    {board.data.viewer.completedIssues}
                  </dd>
                </div>
              </dl>
            )}
            <nav aria-label="Leaderboard role" className="flex flex-wrap gap-2">
              {filters.map(({ value, label }) => (
                <Button key={value} asChild variant={filter === value ? "default" : "outline"}>
                  <Link
                    to="/leaderboard"
                    search={{ filter: value, page: 1 }}
                    aria-current={filter === value ? "page" : undefined}
                  >
                    {label}
                  </Link>
                </Button>
              ))}
            </nav>

            {!board.data ? (
              <p role="status">Loading rankings…</p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
                  <span>
                    {board.data.total} {board.data.total === 1 ? "member" : "members"}
                  </span>
                  <span>
                    {board.data.syncedAt ? (
                      <>
                        GitHub synced{" "}
                        <time dateTime={board.data.syncedAt}>
                          {new Date(board.data.syncedAt).toLocaleString()}
                        </time>
                      </>
                    ) : (
                      "Waiting for the first GitHub sync"
                    )}
                  </span>
                </div>
                {board.data.entries.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
                    {page > pages
                      ? "There are no members on this page."
                      : "No members have joined in this role yet."}
                  </p>
                ) : (
                  <ol
                    aria-label="Member rankings"
                    start={(page - 1) * leaderboardPageSize + 1}
                    className="divide-y divide-border"
                  >
                    {board.data.entries.map((entry) => (
                      <li
                        key={entry.rank}
                        className={cn(
                          "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 p-4 sm:p-5 lg:grid-cols-[2.25rem_minmax(0,1fr)_auto_5rem]",
                          entry.isYou && "bg-primary/8",
                        )}
                      >
                        <span
                          aria-label={`Rank ${entry.rank}`}
                          className="font-mono text-sm font-semibold text-muted-foreground"
                        >
                          {entry.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <span className="break-all font-semibold">@{entry.githubLogin}</span>
                            {entry.isYou && (
                              <span className="text-xs text-muted-foreground">You</span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                            {entry.roles.map((role) => (
                              <span
                                key={role}
                                className="inline-flex items-center gap-1 text-xs text-primary"
                              >
                                <BadgeCheck aria-hidden="true" className="size-3.5" />
                                {communityRoleLabels[role]}
                              </span>
                            ))}
                          </div>
                        </div>
                        <dl className="col-start-2 col-span-2 row-start-2 flex flex-wrap gap-x-5 gap-y-2 text-sm lg:col-span-1 lg:col-start-3 lg:row-start-1">
                          <div className="flex items-baseline gap-1.5">
                            <dt className="order-2 text-muted-foreground">Merged PRs</dt>
                            <dd className="tabular-nums">{entry.mergedPrs}</dd>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <dt className="order-2 text-muted-foreground">Completed issues</dt>
                            <dd className="tabular-nums">{entry.completedIssues}</dd>
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <dt className="order-2 text-muted-foreground">Referrals</dt>
                            <dd className="tabular-nums">{entry.referrals}</dd>
                          </div>
                        </dl>
                        <p className="col-start-3 row-start-1 text-right lg:col-start-4">
                          <span className="font-semibold tabular-nums">{entry.points}</span>{" "}
                          <span className="text-xs text-muted-foreground">pts</span>
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
                {(pages > 1 || page > 1) && (
                  <nav
                    aria-label="Leaderboard pages"
                    className="flex flex-wrap items-center justify-center gap-3 border-t border-border px-4 py-3"
                  >
                    {page > 1 && (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          to="/leaderboard"
                          search={{ filter, page: Math.min(pages, page - 1) }}
                        >
                          <ChevronLeft aria-hidden="true" /> Previous
                        </Link>
                      </Button>
                    )}
                    <span className="text-sm text-muted-foreground">
                      Page {page} of {pages}
                    </span>
                    {page < pages && (
                      <Button asChild size="sm" variant="outline">
                        <Link to="/leaderboard" search={{ filter, page: page + 1 }}>
                          Next <ChevronRight aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </nav>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </AppShell>
  );
}
