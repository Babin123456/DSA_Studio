import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  GitPullRequest,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  CommunityAvatar,
  CommunityGithubLink,
  CommunityRoleBadge,
  CommunityScoreStats,
} from "@/components/CommunityRecognition";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useOnline } from "@/hooks/use-online";
import {
  communityFilter,
  leaderboardPageSize,
  leaderboardRequest,
  type CommunityFilter,
} from "@/lib/community";
import { getCommunityLeaderboard } from "@/lib/community.functions";
import { cn } from "@/lib/utils";

const filters = [
  { value: "all", label: "All members" },
  { value: "ambassador", label: "Ambassadors" },
  { value: "contributor", label: "Contributors" },
] as const;

export const Route = createFileRoute("/leaderboard")({
  validateSearch: (search: Record<string, unknown>): { filter: CommunityFilter; page: number } => ({
    filter: communityFilter.catch("all").parse(search.filter),
    page: leaderboardRequest.shape.page.catch(1).parse(search.page),
  }),
  head: () => ({ meta: [{ title: "Community leaderboard | DSA Studio" }] }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const { filter, page } = Route.useSearch();
  const { user } = useAuth();
  const online = useOnline();
  const board = useQuery({
    queryKey: ["community-leaderboard", user?.id, filter, page],
    queryFn: ({ signal }) =>
      getCommunityLeaderboard({
        data: { filter, page },
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      }),
    enabled: online,
    retry: false,
    refetchInterval: 60_000,
  });

  const viewerRowRef = useRef<HTMLLIElement | null>(null);
  const pendingViewerFocus = useRef<{
    fromFilter: typeof filter;
    fromPage: number;
    filter: typeof filter;
    page: number;
  } | null>(null);
  const [shouldFocusViewer, setShouldFocusViewer] = useState(false);

  useEffect(() => {
    const pending = pendingViewerFocus.current;

    if (!pending) return;

    const isOnDestination = pending.filter === filter && pending.page === page;
    const isOnStartingPage = pending.fromFilter === filter && pending.fromPage === page;

    if (!isOnDestination && !isOnStartingPage) {
      pendingViewerFocus.current = null;
      setShouldFocusViewer(false);
      return;
    }

    if (isOnDestination && !board.isFetching) {
      if (board.data?.entries.some((entry) => entry.isYou)) {
        viewerRowRef.current?.focus();
      }

      pendingViewerFocus.current = null;
      setShouldFocusViewer(false);
    }
  }, [shouldFocusViewer, board.data, board.isFetching, filter, page]);

  const pages = Math.max(1, Math.ceil((board.data?.total ?? 0) / leaderboardPageSize));
  return (
    <AppShell title="Community leaderboard">
      <section className="mx-auto w-full max-w-6xl space-y-4 pb-8">
        <header className="overflow-hidden rounded-3xl border border-border bg-linear-to-br from-primary/20 via-card to-card">
          <div className="flex flex-wrap items-end justify-between gap-4 p-5 sm:p-8">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-5xl">
                Community rankings
              </h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
                Follow the contributors building DSA Studio and the ambassadors bringing learners
                together.
              </p>
            </div>
            <Button asChild>
              <Link
                to="/apply"
                search={{ role: filter === "ambassador" ? "ambassador" : "contributor" }}
              >
                Apply or view badges <ArrowUpRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
          <dl
            aria-label="Points awarded per contribution"
            className="grid grid-cols-3 divide-x divide-border border-t border-border bg-background/45"
          >
            {[
              { label: "Merged PR", points: 10, Icon: GitPullRequest },
              { label: "Completed issue", points: 3, Icon: CircleCheck },
              { label: "New referral", points: 5, Icon: Users },
            ].map(({ label, points, Icon }) => (
              <div key={label} className="space-y-1 px-3 py-2.5 sm:px-8 sm:py-3">
                <dt className="flex items-center gap-1.5 text-xs leading-tight text-muted-foreground">
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" /> {label}
                </dt>
                <dd className="text-sm font-semibold tabular-nums">+{points} pts</dd>
              </div>
            ))}
          </dl>
        </header>

        {online && board.data?.viewer && (
          <section aria-label="Your contributions" className="space-y-2">
            <h2 className="text-sm font-semibold">Your contributions</h2>
            <CommunityScoreStats score={board.data.viewer} />
          </section>
        )}

        <section
          aria-label="Rankings"
          className="overflow-hidden rounded-2xl border border-border bg-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-3 sm:px-5">
            <nav aria-label="Leaderboard role" className="flex flex-wrap gap-1">
              {filters.map(({ value, label }) => (
                <Button
                  key={value}
                  asChild
                  size="sm"
                  variant={filter === value ? "default" : "ghost"}
                >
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
            {online && board.data?.viewerRank != null && (
              <Button asChild size="sm" variant="outline">
                <Link
                  onClick={(event) => {
                    if (
                      event.button !== 0 ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey ||
                      event.altKey
                    ) {
                      return;
                    }

                    const viewerRank = board.data?.viewerRank;

                    if (viewerRank == null) return;

                    pendingViewerFocus.current = {
                      fromFilter: filter,
                      fromPage: page,
                      filter,
                      page: Math.ceil(viewerRank / leaderboardPageSize),
                    };

                    setShouldFocusViewer(true);
                  }}
                  to="/leaderboard"
                  search={{
                    filter,
                    page: Math.ceil(board.data.viewerRank / leaderboardPageSize),
                  }}
                >
                  Find my rank
                </Link>
              </Button>
            )}
            {online && board.data && (
              <span className="text-xs text-muted-foreground">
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
            )}
          </div>
          {online && board.data?.viewer && board.data.viewerRank === null && (
            <p
              role="status"
              className="border-b border-border px-5 py-3 text-sm text-muted-foreground"
            >
              Your account isn't included in this role filter. The All members view may show your
              rank if you're eligible.
            </p>
          )}
          {!online ? (
            <p role="status" className="p-5 text-sm">
              You're offline. Reconnect to open the leaderboard.
            </p>
          ) : board.isError && !board.data ? (
            <div className="space-y-2 p-5">
              <p role="alert" className="text-sm">
                The leaderboard couldn’t load.
              </p>
              <Button variant="outline" size="sm" onClick={() => void board.refetch()}>
                Try again
              </Button>
            </div>
          ) : !board.data ? (
            <p role="status" className="p-5 text-sm text-muted-foreground">
              Loading rankings…
            </p>
          ) : (
            <>
              {board.isError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-warning/10 px-4 py-2.5 text-sm"
                >
                  <span>Rankings couldn’t refresh. Showing the last loaded leaderboard.</span>
                  <Button variant="outline" size="sm" onClick={() => void board.refetch()}>
                    Try again
                  </Button>
                </div>
              )}
              {board.data.entries.length === 0 ? (
                <p className="p-5 text-sm text-muted-foreground">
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
                      key={entry.githubId ?? entry.rank}
                      ref={entry.isYou ? viewerRowRef : undefined}
                      tabIndex={entry.isYou ? -1 : undefined}
                      className={cn(
                        "grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-3 py-3 sm:grid-cols-[2rem_minmax(0,1fr)_auto] sm:gap-x-3 sm:px-5 lg:grid-cols-[2rem_minmax(0,1fr)_auto_4rem]",
                        entry.isYou && "bg-primary/8",
                      )}
                    >
                      <span
                        aria-label={`Rank ${entry.rank}`}
                        className={cn(
                          "text-center font-mono text-sm font-semibold tabular-nums text-muted-foreground",
                          entry.rank <= 3 && "rounded-md bg-primary/12 py-1 text-primary",
                        )}
                      >
                        {entry.rank}
                      </span>
                      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                        <CommunityAvatar
                          githubId={entry.githubId}
                          login={entry.githubLogin}
                          className="size-8 shrink-0 sm:size-11"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold sm:text-base">
                            {entry.profileSlug ? (
                              <Link
                                to="/profile/$slug"
                                params={{ slug: entry.profileSlug }}
                                className="break-all hover:text-primary"
                              >
                                @{entry.githubLogin}
                              </Link>
                            ) : (
                              <CommunityGithubLink login={entry.githubLogin} />
                            )}
                            {entry.isYou && (
                              <span className="text-xs font-normal text-muted-foreground">You</span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {entry.roles.map((role) => (
                              <CommunityRoleBadge
                                key={role}
                                role={role}
                                githubId={entry.githubId}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                      <dl className="col-span-2 col-start-2 row-start-2 flex flex-wrap gap-x-3 gap-y-1 text-xs sm:gap-x-5 lg:col-span-1 lg:col-start-3 lg:row-start-1">
                        {[
                          { label: "Merged PRs", value: entry.mergedPrs },
                          { label: "Completed issues", value: entry.completedIssues },
                          { label: "Referrals", value: entry.referrals },
                        ].map(({ label, value }) => (
                          <div key={label} className="flex items-baseline gap-1">
                            <dt className="order-2 text-muted-foreground">{label}</dt>
                            <dd className="font-medium tabular-nums">{value}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="col-start-3 row-start-1 text-right lg:col-start-4">
                        <span className="font-semibold tabular-nums text-primary">
                          {entry.points}
                        </span>{" "}
                        <span className="text-xs text-muted-foreground">pts</span>
                      </p>
                    </li>
                  ))}
                </ol>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-sm text-muted-foreground">
                <span>
                  {board.data.total} {board.data.total === 1 ? "member" : "members"}
                </span>
                {(pages > 1 || page > 1) && (
                  <nav aria-label="Leaderboard pages" className="flex items-center gap-2">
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
                    <span className="text-xs">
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
            </>
          )}
        </section>
      </section>
    </AppShell>
  );
}
