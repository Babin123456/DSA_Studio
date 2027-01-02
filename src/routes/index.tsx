import { useReviewDay } from "@/hooks/use-review-day";
import { isDue } from "@/lib/revision-schedule";
import { useMemo, useState } from "react";
import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ClipboardList,
  ListTodo,
  RotateCcw,
  LibraryBig,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProgressBar } from "@/components/ProgressBar";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { PlatformBadge } from "@/components/PlatformBadge";
import { ALL_PLACEMENTS, PROBLEM_MAP, TOPICS, UNIQUE_PROBLEM_IDS } from "@/data/problems";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { useGlobalSearch } from "@/lib/search-context";
import { WeeklyPracticeGoal } from "@/components/WeeklyPracticeGoal";
import { DashboardSkeleton } from "@/components/LoadingSkeletons";

function DashboardPending() {
  return (
    <AppShell title="Dashboard">
      <DashboardSkeleton />
    </AppShell>
  );
}

export const Route = createFileRoute("/")({
  pendingComponent: DashboardPending,
  head: () => ({
    meta: [
      { title: "DSA Studio — Practice Tracker" },
      {
        name: "description",
        content:
          "A clean workspace for structured DSA practice with per-topic progress and revision.",
      },
      { property: "og:title", content: "DSA Studio — Practice Tracker" },
      {
        property: "og:description",
        content:
          "A clean workspace for structured DSA practice with per-topic progress and revision.",
      },
    ],
  }),
  // Progress lives in localStorage, which the server can't read. Show the
  // skeleton until hydration so the first paint never shows 0 progress (#17).
  component: () => (
    <ClientOnly fallback={<DashboardPending />}>
      <Dashboard />
    </ClientOnly>
  ),
});

