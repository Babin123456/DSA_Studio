import type { TraceCell, TraceStep } from "@/lib/visualizations/types";

const cellStyles: Record<NonNullable<TraceCell["tone"]> | "idle", string> = {
  idle: "border-border bg-card text-foreground",
  active: "lab-focus-cell",
  complete: "border-success/35 bg-success/12 text-foreground",
  muted: "border-border/70 bg-muted/60 text-muted-foreground line-through",
};

export function TraceStage({ step, scale }: { step: TraceStep; scale: number }) {
  return (
    <div className="visualization-stage grid min-h-52 content-center gap-4 overflow-hidden rounded-xl border border-border/70 p-4 sm:min-h-64 sm:p-6">
      {step.chart && (
        <dl className="relative grid gap-4 sm:gap-5" aria-label="Operation counts on a fixed scale">
          {step.chart.map(({ label, value }) => (
            <div key={label} className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2 text-sm font-medium">
                <dt>{label}</dt>
                <dd className="font-mono tabular-nums">{value}</dd>
              </div>
              <div
                aria-hidden="true"
                className="h-5 rounded-md border border-border/60 bg-background/70 p-0.5 sm:h-6"
              >
                <div
                  className="h-full min-w-0.5 rounded-sm bg-primary motion-safe:transition-[width] motion-safe:duration-500"
                  style={{ width: (value / scale) * 100 + "%" }}
                />
              </div>
            </div>
          ))}
        </dl>
      )}
      {step.lanes.map(({ label, cells }) => (
        <section key={label} aria-label={label} className="relative grid gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground">{label}</h3>
          {cells.length ? (
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {cells.map(({ value, caption, tone }, index) => (
                <div key={index} className="grid min-w-0 content-start justify-items-center gap-1">
                  <span
                    key={tone === "active" ? step.message : "idle"}
                    className={
                      "flex min-h-10 min-w-10 max-w-full items-center justify-center rounded-md border px-2 font-mono text-sm font-semibold shadow-sm motion-safe:transition-colors sm:min-h-12 sm:min-w-12 " +
                      cellStyles[tone ?? "idle"]
                    }
                    aria-current={tone === "active" ? "step" : undefined}
                  >
                    {value}
                  </span>
                  {caption && (
                    <span className="text-center text-[11px] text-muted-foreground">{caption}</span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Empty</p>
          )}
        </section>
      ))}
    </div>
  );
}

export function TraceDetails({
  step,
  code,
  index,
  total,
}: {
  step: TraceStep;
  code: string;
  index: number;
  total: number;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="space-y-1.5 p-4">
        <p className="text-xs font-medium tabular-nums text-primary">
          Step {index + 1} of {total}
        </p>
        <h3 className="font-semibold">{step.title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{step.message}</p>
      </div>
      {step.facts && step.facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 border-t border-border/70 bg-surface-muted/50 p-3">
          {step.facts.map(({ label, value }) => (
            <div
              key={label}
              className="grid min-w-0 gap-1 rounded-md border border-border/60 bg-card px-2.5 py-2"
            >
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="min-w-0 font-mono text-sm font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="overflow-hidden border-t border-border/70 bg-surface-muted">
        <h3 className="border-b border-border/60 px-4 py-3 text-sm font-semibold">Pseudocode</h3>
        <ol className="space-y-1 p-2 font-mono text-xs leading-relaxed">
          {code.split("\n").map((line, i) => (
            <li
              key={i}
              aria-current={step.line === i + 1 ? "step" : undefined}
              className={
                "flex gap-2 rounded-md px-2 py-1.5 " +
                (step.line === i + 1
                  ? "bg-primary/12 text-foreground ring-1 ring-inset ring-primary/20"
                  : "text-muted-foreground")
              }
            >
              <span aria-hidden="true" className="w-3 shrink-0 tabular-nums">
                {i + 1}
              </span>
              <code className="min-w-0 whitespace-pre-wrap break-words">{line}</code>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
