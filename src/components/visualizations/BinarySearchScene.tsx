import { Search } from "lucide-react";
import type { SortingStep } from "@/lib/visualizations/types";

export function BinarySearchScene({
  step,
  previous,
}: {
  step: SortingStep;
  previous?: SortingStep;
}) {
  const search = step.search;
  if (!search) return null;
  const { left, right, mid, target, found } = search;
  const count = step.array.length;
  const remaining = Math.max(0, right - left + 1);
  const previousSearch = previous?.search;
  const narrowed =
    previousSearch && (previousSearch.left !== left || previousSearch.right !== right);
  return (
    <section
      aria-label="Binary Search candidate range"
      className="visualization-stage min-w-0 space-y-3 rounded-xl border border-border/70 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Search aria-hidden="true" className="size-4 text-primary" />
          Target {target}
        </div>
        <p className="rounded-md border border-border bg-card px-2 py-1 text-xs">
          {found
            ? "Match at index " + mid
            : remaining
              ? remaining + " possible " + (remaining === 1 ? "position" : "positions")
              : "No candidates left"}
        </p>
      </div>
      <div className="overflow-x-auto">
        <div
          className="relative isolate rounded-lg border border-border/60 bg-card/85 px-1.5 py-2"
          style={{ minWidth: count * 48 }}
        >
          <div className="relative">
            <div
              aria-hidden="true"
              className="lesson-search-band absolute inset-y-0 -z-10 rounded-lg border border-primary/25 bg-primary/10"
              style={{
                left: (Math.min(count, left) / Math.max(1, count)) * 100 + "%",
                width: (remaining / Math.max(1, count)) * 100 + "%",
                opacity: remaining ? 1 : 0,
              }}
            />
            <ol
              className="grid py-1"
              style={{ gridTemplateColumns: "repeat(" + count + ", minmax(0, 1fr))" }}
            >
              {step.array.map((value, index) => {
                const midpoint = index === mid;
                const candidate = index >= left && index <= right;
                const wasCandidate =
                  previousSearch && index >= previousSearch.left && index <= previousSearch.right;
                const discarded = narrowed && wasCandidate && !candidate;
                const markers = [
                  left === index && candidate ? "L" : "",
                  midpoint ? "M" : "",
                  right === index && candidate ? "R" : "",
                ].filter(Boolean);
                return (
                  <li
                    key={index}
                    aria-current={midpoint ? "step" : undefined}
                    aria-label={
                      "Index " +
                      index +
                      ", value " +
                      value +
                      (midpoint
                        ? found
                          ? ", match"
                          : ", midpoint"
                        : candidate
                          ? ", candidate"
                          : ", ruled out")
                    }
                    className="flex flex-col items-center gap-1 px-0.5"
                  >
                    <span className="h-4 font-mono text-[10px] font-semibold text-primary">
                      {markers.join(" ")}
                    </span>
                    <span
                      key={discarded ? "ruled-out" : midpoint ? "midpoint" : "value"}
                      className={
                        "flex min-h-9 min-w-8 items-center justify-center rounded-md border px-1 font-mono text-sm font-semibold " +
                        (midpoint
                          ? found
                            ? "lesson-cell-focus border-success bg-success/15"
                            : "lesson-cell-focus border-warning bg-warning/20"
                          : candidate
                            ? "border-primary/25 bg-card"
                            : "border-dashed border-border text-muted-foreground line-through") +
                        (discarded ? " lesson-search-drop" : "")
                      }
                    >
                      {value}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">{index}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          <b className="text-foreground">L</b> Left bound
        </span>
        <span>
          <b className="text-foreground">M</b> Midpoint
        </span>
        <span>
          <b className="text-foreground">R</b> Right bound
        </span>
      </div>
    </section>
  );
}
