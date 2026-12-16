export interface RawAnalyticsEvent {
  eventType: "sign_in" | "lesson_view" | "problem_complete" | "checkout_start" | "checkout_complete";
  occurredAt: string;
  topic?: string;
  lessonId?: string;
  accountId?: string;
}

export interface DailyFunnelRollup {
  utcDate: string;
  signIns: number;
  lessonViews: number;
  problemCompletes: number;
  checkoutStarts: number;
  checkoutCompletes: number;
  topicTotals: Record<string, number>;
}

/**
 * Aggregates raw events into UTC daily funnel counts and topic totals,
 * stripping all account identifiers before publishing to Neon.
 */
export function rollupDailyAnalytics(events: RawAnalyticsEvent[]): DailyFunnelRollup[] {
  const byDate = new Map<string, DailyFunnelRollup>();

  for (const ev of events) {
    const parsedMs = Date.parse(ev.occurredAt);
    if (!Number.isFinite(parsedMs)) continue;
    const utcDate = new Date(parsedMs).toISOString().slice(0, 10);

    let row = byDate.get(utcDate);
    if (!row) {
      row = {
        utcDate,
        signIns: 0,
        lessonViews: 0,
        problemCompletes: 0,
        checkoutStarts: 0,
        checkoutCompletes: 0,
        topicTotals: {},
      };
      byDate.set(utcDate, row);
    }

    if (ev.eventType === "sign_in") row.signIns += 1;
    if (ev.eventType === "lesson_view") row.lessonViews += 1;
    if (ev.eventType === "problem_complete") row.problemCompletes += 1;
    if (ev.eventType === "checkout_start") row.checkoutStarts += 1;
    if (ev.eventType === "checkout_complete") row.checkoutCompletes += 1;

    if (ev.topic) {
      row.topicTotals[ev.topic] = (row.topicTotals[ev.topic] ?? 0) + 1;
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.utcDate.localeCompare(b.utcDate));
}

/**
 * Executes a Neon analytics write safely so that Neon sleep, quota exhaustion,
 * or network errors never block sign-in, lessons, progress, or checkout.
 */
export async function publishRollupSafely(
  rollups: DailyFunnelRollup[],
  writer: (rows: DailyFunnelRollup[]) => Promise<void>,
): Promise<{ ok: boolean; degraded: boolean; error?: string }> {
  if (rollups.length === 0) {
    return { ok: true, degraded: false };
  }
  try {
    await writer(rollups);
    return { ok: true, degraded: false };
  } catch (err) {
    return {
      ok: false,
      degraded: true,
      error: err instanceof Error ? err.message : "Neon analytics unavailable",
    };
  }
}
