import { useReviewDay } from "@/hooks/use-review-day";
import { isDue } from "@/lib/revision-schedule";
import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ListPageSkeleton } from "@/components/LoadingSkeletons";
import { ProblemTable, type ProblemTableRow } from "@/components/ProblemTable";
import { EmptyState } from "@/components/EmptyState";
import { ProblemFilters } from "@/components/ProblemFilters";
import {
  matchesProblemFilters,
  validateProblemFilters,
  type ProblemFilterValues,
} from "@/lib/problem-filters";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALL_PLACEMENTS, PROBLEM_MAP, TOPICS } from "@/data/problems";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { useGlobalSearch } from "@/lib/search-context";
import { getVisualizationForProblem } from "@/lib/visualizations/registry";

function validateRevisionSearch(
  search: Record<string, unknown>,
): ProblemFilterValues & { topic?: string } {
  const filters = validateProblemFilters(search, true);
  const topic = TOPICS.find(({ slug }) => slug === search.topic)?.slug;
  return topic ? { ...filters, topic } : filters;
}

export const Route = createFileRoute("/revision")({
  validateSearch: validateRevisionSearch,
  head: () => ({
    meta: [
      { title: "Revision — DSA Studio" },
      { name: "description", content: "Problems flagged for revision." },
      { property: "og:title", content: "Revision — DSA Studio" },
      { property: "og:description", content: "Problems flagged for revision." },
    ],
  }),
  component: () => (
    <ClientOnly
      fallback={
        <AppShell title="Revision">
          <ListPageSkeleton />
        </AppShell>
      }
    >
      <RevisionPage />
    </ClientOnly>
  ),
});

function RevisionPage() {
  const progress = useProgress();
  const today = useReviewDay();
  const { ready } = useProgressAccess();
  const { query, setQuery } = useGlobalSearch();
  const filters = Route.useSearch({ select: validateRevisionSearch, structuralSharing: true });
  const navigate = Route.useNavigate();
  const topic = filters.topic ?? "all";
  const updateFilters = (update: ProblemFilterValues & { topic?: string }) =>
    void navigate({ search: (previous) => ({ ...validateRevisionSearch(previous), ...update }) });
  const [view, setView] = useState("list");
  const q = query.trim().toLowerCase();
  const filtersActive = Boolean(
    q || filters.topic || filters.difficulty || filters.platform || filters.status,
  );

  const seenMatching = new Set<string>();
  const seenRevision = new Set<string>();
  const topics = new Map<string, string>();
  const rows: ProblemTableRow[] = [];
  const groups = new Map<string, { name: string; rows: ProblemTableRow[] }>();

  for (const pl of ALL_PLACEMENTS) {
    if (!isDue(progress[pl.problemId], today)) continue;
    const pr = PROBLEM_MAP[pl.problemId];
    if (!pr) continue;
    seenRevision.add(pl.problemId);
    topics.set(pl.topicSlug, pl.topicName);

    if (seenMatching.has(pl.problemId)) continue;
    if (topic !== "all" && pl.topicSlug !== topic) continue;
    if (!matchesProblemFilters(pr, progress[pr.id], filters)) continue;
    if (q && !pr.title.toLowerCase().includes(q) && !pl.topicName.toLowerCase().includes(q))
      continue;

    seenMatching.add(pl.problemId);
    const row = {
      problem: pr,
      pattern: `${pl.topicName} • ${pl.levelTitle}`,
      visualizationId: getVisualizationForProblem(pr.id)?.id,
    };
    rows.push(row);
    if (view === "topic") {
      const group = groups.get(pl.topicSlug) ?? { name: pl.topicName, rows: [] };
      group.rows.push(row);
      groups.set(pl.topicSlug, group);
    }
  }

  const totalRevisionCount = seenRevision.size;
  // Keep the selected option available if its last flagged problem is removed.
  if (topic !== "all" && !topics.has(topic)) {
    const placement = ALL_PLACEMENTS.find((entry) => entry.topicSlug === topic);
    if (placement) topics.set(topic, placement.topicName);
  }
  const controls = [
    {
      label: "Topic",
      value: topic,
      onChange: (value: string) => updateFilters({ topic: value === "all" ? undefined : value }),
      options: [["all", "All topics"], ...topics],
    },
    {
      label: "View",
      value: view,
      onChange: setView,
      options: [
        ["list", "List view"],
        ["topic", "Group by topic"],
      ],
    },
  ];

  const clearFilters = () => {
    setQuery("");
    void navigate({ search: {} });
  };

  if (!ready) {
    return (
      <AppShell title="Revision">
        <p className="p-4 text-sm text-muted-foreground">
          Your revision list is temporarily unavailable. Please retry progress synchronization.
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Revision">
      <div className="mb-[clamp(0.75rem,2vh,1.5rem)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 sm:px-5 py-[clamp(0.75rem,2vh,1.25rem)] shadow-sm backdrop-blur-md card-glass-line hover-lift-glow">
        <div>
          <h2 className="text-fluid-2xl font-bold tracking-tight text-foreground">Reviews due</h2>
          <p className="mt-1 text-fluid-sm text-muted-foreground">
            New reviews start tomorrow. Rate each problem after practice to schedule its next
            review.
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link to="/study" search={{ mode: "revision" }}>
            Start a revision session
          </Link>
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {controls.map(({ label, value, onChange, options }) => (
          <Select key={label} value={value} onValueChange={onChange}>
            <SelectTrigger
              aria-label={label}
              className="h-[var(--ctrl-md)] w-auto min-w-32 max-w-full gap-2 bg-surface text-fluid-xs"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-w-[calc(100vw-2rem)]">
              {options.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
        <ProblemFilters filters={filters} onChange={updateFilters} includeUnverified />
        {filtersActive && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            className="h-[var(--ctrl-md)] text-fluid-xs text-muted-foreground hover:text-foreground"
          >
            Clear filters
          </Button>
        )}
        <p role="status" className="basis-full text-fluid-xs text-muted-foreground">
          Showing {rows.length} of {totalRevisionCount} revision problems
        </p>
      </div>
      {rows.length === 0 ? (
        filtersActive ? (
          <EmptyState
            title="No revision problems match your filters"
            description="Try a different filter or search term."
          />
        ) : (
          <EmptyState
            title="No reviews due today"
            description="You're caught up with your revision list."
          />
        )
      ) : view === "topic" ? (
        <div className="space-y-5">
          {[...groups].map(([slug, group]) => (
            <section key={slug} aria-labelledby={`revision-topic-${slug}`}>
              <h3 id={`revision-topic-${slug}`} className="mb-2 text-fluid-sm font-semibold">
                {group.name} ({group.rows.length})
              </h3>
              <ProblemTable rows={group.rows} showNotes showRatings />
            </section>
          ))}
        </div>
      ) : (
        <ProblemTable rows={rows} showNotes showRatings />
      )}
    </AppShell>
  );
}
