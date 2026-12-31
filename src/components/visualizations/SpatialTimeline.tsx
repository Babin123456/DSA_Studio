import { useState } from "react";
import { ChevronLeft, ChevronRight, Pin, PinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  sliceChanges,
  sliceSummary,
  stepMilestone,
  type PlaybackStep,
} from "@/lib/visualizations/time-slices";

export function SpatialTimeline({
  index,
  steps,
  onSeek,
}: {
  index: number;
  steps: readonly PlaybackStep[];
  onSeek: (index: number) => void;
}) {
  const [pinnedIndex, setPinnedIndex] = useState<number>();
  const pinned = pinnedIndex === undefined ? undefined : steps[pinnedIndex];
  const before = steps[index - 1];
  const current = steps[index];
  const milestone = steps.flatMap((step, frame) => {
    const label = stepMilestone(step);
    return label ? [{ frame, label }] : [];
  });
  const changes = current && (pinned || before) ? sliceChanges(pinned ?? before!, current) : [];
  return (
    <section
      aria-label="3D time view"
      className="space-y-3 rounded-xl border border-border/70 bg-card p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div>
          <h3 className="text-sm font-semibold">3D + time</h3>
          <p className="text-xs text-muted-foreground">
            Jump between steps with the same camera angle.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setPinnedIndex(pinnedIndex === index ? undefined : index)}
          aria-pressed={pinnedIndex === index}
        >
          {pinnedIndex === index ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
          {pinnedIndex === index ? "Unpin step" : "Pin current step"}
        </Button>
      </div>
      <div className="grid gap-1.5 sm:grid-cols-3">
        {([-1, 0, 1] as const).map((offset) => {
          const frame = index + offset;
          const step = steps[frame];
          const label = offset < 0 ? "Before" : offset > 0 ? "After" : "Now";
          const Icon = offset < 0 ? ChevronLeft : ChevronRight;
          const content = (
            <>
              <span className="flex items-center justify-between gap-1 font-semibold">
                {label}
                {step && " · Step " + (frame + 1)}
                {offset !== 0 && <Icon aria-hidden="true" className="size-4 shrink-0" />}
              </span>
              <span className="block text-muted-foreground">
                {step?.message ?? (offset < 0 ? "Start of trace" : "End of trace")}
              </span>
              {step && <SliceSummary step={step} />}
            </>
          );
          return offset === 0 ? (
            <div
              key={offset}
              aria-current="step"
              className="rounded-lg border border-primary/40 bg-primary/10 p-2 text-xs"
            >
              {content}
            </div>
          ) : (
            <button
              key={offset}
              type="button"
              aria-label={step ? label + ": step " + (frame + 1) + ". " + step.message : label}
              disabled={!step}
              onClick={() => onSeek(frame)}
              className="rounded-lg border border-border/70 p-2 text-left text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
            >
              {content}
            </button>
          );
        })}
      </div>
      {pinned && pinnedIndex !== undefined && (
        <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Pinned step {pinnedIndex + 1}</p>
            <div className="flex gap-1.5">
              <Button type="button" variant="ghost" size="sm" onClick={() => onSeek(pinnedIndex)}>
                Go to pinned step
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPinnedIndex(undefined)}
              >
                Clear pin
              </Button>
            </div>
          </div>
          <p className="text-muted-foreground">{pinned.message}</p>
          <SliceSummary step={pinned} />
        </div>
      )}
      {(changes.length > 0 || pinned) && (
        <div className="space-y-1 rounded-lg border border-border/70 p-2.5 text-xs">
          <p className="font-semibold">
            {pinned ? "Changes from pinned step" : "Changes from previous step"}
          </p>
          {changes.length ? (
            <ul aria-label="State changes" className="flex flex-wrap gap-1.5">
              {changes.slice(0, 8).map((change) => (
                <li
                  key={change}
                  className="rounded-md border border-border bg-surface-muted px-1.5 py-0.5 font-mono"
                >
                  {change}
                </li>
              ))}
              {changes.length > 8 && <li>+{changes.length - 8} more</li>}
            </ul>
          ) : (
            <p className="text-muted-foreground">No tracked values changed.</p>
          )}
        </div>
      )}
      {milestone.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          Jump to an operation
          <select
            value={milestone.some(({ frame }) => frame === index) ? index : ""}
            onChange={(event) => {
              if (event.currentTarget.value) onSeek(Number(event.currentTarget.value));
            }}
            className="min-h-8 max-w-full rounded-md border border-border bg-card px-2 text-xs focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">Choose a step</option>
            {milestone.map(({ frame, label }) => (
              <option key={frame} value={frame}>
                {frame + 1} · {label}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}

function SliceSummary({ step }: { step: PlaybackStep }) {
  const summary = sliceSummary(step);
  return summary ? (
    <span className="mt-1 block break-words font-mono text-xs">{summary}</span>
  ) : null;
}
