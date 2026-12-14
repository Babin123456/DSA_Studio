import type { WeeklyReportSummary } from "@/lib/weekly-report";

export interface WeeklyProgressReportProps {
  isPro: boolean;
  report: WeeklyReportSummary | null;
  onStartStudyQueue?: (problemIds: string[]) => void;
}

export function WeeklyProgressReport({
  isPro,
  report,
  onStartStudyQueue,
}: WeeklyProgressReportProps) {
  if (!isPro) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-base font-semibold text-foreground">Pro Weekly Report</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Upgrade to Pro to unlock dated weekly progress summaries and personalized next-practice
          queues.
        </p>
      </section>
    );
  }

  if (!report) {
    return (
      <section className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        No weekly report data available yet.
      </section>
    );
  }

  return (
    <section
      aria-labelledby="weekly-report-heading"
      className="rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="weekly-report-heading" className="text-base font-semibold text-foreground">
            Weekly Progress Report
          </h2>
          <p className="text-xs text-muted-foreground">
            {report.weekStartIso} – {report.weekEndIso} (UTC)
          </p>
        </div>
        {onStartStudyQueue && report.suggestions.length > 0 && (
          <button
            type="button"
            onClick={() => onStartStudyQueue(report.suggestions.map((s) => s.problemId))}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            Start study queue
          </button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">Completed this week</p>
          <p className="mt-1 text-lg font-semibold text-foreground">{report.completedThisWeek}</p>
        </div>
        <div className="rounded-xl border border-border bg-background p-3">
          <p className="text-xs text-muted-foreground">Due for revision</p>
          <p className="mt-1 text-lg font-semibold text-foreground">{report.dueRevisionCount}</p>
        </div>
      </div>

      {report.suggestions.length > 0 && (
        <div className="mt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Next practice suggestions
          </h3>
          <ul className="mt-2 space-y-2">
            {report.suggestions.map((s) => (
              <li
                key={s.problemId}
                className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-xs"
              >
                <span className="font-medium text-foreground">{s.title}</span>
                <span className="text-muted-foreground">{s.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
