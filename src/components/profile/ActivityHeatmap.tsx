import { buildUtcHeatmapGrid } from "@/lib/profile-activity";

export interface ActivityHeatmapProps {
  activity: Record<string, number> | undefined;
  unavailable?: boolean;
  referenceDate?: Date;
}

const LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-muted/60 border-border/50",
  1: "bg-emerald-500/30 border-emerald-500/40",
  2: "bg-emerald-500/55 border-emerald-500/60",
  3: "bg-emerald-500/80 border-emerald-500/85",
  4: "bg-emerald-500 border-emerald-600",
};

export function ActivityHeatmap({
  activity,
  unavailable = false,
  referenceDate,
}: ActivityHeatmapProps) {
  if (unavailable || !activity) {
    return (
      <section
        aria-label="Daily activity heatmap"
        className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground"
      >
        Daily activity is currently unavailable.
      </section>
    );
  }

  const columns = buildUtcHeatmapGrid(activity, referenceDate, 52);
  const totalCount = Object.values(activity).reduce((sum, n) => sum + n, 0);

  return (
    <section
      aria-label="Daily activity heatmap"
      className="rounded-xl border border-border bg-card p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">Daily activity (UTC)</h2>
        <span className="text-xs text-muted-foreground">
          {totalCount} {totalCount === 1 ? "submission" : "submissions"} in the last year
        </span>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="inline-flex gap-1" role="grid" aria-label="UTC activity grid">
          {columns.map((week, weekIdx) => (
            <div key={weekIdx} className="flex flex-col gap-1" role="row">
              {week.map((cell) => (
                <div
                  key={cell.date}
                  role="gridcell"
                  data-date={cell.date}
                  data-count={cell.count}
                  data-level={cell.level}
                  title={`${cell.date} (UTC): ${cell.count} solved`}
                  aria-label={`${cell.date} UTC: ${cell.count} solved`}
                  className={`size-3 rounded-[2px] border ${LEVEL_CLASSES[cell.level]}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
