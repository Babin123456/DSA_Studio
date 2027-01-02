import { ReviewRatings } from "@/components/ReviewRatings";
import { useReviewDay } from "@/hooks/use-review-day";
import { isDue, type Rating } from "@/lib/revision-schedule";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ClientOnly, Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  ClipboardList,
  ExternalLink,
  Eye,
  RotateCcw,
  SkipForward,
  StickyNote,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DifficultyBadge } from "@/components/DifficultyBadge";
import { FocusTimer } from "@/components/FocusTimer";
import { PlatformBadge } from "@/components/PlatformBadge";
import { ProblemNotesDialog } from "@/components/ProblemNotes";
import { ProgressBar } from "@/components/ProgressBar";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { getProblem, getTopic, TOPICS } from "@/data/problems";
import { useStudySession } from "@/hooks/use-study-session";
import { useProgress, useProgressAccess, useProgressActions } from "@/lib/progress-store";
import {
  buildStudyPlan,
  STUDY_MODES,
  STUDY_SIZES,
  type StudyMode,
  type StudyOptions,
} from "@/lib/study-session";
import { getVisualizationForProblem } from "@/lib/visualizations/registry";

export const Route = createFileRoute("/study")({
  validateSearch: (search): { mode?: StudyMode } => ({
    mode: STUDY_MODES.find((mode) => mode === search.mode),
  }),
  head: () => ({
    meta: [
      { title: "Study Sessions | DSA Studio" },
      {
        name: "description",
        content: "Build a focused session from new problems and your revision queue.",
      },
    ],
  }),
  component: StudyPage,
});

const modeLabels: Record<StudyMode, string> = {
  mixed: "New and revision",
  new: "New problems",
  revision: "Revision only",
};
const defaultOptions: StudyOptions = { mode: "mixed", topic: "all", difficulty: "all", size: 5 };
const selectClass =
  "min-h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";
const panelClass = "rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:p-6";

function StudyPage() {
  const { owner } = useProgressAccess();
  const { mode } = Route.useSearch();
  return (
    <AppShell title="Study Sessions">
      <div className="mx-auto w-full max-w-5xl space-y-5 pb-8">
        <header className={panelClass}>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Study Sessions</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Pick a topic and build a short queue of new problems, revision, or both.
          </p>
        </header>
        <ClientOnly
          fallback={
            <p className={panelClass} role="status">
              Loading your study session...
            </p>
          }
        >
          <FocusTimer key={owner} owner={owner} />
          <StudyWorkspace key={`${owner}:${mode ?? ""}`} owner={owner} initialMode={mode} />
        </ClientOnly>
      </div>
    </AppShell>
  );
}

