import { ReviewRatings } from "./ReviewRatings";
import { Link } from "@tanstack/react-router";
import { Bookmark, Check, ExternalLink, Eye, RotateCcw } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { DifficultyBadge } from "./DifficultyBadge";
import { PlatformBadge } from "./PlatformBadge";
import { ProblemNotes } from "./ProblemNotes";
import { ProblemWhiteboard } from "./ProblemWhiteboard";
import { hasNotes, useProgress, useProgressAccess, useProgressActions } from "@/lib/progress-store";
import type { Problem } from "@/data/problems";

export interface ProblemTableRow {
  problem: Problem;
  pattern?: string; // optional level/category name
  visualizationId?: string;
}

function VisualizationLink({ problem, visualizationId }: ProblemTableRow) {
  if (!visualizationId) return null;

  return (
    <Link
      to="/visualizations/$id"
      params={{ id: visualizationId }}
      aria-label={`Visualize ${problem.title}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-fluid-xs font-medium text-primary hover:bg-primary-soft"
    >
      <Eye aria-hidden="true" className="h-[var(--icon-xs)] w-[var(--icon-xs)]" />
      Visualize
    </Link>
  );
}

export function ProblemTable({
  rows,
  showNotes = false,
  showRatings = false,
  showPattern = false,
  embedded = false,
}: {
  rows: ProblemTableRow[];
  /** Show a short preview of each problem's notes under its title. */
  showNotes?: boolean;
  showRatings?: boolean;
  showPattern?: boolean;
  /** Skip nested backdrop-blur when already inside a blurred accordion card. */
  embedded?: boolean;
}) {
  const progress = useProgress();
  const { ready } = useProgressAccess();
  const progressActions = useProgressActions();
  if (rows.length === 0) return null;

  return (
    <div className="@container w-full min-w-0">
      {/* Desktop table */}
      <div
        className={`hidden overflow-x-auto rounded-lg border border-border/70 shadow-xs @min-[44rem]:block ${
          embedded ? "bg-card/70" : "bg-surface backdrop-blur-md"
        }`}
      >
        <table className="w-full text-fluid-sm">
          <thead>
            <tr className="border-b border-border/60 bg-surface-muted/80 text-left text-fluid-2xs font-medium uppercase tracking-wide text-muted-foreground">
              <th className="w-[clamp(2.5rem,3vw,3.5rem)] px-3 py-[clamp(0.45rem,1.1vh,0.625rem)]"></th>
              <th className="px-3 py-[clamp(0.45rem,1.1vh,0.625rem)]">Problem</th>
              <th className="w-[clamp(6rem,8vw,8.5rem)] px-3 py-[clamp(0.45rem,1.1vh,0.625rem)]">
                Difficulty
              </th>
              <th className="w-[clamp(5rem,6.5vw,7rem)] px-3 py-[clamp(0.45rem,1.1vh,0.625rem)]">
                Platform
              </th>
              <th className="w-[clamp(4.5rem,5.5vw,6rem)] px-3 py-[clamp(0.45rem,1.1vh,0.625rem)] text-center">
                Revision
              </th>
              <th className="w-[clamp(5rem,6.5vw,7.25rem)] px-3 py-[clamp(0.45rem,1.1vh,0.625rem)] text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ problem, pattern, visualizationId }, i) => {
              const entry = progress[problem.id];
              const done = !!entry?.completed;
              const rev = !!entry?.needsRevision;
              const bookmarked = !!entry?.bookmarked;
              return (
                <tr
                  key={`${problem.id}-${i}`}
                  className="group border-b border-border/60 last:border-b-0 transition-colors duration-150 hover:bg-hover/80"
                >
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] align-middle transition-[box-shadow] duration-150 group-hover:shadow-[inset_3px_0_0_0_var(--primary)]">
                    <Checkbox
                      disabled={!ready}
                      checked={done}
                      onCheckedChange={() => progressActions.toggleCompleted(problem.id)}
                      aria-label={`Mark ${problem.title} as completed`}
                      className="transition-transform duration-150 active:scale-90 cursor-pointer"
                    />
                  </td>
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] align-middle">
                    <div className="flex items-center gap-2">
                      <a
                        href={problem.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`font-medium text-foreground transition-colors duration-150 hover:text-primary ${
                          done ? "text-muted-foreground" : ""
                        }`}
                      >
                        {problem.title}
                      </a>
                      {done && (
                        <Check
                          aria-hidden="true"
                          className="h-[var(--icon-sm)] w-[var(--icon-sm)] text-success animate-in fade-in-50 duration-200"
                        />
                      )}
                      <div className="ml-auto flex items-center gap-2">
                        <VisualizationLink problem={problem} visualizationId={visualizationId} />
                        <ProblemWhiteboard problemId={problem.id} problemTitle={problem.title} />
                        <ProblemNotes
                          problemId={problem.id}
                          problemTitle={problem.title}
                          variant="desktop"
                        />
                        <button
                          aria-label={`Bookmark ${problem.title}`}
                          aria-pressed={bookmarked}
                          disabled={!ready}
                          onClick={() => progressActions.toggleBookmarked(problem.id)}
                          className={`cursor-pointer transition-all duration-200 hover:scale-115 active:scale-90 focus-visible:opacity-100 ${
                            bookmarked ? "opacity-100" : "opacity-70 group-hover:opacity-100"
                          }`}
                        >
                          <Bookmark
                            aria-hidden="true"
                            className={`h-[var(--icon-sm)] w-[var(--icon-sm)] transition-colors duration-150 ${
                              bookmarked
                                ? "fill-gold text-gold"
                                : "text-muted-foreground hover:text-foreground"
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                    {showPattern && pattern && (
                      <p className="mt-1 text-fluid-xs text-muted-foreground">{pattern}</p>
                    )}
                    {showRatings && (
                      <ReviewRatings
                        title={problem.title}
                        entry={entry}
                        disabled={!ready}
                        onRate={(rating) => progressActions.markReviewed(problem.id, rating)}
                      />
                    )}
                    {showNotes && hasNotes(entry?.notes) && (
                      <p className="mt-1 line-clamp-2 whitespace-pre-line text-fluid-xs text-muted-foreground">
                        {entry!.notes}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] align-middle">
                    <DifficultyBadge difficulty={problem.difficulty} />
                  </td>
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] align-middle">
                    <PlatformBadge platform={problem.platform} />
                  </td>
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] text-center align-middle">
                    <button
                      disabled={!ready}
                      onClick={() => progressActions.toggleNeedsRevision(problem.id)}
                      aria-label={`Mark ${problem.title} as needs revision`}
                      title={rev ? "Stop scheduled reviews" : "Schedule first review for tomorrow"}
                      aria-pressed={rev}
                      className="inline-flex h-[clamp(1.5rem,2.4vh,2rem)] w-[clamp(1.5rem,2.4vh,2rem)] items-center justify-center rounded-md text-muted-foreground transition-all duration-150 hover:bg-hover hover:text-foreground hover:scale-115 active:scale-90 cursor-pointer"
                    >
                      <RotateCcw
                        aria-hidden="true"
                        className={`h-[var(--icon-sm)] w-[var(--icon-sm)] transition-colors duration-150 ${
                          rev ? "text-warning" : ""
                        }`}
                      />
                    </button>
                  </td>
                  <td className="px-3 py-[clamp(0.35rem,0.9vh,0.55rem)] text-right align-middle">
                    <a
                      href={problem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md px-[clamp(0.5rem,0.7vw,0.85rem)] py-[clamp(0.25rem,0.4vh,0.45rem)] text-fluid-xs font-medium text-primary hover:bg-primary-soft active:scale-95 transition-all duration-150 hover:translate-x-0.5"
                    >
                      Solve
                      <ExternalLink
                        aria-hidden="true"
                        className="h-[var(--icon-xs)] w-[var(--icon-xs)]"
                      />
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="space-y-[clamp(0.5rem,1.2vh,0.75rem)] @min-[44rem]:hidden">
        {rows.map(({ problem, pattern, visualizationId }, i) => {
          const entry = progress[problem.id];
          const done = !!entry?.completed;
          const rev = !!entry?.needsRevision;
          const bookmarked = !!entry?.bookmarked;
          return (
            <div
              key={`${problem.id}-m-${i}`}
              className={`rounded-lg border border-border/60 p-[clamp(0.625rem,1.4vh,0.875rem)] transition-all duration-200 hover:border-primary/40 hover:shadow-xs card-glass-line ${
                embedded ? "bg-card/70" : "bg-surface backdrop-blur-md"
              }`}
            >
              <div className="flex items-start gap-2.5">
                <Checkbox
                  disabled={!ready}
                  checked={done}
                  onCheckedChange={() => progressActions.toggleCompleted(problem.id)}
                  aria-label={`Mark ${problem.title} as completed`}
                  className="mt-0.5 shrink-0 transition-transform duration-150 active:scale-90 cursor-pointer"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={problem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`block break-words text-fluid-sm font-medium transition-colors hover:text-primary ${
                        done
                          ? "text-muted-foreground line-through decoration-muted-foreground/50"
                          : "text-foreground"
                      }`}
                    >
                      {problem.title}
                    </a>
                    <a
                      href={problem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-fluid-xs font-medium text-primary hover:bg-primary-soft transition-colors"
                      title="Solve problem"
                    >
                      <span>Solve</span>
                      <ExternalLink
                        aria-hidden="true"
                        className="h-[var(--icon-xs)] w-[var(--icon-xs)]"
                      />
                    </a>
                  </div>

                  {showPattern && pattern && (
                    <p className="mt-1 text-fluid-xs text-muted-foreground">{pattern}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <DifficultyBadge difficulty={problem.difficulty} />
                      <PlatformBadge platform={problem.platform} />
                      {done && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-success">
                          <Check className="h-3 w-3" /> Solved
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-0.5 sm:gap-1">
                      <VisualizationLink problem={problem} visualizationId={visualizationId} />
                      <ProblemWhiteboard problemId={problem.id} problemTitle={problem.title} />
                      <ProblemNotes
                        problemId={problem.id}
                        problemTitle={problem.title}
                        variant="mobile"
                      />
                      <button
                        aria-label={`Bookmark ${problem.title}`}
                        aria-pressed={bookmarked}
                        disabled={!ready}
                        onClick={() => progressActions.toggleBookmarked(problem.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground active:scale-95 transition-all cursor-pointer"
                        title={bookmarked ? "Remove bookmark" : "Bookmark problem"}
                      >
                        <Bookmark
                          aria-hidden="true"
                          className={`h-4 w-4 transition-colors ${
                            bookmarked ? "fill-gold text-gold" : "text-muted-foreground"
                          }`}
                        />
                      </button>
                      <button
                        aria-label={`Mark ${problem.title} as needs revision`}
                        title={
                          rev ? "Stop scheduled reviews" : "Schedule first review for tomorrow"
                        }
                        aria-pressed={rev}
                        disabled={!ready}
                        onClick={() => progressActions.toggleNeedsRevision(problem.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground active:scale-95 transition-all cursor-pointer"
                      >
                        <RotateCcw
                          aria-hidden="true"
                          className={`h-4 w-4 transition-colors ${rev ? "text-warning" : "text-muted-foreground"}`}
                        />
                      </button>
                    </div>
                  </div>
                  {showRatings && (
                    <ReviewRatings
                      title={problem.title}
                      entry={entry}
                      disabled={!ready}
                      onRate={(rating) => progressActions.markReviewed(problem.id, rating)}
                    />
                  )}
                  {showNotes && hasNotes(entry?.notes) && (
                    <p className="mt-2 line-clamp-2 whitespace-pre-line text-xs text-muted-foreground bg-surface-muted/50 rounded p-1.5 border border-border/40">
                      {entry!.notes}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
