export interface WeeklyCompletionRecord {
  problemId: string;
  title: string;
  topic: string;
  completedAt: string | null;
  needsRevision: boolean;
}

export interface WeeklyReportSummary {
  weekStartIso: string;
  weekEndIso: string;
  completedThisWeek: number;
  topicCoverage: Record<string, number>;
  dueRevisionCount: number;
  suggestions: Array<{
    problemId: string;
    title: string;
    topic: string;
    reason: string;
  }>;
  hasHistoricalTimestamps: boolean;
}

/**
 * Generates a dated Pro weekly progress report from completion timestamps
 * and due revision items, keeping current snapshot separate when timestamps are absent.
 */
export function buildWeeklyProgressReport(
  records: WeeklyCompletionRecord[],
  referenceDate: Date = new Date(),
): WeeklyReportSummary {
  const startUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate() - 6,
      0,
      0,
      0,
      0,
    ),
  );
  const endExclusiveUtc = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate() + 1,
      0,
      0,
      0,
      0,
    ),
  );
  const endDisplayUtc = new Date(endExclusiveUtc.getTime() - 86_400_000);

  const startMs = startUtc.getTime();
  const endMs = endExclusiveUtc.getTime();

  const topicCoverage: Record<string, number> = {};
  let completedThisWeek = 0;
  let hasHistoricalTimestamps = false;

  for (const r of records) {
    if (r.completedAt) {
      hasHistoricalTimestamps = true;
      const ms = Date.parse(r.completedAt);
      if (Number.isFinite(ms) && ms >= startMs && ms < endMs) {
        completedThisWeek += 1;
        topicCoverage[r.topic] = (topicCoverage[r.topic] ?? 0) + 1;
      }
    }
  }

  const dueRevisions = records.filter((r) => r.needsRevision);
  const uncompleted = records.filter((r) => !r.completedAt && !r.needsRevision);

  const suggestions = [
    ...dueRevisions.map((r) => ({
      problemId: r.problemId,
      title: r.title,
      topic: r.topic,
      reason: "Due for spaced revision",
    })),
    ...uncompleted.map((r) => ({
      problemId: r.problemId,
      title: r.title,
      topic: r.topic,
      reason: `Expand ${r.topic} coverage`,
    })),
  ].slice(0, 5);

  return {
    weekStartIso: startUtc.toISOString().slice(0, 10),
    weekEndIso: endDisplayUtc.toISOString().slice(0, 10),
    completedThisWeek,
    topicCoverage,
    dueRevisionCount: dueRevisions.length,
    suggestions,
    hasHistoricalTimestamps,
  };
}
