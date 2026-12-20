import { useMemo, useRef, useState } from "react";
import { ClientOnly, Link, createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Search, StickyNote } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { EmptyState } from "@/components/EmptyState";
import { ProblemNotesDialog } from "@/components/ProblemNotes";
import { PersonalNotesLibrary } from "@/components/notes/PersonalNotesLibrary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ALL_PLACEMENTS, getProblem } from "@/data/problems";
import { hasNotes, useProgress, useProgressAccess } from "@/lib/progress-store";

export const Route = createFileRoute("/notes")({
  head: () => ({
    meta: [
      { title: "Notes Library | DSA Studio" },
      {
        name: "description",
        content: "Organize your notes, saved blackboards, and problem breakdowns.",
      },
    ],
  }),
  component: NotesPage,
});

const firstPlacement = new Map<string, (typeof ALL_PLACEMENTS)[number]>();
for (const placement of ALL_PLACEMENTS) {
  if (!firstPlacement.has(placement.problemId)) firstPlacement.set(placement.problemId, placement);
}

function NotesPage() {
  const { owner } = useProgressAccess();
  return (
    <AppShell title="Notes Library">
      <div className="mx-auto w-full max-w-5xl space-y-5 pb-8">
        <header className="rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:p-6">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Notes Library</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Keep your own notes and blackboards alongside your saved problem breakdowns.
          </p>
        </header>
        <ClientOnly
          fallback={
            <p role="status" className="text-sm text-muted-foreground">
              Loading saved notes...
            </p>
          }
        >
          <Tabs defaultValue="personal" className="space-y-3">
            <TabsList aria-label="Notes collections">
              <TabsTrigger value="personal">My notes</TabsTrigger>
              <TabsTrigger value="problems">Problem notes</TabsTrigger>
            </TabsList>
            <TabsContent value="personal">
              {owner === "loading" ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Loading personal notes...
                </p>
              ) : (
                <PersonalNotesLibrary key={owner} owner={owner} />
              )}
            </TabsContent>
            <TabsContent value="problems" className="space-y-4">
              <SavedNotes key={owner} />
            </TabsContent>
          </Tabs>
        </ClientOnly>
      </div>
    </AppShell>
  );
}

function SavedNotes() {
  const { ready } = useProgressAccess();
  const progress = useProgress();
  const [query, setQuery] = useState("");
  const [revisionOnly, setRevisionOnly] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const editTrigger = useRef<HTMLButtonElement | null>(null);
  const editing = editingId ? getProblem(editingId) : undefined;

  const allNotes = useMemo(
    () =>
      Object.entries(progress)
        .flatMap(([id, entry]) => {
          const problem = getProblem(id);
          const placement = firstPlacement.get(id);
          return problem && placement && hasNotes(entry.notes)
            ? [{ problem, entry, placement }]
            : [];
        })
        .sort((a, b) => a.problem.title.localeCompare(b.problem.title)),
    [progress],
  );
  const tokens = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = allNotes.filter(({ problem, entry, placement }) => {
    if (revisionOnly && !entry.needsRevision) return false;
    const text = [problem.title, placement.topicName, placement.levelTitle, entry.notes]
      .join(" ")
      .toLocaleLowerCase();
    return tokens.every((token) => text.includes(token));
  });

  if (!ready)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Saved notes will be available when your progress is ready.
      </p>
    );

  return (
    <>
      {allNotes.length === 0 ? (
        <EmptyState
          title="No problem notes yet"
          description="Add a note while practising or studying to find it here later."
          action={
            <Button asChild>
              <Link to="/practice">Browse practice topics</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-card p-3 sm:p-4">
            <div className="relative min-w-48 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={search}
                type="search"
                className="pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search notes, problems, or topics"
                aria-label="Search saved notes"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={revisionOnly}
                onChange={(event) => setRevisionOnly(event.target.checked)}
                className="size-4 accent-primary"
              />
              Flagged for revision
            </label>
            <span role="status" className="text-xs tabular-nums text-muted-foreground">
              {shown.length} of {allNotes.length} notes
            </span>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title="No notes match your filters"
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setRevisionOnly(false);
                    search.current?.focus();
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {shown.map(({ problem, entry, placement }) => (
                <article
                  key={problem.id}
                  className="min-w-0 rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      to="/topics/$slug"
                      params={{ slug: placement.topicSlug }}
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      {placement.topicName}
                    </Link>
                    <DifficultyBadge difficulty={problem.difficulty} />
                  </div>
                  <h2 className="mt-2 text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">
                    {problem.title}
                  </h2>
                  <div
                    className="mt-3 max-h-56 overflow-auto rounded-lg border border-border/70 bg-surface-muted/60 p-3 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]"
                    tabIndex={0}
                    role="region"
                    aria-label={`Note for ${problem.title}`}
                  >
                    {entry.notes}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        editTrigger.current = e.currentTarget;
                        setEditingId(problem.id);
                      }}
                    >
                      <StickyNote aria-hidden="true" /> Edit note
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                      <a href={problem.url} target="_blank" rel="noopener noreferrer">
                        Open problem <ExternalLink aria-hidden="true" />
                      </a>
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
      {editing && (
        <ProblemNotesDialog
          problemId={editing.id}
          problemTitle={editing.title}
          open
          onOpenChange={(open) => {
            if (!open) setEditingId(null);
          }}
          restoreFocus={() => {
            if (editTrigger.current?.isConnected) editTrigger.current.focus();
            else search.current?.focus();
          }}
        />
      )}
    </>
  );
}
