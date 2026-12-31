import { twoDigits } from "@/lib/dates";
import { useEffect, useId, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  FOCUS_MINUTES,
  newFocusTimer,
  parseFocusTimer,
  pauseFocusTimer,
  remainingTime,
  startFocusTimer,
  timerDuration,
  type FocusTimerState,
} from "@/lib/focus-timer";

export function FocusTimer({ owner }: { owner: string }) {
  const key = `dsa-studio:focus-timer:${owner}`;
  const labelId = useId();
  const [timer, setTimer] = useState(() => {
    try {
      return parseFocusTimer(window.sessionStorage.getItem(key));
    } catch {
      return newFocusTimer();
    }
  });
  const [now, setNow] = useState(Date.now);
  const [storageError, setStorageError] = useState(false);
  const time = remainingTime(timer, now);
  const finished = time === 0;
  const running = timer.deadline !== null && !finished;
  const seconds = Math.ceil(time / 1_000);
  const clock = `${Math.floor(seconds / 60)}:${twoDigits(seconds % 60)}`;

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 250);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running]);

  function save(next: FocusTimerState, updatedAt = Date.now()) {
    setTimer(next);
    setNow(updatedAt);
    try {
      window.sessionStorage.setItem(key, JSON.stringify(next));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  function toggle() {
    const updatedAt = Date.now();
    save(
      running ? pauseFocusTimer(timer, updatedAt) : startFocusTimer(timer, updatedAt),
      updatedAt,
    );
  }

  return (
    <details className="rounded-xl border border-border/70 bg-card p-4 shadow-sm sm:px-6">
      <summary className="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
        <span className="ml-1 inline-flex items-center gap-2 align-middle text-sm font-semibold">
          <Timer aria-hidden="true" className="size-4 text-primary" /> Focus timer
          {(running || finished) && (
            <span className="font-normal text-muted-foreground">
              {finished ? "Complete" : clock}
            </span>
          )}
        </span>
      </summary>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
        <div className="min-w-0 space-y-2">
          <p id={labelId} className="text-xs font-medium text-muted-foreground">
            {timer.mode === "focus" ? "Focus interval" : "Break interval"}
          </p>
          <p
            className="text-3xl font-semibold tracking-tight tabular-nums"
            role="timer"
            aria-labelledby={labelId}
            aria-live="off"
          >
            {clock}
          </p>
          {finished && (
            <p role="status" className="text-sm text-primary">
              {timer.mode === "focus" ? "Focus interval complete." : "Break complete."}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Timer interval" className="flex flex-wrap gap-1">
            <Button
              type="button"
              size="sm"
              variant={timer.mode === "focus" ? "secondary" : "ghost"}
              aria-pressed={timer.mode === "focus"}
              disabled={running || timer.mode === "focus"}
              onClick={() => save(newFocusTimer("focus", timer.focusMinutes))}
            >
              Focus
            </Button>
            <Button
              type="button"
              size="sm"
              variant={timer.mode === "break" ? "secondary" : "ghost"}
              aria-pressed={timer.mode === "break"}
              disabled={running || timer.mode === "break"}
              onClick={() => save(newFocusTimer("break", timer.focusMinutes))}
            >
              Break
            </Button>
          </div>
          {timer.mode === "focus" && (
            <select
              aria-label="Focus duration"
              className="h-8 rounded-md border border-input bg-background px-2 text-xs"
              value={timer.focusMinutes}
              disabled={running}
              onChange={(event) => {
                const duration = FOCUS_MINUTES.find(
                  (minutes) => minutes === Number(event.target.value),
                );
                if (duration) save(newFocusTimer("focus", duration));
              }}
            >
              {FOCUS_MINUTES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} min
                </option>
              ))}
            </select>
          )}
          <Button type="button" size="sm" onClick={toggle}>
            {running ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {running
              ? "Pause timer"
              : !finished && time < timerDuration(timer)
                ? "Resume timer"
                : "Start timer"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!running && time === timerDuration(timer)}
            onClick={() => save(newFocusTimer(timer.mode, timer.focusMinutes))}
          >
            <RotateCcw aria-hidden="true" /> Reset timer
          </Button>
        </div>
      </div>
      {storageError && (
        <p role="alert" className="mt-3 text-xs text-destructive">
          This browser couldn’t save the timer for a refresh.
        </p>
      )}
    </details>
  );
}
