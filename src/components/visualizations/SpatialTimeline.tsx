import { ChevronLeft, ChevronRight } from "lucide-react";

export function SpatialTimeline({
  index,
  steps,
  onSeek,
}: {
  index: number;
  steps: readonly { message: string }[];
  onSeek: (index: number) => void;
}) {
  return (
    <section
      aria-label="3D time view"
      className="space-y-2 rounded-xl border border-border/70 bg-card p-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold">3D + time</h3>
        <p className="text-xs text-muted-foreground">
          Jump between steps with the same camera angle.
        </p>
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
                {step && ` · Step ${frame + 1}`}
                {offset !== 0 && <Icon aria-hidden="true" className="size-4 shrink-0" />}
              </span>
              <span className="block text-muted-foreground">
                {step?.message ?? (offset < 0 ? "Start of trace" : "End of trace")}
              </span>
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
              disabled={!step}
              onClick={() => onSeek(frame)}
              className="rounded-lg border border-border/70 p-2 text-left text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
            >
              {content}
            </button>
          );
        })}
      </div>
    </section>
  );
}
