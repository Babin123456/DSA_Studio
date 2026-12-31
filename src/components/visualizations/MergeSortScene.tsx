import { ArrowDown, Check, GitFork } from "lucide-react";
import { mergeTreeAt } from "@/lib/visualizations/merge-tree";
import type { MergeSortFrame, SortingStep } from "@/lib/visualizations/types";

const phaseLabel: Record<MergeSortFrame["phase"], string> = {
  start: "Start with the entire array",
  split: "Split into two smaller ranges",
  single: "One value is already sorted",
  merge: "Line up two sorted runs",
  take: "Take the smaller available value",
  write: "Copy the sorted output back",
  done: "All ranges are sorted",
};

export function MergeSortScene({ steps, index }: { steps: readonly SortingStep[]; index: number }) {
  const step = steps[index];
  const frame = step?.merge;
  if (!frame) return null;
  const rows = mergeTreeAt(steps, index);
  const [start, end] = frame.range;
  const splitting = frame.phase === "split";
  const comparison = step.comparing;
  const comparing = Boolean(comparison);
  const tied = comparison && step.array[comparison[0]] === step.array[comparison[1]];
  const taken = frame.taken;
  const selectedValue = taken
    ? (taken.side === "left" ? frame.leftRun : frame.rightRun)?.[taken.index]
    : undefined;
  const stageTitle =
    frame.phase === "take" && !comparing
      ? "Copy the next remaining value"
      : phaseLabel[frame.phase];
  return (
    <section
      aria-label="Merge sort recursion and working arrays"
      className="visualization-stage min-w-0 space-y-3 rounded-xl border border-border/70 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
        <h3 className="text-sm font-semibold">{stageTitle}</h3>
        <span className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-xs">
          Range {start}–{end} · Depth {frame.depth}
        </span>
      </div>

      {taken && (
        <p className="text-xs text-muted-foreground">
          {tied
            ? "Both values are " +
              selectedValue +
              ". Take the left one first to keep duplicates in their original order."
            : comparing
              ? "Take " +
                selectedValue +
                " from the " +
                taken.side +
                " run because it is the smaller head value."
              : "Only the " +
                taken.side +
                " run has values left. Copy " +
                selectedValue +
                " into the output."}
        </p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border/70 bg-card/80 p-2">
          <div className="space-y-2" style={{ minWidth: step.array.length * 36 }}>
            <h4 className="flex items-center gap-1.5 text-xs font-semibold">
              <GitFork aria-hidden="true" className="size-4 text-primary" />
              Recursion tree
            </h4>
            <div aria-label="Array ranges by recursion depth" className="grid gap-y-2">
              {rows.map((row, depth) => (
                <div
                  key={depth}
                  className="grid gap-x-1.5"
                  style={{
                    gridTemplateColumns: "repeat(" + step.array.length + ", minmax(0, 1fr))",
                  }}
                >
                  {row.map(({ range, state }) => {
                    const [left, right] = range;
                    const label = left === right ? String(left) : left + "–" + right;
                    return (
                      <div
                        key={label}
                        style={{ gridColumn: String(left + 1) + " / " + String(right + 2) }}
                        className={
                          "lesson-panel-enter flex min-h-7 items-center justify-center gap-1 rounded-md border px-0.5 text-center font-mono text-[11px] " +
                          (state === "complete"
                            ? "border-success/45 bg-success/10"
                            : state === "active"
                              ? "border-primary bg-primary/15 font-bold"
                              : "border-dashed border-border bg-surface-muted/60 text-muted-foreground")
                        }
                        aria-label={"Range " + label + ", " + state}
                      >
                        {state === "complete" && (
                          <Check aria-hidden="true" className="size-3 text-success" />
                        )}
                        {label}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {splitting && frame.middle !== undefined && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Run label="Left half" values={step.array.slice(start, frame.middle + 1)} />
          <Run label="Right half" values={step.array.slice(frame.middle + 1, end + 1)} />
        </div>
      )}

      {frame.leftRun && frame.rightRun && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <Run
              label="Left sorted run"
              values={frame.leftRun}
              cursor={frame.leftCursor}
              taken={frame.taken?.side === "left" ? frame.taken.index : undefined}
            />
            <Run
              label="Right sorted run"
              values={frame.rightRun}
              cursor={frame.rightCursor}
              taken={frame.taken?.side === "right" ? frame.taken.index : undefined}
            />
          </div>
          <div className="flex justify-center text-muted-foreground" aria-hidden="true">
            <ArrowDown className="size-4" />
          </div>
          <Run
            label="Temporary merge output"
            values={step.mergeOutput ?? []}
            arrivingFrom={frame.phase === "take" ? frame.taken?.side : undefined}
            fallback="Values will appear here in sorted order."
          />
        </>
      )}

      <div className="rounded-lg border border-border bg-card/85 p-2.5">
        <h4 className="mb-2 text-xs font-semibold">Array in memory</h4>
        <ol className="flex flex-wrap gap-1">
          {step.array.map((value, slot) => {
            const included = slot >= start && slot <= end;
            const wrote = frame.phase === "write" && included;
            return (
              <li key={slot} className="flex min-w-8 flex-col items-center gap-0.5 text-xs">
                <span
                  key={wrote ? start + ":" + end : "idle"}
                  className={
                    "rounded border px-1.5 py-1 font-mono " +
                    (wrote
                      ? "lesson-cell-write border-success/40 bg-success/10"
                      : included
                        ? "border-primary/35 bg-primary/10"
                        : "border-transparent")
                  }
                >
                  {value}
                </span>
                <span className="text-[10px] text-muted-foreground">{slot}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Run({
  label,
  values,
  cursor,
  taken,
  arrivingFrom,
  fallback,
}: {
  label: string;
  values: readonly number[];
  cursor?: number;
  taken?: number;
  arrivingFrom?: "left" | "right";
  fallback?: string;
}) {
  return (
    <section aria-label={label} className="rounded-lg border border-border/70 bg-card/80 p-2">
      <h4 className="mb-1.5 text-xs font-semibold">{label}</h4>
      {values.length ? (
        <ol className="flex flex-wrap gap-1.5">
          {values.map((value, i) => {
            const justUsed = taken === i;
            const used = cursor !== undefined && i < cursor;
            const current = cursor === i;
            const isArrival = arrivingFrom && i === values.length - 1;
            return (
              <li
                key={i}
                data-arriving-from={isArrival ? arrivingFrom : undefined}
                className={
                  "flex min-h-8 min-w-8 items-center justify-center rounded-md border px-1.5 font-mono text-xs " +
                  (justUsed || current
                    ? "border-primary bg-primary/15 font-bold"
                    : used
                      ? "border-dashed border-border text-muted-foreground"
                      : "border-border bg-background")
                }
                aria-label={
                  String(value) +
                  (justUsed ? ", selected" : current ? ", next available" : used ? ", used" : "")
                }
              >
                {value}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-xs text-muted-foreground">{fallback}</p>
      )}
    </section>
  );
}
