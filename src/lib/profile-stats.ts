import type { ProgressMap } from "@/lib/progress-store";

function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailySolveCounts(progress: ProgressMap) {
  const counts: Record<string, number> = {};
  for (const entry of Object.values(progress)) {
    if (entry.completed && entry.completedAt) {
      const key = dayKey(new Date(entry.completedAt));
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}

export function getActivityStats(progress: ProgressMap) {
  const days = new Set(Object.keys(getDailySolveCounts(progress)));

  // Current streak: consecutive days ending today (or yesterday, if nothing is solved today yet).
  let currentStreak = 0;
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(dayKey(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  // Longest streak: longest run of consecutive days.
  let longestStreak = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of [...days].sort()) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const isNextDay = prev && Math.round((date.getTime() - prev.getTime()) / 86400000) === 1;
    run = isNextDay ? run + 1 : 1;
    longestStreak = Math.max(longestStreak, run);
    prev = date;
  }

  return { activeDays: days.size, currentStreak, longestStreak };
}
