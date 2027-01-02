import { useEffect, useState } from "react";
import { ClientOnly, Link } from "@tanstack/react-router";
import { ArrowRight, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProgressBar } from "@/components/ProgressBar";
import { useProgress, useProgressAccess } from "@/lib/progress-store";
import {
  getWeeklyPractice,
  parseWeeklyGoal,
  WEEKLY_GOALS,
  type WeeklyGoal,
} from "@/lib/weekly-goal";

const panelClass = "flex flex-col rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:p-5";

export function WeeklyPracticeGoal() {
  const { owner } = useProgressAccess();
  return (
    <ClientOnly
      fallback={
        <div className={panelClass} role="status">
          Loading weekly goal…
        </div>
      }
    >
      <WeeklyGoalPanel key={owner} storageKey={`dsa-studio:weekly-goal:${owner}`} />
    </ClientOnly>
  );
}

function readGoal(key: string) {
  try {
    return parseWeeklyGoal(window.localStorage.getItem(key));
  } catch {
    return parseWeeklyGoal(null);
  }
}

function WeeklyGoalPanel({ storageKey }: { storageKey: string }) {
  const { ready } = useProgressAccess();
  const progress = useProgress();
  const [goal, setGoal] = useState(() => readGoal(storageKey));
  const [, setNow] = useState(() => new Date());
  const [storageFailed, setStorageFailed] = useState(false);
  const { start, end, solved } = getWeeklyPractice(progress, new Date());
  const formatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

  useEffect(() => {
    function syncGoal(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setGoal(readGoal(storageKey));
    }
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", syncGoal);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", syncGoal);
    };
  }, [storageKey]);

  function updateGoal(value: WeeklyGoal) {
    setGoal(value);
    try {
      window.localStorage.setItem(storageKey, String(value));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  return (
    <section
      aria-labelledby="weekly-goal-heading"
      className={`dashboard-panel dashboard-goal ${panelClass}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="dashboard-goal-icon grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Target aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h2 id="weekly-goal-heading" className="text-base font-semibold">
              Weekly goal
            </h2>
            <p className="text-xs text-muted-foreground">{formatter.formatRange(start, end)}</p>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Target
          <select
            aria-label="Weekly problem target"
            value={goal}
            onChange={(event) => updateGoal(parseWeeklyGoal(event.target.value))}
            className="dashboard-goal-target h-10 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {WEEKLY_GOALS.map((value) => (
              <option key={value} value={value}>
                {value} problems
              </option>
            ))}
          </select>
        </label>
      </div>
      {ready ? (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span className="font-medium tabular-nums">
              {solved} / {goal} solved
            </span>
            {solved >= goal && <span className="font-medium text-success">Goal reached</span>}
          </div>
          <ProgressBar label="Weekly practice progress" value={Math.round((solved / goal) * 100)} />
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground" role="status">
          Waiting for progress to load…
        </p>
      )}
      {storageFailed && (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          This browser could only keep your target for this visit.
        </p>
      )}
      <div className="mt-auto pt-3">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/problems" search={{ status: "unsolved" }}>
            Find an unsolved problem <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </section>
  );
}
