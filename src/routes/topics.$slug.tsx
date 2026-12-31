import { useEffect, useMemo, useRef, useState } from "react";
import { ClientOnly, createFileRoute, notFound, useParams } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { LevelAccordion } from "@/components/LevelAccordion";
import { ProgressBar } from "@/components/ProgressBar";
import { EmptyState } from "@/components/EmptyState";
import { TopicVisualizations } from "@/components/visualizations/TopicVisualizations";
import { Button } from "@/components/ui/button";
import { ProblemFilters } from "@/components/ProblemFilters";
import { matchesProblemFilters, type ProblemFilterValues } from "@/lib/problem-filters";
import { getTopic, PROBLEM_MAP } from "@/data/problems";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { useGlobalSearch } from "@/lib/search-context";
import { TopicSkeleton } from "@/components/LoadingSkeletons";

function TopicPending() {
  const { slug } = useParams({ strict: false }) as { slug?: string };
  const title = slug ? (getTopic(slug)?.name ?? "Topic") : "Topic";
  return (
    <AppShell title={title}>
      <TopicSkeleton />
    </AppShell>
  );
}

export const Route = createFileRoute("/topics/$slug")({
  pendingComponent: TopicPending,
  loader: ({ params }) => {
    const topic = getTopic(params.slug);
    if (!topic) throw notFound();
    return { topic };
  },
  head: ({ loaderData }) => {
    const t = loaderData?.topic;
    const title = t ? `${t.name} — DSA Studio` : "Topic — DSA Studio";
    const desc = t?.description ?? "DSA practice topic.";
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
      ],
    };
  },
  // Skeleton until hydration so stored progress never flashes as 0 (#17).
  component: () => (
    <ClientOnly fallback={<TopicPending />}>
      <TopicPage />
    </ClientOnly>
  ),
});

