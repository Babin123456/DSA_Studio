import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { GraphStep, SortingStep, TraceStep } from "@/lib/visualizations/types";

function getLessonHint(id: string, step: GraphStep | SortingStep | TraceStep) {
  if ("frontier" in step && (id === "bfs" || id === "dfs")) {
    const queue = id === "bfs";
    const next = queue ? step.frontier[0] : step.frontier.at(-1);
    return next
      ? queue
        ? `${next} is at the front of the queue. BFS takes the node that has waited longest.`
        : `${next} is on top of the stack. DFS takes the most recently added node first.`
      : step.current
        ? "The waiting list is empty. Check whether this node has any undiscovered neighbors."
        : "The waiting list is empty. Every node reachable from the start has been visited.";
  }
  if (!("array" in step)) return null;
  if (id === "merge-sort" && step.mergeOutput?.length) {
    return "The temporary row collects the next smallest values from the two sorted runs.";
  }
  if (id === "bubble-sort" && step.comparing) {
    return step.swapped
      ? "The larger neighbor moves right. Repeating this carries the largest remaining value to the end."
      : "These neighbors are already in order. The next comparison moves one position to the right.";
  }
  if (id === "selection-sort" && step.comparing) {
    return step.swapped
      ? "The smallest remaining value moves into the first unsorted slot."
      : "Keep track of the smallest value seen so far while scanning the unsorted part.";
  }
  if (id === "insertion-sort" && step.swapped) {
    return "The value being inserted moves left past a larger neighbor, like inserting a card into a sorted hand.";
  }
  if (id === "binary-search" && step.search?.mid === null) {
    return step.search.left <= step.search.right
      ? "Only the highlighted range can still hold the target."
      : "No positions remain in the range, so the target is absent.";
  }
  return null;
}

type Choice = "left" | "right" | "found";

export function LessonGuide({
  lessonId,
  step,
  onPause,
}: {
  lessonId: string;
  step: GraphStep | SortingStep | TraceStep;
  onPause: () => void;
}) {
  const [choice, setChoice] = useState<Choice>();
  const hint = getLessonHint(lessonId, step);
  const search = lessonId === "binary-search" && "array" in step ? step.search : undefined;
  const comparison =
    search && "array" in step && search.mid !== null && !search.found
      ? { midpoint: step.array[search.mid], target: search.target }
      : undefined;
  if (!hint && !comparison) return null;
  const correct = comparison
    ? comparison.target === comparison.midpoint
      ? "found"
      : comparison.target < comparison.midpoint
        ? "left"
        : "right"
    : undefined;

  return (
    <aside
      aria-label="Step guide"
      className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3"
    >
      <div aria-hidden="true" className="relative mt-1 size-10 shrink-0">
        <div className="lesson-guide-robot absolute inset-x-0 bottom-0 h-8 rounded-[0.7rem] border-2 border-primary bg-card shadow-xs">
          <span className="absolute -top-2 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-primary before:absolute before:-left-0.5 before:-top-1 before:size-1.5 before:rounded-full before:bg-primary" />
          <span className="absolute inset-x-1.5 top-1.5 flex h-3 items-center justify-center gap-1 rounded-md bg-primary/15">
            <span className="size-1 rounded-full bg-primary" />
            <span className="size-1 rounded-full bg-primary" />
          </span>
          <span className="absolute bottom-1 left-1/2 h-1 w-2 -translate-x-1/2 rounded-b-full border-b border-primary" />
        </div>
      </div>
      <div className="min-w-0 space-y-2 text-sm">
        {hint && <p className="text-foreground">{hint}</p>}
        {comparison && (
          <>
            <p>
              The middle value is <strong>{comparison.midpoint}</strong>. Where should you look for{" "}
              <strong>{comparison.target}</strong>?
            </p>
            <div role="group" aria-label="Predict the next move" className="flex flex-wrap gap-1.5">
              {(
                [
                  ["left", "Left half"],
                  ["right", "Right half"],
                  ["found", "Found it"],
                ] as const
              ).map(([key, label]) => (
                <Button
                  type="button"
                  key={key}
                  size="sm"
                  variant={choice === key ? "secondary" : "outline"}
                  aria-pressed={choice === key}
                  onClick={() => {
                    onPause();
                    setChoice(key);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            {choice && (
              <p role="status" className="text-xs text-muted-foreground">
                {choice !== correct
                  ? "Try again. The values increase from left to right."
                  : correct === "found"
                    ? "Correct. The middle value matches the target."
                    : `Correct. Keep the ${correct} half and drop the midpoint.`}
              </p>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