function Dashboard() {
  const progress = useProgress();
  const { ready, failed, repository } = useProgressAccess();
  const progressFailed = !ready && Boolean(failed || repository?.getSnapshot().status === "error");
  const today = useReviewDay();
  const { query, setQuery } = useGlobalSearch();
  const [showAllProblems, setShowAllProblems] = useState(false);
  const q = query.trim().toLowerCase();

  const total = UNIQUE_PROBLEM_IDS.length;
  const solvedIds = UNIQUE_PROBLEM_IDS.filter((id) => progress[id]?.completed);
  const solved = solvedIds.length;
  const remaining = total - solved;
  const pct = total ? Math.round((solved / total) * 100) : 0;

  const byDifficulty = (d: "Easy" | "Medium" | "Hard") => {
    const tot = UNIQUE_PROBLEM_IDS.filter((id) => PROBLEM_MAP[id].difficulty === d).length;
    const sol = solvedIds.filter((id) => PROBLEM_MAP[id].difficulty === d).length;
    return { total: tot, solved: sol, pct: tot ? Math.round((sol / tot) * 100) : 0 };
  };
  const easy = byDifficulty("Easy");
  const medium = byDifficulty("Medium");
  const hard = byDifficulty("Hard");

  // Count only problems that still exist in the catalog, so this matches
  // the Revision page (storage may hold IDs that were since removed).
  const revisionCount = UNIQUE_PROBLEM_IDS.filter((id) => isDue(progress[id], today)).length;

  // Next unsolved problem (Continue Practicing)
  const nextPlacement = ALL_PLACEMENTS.find((pl) => !progress[pl.problemId]?.completed);
  const nextProblem = nextPlacement && PROBLEM_MAP[nextPlacement.problemId];

  // Recently practiced
  const recent = Object.entries(progress)
    .filter(([, e]) => e.completedAt)
    .sort((a, b) => new Date(b[1].completedAt!).getTime() - new Date(a[1].completedAt!).getTime())
    .slice(0, 5);

  const searchResults = useMemo(() => {
    if (!q) return { topics: [], problems: [] };

    const topics = TOPICS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.short.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q),
    );

    const seen = new Set<string>();
    const problems: Array<{
      placement: (typeof ALL_PLACEMENTS)[0];
      problem: (typeof PROBLEM_MAP)[string];
    }> = [];

    for (const pl of ALL_PLACEMENTS) {
      if (seen.has(pl.problemId)) continue;
      const pr = PROBLEM_MAP[pl.problemId];
      if (!pr) continue;
      if (
        pr.title.toLowerCase().includes(q) ||
        pl.topicName.toLowerCase().includes(q) ||
        pl.levelTitle.toLowerCase().includes(q)
      ) {
        seen.add(pl.problemId);
        problems.push({ placement: pl, problem: pr });
      }
    }

    return { topics, problems };
  }, [q]);

  return (
    <AppShell title="Dashboard">
      {q ? (
        <div className="space-y-[clamp(0.75rem,2vh,1.5rem)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-fluid-2xl font-semibold tracking-tight text-foreground">
                Search Results
              </h2>
              <p className="mt-1 text-fluid-sm text-muted-foreground">
                Showing matches for <span className="font-semibold text-foreground">"{query}"</span>
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQuery("")}
              className="h-[var(--ctrl-sm)] text-fluid-xs"
            >
              Clear search
            </Button>
          </div>

          {searchResults.topics.length === 0 && searchResults.problems.length === 0 ? (
            <EmptyState
              title="No matches found"
              description={`No topics or problems match "${query}". Try searching for another topic or pattern.`}
              action={
                <Button variant="outline" size="sm" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <div className="space-y-[clamp(0.75rem,2vh,1.5rem)]">
              {searchResults.topics.length > 0 && (
                <div>
                  <h3 className="mb-3 text-fluid-sm font-semibold text-foreground">
                    Topics ({searchResults.topics.length})
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {searchResults.topics.map((t) => (
                      <Link
                        key={t.slug}
                        to="/topics/$slug"
                        params={{ slug: t.slug }}
                        className="group rounded-xl border border-border/70 bg-surface p-4 transition-all duration-250 ease-out hover:border-primary/50"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-fluid-base font-semibold text-foreground transition-colors group-hover:text-primary">
                              {t.name}
                            </div>
                            <div className="mt-1 line-clamp-2 text-fluid-xs text-muted-foreground">
                              {t.short}
                            </div>
                          </div>
                          <ArrowRight className="mt-0.5 h-[var(--icon-sm)] w-[var(--icon-sm)] shrink-0 text-muted-foreground transition-all duration-200 ease-out group-hover:text-primary group-hover:translate-x-1" />
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {searchResults.problems.length > 0 && (
                <div>
                  <h3 className="mb-3 text-fluid-sm font-semibold text-foreground">
                    Problems ({searchResults.problems.length})
                  </h3>
                  <div className="divide-y rounded-lg border border-border/70 bg-surface shadow-xs backdrop-blur-md">
                    {(showAllProblems
                      ? searchResults.problems
                      : searchResults.problems.slice(0, 10)
                    ).map(({ placement, problem }) => (
                      <Link
                        key={`${placement.topicSlug}-${problem.id}`}
                        to="/topics/$slug"
                        params={{ slug: placement.topicSlug }}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 p-3 text-fluid-sm transition-colors hover:bg-hover first:rounded-t-lg last:rounded-b-lg"
                      >
                        <div className="min-w-0">
                          <div className="break-words sm:truncate font-medium text-foreground transition-colors hover:text-primary">
                            {problem.title}
                          </div>
                          <div className="mt-0.5 text-fluid-xs text-muted-foreground">
                            {placement.topicName} • {placement.levelTitle}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
                          <DifficultyBadge difficulty={problem.difficulty} />
                          <PlatformBadge platform={problem.platform} />
                        </div>
                      </Link>
                    ))}
                  </div>
                  {searchResults.problems.length > 10 && (
                    <div className="mt-3 text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShowAllProblems((prev) => !prev)}
                        className="text-xs text-muted-foreground hover:text-foreground"
                      >
                        {showAllProblems
                          ? "Show fewer"
                          : `Show all ${searchResults.problems.length} matching problems`}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 flex-col gap-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="workspace-panel dashboard-hero relative isolate flex flex-col justify-center gap-5 overflow-hidden p-5 sm:p-7 @min-[60rem]:pe-48">
              <div>
                <h2 className="max-w-[24ch] text-3xl leading-[1.08] font-semibold tracking-[-0.04em] sm:text-[clamp(2rem,3.15vw,2.75rem)]">
                  What will you practice today?
                </h2>
                <p className="mt-3 max-w-[47ch] text-sm leading-relaxed text-muted-foreground">
                  Build a short study session or find a problem by topic, difficulty, and platform.
                </p>
              </div>
              <div className="workspace-hero-graphic hidden @min-[60rem]:block" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild className="dashboard-start min-h-10">
                  <Link to="/study">
                    <ClipboardList aria-hidden="true" /> Study sessions
                  </Link>
                </Button>
                <Button asChild variant="outline" className="dashboard-browse min-h-10">
                  <Link to="/problems" search={{}}>
                    <LibraryBig aria-hidden="true" /> Browse problems
                  </Link>
                </Button>
              </div>
            </section>
            <WeeklyPracticeGoal />
          </div>

          {ready ? (
            <>
              {/* Overall progress */}
              <div className="dashboard-panel dashboard-progress md:flex-[1] flex flex-col justify-center rounded-xl border border-border/70 bg-surface px-4 sm:px-5 py-[clamp(0.75rem,1.8vh,1.5rem)]">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="text-fluid-xs font-medium uppercase tracking-wide text-muted-foreground">
                      DSA Progress
                    </div>
                    <div className="mt-1 text-fluid-xl font-semibold text-foreground">
                      {solved}{" "}
                      <span className="text-fluid-base font-normal text-muted-foreground">
                        / {total} problems
                      </span>
                    </div>
                  </div>
                  <div className="dashboard-progress-percent text-fluid-sm font-medium text-primary">
                    {pct}%
                  </div>
                </div>
                <ProgressBar
                  value={pct}
                  className="mt-[clamp(0.5rem,1.2vh,0.875rem)] h-[clamp(0.5rem,calc(0.35rem+0.15vw+0.4vh),0.8rem)]"
                />
              </div>

              {/* Stat cards */}
              <div className="md:flex-[1.15] grid grid-cols-2 gap-[clamp(0.625rem,1.4vh,1rem)] md:grid-cols-4">
                <StatCard
                  label="Total"
                  tone="library"
                  value={total}
                  icon={<ListTodo className="h-[var(--icon-sm)] w-[var(--icon-sm)]" />}
                />
                <StatCard
                  label="Solved"
                  tone="solved"
                  value={solved}
                  icon={
                    <CheckCircle2 className="h-[var(--icon-sm)] w-[var(--icon-sm)] text-success" />
                  }
                />
                <StatCard
                  label="Remaining"
                  tone="remaining"
                  value={remaining}
                  icon={<BookOpenCheck className="h-[var(--icon-sm)] w-[var(--icon-sm)]" />}
                />
                <StatCard
                  label="Reviews due"
                  tone="review"
                  value={revisionCount}
                  icon={
                    <RotateCcw className="h-[var(--icon-sm)] w-[var(--icon-sm)] text-warning" />
                  }
                />
              </div>

              {/* Difficulty split */}
              <div className="md:flex-[1.15] grid grid-cols-1 gap-[clamp(0.625rem,1.4vh,1rem)] sm:grid-cols-3">
                <DiffProgress label="Easy" tone="easy" {...easy} />
                <DiffProgress label="Medium" tone="medium" {...medium} />
                <DiffProgress label="Hard" tone="hard" {...hard} />
              </div>

              <div className="md:flex-[1.85] grid gap-[clamp(0.75rem,1.8vh,1.25rem)] lg:grid-cols-3">
                {/* Continue practicing */}
                <div className="lg:col-span-2 h-full rounded-xl border border-border/70 bg-surface px-4 sm:px-5 py-[clamp(0.875rem,2vh,1.5rem)] flex flex-col gap-[clamp(0.625rem,1.5vh,1rem)]">
                  <div className="flex items-center justify-between shrink-0">
                    <h3 className="text-fluid-sm font-semibold text-foreground">
                      Continue Practicing
                    </h3>
                    <span className="text-fluid-xs text-muted-foreground">
                      Next unsolved problem
                    </span>
                  </div>
                  {nextProblem && nextPlacement ? (
                    <div className="flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border/70 bg-surface-muted/60 px-4 sm:px-5 py-[clamp(0.875rem,2vh,1.5rem)] backdrop-blur-sm transition-all duration-200 hover:border-primary/40 hover:shadow-xs">
                      <div className="min-w-0">
                        <div className="text-fluid-xs text-muted-foreground">
                          {nextPlacement.topicName} • Level {nextPlacement.levelNumber}
                        </div>
                        <div className="mt-1 break-words sm:truncate text-fluid-lg font-semibold text-foreground">
                          {nextProblem.title}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-fluid-xs text-muted-foreground">
                          {!["Easy", "Medium", "Hard"].includes(nextPlacement.levelTitle) && (
                            <span>{nextPlacement.levelTitle}</span>
                          )}
                          <DifficultyBadge difficulty={nextProblem.difficulty} />
                        </div>
                      </div>
                      <Link
                        to="/problems"
                        search={{ problem: nextProblem.id }}
                        className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-md bg-primary px-[clamp(0.75rem,calc(0.5rem+0.35vw+0.3vh),1.35rem)] py-[clamp(0.4rem,calc(0.25rem+0.2vw+0.25vh),0.7rem)] text-fluid-xs font-medium text-primary-foreground hover:bg-primary/90 active:scale-95 transition-all"
                      >
                        Continue
                        <ArrowRight className="h-[var(--icon-xs)] w-[var(--icon-xs)]" />
                      </Link>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-border/60 bg-surface-muted/35 p-4 text-center text-fluid-sm text-muted-foreground">
                      🎉 All problems completed. Excellent work.
                    </div>
                  )}
                </div>

                {/* Recently practiced */}
                <div className="h-full rounded-xl border border-border/70 bg-surface px-4 sm:px-5 py-[clamp(0.875rem,2vh,1.5rem)] flex flex-col gap-[clamp(0.625rem,1.5vh,1rem)]">
                  <h3 className="text-fluid-sm font-semibold text-foreground shrink-0">
                    Recently Practiced
                  </h3>
                  {recent.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center rounded-lg border border-dashed border-border/60 bg-surface-muted/35 p-4 text-center text-fluid-sm text-muted-foreground">
                      Nothing yet — check off your first problem to see it here.
                    </div>
                  ) : (
                    <ul className="flex-1 flex flex-col justify-center space-y-[clamp(0.375rem,1vh,0.75rem)]">
                      {recent.map(([id, e]) => {
                        const pr = PROBLEM_MAP[id];
                        if (!pr) return null;
                        return (
                          <li
                            key={id}
                            className="flex items-center justify-between gap-2 text-fluid-sm"
                          >
                            <a
                              href={pr.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-w-0 truncate text-foreground hover:text-primary"
                            >
                              {pr.title}
                            </a>
                            <span className="shrink-0 text-fluid-2xs text-muted-foreground">
                              {new Date(e.completedAt!).toLocaleDateString()}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </>
          ) : progressFailed ? (
            <section
              role="alert"
              className="rounded-xl border border-border/70 bg-surface px-4 py-6 text-sm text-destructive shadow-xs backdrop-blur-md sm:px-5"
            >
              Your progress is temporarily unavailable. Please retry progress synchronization.
            </section>
          ) : (
            <section
              role="status"
              className="rounded-xl border border-border/70 bg-surface px-4 py-6 text-sm text-muted-foreground shadow-xs backdrop-blur-md sm:px-5"
            >
              Waiting for your progress to load…
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}

function StatCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone?: "library" | "solved" | "remaining" | "review";
}) {
  return (
    <div
      data-tone={tone}
      className="dashboard-stat h-full rounded-xl border border-border/70 bg-surface px-3 sm:px-4 py-[clamp(0.75rem,1.8vh,1.35rem)] min-h-[clamp(74px,11vh,110px)] flex flex-col justify-between"
    >
      <div className="flex items-center justify-between text-fluid-xs font-medium text-muted-foreground">
        <span className="truncate pr-1">{label}</span>
        <span className="dashboard-stat-icon shrink-0">{icon}</span>
      </div>
      <div className="dashboard-stat-value mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {value}
      </div>
    </div>
  );
}

function DiffProgress({
  label,
  tone,
  solved,
  total,
  pct,
}: {
  label: string;
  tone: "easy" | "medium" | "hard";
  solved: number;
  total: number;
  pct: number;
}) {
  const toneMap = {
    easy: "text-easy-foreground bg-easy-bg",
    medium: "text-medium-foreground bg-medium-bg",
    hard: "text-hard-foreground bg-hard-bg",
  } as const;
  return (
    <div
      data-tone={tone}
      className="dashboard-difficulty h-full min-h-[clamp(7rem,15vh,9rem)] rounded-xl border border-border/70 bg-surface px-4 py-[clamp(0.875rem,1.8vh,1.35rem)] sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="truncate text-fluid-sm font-semibold text-foreground">{label}</span>
        <span
          className={`shrink-0 rounded-md px-2 py-1 text-fluid-xs font-semibold ${toneMap[tone]}`}
        >
          {pct}%
        </span>
      </div>
      <div className="mt-[clamp(0.625rem,1.2vh,0.875rem)] flex items-baseline justify-between gap-2">
        <div className="text-fluid-xl font-semibold text-foreground">
          {solved}{" "}
          <span className="text-fluid-sm font-normal text-muted-foreground">/ {total}</span>
        </div>
        <span className="text-fluid-xs text-muted-foreground">solved</span>
      </div>
      <ProgressBar
        label={`${label} difficulty progress`}
        value={pct}
        className="mt-[clamp(0.625rem,1.2vh,0.875rem)] h-[clamp(0.5rem,calc(0.35rem+0.15vw+0.4vh),0.8rem)]"
      />
    </div>
  );
}