function StudyWorkspace({ owner, initialMode }: { owner: string; initialMode?: StudyMode }) {
  const { ready } = useProgressAccess();
  const progress = useProgress();
  const today = useReviewDay();
  const { flagForRevision, markCompleted, markReviewed } = useProgressActions();
  const [options, setOptions] = useState<StudyOptions>({
    ...defaultOptions,
    mode: initialMode ?? defaultOptions.mode,
  });
  const { session: savedSession, save, storageError } = useStudySession(owner);
  // Another tab may have already reviewed or unflagged a queued problem.
  const session = useMemo(() => {
    if (!savedSession || savedSession.mode === "sheet" || !ready) return savedSession;
    const items = savedSession.items.filter(
      (item) =>
        item.status !== "queued" ||
        item.kind !== "revision" ||
        isDue(progress[item.problemId], today),
    );
    return items.length ? { ...savedSession, items } : null;
  }, [savedSession, ready, progress, today]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [actionError, setActionError] = useState<{ problemId: string; message: string } | null>(
    null,
  );
  const notesTrigger = useRef<HTMLButtonElement>(null);
  const preview = useMemo(
    () => (ready && !session ? buildStudyPlan(options, progress, today) : []),
    [ready, session, options, progress, today],
  );
  const current = session?.items.find((item) => item.status === "queued");
  const position = session && current ? session.items.indexOf(current) + 1 : 0;
  const problem = current ? getProblem(current.problemId) : undefined;
  const visualizer = current ? getVisualizationForProblem(current.problemId) : undefined;
  const visibleActionError =
    actionError && current?.problemId === actionError.problemId ? actionError.message : "";

  useEffect(() => {
    if (actionError && current?.problemId !== actionError.problemId) {
      setActionError(null);
    }
  }, [actionError, current?.problemId]);

  function emptyMessage() {
    if (options.bookmarkedOnly) {
      return Object.values(progress).some((entry) => entry.bookmarked)
        ? "No bookmarked problems fit this session. Solved problems and ones saved for revision appear only when a review is due (newly saved ones are due tomorrow). Try another session type or filter, or turn off Bookmarked only."
        : "You have no bookmarked problems yet. Bookmark some in the Problem Library, or turn off Bookmarked only.";
    }
    return options.mode === "revision"
      ? "No reviews are due for these filters. Newly flagged problems are due tomorrow."
      : "No problems match. Try another topic or difficulty.";
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    if (ready && preview.length > 0) save({ version: 1, mode: options.mode, items: preview });
  }

  function advance(action: "done" | "skipped" | "flag", rating?: Rating) {
    if (!ready || !session || !current) return;
    setActionError(null);
    if (action === "done") {
      if (current.kind === "revision") {
        if (!rating) return;
        if (!markReviewed(current.problemId, rating)) {
          setActionError({
            problemId: current.problemId,
            message: "Could not save your review. Try again.",
          });
          return;
        }
      } else if (!markCompleted(current.problemId)) {
        setActionError({
          problemId: current.problemId,
          message: "Could not mark this problem solved. Try again.",
        });
        return;
      }
    }
    if (action === "flag" && !flagForRevision(current.problemId)) {
      setActionError({
        problemId: current.problemId,
        message: "Could not save this problem for revision. Try again.",
      });
      return;
    }
    const status = action === "done" ? "done" : "skipped";
    save({
      ...session,
      items: session.items.map((item) => (item === current ? { ...item, status } : item)),
    });
  }

  const solved =
    session?.items.filter((item) => item.status === "done" && item.kind === "new").length ?? 0;
  const reviewed =
    session?.items.filter((item) => item.status === "done" && item.kind === "revision").length ?? 0;
  const skipped = session?.items.filter((item) => item.status === "skipped").length ?? 0;

  return (
    <>
      {storageError && (
        <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
          This browser could not save the session. Keep this page open to continue.
        </p>
      )}
      {!ready && (
        <p role="status" className={panelClass}>
          Study sessions will be available when your progress is ready.
        </p>
      )}
      {ready && !session && (
        <form onSubmit={start} className={`${panelClass} space-y-5`}>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <ClipboardList aria-hidden="true" className="size-5 text-primary" />
            Build a session
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Session type
              <select
                className={selectClass}
                value={options.mode}
                onChange={(e) => {
                  const mode = STUDY_MODES.find((value) => value === e.target.value);
                  if (mode) setOptions({ ...options, mode });
                }}
              >
                {STUDY_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {modeLabels[mode]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Topic
              <select
                className={selectClass}
                value={options.topic}
                onChange={(e) => setOptions({ ...options, topic: e.target.value })}
              >
                <option value="all">All topics</option>
                {TOPICS.map((topic) => (
                  <option key={topic.slug} value={topic.slug}>
                    {topic.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Difficulty
              <select
                className={selectClass}
                value={options.difficulty}
                onChange={(e) => {
                  const difficulty = difficultyOptions.find((value) => value === e.target.value);
                  if (difficulty) setOptions({ ...options, difficulty });
                }}
              >
                {difficultyOptions.map((difficulty) => (
                  <option key={difficulty} value={difficulty}>
                    {difficulty === "all" ? "All difficulties" : difficulty}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Number of problems
              <select
                className={selectClass}
                value={options.size}
                onChange={(e) => {
                  const size = STUDY_SIZES.find((value) => value === Number(e.target.value));
                  if (size) setOptions({ ...options, size });
                }}
              >
                {STUDY_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex min-h-10 w-fit items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={options.bookmarkedOnly ?? false}
              onChange={(e) => setOptions({ ...options, bookmarkedOnly: e.target.checked })}
            />
            Bookmarked only
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {preview.length > 0
                ? `${preview.length} ${preview.length === 1 ? "problem" : "problems"} ready. Your session can be resumed in this tab.`
                : emptyMessage()}
            </p>
            <Button type="submit" disabled={preview.length === 0}>
              Start session <ArrowRight aria-hidden="true" />
            </Button>
          </div>
          {preview.length > 0 && (
            <details className="rounded-lg border border-border/70 bg-surface-muted/50 px-3 py-2.5">
              <summary className="cursor-pointer text-sm font-medium">Preview problems</summary>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm">
                {preview.map((item) => (
                  <li key={item.problemId}>
                    {getProblem(item.problemId)?.title}
                    {item.kind === "revision" && (
                      <span className="ml-2 text-xs text-muted-foreground">Revision</span>
                    )}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </form>
      )}
      {session && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
          {current && problem ? (
            <section className={`${panelClass} space-y-4`} aria-labelledby="study-current">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium tabular-nums text-muted-foreground">
                  Problem {position} of {session.items.length}
                </span>
                <DifficultyBadge difficulty={problem.difficulty} />
                <PlatformBadge platform={problem.platform} />
                <span className="text-xs font-medium text-muted-foreground">
                  {current.kind === "revision" ? "Revision" : "New problem"}
                </span>
              </div>
              <div>
                <h2 id="study-current" className="text-xl font-bold sm:text-2xl">
                  {problem.title}
                </h2>
                <Link
                  to="/topics/$slug"
                  params={{ slug: current.topicSlug }}
                  className="text-sm text-primary hover:underline"
                >
                  {getTopic(current.topicSlug)?.name}
                </Link>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline">
                  <a href={problem.url} target="_blank" rel="noopener noreferrer">
                    Open problem <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
                <Button
                  ref={notesTrigger}
                  type="button"
                  variant="outline"
                  disabled={!ready}
                  onClick={() => setNotesOpen(true)}
                >
                  <StickyNote aria-hidden="true" /> Notes
                </Button>
                {visualizer && (
                  <Button asChild variant="outline">
                    <Link to="/visualizations/$id" params={{ id: visualizer.id }}>
                      <Eye aria-hidden="true" /> Visualize
                    </Link>
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-border/70 pt-4">
                {current.kind === "revision" ? (
                  <ReviewRatings
                    title={problem.title}
                    entry={progress[current.problemId]}
                    disabled={!ready}
                    onRate={(rating) => advance("done", rating)}
                  />
                ) : (
                  <Button type="button" disabled={!ready} onClick={() => advance("done")}>
                    <Check aria-hidden="true" /> Mark solved
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!ready}
                  onClick={() => advance("skipped")}
                >
                  <SkipForward aria-hidden="true" /> Skip problem
                </Button>
                {current.kind === "new" && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={!ready}
                    onClick={() => advance("flag")}
                  >
                    <RotateCcw aria-hidden="true" /> Save for revision
                  </Button>
                )}
              </div>
              {visibleActionError && (
                <p role="alert" className="text-sm text-destructive">
                  {visibleActionError}
                </p>
              )}
              <ProblemNotesDialog
                problemId={problem.id}
                problemTitle={problem.title}
                open={notesOpen && ready}
                onOpenChange={setNotesOpen}
                restoreFocus={() => notesTrigger.current?.focus()}
              />
            </section>
          ) : (
            <section className={`${panelClass} space-y-4`} aria-labelledby="study-complete">
              <h2 id="study-complete" className="text-xl font-bold sm:text-2xl" role="status">
                Session finished
              </h2>
              <dl className="grid grid-cols-3 gap-2">
                {[
                  ["Solved", solved],
                  ["Reviewed", reviewed],
                  ["Skipped", skipped],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border/70 bg-surface-muted p-2.5 sm:p-3"
                  >
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              <Button
                type="button"
                onClick={() => {
                  setActionError(null);
                  save(null);
                }}
              >
                Plan another session <ArrowRight aria-hidden="true" />
              </Button>
              {session.mode === "sheet" && (
                <Button asChild variant="ghost" className="sm:ml-2">
                  <Link to="/sheets">Return to My Sheets</Link>
                </Button>
              )}
            </section>
          )}

          <aside className={`${panelClass} space-y-3`} aria-labelledby="study-queue">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 id="study-queue" className="text-base font-semibold">
                  Session queue
                </h2>
                <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                  {session.mode === "sheet" ? session.sheetTitle : modeLabels[session.mode]}
                </p>
              </div>
              <span role="status" className="text-xs tabular-nums text-muted-foreground">
                {solved + reviewed + skipped} of {session.items.length} finished
              </span>
            </div>
            <ProgressBar
              value={((solved + reviewed + skipped) / Math.max(1, session.items.length)) * 100}
              label="Session progress"
            />
            <ol
              tabIndex={session.items.length > 8 ? 0 : undefined}
              className={
                session.items.length > 8
                  ? "max-h-80 divide-y divide-border/70 overflow-y-auto"
                  : "divide-y divide-border/70"
              }
            >
              {session.items.map((item) => (
                <li
                  key={item.problemId}
                  aria-current={item === current ? "step" : undefined}
                  className="flex min-w-0 items-start gap-2 py-2.5 text-sm"
                >
                  <span className="min-w-0 flex-1 break-words font-medium">
                    {getProblem(item.problemId)?.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {item.status === "done"
                      ? item.kind === "revision"
                        ? "Reviewed"
                        : "Solved"
                      : item.status === "skipped"
                        ? "Skipped"
                        : item === current
                          ? "Up next"
                          : item.kind === "revision"
                            ? "Revision"
                            : "New"}
                  </span>
                </li>
              ))}
            </ol>
            {current && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" size="sm">
                    <RotateCcw aria-hidden="true" /> End session
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>End this study session?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Solved and reviewed problems stay in your progress. The current queue will be
                      cleared.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep studying</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        setActionError(null);
                        save(null);
                      }}
                    >
                      End session
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

const difficultyOptions = ["all", "Easy", "Medium", "Hard", "Unverified"] as const;
