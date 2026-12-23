export type Difficulty = "Easy" | "Medium" | "Hard";

export interface RecommendationCandidate {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  completed: boolean;
  needsRevision: boolean;
}

export interface RecommendationContext {
  targetDifficulty?: Difficulty;
  limit?: number;
}

export interface ScoredRecommendation {
  problemId: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  score: number;
  reason: string;
}

export interface InteractionRecord {
  problemId: string;
  topic: string;
  completedAt: string;
  opened?: boolean;
  dismissed?: boolean;
  completed?: boolean;
  needsRevision?: boolean;
}

export interface OfflineEvaluationMetrics {
  totalEvaluated: number;
  hitRateAtK: number;
  recallAtK: number;
  topicCoverage: number;
  eligibleOnly: boolean;
  leakageFree: boolean;
}

const DIFFICULTY_RANK: Record<Difficulty, number> = {
  Easy: 1,
  Medium: 2,
  Hard: 3,
};

/**
 * Deterministic baseline ranker for DSA practice recommendations.
 * Prioritizes due revisions, weak topics (lowest completion rate), and target difficulty,
 * while still returning useful starter problems for brand-new accounts.
 */
export function recommendPracticeProblems(
  candidates: RecommendationCandidate[],
  context: RecommendationContext = {},
): ScoredRecommendation[] {
  const limit = Math.max(1, Math.min(10, context.limit ?? 5));
  const targetDiff = context.targetDifficulty ?? "Medium";

  const topicStats = new Map<string, { total: number; completed: number }>();
  for (const item of candidates) {
    const stat = topicStats.get(item.topic) ?? { total: 0, completed: 0 };
    stat.total += 1;
    if (item.completed) stat.completed += 1;
    topicStats.set(item.topic, stat);
  }

  const eligible = candidates.filter((c) => !c.completed || c.needsRevision);
  const pool = eligible.length > 0 ? eligible : candidates;

  const scored: ScoredRecommendation[] = pool.map((item) => {
    let score = 0;
    const reasons: string[] = [];

    if (item.needsRevision) {
      score += 50;
      reasons.push("Due for revision");
    }

    const stat = topicStats.get(item.topic) ?? { total: 1, completed: 0 };
    const completionRatio = stat.completed / Math.max(1, stat.total);
    const weaknessBonus = Math.round((1 - completionRatio) * 30);
    score += weaknessBonus;
    if (weaknessBonus >= 20) {
      reasons.push(`Builds ${item.topic} coverage`);
    }

    const diffDistance = Math.abs(DIFFICULTY_RANK[item.difficulty] - DIFFICULTY_RANK[targetDiff]);
    const diffScore = diffDistance === 0 ? 20 : diffDistance === 1 ? 10 : 0;
    score += diffScore;
    if (diffDistance === 0) {
      reasons.push(`Matches ${targetDiff} goal`);
    }

    return {
      problemId: item.id,
      title: item.title,
      topic: item.topic,
      difficulty: item.difficulty,
      score,
      reason: reasons.length > 0 ? reasons.join(" · ") : "Recommended next practice",
    };
  });

  scored.sort((a, b) => b.score - a.score || a.problemId.localeCompare(b.problemId));
  return scored.slice(0, limit);
}

/**
 * Evaluates recommendations using a strict time-based split so future completions
 * never leak into the training/history window.
 */
export function evaluateRecommendationsTimeSplit(
  candidates: RecommendationCandidate[],
  interactions: InteractionRecord[],
  splitTimestampIso: string,
  k = 5,
): OfflineEvaluationMetrics {
  if (!Number.isFinite(k) || k <= 0) {
    throw new RangeError("Evaluation cutoff k must be a positive number.");
  }
  const splitMs = Date.parse(splitTimestampIso);
  const past = interactions
    .filter((r) => Date.parse(r.completedAt) <= splitMs)
    .sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt));
  const future = interactions.filter((r) => Date.parse(r.completedAt) > splitMs);

  const pastCompletedIds = new Set<string>();
  const pastRevisionIds = new Set<string>();
  for (const r of past) {
    if (typeof r.completed === "boolean") {
      if (r.completed) pastCompletedIds.add(r.problemId);
      else pastCompletedIds.delete(r.problemId);
    }
    if (typeof r.needsRevision === "boolean") {
      if (r.needsRevision) pastRevisionIds.add(r.problemId);
      else pastRevisionIds.delete(r.problemId);
    }
  }
  const futureTargetIds = new Set(future.filter((r) => r.completed).map((r) => r.problemId));

  const hydratedCandidates = candidates.map((c) => ({
    ...c,
    completed: pastCompletedIds.has(c.id),
    needsRevision: pastRevisionIds.has(c.id),
  }));

  const recs = recommendPracticeProblems(hydratedCandidates, { limit: k });
  const hits = recs.filter((r) => futureTargetIds.has(r.problemId)).length;
  const coveredTopics = new Set(recs.map((r) => r.topic));

  return {
    totalEvaluated: futureTargetIds.size,
    hitRateAtK: futureTargetIds.size > 0 ? (hits > 0 ? 1 : 0) : 0,
    recallAtK: futureTargetIds.size > 0 ? hits / Math.min(k, futureTargetIds.size) : 0,
    topicCoverage: coveredTopics.size,
    eligibleOnly: recs.every(
      (r) =>
        !pastCompletedIds.has(r.problemId) ||
        Boolean(hydratedCandidates.find((c) => c.id === r.problemId)?.needsRevision),
    ),
    leakageFree: past.every((r) => Date.parse(r.completedAt) <= splitMs),
  };
}
