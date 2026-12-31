import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { useLayoutEffect, useRef } from "react";
import { arrayLegend, arrayMark } from "@/lib/visualizations/array-mark";
import { getSwapPair } from "@/lib/visualizations/swap-motion";
import type { SortingStep } from "@/lib/visualizations/types";

const colors = {
  ordinary: "bg-muted-foreground/65",
  compared: "bg-warning",
  swapped: "bg-primary",
  complete: "bg-success",
  outside: "bg-muted-foreground/20",
  pending: "bg-primary/65",
};

export function SortingVisualization({
  step,
  spatial,
  alternateStage,
  sequence,
  index = 0,
  speed = 1,
}: {
  step: SortingStep;
  spatial?: React.ReactNode;
  alternateStage?: React.ReactNode;
  sequence?: readonly SortingStep[];
  index?: number;
  speed?: number;
}) {
  const bars = useRef<HTMLDivElement>(null);
  const previous = useRef({ index, sequence, spatial: Boolean(spatial) });
  const reducedMotion = useReducedMotion();
  const showingSpatial = Boolean(spatial);
  const maxMagnitude = Math.max(1, ...step.array.map((value) => Math.abs(value)));
  const baseline = step.array.some((value) => value < 0) ? 50 : 0;

  useLayoutEffect(() => {
    const last = previous.current;
    previous.current = { index, sequence, spatial: showingSpatial };
    if (
      !sequence ||
      last.sequence !== sequence ||
      Math.abs(index - last.index) !== 1 ||
      last.spatial ||
      showingSpatial ||
      reducedMotion
    ) {
      return;
    }

    const start = Math.min(index, last.index);
    const pair = getSwapPair(sequence[start], sequence[start + 1]);
    if (!pair || !bars.current) return;

    const [first, second] = pair.map((slot) =>
      bars.current?.children[slot]?.querySelector<HTMLElement>("[data-moving-bar]"),
    );
    if (!first?.animate || !second?.animate) return;

    const distance = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    if (!distance) return;
    const options: KeyframeAnimationOptions = {
      duration: Math.min(310, 620 / speed),
      easing: "cubic-bezier(.2,.75,.25,1)",
    };
    const motions = [
      first.animate(
        [
          { transform: `translateX(${distance}px)` },
          { transform: `translate(${distance / 2}px, -12px)` },
          { transform: "translate(0)" },
        ],
        options,
      ),
      second.animate(
        [{ transform: `translateX(${-distance}px)` }, { transform: "translateX(0)" }],
        options,
      ),
    ];
    return () => motions.forEach((motion) => motion.cancel());
  }, [index, sequence, showingSpatial, speed, reducedMotion]);

  return (
    <div className="lesson-graphic-container space-y-3">
      {spatial || alternateStage || (
        <div className="visualization-stage lesson-array-stage overflow-x-auto rounded-lg border border-border/70 p-3">
          <div
            ref={bars}
            className="flex h-52 justify-center gap-1.5 sm:h-64 sm:gap-2"
            style={{ minWidth: `${step.array.length * 34}px` }}
            role="img"
            aria-label={`Array: ${step.array.join(", ")}. ${step.message}`}
          >
            {step.array.map((value, index) => {
              const height = (Math.abs(value) / maxMagnitude) * (100 - baseline);
              const color = colors[arrayMark(step, index)];
              return (
                <div key={index} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div
                    data-moving-bar
                    className="relative flex w-full flex-1 flex-col items-center gap-1"
                  >
                    <span className="text-xs font-medium tabular-nums text-foreground">
                      {value}
                    </span>
                    <div className="relative w-full flex-1">
                      <div
                        className="absolute inset-x-0 border-t border-muted-foreground/60"
                        style={{ bottom: `${baseline}%` }}
                      />
                      <div
                        className={`absolute inset-x-0 mx-auto min-h-0.5 max-w-10 rounded-sm transition-colors duration-200 motion-reduce:transition-none ${color}`}
                        style={{
                          height: `${height}%`,
                          bottom: `${value < 0 ? baseline - height : baseline}%`,
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-[10px] tabular-nums text-muted-foreground">{index}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {spatial && alternateStage && <div className="lesson-inline-only">{alternateStage}</div>}
      {step.mergeOutput && !alternateStage && (
        <div
          className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"
          aria-label="Temporary merge output"
        >
          <p className="mb-1 text-xs font-semibold text-muted-foreground">Temporary merge output</p>
          <p className="font-mono tabular-nums">[{step.mergeOutput.join(", ")}]</p>
        </div>
      )}
      {step.metrics && (
        <dl
          aria-label="Algorithm work counters"
          className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-border/60 bg-surface-muted/50 px-3 py-2 text-xs"
        >
          <div className="flex items-center gap-1.5">
            <dt className="text-muted-foreground">Comparisons</dt>
            <dd className="font-mono font-semibold tabular-nums text-foreground">
              {step.metrics.comparisons}
            </dd>
          </div>
          <div className="flex items-center gap-1.5">
            <dt className="text-muted-foreground">Array writes</dt>
            <dd className="font-mono font-semibold tabular-nums text-foreground">
              {step.metrics.writes}
            </dd>
          </div>
        </dl>
      )}
      {!spatial && !alternateStage && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {arrayLegend(step).map(([mark, label]) => (
            <LegendItem key={mark} className={colors[mark]} label={label} />
          ))}
        </div>
      )}
      <div className="space-y-1 rounded-lg border border-border/60 bg-surface-muted/50 p-2.5 font-mono text-xs break-words">
        <p>[{step.array.join(", ")}]</p>
        {step.search && !alternateStage && (
          <p>
            Target {step.search.target} ·{" "}
            {step.search.left <= step.search.right
              ? `Range ${step.search.left}–${step.search.right}`
              : "Empty range"}
          </p>
        )}
        {step.pointers && (
          <p>
            Target {step.pointers.target} · Left {step.pointers.left} · Right {step.pointers.right}
            {step.pointers.sum !== null && <> · Sum {step.pointers.sum}</>}
          </p>
        )}
        {step.dynamic && (
          <>
            <p>Best totals [{step.dynamic.best.join(", ")}]</p>
            {step.dynamic.current !== null && (
              <p>
                House {step.dynamic.current} · Take {step.dynamic.take} · Skip {step.dynamic.skip}
              </p>
            )}
          </>
        )}
        {step.monotonic && (
          <>
            <p>Stack indices [{step.monotonic.stack.join(", ")}]</p>
            <p>Next values [{step.monotonic.next.map((value) => value ?? "–").join(", ")}]</p>
          </>
        )}
      </div>
    </div>
  );
}

function LegendItem({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-3 w-3 rounded-sm ${className}`} />
      {label}
    </span>
  );
}
