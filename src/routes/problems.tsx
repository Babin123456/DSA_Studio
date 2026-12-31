import { useMemo, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Search, Shuffle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/EmptyState";
import { ProblemTable } from "@/components/ProblemTable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TOPICS, getProblem } from "@/data/problems";
import {
  findLibraryProblems,
  LIBRARY_DIFFICULTIES,
  LIBRARY_PAGE_SIZE,
  LIBRARY_PLATFORMS,
  type LibrarySearch,
  validateLibrarySearch,
} from "@/lib/problem-library";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import { getVisualizationForProblem } from "@/lib/visualizations/registry";

export const Route = createFileRoute("/problems")({
  validateSearch: validateLibrarySearch,
  head: () => ({
    meta: [
      { title: "Problem Library | DSA Studio" },
      { name: "description", content: "Search and filter the full DSA practice catalog." },
    ],
  }),
  component: ProblemLibraryPage,
});

const topicOptions = TOPICS.map(({ slug, name }) => [slug, name] as const);

function ProblemLibraryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const progress = useProgress();
  const { ready } = useProgressAccess();
  const waiting = Boolean(search.status && !search.problem && !ready);
  const searchProgress = search.status && !search.problem ? progress : undefined;
  const matches = useMemo(
    () =>
      waiting
        ? []
        : findLibraryProblems(
            search.problem ? { problem: search.problem } : search,
            searchProgress,
          ),
    [search, searchProgress, waiting],
  );
  const pageCount = Math.max(1, Math.ceil(matches.length / LIBRARY_PAGE_SIZE));
  const page = Math.min(search.page ?? 1, pageCount);
  const start = (page - 1) * LIBRARY_PAGE_SIZE;
  const rows = matches.slice(start, start + LIBRARY_PAGE_SIZE).map(({ problem, placement }) => ({
    problem,
    pattern: placement.topicName + " · " + placement.levelTitle,
    visualizationId: getVisualizationForProblem(problem.id)?.id,
  }));
  const hasFilters = Boolean(
    search.q || search.topic || search.difficulty || search.platform || search.status,
  );
  const canPick =
    ready && !search.problem && matches.some(({ problem }) => !progress[problem.id]?.completed);
  const selectedProblem = search.problem ? getProblem(search.problem) : undefined;

  // The single picked row always renders on page one. Only progress filters
  // can change the size of the original result set while the pick is open.
  const returnPage = useMemo(() => {
    if (!search.problem || !search.page || !search.status || !ready) return search.page;
    const results = findLibraryProblems({ ...search, problem: undefined }, progress);
    const lastPage = Math.ceil(results.length / LIBRARY_PAGE_SIZE);
    return lastPage > 1 ? Math.min(search.page, lastPage) : undefined;
  }, [search, progress, ready]);

  function update(changes: Partial<LibrarySearch>) {
    void navigate({
      search: (previous) => ({ ...previous, ...changes, page: undefined, problem: undefined }),
      resetScroll: false,
    });
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    update({ q: query || undefined });
  }

  function pickProblem() {
    const pool = matches.filter(({ problem }) => !progress[problem.id]?.completed);
    if (!pool.length) return;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    void navigate({
      search: { ...search, problem: picked.problem.id, page: page > 1 ? page : undefined },
      resetScroll: false,
    });
  }

  return (
    <AppShell title="Problems">
      <div className="mx-auto w-full max-w-6xl space-y-4 pb-6">
        <section className="workspace-panel overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b px-4 py-5 sm:px-6 sm:py-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Problem Library</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Find practice problems by topic, difficulty, platform, or progress.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/practice">Browse topic tracks</Link>
            </Button>
          </div>

          <div className="space-y-4 p-4 sm:p-6">
            <form
              className="flex items-center gap-2"
              onSubmit={submitSearch}
              role="search"
              aria-label="Problem library"
            >
              <div className="relative min-w-0 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  key={search.q ?? ""}
                  name="q"
                  type="search"
                  aria-label="Search the problem library"
                  placeholder="Name or pattern"
                  defaultValue={search.q}
                  maxLength={100}
                  className="h-11 bg-background pl-9 text-base sm:text-sm"
                />
              </div>
              <Button type="submit" className="h-11">
                Search
              </Button>
            </form>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <LibrarySelect
                label="Topic"
                value={search.topic}
                empty="All topics"
                options={topicOptions}
                onChange={(topic) => update({ topic })}
              />
              <LibrarySelect
                label="Difficulty"
                value={search.difficulty}
                empty="All difficulties"
                options={LIBRARY_DIFFICULTIES.map((value) => [value, value])}
                onChange={(difficulty) => update({ difficulty })}
              />
              <LibrarySelect
                label="Platform"
                value={search.platform}
                empty="All platforms"
                options={LIBRARY_PLATFORMS.map((value) => [value, value])}
                onChange={(platform) => update({ platform })}
              />
              <LibrarySelect
                label="Status"
                value={search.status}
                empty="Any status"
                options={[
                  ["unsolved", "Unsolved"],
                  ["solved", "Solved"],
                  ["revision", "Needs revision"],
                  ["bookmarked", "Bookmarked"],
                ]}
                onChange={(status) => update({ status })}
              />
              <LibrarySelect
                label="Sort"
                value={search.sort}
                empty="Track order"
                options={[
                  ["title", "Title A–Z"],
                  ["difficulty", "Difficulty"],
                ]}
                onChange={(sort) => update({ sort })}
              />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            {selectedProblem && (
              <h3 className="text-base font-semibold">{selectedProblem.title}</h3>
            )}
            <p role="status" className="text-sm text-muted-foreground">
              {waiting
                ? "Waiting for progress to load…"
                : matches.length
                  ? `Showing ${start + 1}–${start + rows.length} of ${matches.length} problems`
                  : "0 problems found"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedProblem && (
              <Button asChild variant="outline" size="sm">
                <Link
                  to="/problems"
                  search={{ ...search, problem: undefined, page: returnPage }}
                  resetScroll={false}
                >
                  Back to results
                </Link>
              </Button>
            )}
            {hasFilters && (
              <Button asChild variant="ghost" size="sm">
                <Link to="/problems" search={{ sort: search.sort }} resetScroll={false}>
                  Clear filters
                </Link>
              </Button>
            )}
            {canPick && (
              <Button type="button" variant="outline" size="sm" onClick={pickProblem}>
                <Shuffle aria-hidden="true" className="size-4" />
                Pick an unsolved problem
              </Button>
            )}
          </div>
        </div>

        {rows.length > 0 ? (
          <ProblemTable rows={rows} showNotes showPattern />
        ) : (
          !waiting && (
            <EmptyState
              title="No matching problems"
              description="Try another search or clear a filter."
            />
          )
        )}

        {pageCount > 1 && (
          <nav
            aria-label="Problem library pages"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card p-3"
          >
            <Button asChild={page > 1} disabled={page <= 1} variant="outline" size="sm">
              {page > 1 ? (
                <Link to="/problems" search={{ ...search, page: page > 2 ? page - 1 : undefined }}>
                  <ArrowLeft aria-hidden="true" /> Previous
                </Link>
              ) : (
                <span>
                  <ArrowLeft aria-hidden="true" /> Previous
                </span>
              )}
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              Page {page} of {pageCount}
            </span>
            <Button
              asChild={page < pageCount}
              disabled={page >= pageCount}
              variant="outline"
              size="sm"
            >
              {page < pageCount ? (
                <Link to="/problems" search={{ ...search, page: page + 1 }}>
                  Next <ArrowRight aria-hidden="true" />
                </Link>
              ) : (
                <span>
                  Next <ArrowRight aria-hidden="true" />
                </span>
              )}
            </Button>
          </nav>
        )}
      </div>
    </AppShell>
  );
}

function LibrarySelect<T extends string>({
  label,
  value,
  empty,
  options,
  onChange,
}: {
  label: string;
  value?: T;
  empty: string;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T | undefined) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <select
        className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        value={value ?? ""}
        onChange={(event) => onChange(options.find(([id]) => id === event.target.value)?.[0])}
      >
        <option value="">{empty}</option>
        {options.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
