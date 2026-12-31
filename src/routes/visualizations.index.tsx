import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import {
  ArrowRight,
  Box,
  Brackets,
  GitCompareArrows,
  Layers3,
  Play,
  Search,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ARRAY_OPERATIONS_ID } from "@/lib/visualizations/array-operations";
import {
  clearResumableLesson,
  LESSON_RESUME_STORAGE_KEY,
  readResumableLesson,
  type ResolvedLessonResume,
} from "@/lib/visualizations/lesson-resume";
import { TOPICS } from "@/data/problems";
import { getVisualizationsForTopic, VISUALIZATIONS } from "@/lib/visualizations/registry";

export const Route = createFileRoute("/visualizations/")({
  validateSearch: (search): { q?: string; topic?: string } => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
    topic:
      typeof search.topic === "string" &&
      topicLessons.some(({ topic }) => topic.slug === search.topic)
        ? search.topic
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Visualization Lab | DSA Studio" },
      {
        name: "description",
        content: "Explore an interactive algorithm lesson for every DSA Studio topic.",
      },
    ],
  }),
  component: VisualizationsPage,
});

const topicLessons = TOPICS.map((topic) => ({
  topic,
  items: getVisualizationsForTopic(topic.slug),
})).filter(({ items }) => items.length > 0);

function VisualizationsPage() {
  const hydrated = useHydrated();
  const { q: query = "", topic = "" } = Route.useSearch();
  const navigate = Route.useNavigate();

  function updateFilters(q: string, slug: string, replace = false) {
    void navigate({
      search: { q: q || undefined, topic: slug || undefined },
      replace,
      resetScroll: false,
    });
  }

  const [resumed, setResumed] = useState<ResolvedLessonResume | null>(null);

  useEffect(() => {
    const syncResumed = () => setResumed(readResumableLesson());
    syncResumed();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LESSON_RESUME_STORAGE_KEY || event.key === null) {
        syncResumed();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", syncResumed);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", syncResumed);
    };
  }, []);
  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    return topicLessons.flatMap(({ topic: group, items }) => {
      if (topic && group.slug !== topic) return [];
      const matching = items.filter(
        (item) =>
          !term ||
          [item.name, item.description, group.name].some((text) =>
            text.toLowerCase().includes(term),
          ),
      );
      return matching.length ? [{ topic: group, items: matching }] : [];
    });
  }, [query, topic]);
  const resultCount = results.reduce((total, { items }) => total + items.length, 0);

  return (
    <AppShell title="Visualization Lab">
      <div className="mx-auto w-full max-w-7xl space-y-5 pb-8">
        <header className="workspace-panel grid items-center gap-5 overflow-hidden p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
          <div>
            <h2 className="text-fluid-2xl font-semibold tracking-tight">Visualization Lab</h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
              Explore algorithms step by step. Try your own input and inspect the same state in 2D
              or 3D.
            </p>
            <p className="mt-3 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <Box aria-hidden="true" className="size-4 text-primary" />
              {VISUALIZATIONS.length} lessons across {topicLessons.length} topics
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link to="/visualizations/custom">
                  <Layers3 aria-hidden="true" /> Create a custom visualization
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to="/visualizations/compare">
                  <GitCompareArrows aria-hidden="true" /> Compare sorting
                </Link>
              </Button>
            </div>
          </div>
          <Link
            to="/visualizations/$id"
            params={{ id: ARRAY_OPERATIONS_ID }}
            className="group grid min-w-0 gap-3 rounded-xl border bg-surface-muted p-3 outline-offset-4 transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-ring sm:p-4"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Brackets aria-hidden="true" className="size-4 text-primary" />
              Array Operations
              <ArrowRight
                aria-hidden="true"
                className="ml-auto size-4 text-primary motion-safe:transition-transform group-hover:translate-x-0.5"
              />
            </span>
            <span aria-hidden="true" className="grid grid-cols-5 gap-1.5">
              {[4, 5, 7, -2, 9].map((value, index) => (
                <span
                  key={index}
                  className="grid min-w-0 justify-items-center gap-1 font-mono text-xs"
                >
                  <span
                    className={
                      "grid h-8 w-full place-items-center rounded-md border px-2 font-bold sm:min-w-10 " +
                      (index === 1 ? "lab-focus-cell" : "border-border/70 bg-surface-muted")
                    }
                  >
                    {value}
                  </span>
                  <span className="text-[10px] text-muted-foreground">{index}</span>
                </span>
              ))}
            </span>
            <span className="text-xs text-muted-foreground">Insert, delete, search, and more</span>
          </Link>
        </header>

        {resumed && (
          <section
            aria-label="Resume last lesson"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3 shadow-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Resume lesson
              </p>
              <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-semibold text-foreground">
                <span>{resumed.definition.name}</span>
                <span className="text-xs font-normal text-muted-foreground tabular-nums">
                  Step {resumed.step} of {resumed.totalSteps}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm">
                <Link
                  to="/visualizations/$id"
                  params={{ id: resumed.definition.id }}
                  search={{ step: resumed.step }}
                >
                  <Play aria-hidden="true" />
                  Resume
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label="Dismiss resume lesson"
                onClick={() => {
                  clearResumableLesson();
                  setResumed(null);
                }}
              >
                <X aria-hidden="true" />
                Dismiss
              </Button>
            </div>
          </section>
        )}

        <div className="grid gap-3 rounded-xl border border-border/70 bg-card p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Find a visualization
            <span className="relative block">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                disabled={!hydrated}
                value={query}
                onChange={(event) => updateFilters(event.target.value, topic, true)}
                placeholder="Search by algorithm or topic"
                className="h-11 bg-background pl-9 text-base sm:text-sm"
              />
            </span>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Topic
            <select
              disabled={!hydrated}
              value={topic}
              onChange={(event) => updateFilters(query, event.target.value)}
              className="h-11 min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">All topics</option>
              {topicLessons.map(({ topic }) => (
                <option key={topic.slug} value={topic.slug}>
                  {topic.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm text-muted-foreground">
            {resultCount} {resultCount === 1 ? "lesson" : "lessons"}
          </p>
          {(query || topic) && (
            <Button
              type="button"
              disabled={!hydrated}
              size="sm"
              variant="outline"
              onClick={() => updateFilters("", "")}
            >
              Clear filters
            </Button>
          )}
        </div>
        {results.length === 0 && (
          <EmptyState
            title="No matching visualizations"
            description="Try another search or choose All topics."
          />
        )}
        <ul
          aria-label="Visualization lessons"
          className="grid gap-2 sm:grid-cols-2 2xl:grid-cols-3"
        >
          {results.flatMap(({ topic, items }) =>
            items.map((item) => (
              <li key={item.id} className="min-w-0">
                <Link
                  to="/visualizations/$id"
                  params={{ id: item.id }}
                  className="group grid h-full min-h-24 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border/70 bg-card px-4 py-3.5 outline-offset-2 transition-colors hover:border-primary/60 hover:bg-surface-muted/55 focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-primary">{topic.name}</p>
                    <h3 className="mt-0.5 text-sm font-semibold group-hover:text-primary">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                  <ArrowRight
                    aria-hidden="true"
                    className="size-4 text-primary motion-safe:transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            )),
          )}
        </ul>
      </div>
    </AppShell>
  );
}
