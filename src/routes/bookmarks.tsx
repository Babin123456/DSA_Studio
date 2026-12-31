import { ClientOnly, createFileRoute } from "@tanstack/react-router";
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
import { ALL_PLACEMENTS, PROBLEM_MAP } from "@/data/problems";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { useGlobalSearch } from "@/lib/search-context";

export const Route = createFileRoute("/bookmarks")({
  validateSearch: validateProblemFilters,
  head: () => ({
    meta: [
      { title: "Bookmarks — DSA Studio" },
      { name: "description", content: "Bookmarked DSA problems." },
      { property: "og:title", content: "Bookmarks — DSA Studio" },
      { property: "og:description", content: "Bookmarked DSA problems." },
    ],
  }),
  component: () => (
    <ClientOnly
      fallback={
        <AppShell title="Bookmarks">
          <ListPageSkeleton />
        </AppShell>
      }
    >
      <BookmarksPage />
    </ClientOnly>
  ),
});

function BookmarksPage() {
  const progress = useProgress();
  const { ready } = useProgressAccess();
  const { query, setQuery } = useGlobalSearch();
  const q = query.trim().toLowerCase();
  // TanStack merges the validated values back into the raw URL search.
  const filters = Route.useSearch({ select: validateProblemFilters, structuralSharing: true });
  const navigate = Route.useNavigate();
  const filtersActive = Boolean(filters.difficulty || filters.platform || filters.status);
  const updateFilters = (update: ProblemFilterValues) =>
    void navigate({ search: (previous) => ({ ...validateProblemFilters(previous), ...update }) });
  const clearFilters = () => {
    setQuery("");
    void navigate({ search: {} });
  };

  const seenMatching = new Set<string>();
  const seenBookmarked = new Set<string>();
  const rows: ProblemTableRow[] = [];

  for (const pl of ALL_PLACEMENTS) {
    if (!progress[pl.problemId]?.bookmarked) continue;
    const pr = PROBLEM_MAP[pl.problemId];
    if (!pr) continue;
    seenBookmarked.add(pl.problemId);

    if (seenMatching.has(pl.problemId) || !matchesProblemFilters(pr, progress[pr.id], filters))
      continue;
    if (q && !pr.title.toLowerCase().includes(q) && !pl.topicName.toLowerCase().includes(q))
      continue;

    seenMatching.add(pl.problemId);
    rows.push({ problem: pr, pattern: `${pl.topicName} • ${pl.levelTitle}` });
  }

  const totalBookmarkedCount = seenBookmarked.size;

  if (!ready) {
    return (
      <AppShell title="Bookmarks">
        <p className="p-4 text-sm text-muted-foreground">
          Your bookmarks are temporarily unavailable. Please retry progress synchronization.
        </p>
      </AppShell>
    );
  }

  return (
    <AppShell title="Bookmarks">
      <div className="mb-[clamp(0.75rem,2vh,1.5rem)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-border/60 bg-card px-4 sm:px-5 py-[clamp(0.75rem,2vh,1.25rem)] shadow-sm">
        <div>
          <h2 className="text-fluid-2xl font-bold tracking-tight text-foreground">Bookmarks</h2>
          <p className="mt-1 text-fluid-sm text-muted-foreground">
            Save problems for quick access. Toggle the bookmark icon on any row.
          </p>
        </div>
        {q && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setQuery("")}
            className="self-start sm:self-auto h-[var(--ctrl-sm)] text-fluid-xs text-muted-foreground hover:text-foreground"
          >
            Clear search
          </Button>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ProblemFilters filters={filters} onChange={updateFilters} />
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        totalBookmarkedCount > 0 && (q || filtersActive) ? (
          <EmptyState
            title={
              filtersActive ? "No bookmarks match your filters" : "No bookmarks match your search"
            }
            description={
              filtersActive
                ? "Try a different filter or search term."
                : `No bookmarked problems match "${query}".`
            }
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                {filtersActive ? "Clear filters" : "Clear search"}
              </Button>
            }
          />
        ) : (
          <EmptyState
            title="No bookmarks yet"
            description="Star problems from any topic to keep them here for quick access."
          />
        )
      ) : (
        <ProblemTable rows={rows} />
      )}
    </AppShell>
  );
}
