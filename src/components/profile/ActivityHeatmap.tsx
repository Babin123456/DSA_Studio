import { dayKey } from "@/lib/dates";
import { useEffect, useMemo, useRef } from "react";

const WEEKS = 52;
const CELL_SIZE = 11;
const CELL_GAP = 3;
const MONTH_GAP = 10;

function levelClass(count: number): string {
  if (count === 0) return "bg-muted";
  if (count === 1) return "bg-primary/30";
  if (count === 2) return "bg-primary/50";
  if (count <= 4) return "bg-primary/75";
  return "bg-primary";
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

interface Month {
  key: string;
  label: string;
  cells: { key: string; count: number; weekday: number; column: number }[];
}

export function ActivityHeatmap({ activity }: { activity: Record<string, number> }) {
  const scroller = useRef<HTMLDivElement>(null);
  const { months, total } = useMemo(() => {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Grid starts on the Sunday that is (WEEKS-1) weeks before this week.
    const start = new Date(today);
    start.setUTCDate(today.getUTCDate() - today.getUTCDay() - (WEEKS - 1) * 7);

    const months: Month[] = [];
    let total = 0;
    // Split partial weeks at month boundaries without shifting the weekday rows.
    for (const date = new Date(start); date <= today; date.setUTCDate(date.getUTCDate() + 1)) {
      const key = dayKey(date, "utc");
      const monthKey = key.slice(0, 7);
      let month = months.at(-1);
      if (!month || month.key !== monthKey) {
        month = { key: monthKey, label: MONTH_NAMES[date.getUTCMonth()], cells: [] };
        months.push(month);
      }
      const count = activity?.[key] ?? 0;
      total += count;
      const weekday = date.getUTCDay();
      const column =
        Math.floor((month.cells.length + (month.cells[0]?.weekday ?? weekday)) / 7) + 1;
      month.cells.push({ key, count, weekday, column });
    }
    return { months, total };
  }, [activity]);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, []);

  const grid = { display: "grid", gridTemplateRows: `repeat(7, ${CELL_SIZE}px)`, gap: CELL_GAP };
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{total}</span> problems solved in the last
        52 weeks.
      </p>
      <div className="flex items-start gap-2 text-xs text-muted-foreground">
        <div className="shrink-0 pt-5 text-right select-none" style={grid}>
          {["", "Mon", "", "Wed", "", "Fri", ""].map((label, i) => (
            <div key={i} style={{ lineHeight: CELL_SIZE + "px" }}>
              {label}
            </div>
          ))}
        </div>
        <div
          ref={scroller}
          tabIndex={0}
          role="region"
          aria-label="Daily activity calendar"
          className="flex min-w-0 overflow-x-auto rounded-sm pb-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          style={{ gap: MONTH_GAP }}
        >
          {months.map((month) => (
            <div
              key={month.key}
              role="group"
              aria-label={month.label + " " + month.key.slice(0, 4)}
              className="shrink-0"
            >
              <div className="mb-1 h-4">{month.label}</div>
              <div style={{ ...grid, gridAutoColumns: CELL_SIZE }}>
                {month.cells.map((cell) => (
                  <div
                    key={cell.key}
                    title={`${cell.count} solved on ${cell.key}`}
                    className={`rounded-sm ${levelClass(cell.count)}`}
                    style={{ gridColumn: cell.column, gridRow: cell.weekday + 1 }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {/* Legend */}
      <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
        <span>Less</span>
        {[0, 1, 2, 3, 5].map((n) => (
          <div
            key={n}
            className={`rounded-sm ${levelClass(n)}`}
            style={{ width: CELL_SIZE, height: CELL_SIZE }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
