import { useMemo } from "react";
import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ProgressBar } from "@/components/ProgressBar";
import { EmptyState } from "@/components/EmptyState";
import { ProblemFilters } from "@/components/ProblemFilters";
import {
  matchesProblemFilters,
  validateProblemFilters,
  type ProblemFilterValues,
} from "@/lib/problem-filters";
import { Button } from "@/components/ui/button";
import { PROBLEM_MAP, TOPICS } from "@/data/problems";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { useGlobalSearch } from "@/lib/search-context";
import { PracticeSkeleton } from "@/components/LoadingSkeletons";

function PracticePending() {
  return (
    <AppShell title="Practice">
      <PracticeSkeleton />
    </AppShell>
  );
}

export const Route = createFileRoute("/practice")({
  validateSearch: validateProblemFilters,
  pendingComponent: PracticePending,
  head: () => ({
    meta: [
      { title: "Practice — DSA Studio" },
      { name: "description", content: "Browse DSA topics and pick a track to practice." },
      { property: "og:title", content: "Practice — DSA Studio" },
      { property: "og:description", content: "Choose a topic to start practicing." },
    ],
  }),
  component: () => (
    <ClientOnly fallback={<PracticePending />}>
      <PracticePage />
    </ClientOnly>
  ),
});

function PracticePage() {
  const progress = useProgress();
  const { ready, failed, repository } = useProgressAccess();
  const progressFailed = !ready && Boolean(failed || repository?.getSnapshot().status === "error");
  const { query, setQuery } = useGlobalSearch();
  const q = query.trim().toLowerCase();
  // TanStack merges the validated values back into the raw URL search.
  const filters = Route.useSearch({ select: validateProblemFilters, structuralSharing: true });
  const navigate = Route.useNavigate();
  const filtersActive = Boolean(filters.difficulty || filters.platform || filters.status);
  const waiting = Boolean(filters.status && !ready);
  const updateFilters = (update: ProblemFilterValues) =>
    void navigate({ search: (previous) => ({ ...validateProblemFilters(previous), ...update }) });
  const clearFilters = () => {
    setQuery("");
    void navigate({ search: {} });
  };

  const filteredTopics = useMemo(() => {
    return TOPICS.flatMap((topic) => {
      if (
        q &&
        ![topic.name, topic.short, topic.description, topic.slug].some((text) =>
          text.toLowerCase().includes(q),
        )
      ) {
        return [];
      }

      const levels = [
        ...(topic.levels ?? []),
        ...(topic.parts?.flatMap((part) => part.levels) ?? []),
      ];
      const ids = [...new Set(levels.flatMap((level) => level.problems.map(({ id }) => id)))];
      const matching = filtersActive
        ? ids.filter((id) => {
            const problem = PROBLEM_MAP[id];
            return problem && matchesProblemFilters(problem, progress[id], filters);
          })
        : ids;

      return filtersActive && matching.length === 0 ? [] : [{ topic, matching }];
    });
  }, [q, filtersActive, filters, progress]);

  return (
    <AppShell title="Practice">
      <div className="mb-[clamp(0.75rem,2vh,1.5rem)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 sm:px-5 py-[clamp(0.75rem,2vh,1.25rem)] shadow-sm">
        <div>
          <h2 className="text-fluid-2xl font-bold tracking-tight text-foreground">Topics</h2>
          <p className="mt-1 text-fluid-sm text-muted-foreground">
            Structured practice tracks organized by pattern and level.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(q || filtersActive) && !waiting && (
            <p role="status" className="text-fluid-xs text-muted-foreground">
              Showing {filteredTopics.length} of {TOPICS.length} topics
            </p>
          )}
          <Button asChild variant="outline">
            <Link to="/problems" search={{}}>
              Browse all problems
            </Link>
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ProblemFilters filters={filters} onChange={updateFilters} />
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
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
      ) : filteredTopics.length === 0 ? (
        <EmptyState
          title={filtersActive ? "No topics match your filters" : "No topics match your search"}
          description={
            filtersActive
              ? "Try a different filter or search term."
              : `No topics found matching "${query}". Try adjusting your keywords.`
          }
          action={
            <Button variant="outline" size="sm" onClick={clearFilters}>
              {filtersActive ? "Clear filters" : "Clear search"}
            </Button>
          }
        />
      ) : (
        <div className="grid flex-1 auto-rows-fr gap-[clamp(0.75rem,1.6vh,1.25rem)] md:grid-cols-2 xl:grid-cols-3">
          {filteredTopics.map(({ topic: t, matching }) => {
            const tt = matching.length;
            const ts = matching.filter((id) => progress[id]?.completed).length;
            const tp = tt ? Math.round((ts / tt) * 100) : 0;
            return (
              <Link
                key={t.slug}
                to="/topics/$slug"
                params={{ slug: t.slug }}
                className="group relative flex flex-col justify-between rounded-xl border border-border/70 bg-surface p-4 sm:p-5 transition-all duration-250 ease-out hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-fluid-base font-semibold text-foreground transition-colors group-hover:text-primary">
                      {t.name}
                    </h3>
                    <p className="mt-1 text-fluid-xs text-muted-foreground">{t.short}</p>
                  </div>
                  <ArrowRight className="mt-1 h-[var(--icon-sm)] w-[var(--icon-sm)] shrink-0 text-muted-foreground transition-all duration-200 ease-out group-hover:text-primary group-hover:translate-x-1" />
                </div>
                <div className="mt-4">
                  {ready ? (
                    <>
                      <div className="mb-1.5 flex items-center justify-between text-fluid-xs text-muted-foreground">
                        <span>
                          {ts} / {tt} solved
                        </span>
                        <span>{tp}%</span>
                      </div>
                      <ProgressBar value={tp} />
                    </>
                  ) : (
                    <div className="flex items-center justify-between text-fluid-xs text-muted-foreground">
                      <span>{tt} problems</span>
                      <span>{progressFailed ? "Progress unavailable" : "Loading progress…"}</span>
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