function TopicPage() {
  const { topic } = Route.useLoaderData() as { topic: import("@/data/problems").Topic };
  const progress = useProgress();
  const { ready, failed, repository } = useProgressAccess();
  const progressFailed = !ready && Boolean(failed || repository?.getSnapshot().status === "error");
  const { query, setQuery } = useGlobalSearch();

  const [filters, setFilters] = useState<ProblemFilterValues>({});
  const { difficulty, platform, status } = filters;

  const allLevels = useMemo(
    () => topic.levels ?? topic.parts?.flatMap((p) => p.levels) ?? [],
    [topic],
  );

  const [openLevelId, setOpenLevelId] = useState<string | null>(() => {
    const first = allLevels[0];
    return first ? `${first.number}-${first.title}` : null;
  });

  // Reset to first level when navigating between topics
  useEffect(() => {
    const first = allLevels[0];
    setOpenLevelId(first ? `${first.number}-${first.title}` : null);
  }, [allLevels]);

  const { total, solved, pct } = useMemo(() => {
    const allIds = new Set<string>();
    allLevels.forEach((lvl) => lvl.problems.forEach((lp) => allIds.add(lp.id)));
    const tot = allIds.size;
    let sol = 0;
    allIds.forEach((id) => {
      if (progress[id]?.completed) sol++;
    });
    return {
      total: tot,
      solved: sol,
      pct: tot ? Math.round((sol / tot) * 100) : 0,
    };
  }, [allLevels, progress]);

  const filtersActive = Boolean(query.trim() || difficulty || status || platform);
  const waiting = Boolean(status && !ready);

  const filteredLevels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allLevels
      .map((lvl) => {
        const problems = lvl.problems.filter((lp) => {
          const pr = PROBLEM_MAP[lp.id];
          if (!pr) return false;
          if (
            q &&
            !pr.title.toLowerCase().includes(q) &&
            !lvl.title.toLowerCase().includes(q) &&
            !topic.name.toLowerCase().includes(q)
          )
            return false;
          return matchesProblemFilters(pr, progress[pr.id], filters);
        });
        return { ...lvl, problems };
      })
      .filter((lvl) => lvl.problems.length > 0);
  }, [allLevels, query, filters, progress, topic.name]);

  const filterKey = `${query}|${difficulty}|${status}|${platform}`;
  const prevFilterKeyRef = useRef(filterKey);

  // When filters or search criteria change, automatically open the first matching level.
  // When results change and invalidate a previously selected level, select the first match.
  // If the user explicitly closes the level (openLevelId === null), keep it closed!
  useEffect(() => {
    const filterChanged = prevFilterKeyRef.current !== filterKey;
    prevFilterKeyRef.current = filterKey;

    if (filtersActive && filteredLevels.length > 0) {
      const isCurrentInFiltered =
        openLevelId !== null &&
        filteredLevels.some((lvl) => `${lvl.number}-${lvl.title}` === openLevelId);

      if (filterChanged) {
        if (!isCurrentInFiltered) {
          setOpenLevelId(`${filteredLevels[0].number}-${filteredLevels[0].title}`);
        }
      } else if (openLevelId !== null && !isCurrentInFiltered) {
        setOpenLevelId(`${filteredLevels[0].number}-${filteredLevels[0].title}`);
      }
    }
  }, [filtersActive, filteredLevels, openLevelId, filterKey]);

  const clear = () => {
    setFilters({});
    setQuery("");
  };

  return (
    <AppShell title={topic.name}>
      <div className="mb-[clamp(0.75rem,2vh,1.5rem)] rounded-xl border border-border/60 bg-card px-4 sm:px-5 py-[clamp(0.75rem,2vh,1.35rem)] shadow-sm">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-fluid-2xl font-bold tracking-tight text-foreground break-words">
              {topic.name}
            </h2>
            <p className="mt-1 max-w-2xl text-fluid-sm text-muted-foreground">
              {topic.description}
            </p>
            {ready ? (
              <div className="mt-[clamp(0.5rem,1.4vh,1rem)] flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                <ProgressBar value={pct} className="w-full sm:max-w-[clamp(20rem,28vw,32rem)]" />
                <div className="text-fluid-xs font-medium text-muted-foreground shrink-0">
                  {solved} / {total} completed •{" "}
                  <span className="text-primary font-semibold">{pct}%</span>
                </div>
              </div>
            ) : progressFailed ? (
              <p
                role="alert"
                className="mt-[clamp(0.5rem,1.4vh,1rem)] text-fluid-xs font-medium text-destructive"
              >
                Progress temporarily unavailable.
              </p>
            ) : (
              <p
                role="status"
                className="mt-[clamp(0.5rem,1.4vh,1rem)] text-fluid-xs font-medium text-muted-foreground"
              >
                Loading progress…
              </p>
            )}
          </div>

          <TopicVisualizations topicSlug={topic.slug} />
        </div>
      </div>

      {/* Filters */}
      <div className="mb-[clamp(0.5rem,1.5vh,1rem)] flex flex-wrap items-center gap-2">
        <ProblemFilters
          filters={filters}
          onChange={(update) => setFilters((previous) => ({ ...previous, ...update }))}
        />
        {filtersActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clear}
            className="h-[var(--ctrl-md)] text-fluid-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            Clear filters
          </Button>
        )}
      </div>

      {waiting ? (
        progressFailed ? (
          <p
            role="alert"
            className="rounded-xl border border-border/70 bg-surface p-4 text-sm text-destructive"
          >
            Your progress is temporarily unavailable. Please retry progress synchronization.
          </p>
        ) : (
          <p
            role="status"
            className="rounded-xl border border-border/70 bg-surface p-4 text-sm text-muted-foreground"
          >
            Waiting for your progress to load…
          </p>
        )
      ) : filteredLevels.length === 0 ? (
        <EmptyState
          title="No problems match your filters."
          action={
            <Button variant="outline" size="sm" onClick={clear}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-[clamp(0.5rem,1.4vh,0.875rem)]">
          {filteredLevels.map((lvl) => {
            const levelId = `${lvl.number}-${lvl.title}`;
            return (
              <LevelAccordion
                key={`${topic.slug}-${levelId}`}
                level={lvl}
                isOpen={openLevelId === levelId}
                onToggle={() => setOpenLevelId((prev) => (prev === levelId ? null : levelId))}
              />
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
